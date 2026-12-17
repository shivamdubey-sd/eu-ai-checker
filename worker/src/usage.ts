import type { Env } from './env';
import { HttpError, clientIp, cookie, getCookie, randomId, sha256Hex } from './http';

// Visitor usage policy for the public portfolio deployment (rolling 24 hours):
//   1 live AI assessment, 3 copilot questions, 1 live what-if simulation on the visitor's own system.
// Samples, the regulation explorer and reports make no AI calls and are not limited.
// A visitor is identified by BOTH a hashed IP address and a signed visitor cookie; a request is
// refused if either identity has used its allowance, so clearing cookies or switching networks
// alone does not reset it. An administrator passphrase bypasses visitor limits (not the global cap).

export type UsageKind = 'assessment' | 'copilot' | 'simulation';
export const LIMITS: Record<UsageKind, number> = { assessment: 1, copilot: 3, simulation: 1 };
const WINDOW_MS = 24 * 60 * 60 * 1000;
const VISITOR_COOKIE = 'pv_v';
const ADMIN_COOKIE = 'pv_admin';

export interface UsageStore {
  /** Timestamps (ms) of events of this kind for any of the keys within the window. */
  events(keys: string[], kind: UsageKind, sinceMs: number): Promise<number[]>;
  record(keys: string[], kind: UsageKind, ts: number): Promise<void>;
  /** Count of admin passphrase attempts for this key today (brute-force protection). */
  bumpAdminAttempt(key: string): Promise<number>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
}

export function d1UsageStore(env: Env): UsageStore {
  return {
    async events(keys, kind, since) {
      if (!keys.length) return [];
      const ph = keys.map((_, i) => `?${i + 3}`).join(',');
      const rows = await env.DB.prepare(`SELECT ts FROM usage_events WHERE kind = ?1 AND ts > ?2 AND key IN (${ph})`)
        .bind(kind, since, ...keys)
        .all<{ ts: number }>();
      return (rows.results ?? []).map((r) => r.ts);
    },
    async record(keys, kind, ts) {
      await env.DB.batch(keys.map((k) => env.DB.prepare(`INSERT INTO usage_events(key, kind, ts) VALUES (?1, ?2, ?3)`).bind(k, kind, ts)));
    },
    async bumpAdminAttempt(key) {
      const day = new Date().toISOString().slice(0, 10);
      const row = await env.DB.prepare(`INSERT INTO rate_limits(key, day, count) VALUES (?1, ?2, 1) ON CONFLICT(key, day) DO UPDATE SET count = count + 1 RETURNING count`)
        .bind(`admin:${key}`, day)
        .first<{ count: number }>();
      return row?.count ?? 1;
    },
    async getSetting(key) {
      const row = await env.DB.prepare(`SELECT value FROM app_settings WHERE key = ?1`).bind(key).first<{ value: string }>();
      return row?.value ?? null;
    },
    async setSetting(key, value) {
      await env.DB.prepare(`INSERT INTO app_settings(key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3`).bind(key, value, Date.now()).run();
    },
  };
}

/** In-memory store for the Vercel runtime (per instance). Combined there with a signed cookie ledger. */
export function memoryUsageStore(): UsageStore {
  const ev: { key: string; kind: UsageKind; ts: number }[] = [];
  const admin = new Map<string, number>();
  const settings = new Map<string, string>();
  return {
    async events(keys, kind, since) {
      return ev.filter((e) => e.kind === kind && e.ts > since && keys.includes(e.key)).map((e) => e.ts);
    },
    async record(keys, kind, ts) {
      for (const key of keys) ev.push({ key, kind, ts });
      if (ev.length > 50_000) ev.splice(0, ev.length - 50_000);
    },
    async bumpAdminAttempt(key) {
      const k = `${key}:${new Date().toISOString().slice(0, 10)}`;
      const n = (admin.get(k) ?? 0) + 1;
      admin.set(k, n);
      return n;
    },
    async getSetting(key) {
      return settings.get(key) ?? null;
    },
    async setSetting(key, value) {
      settings.set(key, value);
    },
  };
}

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export interface UsageContext {
  env: Pick<Env, 'SESSION_SECRET' | 'ADMIN_PASSPHRASE'>;
  store: UsageStore;
  /** Cookie ledger: on runtimes without shared storage, prior usage carried in a signed cookie. */
  cookieLedger: boolean;
}

export interface Visitor {
  keys: string[];
  admin: boolean;
  setCookies: string[];
  ledger: Record<UsageKind, number[]>;
}

const secretOf = (ctx: UsageContext) => ctx.env.SESSION_SECRET ?? 'dev-secret';

export async function identify(ctx: UsageContext, req: Request): Promise<Visitor> {
  const secret = secretOf(ctx);
  const setCookies: string[] = [];
  let vid = '';
  const raw = getCookie(req, VISITOR_COOKIE);
  if (raw) {
    const [id, sig] = raw.split('.');
    if (id && sig && safeEqual(sig, (await hmac(secret, `v.${id}`)).slice(0, 32))) vid = id;
  }
  if (!vid) {
    vid = randomId(12);
    setCookies.push(cookie(VISITOR_COOKIE, `${vid}.${(await hmac(secret, `v.${vid}`)).slice(0, 32)}`, 60 * 60 * 24 * 365));
  }
  const ipKey = `ip:${(await sha256Hex(clientIp(req) + secret)).slice(0, 24)}`;
  const ledger: Record<UsageKind, number[]> = { assessment: [], copilot: [], simulation: [] };
  if (ctx.cookieLedger) {
    const l = getCookie(req, 'pv_u');
    if (l) {
      const [payload, sig] = l.split('~');
      if (payload && sig && safeEqual(sig, (await hmac(secret, `u.${vid}.${payload}`)).slice(0, 32))) {
        try {
          const p = JSON.parse(atob(payload)) as Partial<Record<UsageKind, number[]>>;
          for (const k of Object.keys(ledger) as UsageKind[]) ledger[k] = (p[k] ?? []).filter((t) => typeof t === 'number');
        } catch {
          /* ignore malformed ledger */
        }
      }
    }
  }
  return { keys: [ipKey, `v:${vid}`], admin: await isAdmin(ctx, req), setCookies, ledger };
}

export async function isAdmin(ctx: UsageContext, req: Request) {
  if (!ctx.env.ADMIN_PASSPHRASE) return false;
  const c = getCookie(req, ADMIN_COOKIE);
  if (!c) return false;
  const [exp, sig] = c.split('.');
  if (!exp || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig ?? '', await hmac(`${secretOf(ctx)}:${ctx.env.ADMIN_PASSPHRASE}`, `admin.${exp}`));
}

// ---- Public live AI: off by default; the owner can open it for a limited time ----

export interface PublicAi {
  enabled: boolean;
  until: string | null;
}

export async function publicAi(ctx: UsageContext): Promise<PublicAi> {
  const raw = await ctx.store.getSetting('public_ai');
  if (!raw) return { enabled: false, until: null };
  try {
    const v = JSON.parse(raw) as PublicAi;
    const live = v.enabled && (!v.until || new Date(v.until).getTime() > Date.now());
    return { enabled: live, until: live ? v.until : null };
  } catch {
    return { enabled: false, until: null };
  }
}

/** Owner action: open live AI to visitors for `hours` (1 to 168), or close it. */
export async function setPublicAi(ctx: UsageContext, enabled: boolean, hours: number): Promise<PublicAi> {
  const h = Math.min(168, Math.max(1, Math.round(Number(hours) || 24)));
  const value: PublicAi = enabled ? { enabled: true, until: new Date(Date.now() + h * 3600_000).toISOString() } : { enabled: false, until: null };
  await ctx.store.setSetting('public_ai', JSON.stringify(value));
  return value;
}

export async function usageSummary(ctx: UsageContext, v: Visitor) {
  const since = Date.now() - WINDOW_MS;
  const out: Record<string, { limit: number; used: number; remaining: number; resetsAt: string | null }> = {};
  for (const kind of Object.keys(LIMITS) as UsageKind[]) {
    const ts = [...(await ctx.store.events(v.keys, kind, since)), ...v.ledger[kind].filter((t) => t > since)];
    // Each event is recorded once per identity key; count distinct timestamps.
    const uniq = [...new Set(ts)].sort();
    const used = uniq.length;
    out[kind] = { limit: LIMITS[kind], used, remaining: v.admin ? LIMITS[kind] : Math.max(0, LIMITS[kind] - used), resetsAt: uniq.length ? new Date(uniq[0] + WINDOW_MS).toISOString() : null };
  }
  return { window: '24 hours', admin: v.admin, publicAi: await publicAi(ctx), usage: out };
}

/** Throw 429 if the visitor has no allowance left for `kind`. Call before doing the work. */
export async function checkAllowance(ctx: UsageContext, v: Visitor, kind: UsageKind): Promise<void> {
  if (v.admin) return;
  if (!(await publicAi(ctx)).enabled)
    throw new HttpError(403, 'ai_owner_only', 'Live AI is switched off on this public demo so it costs nothing to run. The sample systems, pre-generated AI demonstrations, rule engine, simulator and regulation explorer are all available.');
  const u = (await usageSummary(ctx, v)).usage[kind];
  if (u.remaining <= 0) {
    const what = kind === 'assessment' ? 'live AI assessment' : kind === 'copilot' ? 'Copilot questions' : 'live what-if explanation';
    const when = u.resetsAt ? new Date(u.resetsAt).toUTCString().replace(' GMT', ' UTC') : 'in 24 hours';
    throw new HttpError(429, 'visitor_limit', `You have used today’s ${what} allowance (${LIMITS[kind]} per 24 hours). It renews ${when}. Sample systems, the simulator, the regulation explorer and reports stay unlimited.`);
  }
}

/** Record one unit of `kind` after the work succeeded (failed AI calls do not use up an allowance).
 *  Returns the cookies to set. */
export async function commitUsage(ctx: UsageContext, v: Visitor, kind: UsageKind): Promise<string[]> {
  const setCookies = [...v.setCookies];
  if (v.admin) return setCookies;
  const now = Date.now();
  await ctx.store.record(v.keys, kind, now);
  if (ctx.cookieLedger) {
    const since = now - WINDOW_MS;
    const next = { ...v.ledger, [kind]: [...v.ledger[kind].filter((t) => t > since), now] };
    const payload = btoa(JSON.stringify(next));
    const vid = v.keys[1].slice(2);
    setCookies.push(cookie('pv_u', `${payload}~${(await hmac(secretOf(ctx), `u.${vid}.${payload}`)).slice(0, 32)}`, 60 * 60 * 24 * 2));
  }
  return setCookies;
}

/** Exchange the administrator passphrase for a 30-day signed cookie. Max 5 attempts per IP per day. */
export async function adminLogin(ctx: UsageContext, req: Request, passphrase: string): Promise<string> {
  if (!ctx.env.ADMIN_PASSPHRASE) throw new HttpError(404, 'not_found', 'No such endpoint.');
  const ipKey = (await sha256Hex(clientIp(req))).slice(0, 24);
  if ((await ctx.store.bumpAdminAttempt(ipKey)) > 5) throw new HttpError(429, 'rate_limited', 'Too many attempts. Try again tomorrow.');
  const ok = safeEqual(await sha256Hex(passphrase), await sha256Hex(ctx.env.ADMIN_PASSPHRASE));
  if (!ok) throw new HttpError(401, 'bad_passphrase', 'That passphrase is not correct.');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  return cookie(ADMIN_COOKIE, `${exp}.${await hmac(`${secretOf(ctx)}:${ctx.env.ADMIN_PASSPHRASE}`, `admin.${exp}`)}`, 60 * 60 * 24 * 30);
}

export const ADMIN_LOGOUT_COOKIE = cookie(ADMIN_COOKIE, '', 0);
export { randomId };

// ---- Assessment tickets: one live assessment = one extraction + one analysis of that draft ----

const TICKET_TTL = 2 * 60 * 60; // seconds

export async function issueTicket(ctx: UsageContext, v: Visitor): Promise<string> {
  const id = randomId(9);
  const exp = Math.floor(Date.now() / 1000) + TICKET_TTL;
  return `${id}.${exp}.${(await hmac(secretOf(ctx), `t.${id}.${exp}.${v.keys[1]}`)).slice(0, 32)}`;
}

/** True if the ticket is valid for this visitor and unused; marks it used. */
export async function redeemTicket(ctx: UsageContext, v: Visitor, ticket: string | undefined | null): Promise<boolean> {
  if (!ticket) return false;
  const [id, exp, sig] = ticket.split('.');
  if (!id || !exp || !sig || Number(exp) < Date.now() / 1000) return false;
  if (!safeEqual(sig, (await hmac(secretOf(ctx), `t.${id}.${exp}.${v.keys[1]}`)).slice(0, 32))) return false;
  const used = await ctx.store.events([`t:${id}`], 'assessment', Date.now() - TICKET_TTL * 1000);
  if (used.length) return false;
  await ctx.store.record([`t:${id}`], 'assessment', Date.now());
  return true;
}
