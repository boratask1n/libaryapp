import { Timestamp } from 'firebase/firestore';

export type BookStatus = 'okunacak' | 'okunuyor' | 'okundu';

export const BOOK_CATEGORIES = [
  'Roman',
  'Öykü',
  'Şiir',
  'Polisiye',
  'Bilim Kurgu',
  'Fantastik',
  'Tarih',
  'Biyografi',
  'Felsefe',
  'Psikoloji',
  'Bilim',
  'Eğitim',
  'Çocuk',
  'Kişisel Gelişim',
  'Din',
  'Sanat',
  'Akademik',
  'Diğer',
] as const;

export type SortOption =
  | 'newest'
  | 'title_asc'
  | 'author_asc'
  | 'language_asc'
  | 'location_asc';

export interface Book {
  id: string;
  title: string;
  author: string;
  location: string;
  language: string;
  category?: string;
  status: BookStatus;
  notes: string;
  hasCoverPhoto?: boolean;
  userId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StorageLocation {
  id: string;
  name: string;
  userId: string;
  createdAt: Timestamp | null;
}

export interface BookLanguage {
  id: string;
  name: string;
  userId: string;
  createdAt: Timestamp | null;
}

export interface BookCategory {
  id: string;
  name: string;
  userId: string;
  createdAt: Timestamp | null;
}

export interface BookFormData {
  title: string;
  author: string;
  location: string;
  language: string;
  category: string;
  notes: string;
  coverPhotoFile: File | null;
  removeCoverPhoto: boolean;
}

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json and firestore.rules.
 */
export const BOOK_CONSTRAINTS = {
  TITLE_MIN: 1,
  TITLE_MAX: 200,
  AUTHOR_MIN: 1,
  AUTHOR_MAX: 150,
  LOCATION_MIN: 1,
  LOCATION_MAX: 100,
  LANGUAGE_MAX: 80,
  CATEGORY_MAX: 80,
  NOTES_MAX: 500,
  USER_ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  VALID_STATUSES: ['okunacak', 'okunuyor', 'okundu'] as const,
} as const;

export function sanitizeLocationName(raw: string): string {
  return raw.trim().slice(0, BOOK_CONSTRAINTS.LOCATION_MAX);
}

export function sanitizeLanguageName(raw: string): string {
  return raw.trim().slice(0, BOOK_CONSTRAINTS.LANGUAGE_MAX);
}

export function validateLocationName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < BOOK_CONSTRAINTS.LOCATION_MIN) {
    return 'Lütfen bir koli veya raf adı girin.';
  }
  if (trimmed.length > BOOK_CONSTRAINTS.LOCATION_MAX) {
    return `Koli veya raf adı en fazla ${BOOK_CONSTRAINTS.LOCATION_MAX} karakter olabilir.`;
  }
  return null;
}

export function validateLanguageName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Lütfen bir dil adı girin.';
  if (trimmed.length > BOOK_CONSTRAINTS.LANGUAGE_MAX) {
    return `Dil adı en fazla ${BOOK_CONSTRAINTS.LANGUAGE_MAX} karakter olabilir.`;
  }
  return null;
}

export function sanitizeBookFormData(raw: BookFormData): BookFormData {
  return {
    title: raw.title.trim().slice(0, BOOK_CONSTRAINTS.TITLE_MAX),
    author: raw.author.trim().slice(0, BOOK_CONSTRAINTS.AUTHOR_MAX),
    location: raw.location.trim().slice(0, BOOK_CONSTRAINTS.LOCATION_MAX),
    language: raw.language.trim().slice(0, BOOK_CONSTRAINTS.LANGUAGE_MAX),
    category: raw.category.trim().slice(0, BOOK_CONSTRAINTS.CATEGORY_MAX),
    notes: raw.notes.trim().slice(0, BOOK_CONSTRAINTS.NOTES_MAX),
    coverPhotoFile: raw.coverPhotoFile,
    removeCoverPhoto: raw.removeCoverPhoto,
  };
}

export function validateBookFormData(data: BookFormData): string | null {
  if (data.title.trim().length < BOOK_CONSTRAINTS.TITLE_MIN) {
    return 'Lütfen kitap adını girin.';
  }
  if (data.title.trim().length > BOOK_CONSTRAINTS.TITLE_MAX) {
    return `Kitap adı en fazla ${BOOK_CONSTRAINTS.TITLE_MAX} karakter olabilir.`;
  }
  if (data.author.trim().length < BOOK_CONSTRAINTS.AUTHOR_MIN) {
    return 'Lütfen yazar adını girin.';
  }
  if (data.author.trim().length > BOOK_CONSTRAINTS.AUTHOR_MAX) {
    return `Yazar adı en fazla ${BOOK_CONSTRAINTS.AUTHOR_MAX} karakter olabilir.`;
  }
  if (data.location.trim().length < BOOK_CONSTRAINTS.LOCATION_MIN) {
    return 'Lütfen listeden bir koli veya raf seçin.';
  }
  if (data.location.trim().length > BOOK_CONSTRAINTS.LOCATION_MAX) {
    return `Konum adı en fazla ${BOOK_CONSTRAINTS.LOCATION_MAX} karakter olabilir.`;
  }
  if (!data.language.trim()) {
    return 'Lütfen kitap dilini seçin.';
  }
  if (data.language.trim().length > BOOK_CONSTRAINTS.LANGUAGE_MAX) {
    return `Dil adı en fazla ${BOOK_CONSTRAINTS.LANGUAGE_MAX} karakter olabilir.`;
  }
  if (!data.category.trim()) {
    return 'Lütfen kitap kategorisini seçin veya yapay zekâdan öneri alın.';
  }
  if (data.category.trim().length > BOOK_CONSTRAINTS.CATEGORY_MAX) {
    return `Kategori en fazla ${BOOK_CONSTRAINTS.CATEGORY_MAX} karakter olabilir.`;
  }
  if (data.notes.trim().length > BOOK_CONSTRAINTS.NOTES_MAX) {
    return `Not en fazla ${BOOK_CONSTRAINTS.NOTES_MAX} karakter olabilir.`;
  }
  return null;
}

export function getBookTimestampMs(ts: Timestamp | number | null | undefined): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return 0;
}
