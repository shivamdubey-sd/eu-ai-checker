import type { Env } from './env';
import { HttpError } from './http';

// All queries are scoped by user_id taken from the server-side session, never from the request body.

const MAX_SYSTEM_BYTES = 250_000;
const MAX_SYSTEMS = 200;
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

export async function listWorkspace(env: Env, userId: string) {
  const [systems, events] = await Promise.all([
    env.DB.prepare(`SELECT id, data, updated_at FROM systems WHERE user_id = ?1 ORDER BY updated_at DESC`).bind(userId).all<{ id: string; data: string; updated_at: string }>(),
    env.DB.prepare(`SELECT id, system_id, ts, type, payload, hash, prev_hash FROM audit_events WHERE user_id = ?1 ORDER BY ts DESC LIMIT 500`).bind(userId).all<Record<string, string>>(),
  ]);
  return {
    systems: (systems.results ?? []).map((r) => ({ ...JSON.parse(r.data), id: r.id, updatedAt: r.updated_at })),
    events: (events.results ?? []).map((e) => ({ id: e.id, systemId: e.system_id, ts: e.ts, type: e.type, payload: JSON.parse(e.payload), hash: e.hash, prevHash: e.prev_hash })),
  };
}

export async function putSystem(env: Env, userId: string, id: string, body: unknown) {
  if (!ID_RE.test(id)) throw new HttpError(400, 'bad_id', 'Invalid system id.');
  const data = JSON.stringify(body);
  if (data.length > MAX_SYSTEM_BYTES) throw new HttpError(413, 'too_large', 'This system record is too large to save.');
  const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM systems WHERE user_id = ?1 AND id != ?2`).bind(userId, id).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_SYSTEMS) throw new HttpError(409, 'limit', `A workspace can hold up to ${MAX_SYSTEMS} AI systems.`);
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO systems(id, user_id, data, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  )
    .bind(id, userId, data, updatedAt)
    .run();
  return { id, updatedAt };
}

export async function deleteSystem(env: Env, userId: string, id: string) {
  await env.DB.prepare(`DELETE FROM systems WHERE user_id = ?1 AND id = ?2`).bind(userId, id).run();
  return { deleted: id };
}

export async function appendEvents(env: Env, userId: string, events: unknown) {
  if (!Array.isArray(events) || events.length > 100) throw new HttpError(400, 'bad_events', 'Send up to 100 events at a time.');
  const stmts = events.map((e: Record<string, unknown>) => {
    const id = String(e.id ?? '');
    if (!ID_RE.test(id)) throw new HttpError(400, 'bad_event', 'Invalid event id.');
    return env.DB.prepare(
      `INSERT OR IGNORE INTO audit_events(id, user_id, system_id, ts, type, payload, hash, prev_hash) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    ).bind(id, userId, e.systemId ? String(e.systemId).slice(0, 64) : null, String(e.ts ?? new Date().toISOString()).slice(0, 40), String(e.type ?? 'event').slice(0, 40), JSON.stringify(e.payload ?? {}).slice(0, 20_000), String(e.hash ?? '').slice(0, 128), e.prevHash ? String(e.prevHash).slice(0, 128) : null);
  });
  if (stmts.length) await env.DB.batch(stmts);
  return { stored: stmts.length };
}

export async function exportAccount(env: Env, userId: string, displayName: string) {
  const ws = await listWorkspace(env, userId);
  const creds = await env.DB.prepare(`SELECT id, created_at FROM credentials WHERE user_id = ?1`).bind(userId).all();
  return { exportedAt: new Date().toISOString(), account: { id: userId, displayName, passkeys: creds.results }, ...ws };
}
