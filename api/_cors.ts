import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';

export interface VercelLikeRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export interface VercelLikeResponse extends ServerResponse {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
  send?: (body: unknown) => void;
}

const STATIC_ALLOWED_ORIGINS = new Set<string>([
  'https://profmoustafaiesa-ui.github.io',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
]);

function isOriginAllowed(origin: string): boolean {
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;

  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return true;

  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:') {
      if (parsed.hostname.endsWith('.vercel.app')) return true;
      if (parsed.hostname.endsWith('.run.app')) return true;
      if (parsed.hostname.endsWith('.github.io')) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function applyCorsAndAuth(req: VercelLikeRequest, res: VercelLikeResponse): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-cinderella-token');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return false;
  }

  // Optional anti-abuse session gate when APP_SESSION_TOKEN is configured on Vercel
  const expectedToken = (process.env.APP_SESSION_TOKEN || '').trim();
  if (expectedToken && req.method === 'POST') {
    const rawHeader = req.headers['x-cinderella-token'];
    const provided = Array.isArray(rawHeader) ? rawHeader[0] || '' : rawHeader || '';
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expectedToken, 'utf8');
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!valid) {
      sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'Invalid session token.' });
      return false;
    }
  }

  return true;
}

export function sendJson(res: VercelLikeResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req: VercelLikeRequest, maxBytes = 1024 * 1024): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('Request body too large');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
