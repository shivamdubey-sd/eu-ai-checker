import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { Env } from './env';
import { HttpError, cookie, getCookie, randomId, sha256Hex } from './http';

// Passkey (WebAuthn) authentication. No passwords and no email addresses are stored.
// Sessions are random tokens in an HttpOnly cookie; only their SHA-256 hash is stored.

const SESSION_COOKIE = 'pv_s';
const SESSION_TTL = 60 * 60 * 24 * 30;

const b64u = {
  enc: (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s: string) => {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return Uint8Array.from(b, (c) => c.charCodeAt(0));
  },
};

const nowIso = () => new Date().toISOString();
const nowSec = () => Math.floor(Date.now() / 1000);

export interface SessionUser {
  id: string;
  displayName: string;
}

export async function currentUser(env: Env, req: Request): Promise<SessionUser | null> {
  const token = getCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
  )
    .bind(await sha256Hex(token), nowSec())
    .first<{ id: string; display_name: string }>();
  return row ? { id: row.id, displayName: row.display_name } : null;
}

export async function requireUser(env: Env, req: Request): Promise<SessionUser> {
  const u = await currentUser(env, req);
  if (!u) throw new HttpError(401, 'signed_out', 'Sign in to save and sync your workspace.');
  return u;
}

async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomId(32);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)`).bind(await sha256Hex(token), userId, nowSec() + SESSION_TTL),
    env.DB.prepare(`UPDATE users SET last_seen_at = ?1 WHERE id = ?2`).bind(nowIso(), userId),
  ]);
  return cookie(SESSION_COOKIE, token, SESSION_TTL);
}

export async function registerOptions(env: Env, body: { displayName?: string }) {
  const displayName = String(body.displayName ?? '').trim().slice(0, 60);
  if (displayName.length < 2) throw new HttpError(400, 'name_required', 'Enter a workspace name of at least 2 characters.');
  const userId = randomId(16);
  const options = await generateRegistrationOptions({
    rpName: 'Proviso – AI Compliance Checker',
    rpID: env.RP_ID,
    userID: new TextEncoder().encode(userId),
    userName: displayName,
    userDisplayName: displayName,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  const cid = randomId(12);
  await env.DB.prepare(`INSERT INTO challenges(id, challenge, user_id, display_name, kind, expires_at) VALUES (?1, ?2, ?3, ?4, 'register', ?5)`)
    .bind(cid, options.challenge, userId, displayName, nowSec() + 300)
    .run();
  return { challengeId: cid, options };
}

export async function registerVerify(env: Env, body: { challengeId?: string; response?: RegistrationResponseJSON }) {
  const ch = await env.DB.prepare(`SELECT * FROM challenges WHERE id = ?1 AND kind = 'register' AND expires_at > ?2`)
    .bind(String(body.challengeId ?? ''), nowSec())
    .first<{ challenge: string; user_id: string; display_name: string }>();
  if (!ch || !body.response) throw new HttpError(400, 'challenge_expired', 'The passkey request expired. Try again.');
  await env.DB.prepare(`DELETE FROM challenges WHERE id = ?1`).bind(body.challengeId).run();
  const v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: ch.challenge, expectedOrigin: env.APP_ORIGIN, expectedRPID: env.RP_ID });
  if (!v.verified) throw new HttpError(400, 'passkey_failed', 'The passkey could not be verified.');
  const c = v.registrationInfo.credential;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO users(id, display_name, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)`).bind(ch.user_id, ch.display_name, nowIso()),
    env.DB.prepare(`INSERT INTO credentials(id, user_id, public_key, counter, transports, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`).bind(c.id, ch.user_id, b64u.enc(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), nowIso()),
  ]);
  return { user: { id: ch.user_id, displayName: ch.display_name }, setCookie: await createSession(env, ch.user_id) };
}

export async function loginOptions(env: Env) {
  const options = await generateAuthenticationOptions({ rpID: env.RP_ID, userVerification: 'preferred' });
  const cid = randomId(12);
  await env.DB.prepare(`INSERT INTO challenges(id, challenge, kind, expires_at) VALUES (?1, ?2, 'login', ?3)`).bind(cid, options.challenge, nowSec() + 300).run();
  return { challengeId: cid, options };
}

export async function loginVerify(env: Env, body: { challengeId?: string; response?: AuthenticationResponseJSON }) {
  const ch = await env.DB.prepare(`SELECT * FROM challenges WHERE id = ?1 AND kind = 'login' AND expires_at > ?2`)
    .bind(String(body.challengeId ?? ''), nowSec())
    .first<{ challenge: string }>();
  if (!ch || !body.response) throw new HttpError(400, 'challenge_expired', 'The sign-in request expired. Try again.');
  await env.DB.prepare(`DELETE FROM challenges WHERE id = ?1`).bind(body.challengeId).run();
  const cred = await env.DB.prepare(`SELECT c.*, u.display_name FROM credentials c JOIN users u ON u.id = c.user_id WHERE c.id = ?1`)
    .bind(body.response.id)
    .first<{ id: string; user_id: string; public_key: string; counter: number; transports: string; display_name: string }>();
  if (!cred) throw new HttpError(400, 'unknown_passkey', 'This passkey is not registered with Proviso. It may have been deleted.');
  const v = await verifyAuthenticationResponse({
    response: body.response,
    expectedChallenge: ch.challenge,
    expectedOrigin: env.APP_ORIGIN,
    expectedRPID: env.RP_ID,
    credential: { id: cred.id, publicKey: b64u.dec(cred.public_key), counter: cred.counter, transports: JSON.parse(cred.transports || '[]') },
  });
  if (!v.verified) throw new HttpError(401, 'passkey_failed', 'The passkey could not be verified.');
  await env.DB.prepare(`UPDATE credentials SET counter = ?1 WHERE id = ?2`).bind(v.authenticationInfo.newCounter, cred.id).run();
  return { user: { id: cred.user_id, displayName: cred.display_name }, setCookie: await createSession(env, cred.user_id) };
}

export async function logout(env: Env, req: Request) {
  const token = getCookie(req, SESSION_COOKIE);
  if (token) await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(await sha256Hex(token)).run();
  return cookie(SESSION_COOKIE, '', 0);
}

/** Deletes the account and every row owned by it. Irreversible. */
export async function deleteAccount(env: Env, userId: string) {
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM audit_events WHERE user_id = ?1`).bind(userId),
    env.DB.prepare(`DELETE FROM systems WHERE user_id = ?1`).bind(userId),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(userId),
    env.DB.prepare(`DELETE FROM credentials WHERE user_id = ?1`).bind(userId),
    env.DB.prepare(`DELETE FROM users WHERE id = ?1`).bind(userId),
  ]);
  return cookie(SESSION_COOKIE, '', 0);
}
