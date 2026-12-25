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

interface CoverLookupPayload {
  imageBase64?: unknown;
}

interface GeminiBookResult {
  found?: unknown;
  title?: unknown;
  author?: unknown;
  publisher?: unknown;
  publishedYear?: unknown;
  pageCount?: unknown;
  isbn?: unknown;
  thumbnail?: unknown;
}

function respond(res: ApiResponse, statusCode: number, body: unknown) {
  res.status(statusCode).json(body);
}

function parsePayload(body: unknown): CoverLookupPayload | null {
  if (typeof body === 'string') {
    try {
      const parsed: unknown = JSON.parse(body);
      return typeof parsed === 'object' && parsed !== null ? (parsed as CoverLookupPayload) : null;
    } catch {
      return null;
    }
  }
  return typeof body === 'object' && body !== null ? (body as CoverLookupPayload) : null;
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
  const imageBase64 =
    typeof payload?.imageBase64 === 'string' ? payload.imageBase64 : '';
  if (
    imageBase64.length > 800_000 ||
    imageBase64.length < 100 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)
  ) {
    respond(response, 400, { error: 'A valid, compressed JPEG cover image is required.' });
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
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Identify the single book shown on this front-cover photo. Read the title and author printed on the cover, accounting for the visible language and edition. Only provide bibliographic details that are legible on the cover or that you can identify with high confidence from the exact title and author. Never infer a different book from visual style alone and never invent a missing author. If the title is not legible, return {"found":false}.

Return only JSON in this shape:
{"found":true,"title":"...","author":"...","publisher":"...","publishedYear":"YYYY","pageCount":123,"isbn":"...","thumbnail":"https://..."}

Use null for any optional field that is not visible or confidently known. The title and author must match the photographed cover.`,
            },
            { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } },
          ],
        },
      ],
    });

    const book = result.text ? parseGeminiResult(result.text) : null;
    const title = cleanString(book?.title, 200);
    const author = cleanString(book?.author, 150);
    if (book?.found !== true || !title || !author) {
      respond(response, 200, { book: null });
      return;
    }

    const thumbnail = cleanString(book.thumbnail, 2048);
    const isbn = cleanString(book.isbn, 20)?.replace(/[^0-9Xx-]/g, '');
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
        isbn: isbn || null,
        thumbnail:
          thumbnail && /^https:\/\/\S+$/i.test(thumbnail) ? thumbnail : null,
        source: 'Gemini + Google Search',
      },
    });
  } catch (error) {
    console.error('Gemini cover lookup failed:', error);
    respond(response, 502, { error: 'Gemini could not identify the book cover.' });
  }
}
