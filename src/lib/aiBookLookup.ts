import { getIdToken } from 'firebase/auth';
import { auth } from './firebase';
import { BookLookupResult, normalizeIsbn } from './bookLookup';

interface AiBookResponse {
  book?: {
    title: string;
    author: string;
    publisher?: string | null;
    publishedYear?: string | null;
    pageCount?: number | null;
    isbn: string;
    thumbnail?: string | null;
    source: string;
  } | null;
  error?: string;
}

interface AiCategoryResponse {
  category?: string;
  error?: string;
}

async function compressCoverForLookup(file: File): Promise<string> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Kapak fotoğrafı açılamadı.'));
      image.src = imageUrl;
    });

    for (const maxDimension of [1400, 1200, 1000, 800]) {
      const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Kapak fotoğrafı işlenemedi.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.78, 0.64, 0.5]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', quality)
        );
        if (!blob) throw new Error('Kapak fotoğrafı JPEG biçimine dönüştürülemedi.');
        if (blob.size <= 550 * 1024) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Kapak fotoğrafı okunamadı.'));
            reader.onerror = () => reject(new Error('Kapak fotoğrafı okunamadı.'));
            reader.readAsDataURL(blob);
          });
          return dataUrl.split(',')[1] || '';
        }
      }
    }
    throw new Error('Kapak fotoğrafı küçültülemedi. Daha net ve yakın çekim deneyin.');
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function requestBookLookup(url: string, body: Record<string, string>): Promise<BookLookupResult | null> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin oturumu bulunamadı.');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await getIdToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as AiBookResponse;
  if (!response.ok) {
    throw new Error(payload.error || `AI kitap araması başarısız oldu (${response.status}).`);
  }

  if (!payload.book) return null;
  return {
    id: `ai-${payload.book.isbn || 'cover'}`,
    title: payload.book.title,
    author: payload.book.author,
    publisher: payload.book.publisher || undefined,
    publishedYear: payload.book.publishedYear || undefined,
    pageCount: payload.book.pageCount || undefined,
    isbn: payload.book.isbn || undefined,
    thumbnail: payload.book.thumbnail || undefined,
    source: payload.book.source === 'Gemini + Google Search'
      ? 'Gemini + Google Search'
      : 'Google Books',
  };
}

export async function lookupBookWithAi(rawIsbn: string): Promise<BookLookupResult | null> {
  return requestBookLookup('/api/book-lookup', { isbn: normalizeIsbn(rawIsbn) });
}

export async function lookupBookByCoverPhoto(file: File): Promise<BookLookupResult | null> {
  const imageBase64 = await compressCoverForLookup(file);
  return requestBookLookup('/api/book-cover-lookup', { imageBase64 });
}

export async function suggestBookCategory(
  title: string,
  author: string,
  categories: string[]
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin oturumu bulunamadı.');

  const response = await fetch('/api/book-category', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await getIdToken(user)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title, author, categories }),
  });
  const payload = (await response.json()) as AiCategoryResponse;
  if (!response.ok) {
    throw new Error(payload.error || `Kategori önerisi başarısız oldu (${response.status}).`);
  }
  if (typeof payload.category !== 'string' || !payload.category) {
    throw new Error('Gemini geçerli bir kategori önermedi.');
  }
  return payload.category;
}
