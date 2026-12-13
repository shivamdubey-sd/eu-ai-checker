import type { Env } from './env';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const SECURITY_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...SECURITY_HEADERS, ...extra } });
}

export function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message } }, e.status);
  console.error('unhandled', e instanceof Error ? e.stack : e);
  return json({ error: { code: 'internal', message: 'Something failed on our side. Try again in a moment.' } }, 500);
}

export async function readJson<T = unknown>(req: Request, maxBytes = 64_000): Promise<T> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) throw new HttpError(413, 'too_large', 'Request is too large.');
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, 'too_large', 'Request is too large.');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'bad_json', 'Request body must be valid JSON.');
  }
}

/** Requests must come from the app origin (directly or via the Vercel proxy). */
export function checkOrigin(req: Request, env: Env) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  if (!origin) return; // non-browser clients; still subject to rate limits and auth
  const allowed = [env.APP_ORIGIN, 'http://localhost:5173', 'http://127.0.0.1:5173'];
  // Vercel preview deployments of this project (eu-ai-checker-<hash>-<team>.vercel.app)
  const preview = /^https:\/\/eu-ai-checker-[a-z0-9-]+\.vercel\.app$/.test(origin);
  if (!allowed.includes(origin) && !preview) throw new HttpError(403, 'bad_origin', 'Requests from this origin are not allowed.');
}

export function getCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get('cookie') ?? '';
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return undefined;
}

export function cookie(name: string, value: string, maxAgeSec: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function clientIp(req: Request): string {
  // Behind the Vercel rewrite proxy, cf-connecting-ip is Vercel's egress address, so prefer
  // the forwarded client address. Spoofing it only moves a caller between buckets; the
  // global daily cap and the human-verification cookie still apply.
  const fwd = req.headers.get('x-vercel-forwarded-for') ?? req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('cf-connecting-ip') ?? 'unknown';
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomId(bytes = 16): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
