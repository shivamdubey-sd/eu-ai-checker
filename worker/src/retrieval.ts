import type { Env } from './env';
import { expandQuery } from './query';

export interface Chunk {
  chunk_id: string;
  provision_id: string;
  kind: 'article' | 'annex' | 'recital';
  number: string;
  title: string;
  paragraph: string | null;
  text: string;
  source_url: string;
  version: string;
  binding: 'operative' | 'recital';
  amended: number;
}

export const EMBED_MODEL = '@cf/baai/bge-small-en-v1.5';

/** "art_6.3" -> "art_6#3", "anx_III.4.a" -> "anx_III#4", "art_50" -> "art_50" */
export function provisionToChunkPrefix(id: string): string {
  const [head, para] = id.split('.');
  return para ? `${head}#${para}` : head;
}

export function label(c: Pick<Chunk, 'kind' | 'number' | 'paragraph'>): string {
  if (c.kind === 'recital') return `Recital ${c.number}`;
  if (c.kind === 'annex') return `Annex ${c.number}${c.paragraph ? `, point ${c.paragraph.split('-')[0]}` : ''}`;
  return `Article ${c.number}${c.paragraph ? `(${c.paragraph.split('-')[0]})` : ''}`;
}

export async function chunksForProvisions(env: Env, ids: string[], perId = 2): Promise<Chunk[]> {
  const out: Chunk[] = [];
  const seen = new Set<string>();
  for (const id of [...new Set(ids)].slice(0, 14)) {
    const prefix = provisionToChunkPrefix(id);
    const exactArticle = !prefix.includes('#');
    const rows = await env.DB.prepare(
      exactArticle
        ? `SELECT * FROM provisions WHERE provision_id = ?1 ORDER BY ord LIMIT ?2`
        : `SELECT * FROM provisions WHERE chunk_id = ?1 OR chunk_id LIKE ?1 || '-%' ORDER BY ord LIMIT ?2`,
    )
      .bind(prefix, perId)
      .all<Chunk>();
    for (const r of rows.results ?? []) {
      if (!seen.has(r.chunk_id)) {
        seen.add(r.chunk_id);
        out.push(r);
      }
    }
  }
  return out;
}

export async function ftsSearch(env: Env, query: string, k: number): Promise<Chunk[]> {
  const terms = expandQuery(query)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .slice(0, 12);
  if (!terms.length) return [];
  const match = terms.map((t) => `"${t}"`).join(' OR ');
  const rows = await env.DB.prepare(
    `SELECT p.* FROM provisions_fts f JOIN provisions p ON p.chunk_id = f.chunk_id
     WHERE provisions_fts MATCH ?1 ORDER BY bm25(provisions_fts, 2.0, 1.0) LIMIT ?2`,
  )
    .bind(match, k)
    .all<Chunk>();
  return rows.results ?? [];
}

export async function semanticSearch(env: Env, query: string, k: number): Promise<{ chunks: Chunk[]; used: boolean }> {
  if (!env.AI || !env.VECTORS) return { chunks: [], used: false };
  try {
    const emb = (await env.AI.run(EMBED_MODEL, { text: [query.slice(0, 2000)] })) as { data: number[][] };
    const res = await env.VECTORS.query(emb.data[0], { topK: k });
    const ids = res.matches.map((m) => m.id);
    if (!ids.length) return { chunks: [], used: true };
    const placeholders = ids.map((_, i) => `?${i + 1}`).join(',');
    const rows = await env.DB.prepare(`SELECT * FROM provisions WHERE chunk_id IN (${placeholders})`).bind(...ids).all<Chunk>();
    const byId = new Map((rows.results ?? []).map((r) => [r.chunk_id, r]));
    return { chunks: ids.map((id) => byId.get(id)).filter(Boolean) as Chunk[], used: true };
  } catch (e) {
    console.error('semantic search failed, falling back to keyword', e);
    return { chunks: [], used: false };
  }
}

/** Hybrid retrieval: reciprocal rank fusion of semantic and keyword results. */
export async function hybridSearch(env: Env, query: string, k = 8): Promise<{ chunks: Chunk[]; methods: string[] }> {
  const [sem, kw] = await Promise.all([semanticSearch(env, query, k + 4), ftsSearch(env, query, k + 4)]);
  const score = new Map<string, number>();
  const byId = new Map<string, Chunk>();
  const add = (list: Chunk[]) =>
    list.forEach((c, i) => {
      byId.set(c.chunk_id, c);
      score.set(c.chunk_id, (score.get(c.chunk_id) ?? 0) + 1 / (60 + i));
    });
  add(sem.chunks);
  add(kw);
  const per = new Map<string, number>();
  const ranked: Chunk[] = [];
  for (const [id] of [...score.entries()].sort((a, b) => b[1] - a[1])) {
    const c = byId.get(id)!;
    const n = per.get(c.provision_id) ?? 0;
    if (n >= 2) continue;
    per.set(c.provision_id, n + 1);
    ranked.push(c);
    if (ranked.length >= k) break;
  }
  const methods = [sem.used ? 'semantic (Vectorize)' : null, 'keyword (D1 FTS5)'].filter(Boolean) as string[];
  return { chunks: ranked, methods };
}

export function formatExcerpts(chunks: Chunk[], maxChars = 2200): string {
  return chunks
    .map((c) => `<regulation_excerpt chunk_id="${c.chunk_id}" label="${label(c)}" title="${c.title.replace(/"/g, "'")}" binding="${c.binding}">\n${c.text.slice(0, maxChars)}\n</regulation_excerpt>`)
    .join('\n');
}

const STOP = new Set(['the', 'and', 'for', 'are', 'what', 'which', 'with', 'that', 'this', 'does', 'how', 'when', 'who', 'our', 'can', 'will', 'from', 'have', 'has', 'should', 'must', 'under', 'about', 'into', 'any', 'its', 'their', 'there', 'they', 'you', 'your', 'would', 'could', 'need', 'apply', 'applies']);
