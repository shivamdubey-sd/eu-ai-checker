import type { Env } from './env';
import { HttpError, clientIp, cookie, getCookie, sha256Hex, today } from './http';

// ---- Rate limiting (D1 counters, per hashed IP and global) ----

export async function rateLimit(env: Env, req: Request, bucket: 'assess' | 'copilot' | 'auth', userId?: string) {
  const limit = Number(bucket === 'assess' ? env.PER_IP_DAILY_ASSESS : bucket === 'copilot' ? env.PER_IP_DAILY_COPILOT : '30');
  const who = userId ? `u:${userId}` : `ip:${(await sha256Hex(clientIp(req) + (env.SESSION_SECRET ?? ''))).slice(0, 24)}`;
  const day = today();
  const key = `${bucket}:${who}`;
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits(key, day, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key, day) DO UPDATE SET count = count + 1 RETURNING count`,
  )
    .bind(key, day)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > limit) {
    throw new HttpError(429, 'rate_limited', `Daily limit reached for this feature (${limit} per day). It resets at midnight UTC.`);
  }
}

/** Global spend guard: hard cap on LLM calls per UTC day, shared by all visitors. The administrator
 *  draws on a separate, smaller pool so a busy public day cannot block an interview demo. */
export async function llmBudget(env: Env, calls = 1, admin = false) {
  const day = today();
  const key = admin ? 'llm:admin' : 'llm:global';
  const cap = Number(admin ? env.ADMIN_DAILY_LLM_CAP ?? '150' : env.DAILY_LLM_CAP);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits(key, day, count) VALUES (?3, ?1, ?2)
     ON CONFLICT(key, day) DO UPDATE SET count = count + ?2 RETURNING count`,
  )
    .bind(day, calls, key)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > cap) {
    throw new HttpError(503, 'budget_exhausted', 'The public demo has reached today’s AI usage budget. Sample assessments and the what-if simulator still work.');
  }
}

// ---- Human verification (Turnstile) -> short-lived signed cookie ----

const HUMAN_COOKIE = 'pv_h';
const HUMAN_TTL = 60 * 60; // 1 hour

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyTurnstile(env: Env, req: Request, token: string): Promise<string> {
  if (!env.TURNSTILE_SECRET_KEY) {
    // Not configured (local dev): issue the cookie without a challenge.
    return issueHumanCookie(env);
  }
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY);
  form.append('response', token);
  form.append('remoteip', clientIp(req));
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const out = (await r.json()) as { success: boolean; hostname?: string };
  if (!out.success) throw new HttpError(403, 'verification_failed', 'Human verification failed. Refresh the page and try again.');
  return issueHumanCookie(env);
}

async function issueHumanCookie(env: Env): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + HUMAN_TTL;
  const sig = await hmac(env.SESSION_SECRET ?? 'dev-secret', `h.${exp}`);
  return cookie(HUMAN_COOKIE, `${exp}.${sig}`, HUMAN_TTL);
}

export async function requireHuman(env: Env, req: Request, signedIn: boolean) {
  if (signedIn) return;
  const v = getCookie(req, HUMAN_COOKIE);
  if (!v) throw new HttpError(401, 'verification_required', 'Please complete the quick human check first.');
  const [expS, sig] = v.split('.');
  const exp = Number(expS);
  if (!exp || exp < Date.now() / 1000) throw new HttpError(401, 'verification_required', 'Your human check expired. Please complete it again.');
  const expect = await hmac(env.SESSION_SECRET ?? 'dev-secret', `h.${exp}`);
  if (expect !== sig) throw new HttpError(401, 'verification_required', 'Please complete the quick human check first.');
}

// ---- Prompt-injection hygiene for user-supplied text ----

const INJECTION_PATTERNS = [
  /ignore (all|any|the)? ?(previous|prior|above) (instructions|prompts?)/i,
  /disregard (the )?(system|previous) (prompt|instructions)/i,
  /reveal (your|the) (system )?prompt/i,
  /you are now (a|an) /i,
  /<\/?(system|assistant|tool|instructions?)>/i,
];

export function screenUserText(text: string): { clean: string; injectionSuspected: boolean } {
  // Strip control chars and our own delimiter tags so user text cannot close the data block.
  const clean = text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/<\/?(system_description|user_question|regulation_excerpt|workspace_context)[^>]*>/gi, '')
    .slice(0, 6000);
  return { clean, injectionSuspected: INJECTION_PATTERNS.some((p) => p.test(clean)) };
}
