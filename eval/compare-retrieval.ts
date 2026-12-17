// Keyword vs semantic vs hybrid retrieval on the dev and held-out sets.
// Runs in the deploy workflow, where Workers AI is available (bge-small-en-v1.5, the model the Worker uses).
// - keyword: in-memory BM25 with query expansion (the Vercel fallback; the Worker's keyword arm is D1 FTS5)
// - semantic: cosine similarity over the same corpus embeddings that are loaded into Vectorize
// - hybrid: reciprocal rank fusion (k=60) of both, max two passages per provision (as in the Worker)
// Input: kb/corpus.json, build/vectors.ndjson. Output: deploy/retrieval-comparison.json.
import fs from 'node:fs';
import { Bm25, type Chunk } from '../shared/retrieval/core';

const { CLOUDFLARE_ACCOUNT_ID: acct, CLOUDFLARE_API_TOKEN: token } = process.env;
const { chunks } = JSON.parse(fs.readFileSync('kb/corpus.json', 'utf8')) as { chunks: Chunk[] };
const vec = new Map<string, number[]>();
for (const line of fs.readFileSync('build/vectors.ndjson', 'utf8').split('\n')) if (line.trim()) { const v = JSON.parse(line); vec.set(v.id, v.values); }
type Item = { q: string; expect: string[]; topic?: string };
const sets: Record<string, Item[]> = { dev: JSON.parse(fs.readFileSync('eval/retrieval-dev.json', 'utf8')), heldout: JSON.parse(fs.readFileSync('eval/retrieval-heldout.json', 'utf8')) };

async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 50) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/@cf/baai/bge-small-en-v1.5`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ text: texts.slice(i, i + 50) }) });
    if (!r.ok) throw new Error(`embedding failed: ${r.status}`);
    out.push(...((await r.json()) as { result: { data: number[][] } }).result.data);
  }
  return out;
}
const cos = (a: number[], b: number[]) => { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / Math.sqrt(na * nb); };
const diversify = (list: Chunk[], k: number) => { const per = new Map<string, number>(); const out: Chunk[] = []; for (const c of list) { const n = per.get(c.provision_id) ?? 0; if (n >= 2) continue; per.set(c.provision_id, n + 1); out.push(c); if (out.length >= k) break; } return out; };

const bm25 = new Bm25(chunks);
const withVec = chunks.filter((c) => vec.has(c.chunk_id));
const semantic = (qv: number[], k: number) => diversify(withVec.map((c) => ({ c, s: cos(qv, vec.get(c.chunk_id)!) })).sort((a, b) => b.s - a.s).map((x) => x.c), k);
function hybrid(q: string, qv: number[], k: number) {
  const score = new Map<string, number>(); const byId = new Map<string, Chunk>();
  for (const list of [semantic(qv, k + 4), bm25.search(q, k + 4)]) list.forEach((c, i) => { byId.set(c.chunk_id, c); score.set(c.chunk_id, (score.get(c.chunk_id) ?? 0) + 1 / (60 + i)); });
  return diversify([...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)!), k);
}
function metrics(items: Item[], ranked: string[][]) {
  let h1 = 0, h5 = 0, rr = 0;
  items.forEach((it, i) => { const rank = ranked[i].findIndex((p) => it.expect.includes(p)); if (rank === 0) h1++; if (rank >= 0 && rank < 5) h5++; if (rank >= 0) rr += 1 / (rank + 1); });
  const n = items.length;
  return { queries: n, recallAt1: Math.round((h1 / n) * 100), recallAt5: Math.round((h5 / n) * 100), mrr: Number((rr / n).toFixed(2)) };
}

const result: Record<string, unknown> = { generatedAt: new Date().toISOString(), embeddingModel: '@cf/baai/bge-small-en-v1.5', corpusChunks: chunks.length, embeddedChunks: withVec.length };
for (const [split, items] of Object.entries(sets)) {
  const qv = await embed(items.map((i) => i.q));
  const ids = (l: Chunk[]) => l.map((c) => c.provision_id);
  result[split] = {
    keyword: metrics(items, items.map((i) => ids(bm25.search(i.q, 10)))),
    semantic: metrics(items, items.map((_, j) => ids(semantic(qv[j], 10)))),
    hybrid: metrics(items, items.map((i, j) => ids(hybrid(i.q, qv[j], 10)))),
  };
}
fs.mkdirSync('deploy', { recursive: true });
fs.writeFileSync('deploy/retrieval-comparison.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
