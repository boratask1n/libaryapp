import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import { isAuthorizedAdmin } from './_lib/adminAuth.js';

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface ApiResponse extends ServerResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
}

interface BookLookupPayload {
  isbn?: unknown;
}

interface GeminiBookResult {
  found?: unknown;
  title?: unknown;
  author?: unknown;
  isbn?: unknown;
  publisher?: unknown;
  publishedYear?: unknown;
  pageCount?: unknown;
  thumbnail?: unknown;
}

function respond(res: ApiResponse, statusCode: number, body: unknown) {
  res.status(statusCode).json(body);
}

function normalizeIsbn(value: string): string {
  return value.replace(/[^0-9Xx]/g, '').toUpperCase();
}

function parsePayload(body: unknown): BookLookupPayload | null {
  if (typeof body === 'string') {
    try {
      const parsed: unknown = JSON.parse(body);
      return typeof parsed === 'object' && parsed !== null ? (parsed as BookLookupPayload) : null;
    } catch {
      return null;
    }
  }

  return typeof body === 'object' && body !== null ? (body as BookLookupPayload) : null;
}

function parseGeminiResult(text: string): GeminiBookResult | null {
  const json = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === 'object' && parsed !== null ? (parsed as GeminiBookResult) : null;
  } catch {
    return null;
  }
}

function cleanString(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, maxLength)
    : undefined;
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    respond(response, 405, { error: 'Method not allowed.' });
    return;
  }

  if (!(await isAuthorizedAdmin(request))) {
    respond(response, 401, { error: 'Admin authentication is required.' });
    return;
  }

  const payload = parsePayload(request.body);
  const isbn = typeof payload?.isbn === 'string' ? normalizeIsbn(payload.isbn) : '';
  if (!/^(?:\d{9}[\dX]|\d{13})$/.test(isbn)) {
    respond(response, 400, { error: 'A valid ISBN-10 or ISBN-13 is required.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    respond(response, 503, { error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Search the web for a book with this exact ISBN: ${isbn}.

Use reliable book catalog, publisher, or bookseller sources. Return a result only when the ISBN matches exactly or a reliable source clearly identifies the same edition. Never invent missing bibliographic details. If no reliable match is found, return {"found":false}.

Return only JSON with this shape:
{"found":true,"title":"...","author":"...","isbn":"978...","publisher":"...","publishedYear":"YYYY","pageCount":123,"thumbnail":"https://..."}

Use null for unknown optional fields. The returned ISBN must be the exact requested ISBN; if you cannot verify it from a reliable source, return {"found":false}. The title and author must be supported by sources.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const book = result.text ? parseGeminiResult(result.text) : null;
    const title = cleanString(book?.title, 200);
    const author = cleanString(book?.author, 150);
    const matchedIsbn =
      typeof book?.isbn === 'string' ? normalizeIsbn(book.isbn) : '';
    if (book?.found !== true || !title || !author || matchedIsbn !== isbn) {
      respond(response, 200, { book: null });
      return;
    }

    const thumbnail = cleanString(book.thumbnail, 2048);
    respond(response, 200, {
      book: {
        title,
        author,
        publisher: cleanString(book.publisher, 150) || null,
        publishedYear: cleanString(book.publishedYear, 4) || null,
        pageCount:
          typeof book.pageCount === 'number' && Number.isInteger(book.pageCount)
            ? Math.min(Math.max(book.pageCount, 1), 10000)
            : null,
        isbn: matchedIsbn,
        thumbnail:
          thumbnail && /^https:\/\/\S+$/i.test(thumbnail) ? thumbnail : null,
        source: 'Gemini + Google Search',
      },
    });
  } catch (error) {
    console.error('Gemini book lookup failed:', error);
    respond(response, 502, { error: 'Gemini could not complete the book lookup.' });
  }
}
