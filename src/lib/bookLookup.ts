export interface BookLookupResult {
  id: string;
  title: string;
  author: string;
  publisher?: string;
  publishedYear?: string;
  pageCount?: number;
  isbn?: string;
  thumbnail?: string;
  source: 'Google Books' | 'Open Library' | 'Gemini + Google Search';
}

/**
 * Strips hyphens, spaces, and non-ISBN characters.
 */
export function normalizeIsbn(raw: string): string {
  return raw.replace(/[^0-9Xx]/g, '').toUpperCase();
}

/**
 * Checks whether a string looks like an ISBN-10 or ISBN-13 (or EAN-13 book barcode).
 */
export function isLikelyIsbn(input: string): boolean {
  const cleaned = normalizeIsbn(input);
  return cleaned.length === 10 || cleaned.length === 13;
}

/**
 * Builds a concise Turkish archival note line from fetched metadata
 * (e.g., "İş Bankası Kültür Yayınları · 2019 · 687 sf. · ISBN: 978...").
 */
export function formatLookupNote(book: BookLookupResult): string {
  const parts: string[] = [];
  if (book.publisher) parts.push(book.publisher);
  if (book.publishedYear) parts.push(book.publishedYear);
  if (book.pageCount && book.pageCount > 0) parts.push(`${book.pageCount} sf.`);
  if (book.isbn) parts.push(`ISBN: ${book.isbn}`);
  return parts.join(' · ');
}

function extractYear(dateStr?: string): string | undefined {
  if (!dateStr) return undefined;
  const match = dateStr.match(/\d{4}/);
  return match ? match[0] : undefined;
}

function toHttpsUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/^http:\/\//i, 'https://');
}

interface GoogleBooksVolume {
  id: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    pageCount?: number;
    industryIdentifiers?: { type: string; identifier: string }[];
    imageLinks?: { smallThumbnail?: string; thumbnail?: string };
  };
}

function mapGoogleVolume(vol: GoogleBooksVolume): BookLookupResult | null {
  const info = vol.volumeInfo;
  if (!info?.title) return null;

  const fullTitle = info.subtitle ? `${info.title}: ${info.subtitle}` : info.title;
  const author =
    info.authors && info.authors.length > 0 ? info.authors.join(', ') : '';

  const isbn13 = info.industryIdentifiers?.find((i) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = info.industryIdentifiers?.find((i) => i.type === 'ISBN_10')?.identifier;

  return {
    id: `gb-${vol.id}`,
    title: fullTitle.trim(),
    author: author.trim(),
    publisher: info.publisher?.trim(),
    publishedYear: extractYear(info.publishedDate),
    pageCount: typeof info.pageCount === 'number' ? info.pageCount : undefined,
    isbn: isbn13 || isbn10,
    thumbnail: toHttpsUrl(info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail),
    source: 'Google Books',
  };
}

async function fetchGoogleBooks(query: string, maxResults = 6): Promise<BookLookupResult[]> {
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Google Books HTTP ${res.status}`);
  }
  const data = (await res.json()) as { items?: GoogleBooksVolume[] };
  if (!Array.isArray(data.items)) return [];

  return data.items
    .map((vol) => mapGoogleVolume(vol))
    .filter((item): item is BookLookupResult => item !== null);
}

interface OpenLibraryBookData {
  title?: string;
  subtitle?: string;
  authors?: { name?: string }[];
  publishers?: { name?: string }[];
  publish_date?: string;
  number_of_pages?: number;
  cover?: { small?: string; medium?: string };
}

async function fetchOpenLibraryByIsbn(isbn: string): Promise<BookLookupResult | null> {
  const key = `ISBN:${isbn}`;
  const url = `https://openlibrary.org/api/books?bibkeys=${encodeURIComponent(key)}&format=json&jscmd=data`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const data = (await res.json()) as Record<string, OpenLibraryBookData>;
  const entry = data[key];
  if (!entry?.title) return null;

  const fullTitle = entry.subtitle ? `${entry.title}: ${entry.subtitle}` : entry.title;
  const authors = (entry.authors || [])
    .map((a) => a.name)
    .filter((n): n is string => Boolean(n));

  return {
    id: `ol-${isbn}`,
    title: fullTitle.trim(),
    author: authors.join(', ').trim(),
    publisher: entry.publishers?.[0]?.name?.trim(),
    publishedYear: extractYear(entry.publish_date),
    pageCount: typeof entry.number_of_pages === 'number' ? entry.number_of_pages : undefined,
    isbn,
    thumbnail: toHttpsUrl(entry.cover?.medium || entry.cover?.small),
    source: 'Open Library',
  };
}

interface OpenLibrarySearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  publisher?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  isbn?: string[];
  cover_i?: number;
}

async function fetchOpenLibraryByQuery(query: string, limit = 5): Promise<BookLookupResult[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) return [];

  const data = (await res.json()) as { docs?: OpenLibrarySearchDoc[] };
  if (!Array.isArray(data.docs)) return [];

  return data.docs
    .filter((doc): doc is OpenLibrarySearchDoc & { title: string } => Boolean(doc.title))
    .map((doc, idx) => ({
      id: `ols-${doc.key || idx}`,
      title: doc.title.trim(),
      author: (doc.author_name || []).slice(0, 2).join(', ').trim(),
      publisher: doc.publisher?.[0]?.trim(),
      publishedYear: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
      pageCount: doc.number_of_pages_median,
      isbn: doc.isbn?.find((code) => code.length === 13) || doc.isbn?.[0],
      thumbnail: doc.cover_i
        ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
        : undefined,
      source: 'Open Library' as const,
    }));
}

/**
 * Looks up a single book by ISBN (10 or 13 digits).
 * Queries Google Books first, then falls back to Open Library.
 */
export async function lookupBookByIsbn(rawIsbn: string): Promise<BookLookupResult | null> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) return null;

  try {
    const gbResults = await fetchGoogleBooks(`isbn:${isbn}`, 3);
    const exactMatch = gbResults.find((result) => normalizeIsbn(result.isbn || '') === isbn);
    if (exactMatch) {
      return exactMatch;
    }
  } catch {
    // Fall through to Open Library
  }

  try {
    const olResult = await fetchOpenLibraryByIsbn(isbn);
    if (olResult) return olResult;
  } catch {
    // Fall through to plain query fallback
  }

  // Last resort: search ISBN as general keyword on Google Books (catches some Turkish editions)
  try {
    const fallbackResults = await fetchGoogleBooks(isbn, 3);
    const exactMatch = fallbackResults.find((result) => normalizeIsbn(result.isbn || '') === isbn);
    if (exactMatch) {
      return exactMatch;
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * Searches online book databases by ISBN or free-text (title / author).
 */
export async function searchBooksOnline(rawQuery: string): Promise<{
  isIsbnQuery: boolean;
  normalizedIsbn?: string;
  results: BookLookupResult[];
}> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { isIsbnQuery: false, results: [] };
  }

  if (isLikelyIsbn(trimmed)) {
    const isbn = normalizeIsbn(trimmed);
    const exact = await lookupBookByIsbn(isbn);
    return {
      isIsbnQuery: true,
      normalizedIsbn: isbn,
      results: exact ? [exact] : [],
    };
  }

  let results: BookLookupResult[] = [];
  try {
    results = await fetchGoogleBooks(trimmed, 6);
  } catch {
    results = [];
  }

  if (results.length === 0) {
    try {
      results = await fetchOpenLibraryByQuery(trimmed, 6);
    } catch {
      results = [];
    }
  }

  return {
    isIsbnQuery: false,
    results,
  };
}
