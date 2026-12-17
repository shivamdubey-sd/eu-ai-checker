import type { Env } from './env';
import { HttpError } from './http';
import { hybridSearch, label, type Chunk } from './retrieval';

// Regulation Explorer and knowledge-base monitoring.

export async function kbStatus(env: Env) {
  const meta = await env.DB.prepare(`SELECT key, value FROM kb_meta`).all<{ key: string; value: string }>();
  const counts = await env.DB.prepare(`SELECT kind, COUNT(*) AS n FROM provisions GROUP BY kind`).all<{ kind: string; n: number }>();
  const monitor = await env.DB.prepare(`SELECT * FROM reg_monitor ORDER BY checked_at DESC LIMIT 1`).first();
  return {
    meta: Object.fromEntries((meta.results ?? []).map((r) => [r.key, r.value])),
    counts: Object.fromEntries((counts.results ?? []).map((r) => [r.kind, r.n])),
    monitor,
    semanticSearch: Boolean(env.VECTORS && env.AI),
  };
}

export async function toc(env: Env) {
  const rows = await env.DB.prepare(
    `SELECT provision_id, kind, number, title, MAX(amended) AS amended, MIN(ord) AS o FROM provisions GROUP BY provision_id ORDER BY o`,
  ).all<{ provision_id: string; kind: string; number: string; title: string; amended: number }>();
  return { items: rows.results ?? [] };
}

export async function provision(env: Env, id: string) {
  if (!/^(art|anx|rct)_[0-9A-Za-z]+$/.test(id)) throw new HttpError(400, 'bad_id', 'Invalid provision id.');
  const rows = await env.DB.prepare(`SELECT * FROM provisions WHERE provision_id = ?1 ORDER BY ord`).bind(id).all<Chunk>();
  const list = rows.results ?? [];
  if (!list.length) throw new HttpError(404, 'not_found', 'That provision is not in the knowledge base.');
  return {
    id,
    kind: list[0].kind,
    number: list[0].number,
    title: list[0].title,
    binding: list[0].binding,
    url: `${list[0].source_url}#${id}`,
    version: list[0].version,
    amended: list.some((c) => c.amended),
    paragraphs: list.map((c) => ({ chunk_id: c.chunk_id, paragraph: c.paragraph, text: c.text, amended: Boolean(c.amended) })),
  };
}

export async function search(env: Env, q: string) {
  const query = q.slice(0, 300);
  if (query.trim().length < 2) return { results: [], methods: [] };
  // Direct reference shortcut: "article 50", "art 6", "annex III"
  const m = query.match(/^\s*(?:art(?:icle)?\.?\s*)(\d+[a-z]?)\s*$/i) ?? null;
  const a = query.match(/^\s*annex\s+([ivx]+)\s*$/i);
  if (m || a) {
    const id = m ? `art_${m[1].toLowerCase()}` : `anx_${a![1].toUpperCase()}`;
    try {
      const p = await provision(env, id);
      return { results: [{ chunk_id: p.paragraphs[0].chunk_id, provision_id: id, label: m ? `Article ${m[1]}` : `Annex ${a![1].toUpperCase()}`, title: p.title, excerpt: p.paragraphs[0].text.slice(0, 280), binding: p.binding }], methods: ['direct reference'] };
    } catch {
      /* fall through to search */
    }
  }
  const { chunks, methods } = await hybridSearch(env, query, 12);
  return { results: chunks.map((c) => ({ chunk_id: c.chunk_id, provision_id: c.provision_id, label: label(c), title: c.title, excerpt: c.text.slice(0, 280), binding: c.binding })), methods };
}

/**
 * Daily monitor: checks EUR-Lex for a newer consolidated version of the AI Act than
 * the one ingested. A newer version means the knowledge base needs re-ingestion.
 */
export async function runMonitor(env: Env) {
  const kb = await env.DB.prepare(`SELECT value FROM kb_meta WHERE key = 'consolidated_version'`).first<{ value: string }>();
  const current = kb?.value ?? '';
  let status = 'ok';
  let detail = '';
  try {
    const r = await fetch('https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng', { headers: { 'user-agent': 'Proviso regulatory monitor (+https://eu-ai-checker.vercel.app/about)' } });
    const html = await r.text();
    const versions = [...new Set([...html.matchAll(/02024R1689-(\d{8})/g)].map((x) => x[1]))].sort();
    const latest = versions.at(-1) ?? '';
    if (!latest) {
      status = 'warn';
      detail = 'Could not read consolidated versions from EUR-Lex.';
    } else if (current && latest > current) {
      status = 'update_available';
      detail = `EUR-Lex lists consolidated version ${latest}; knowledge base is on ${current}. Re-ingestion required.`;
    } else {
      detail = `Knowledge base is on the latest consolidated version (${latest}).`;
    }
  } catch (e) {
    status = 'error';
    detail = `Monitor could not reach EUR-Lex: ${e instanceof Error ? e.message : String(e)}`;
  }
  const checkedAt = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO reg_monitor(id, checked_at, status, detail) VALUES (?1, ?2, ?3, ?4)`).bind(checkedAt, checkedAt, status, detail).run();
  if (status === 'update_available' && env.N8N_WEBHOOK_URL) {
    await fetch(env.N8N_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'ai_act_consolidated_version_available', detail, checkedAt }) }).catch(() => {});
  }
  return { status, detail, checkedAt };
}

export async function purgeExpired(env: Env) {
  const now = Math.floor(Date.now() / 1000);
  const cutoff = new Date(Date.now() - Number(env.RETENTION_DAYS) * 86400_000).toISOString();
  const twoDaysAgo = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  const stale = await env.DB.prepare(`SELECT id FROM users WHERE last_seen_at < ?1 LIMIT 200`).bind(cutoff).all<{ id: string }>();
  const stmts = [
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at < ?1`).bind(now),
    env.DB.prepare(`DELETE FROM challenges WHERE expires_at < ?1`).bind(now),
    env.DB.prepare(`DELETE FROM rate_limits WHERE day < ?1`).bind(twoDaysAgo),
    env.DB.prepare(`DELETE FROM usage_events WHERE ts < ?1`).bind(Date.now() - 2 * 86400_000),
    env.DB.prepare(`DELETE FROM reg_monitor WHERE checked_at < ?1`).bind(new Date(Date.now() - 90 * 86400_000).toISOString()),
  ];
  for (const u of stale.results ?? []) {
    for (const t of ['audit_events', 'systems', 'sessions', 'credentials']) stmts.push(env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1`).bind(u.id));
    stmts.push(env.DB.prepare(`DELETE FROM users WHERE id = ?1`).bind(u.id));
  }
  await env.DB.batch(stmts);
  return { purgedUsers: stale.results?.length ?? 0 };
}
