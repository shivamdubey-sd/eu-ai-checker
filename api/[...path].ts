// Proviso API on Vercel Functions.
// - If API_UPSTREAM is set (the Cloudflare Worker URL), requests are proxied there.
// - Otherwise the same assessment, copilot and regulation handlers run here with an in-memory
//   platform: BM25 retrieval over the bundled EUR-Lex corpus, per-instance cache and limits.
// Accounts and sync require the Cloudflare backend and report as unavailable here.
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAnalyze, handleExtract } from '../worker/src/assess';
import { handleCopilot } from '../worker/src/copilot';
import type { Env } from '../worker/src/env';
import { HttpError, checkOrigin } from '../worker/src/http';
import { Bm25, memoryPlatform, memoryRegulation } from '../worker/src/memory';
import type { Chunk } from '../worker/src/retrieval';

export const config = { maxDuration: 60 };

const env = {
  APP_ORIGIN: process.env.APP_ORIGIN ?? 'https://eu-ai-checker.vercel.app',
  MODEL_FAST: process.env.MODEL_FAST ?? 'claude-haiku-5-5',
  MODEL_SMART: process.env.MODEL_SMART ?? 'claude-sonnet-5-5',
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL,
  DAILY_LLM_CAP: process.env.DAILY_LLM_CAP ?? '400',
} as unknown as Env;

let kb: { index: Bm25; meta: Record<string, string> } | null | undefined;
function knowledgeBase() {
  if (kb !== undefined) return kb;
  try {
    const file = path.join(process.cwd(), 'kb', 'corpus.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { meta: Record<string, string>; chunks: Chunk[] };
    kb = { index: new Bm25(data.chunks), meta: data.meta };
  } catch {
    kb = null;
  }
  return kb;
}

/** Zero-touch switchover: the deploy workflow commits deploy/status.json. When it reports a healthy
 *  Worker with AI and a loaded knowledge base, this function proxies to it. API_UPSTREAM overrides. */
function upstream(): string | null {
  if (process.env.API_UPSTREAM) return process.env.API_UPSTREAM;
  if (process.env.API_UPSTREAM === '' || process.env.DISABLE_UPSTREAM) return null;
  try {
    const st = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'deploy', 'status.json'), 'utf8'));
    const healthy = st.workerUrl && st.health?.ok && st.health?.ai && (st.knowledgeBase?.counts?.article ?? 0) > 100;
    return healthy ? st.workerUrl : null;
  } catch {
    return null;
  }
}

const limits = new Map<string, number>();
function limit(ip: string, bucket: string, max: number) {
  const key = `${bucket}:${ip}:${new Date().toISOString().slice(0, 10)}`;
  const n = (limits.get(key) ?? 0) + 1;
  limits.set(key, n);
  if (limits.size > 20000) limits.clear();
  if (n > max) throw new HttpError(429, 'rate_limited', `Daily limit reached for this feature (${max} per day). It resets at midnight UTC.`);
}

async function readBody(req: IncomingMessage & { body?: unknown }, max = 120_000): Promise<unknown> {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  let s = '';
  for await (const chunk of req) {
    s += chunk;
    if (s.length > max) throw new HttpError(413, 'too_large', 'Request is too large.');
  }
  try {
    return JSON.parse(s || '{}');
  } catch {
    throw new HttpError(400, 'bad_json', 'Request body must be valid JSON.');
  }
}

async function verifyTurnstile(token: string, ip: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return;
  const form = new URLSearchParams({ secret, response: token, remoteip: ip });
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = (await r.json()) as { success: boolean };
  if (!out.success) throw new HttpError(403, 'verification_failed', 'Human verification failed. Refresh the page and try again.');
}

async function proxy(req: IncomingMessage & { body?: unknown }, res: ServerResponse, upstream: string) {
  const url = upstream.replace(/\/$/, '') + (req.url ?? '/');
  const headers: Record<string, string> = {};
  for (const h of ['content-type', 'cookie', 'origin', 'x-forwarded-for', 'x-real-ip', 'user-agent']) {
    const v = req.headers[h];
    if (typeof v === 'string') headers[h] = v;
  }
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string') headers['x-vercel-forwarded-for'] = xf;
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : JSON.stringify(await readBody(req, 300_000));
  const r = await fetch(url, { method: req.method, headers, body });
  res.statusCode = r.status;
  r.headers.forEach((v, k) => {
    if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(k)) res.setHeader(k, v);
  });
  const sc = (r.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.();
  if (sc?.length) res.setHeader('set-cookie', sc);
  res.end(Buffer.from(await r.arrayBuffer()));
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify(data));
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  try {
    const up = upstream();
    if (up) return await proxy(req, res, up);
    const url = new URL(req.url ?? '/', 'https://local');
    const p = url.pathname;
    const method = req.method ?? 'GET';
    const ip = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || 'unknown';
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null;
    checkOrigin(new Request('https://local', { method, headers: origin ? { origin } : {} }), env);
    const k = knowledgeBase();
    const platform = memoryPlatform(k?.index ?? new Bm25([]), Number(env.DAILY_LLM_CAP));

    if (method === 'GET' && p === '/api/health') return send(res, 200, { ok: true, service: 'proviso-api', platform: 'vercel', ai: Boolean(env.ANTHROPIC_API_KEY), turnstile: Boolean(process.env.TURNSTILE_SECRET_KEY), semanticSearch: false, knowledgeBase: k ? k.index.chunks.length : 0, time: new Date().toISOString() });
    if (method === 'POST' && p === '/api/verify-human') {
      const b = (await readBody(req, 4000)) as { token?: string };
      await verifyTurnstile(String(b.token ?? ''), ip);
      return send(res, 200, { ok: true });
    }
    if (method === 'POST' && p === '/api/assess/extract') {
      limit(ip, 'assess', 25);
      return send(res, 200, await handleExtract(env, platform, (await readBody(req, 80_000)) as never));
    }
    if (method === 'POST' && p === '/api/assess/analyze') {
      limit(ip, 'assess', 25);
      return send(res, 200, await handleAnalyze(env, platform, (await readBody(req, 120_000)) as never));
    }
    if (method === 'POST' && p === '/api/copilot') {
      limit(ip, 'copilot', 40);
      return send(res, 200, await handleCopilot(env, platform, (await readBody(req, 20_000)) as never));
    }
    if (p.startsWith('/api/regulation/')) {
      if (!k) throw new HttpError(503, 'kb_unavailable', 'The regulation knowledge base is not loaded on this deployment.');
      const reg = memoryRegulation(k.index, k.meta);
      if (p === '/api/regulation/status') return send(res, 200, reg.status());
      if (p === '/api/regulation/toc') return send(res, 200, reg.toc());
      if (p === '/api/regulation/search') return send(res, 200, reg.search(url.searchParams.get('q') ?? ''));
      const m = p.match(/^\/api\/regulation\/provision\/([A-Za-z0-9_]+)$/);
      if (m) return send(res, 200, reg.provision(m[1]));
    }
    if (p === '/api/auth/me') return send(res, 200, { user: null, accountsAvailable: false });
    if (p.startsWith('/api/auth/') || p.startsWith('/api/workspace') || p.startsWith('/api/account')) {
      throw new HttpError(503, 'accounts_unavailable', 'Accounts and cross-device sync are not enabled on this deployment yet. Your workspace is saved in this browser; use Export to move it.');
    }
    throw new HttpError(404, 'not_found', 'No such endpoint.');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: { code: e.code, message: e.message } });
    console.error('api error', e instanceof Error ? e.message : e);
    return send(res, 500, { error: { code: 'internal', message: 'Something failed on our side. Try again in a moment.' } });
  }
}
