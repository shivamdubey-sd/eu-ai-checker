import type { Platform } from './platform';
import { label, provisionToChunkPrefix, type Chunk } from './retrieval';
import { HttpError } from './http';
import { expandQuery } from './query';

// In-memory platform used when the API runs as a Vercel Function (no Cloudflare bindings).
// Retrieval is BM25 over the same EUR-Lex chunks; cache and rate limits are per instance.

const STOP = new Set('the and for are what which with that this does how when who our can will from have has should must under about into any its their there they you your would could need apply applies shall such may also other than been being where were each only more these those then them same both'.split(' '));
const stem = (t: string) => t.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '');
const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map(stem);

export class Bm25 {
  private docs: { c: Chunk; tf: Map<string, number>; len: number }[];
  private df = new Map<string, number>();
  private avg: number;
  constructor(public chunks: Chunk[]) {
    this.docs = chunks.map((c) => {
      const toks = tokenize(`${c.title} ${c.title} ${c.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { c, tf, len: toks.length };
    });
    this.avg = this.docs.reduce((a, d) => a + d.len, 0) / Math.max(1, this.docs.length);
  }
  search(q: string, k: number): Chunk[] {
    const terms = [...new Set(tokenize(expandQuery(q)))];
    const N = this.docs.length;
    const scored = this.docs.map((d) => {
      let s = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - (this.df.get(t) ?? 0) + 0.5) / ((this.df.get(t) ?? 0) + 0.5));
        s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / this.avg)));
      }
      // Recitals interpret, articles bind: prefer operative text on ties.
      return { c: d.c, s: d.c.binding === 'recital' ? s * 0.85 : s };
    });
    // Diversify: at most two passages per provision so one long article cannot fill the list.
    const per = new Map<string, number>();
    const out: Chunk[] = [];
    for (const x of scored.filter((y) => y.s > 0).sort((a, b) => b.s - a.s)) {
      const n = per.get(x.c.provision_id) ?? 0;
      if (n >= 2) continue;
      per.set(x.c.provision_id, n + 1);
      out.push(x.c);
      if (out.length >= k) break;
    }
    return out;
  }
}

const cache = new Map<string, { v: unknown; exp: number }>();
const counters = new Map<string, number>();

export function memoryPlatform(index: Bm25, dailyCap: number): Platform {
  return {
    name: 'vercel',
    async cacheGet(key) {
      const hit = cache.get(key);
      if (!hit || hit.exp < Date.now()) return null;
      return hit.v;
    },
    async cachePut(key, value, ttl) {
      if (cache.size > 500) cache.delete(cache.keys().next().value as string);
      cache.set(key, { v: JSON.parse(value), exp: Date.now() + ttl * 1000 });
    },
    async budget(calls = 1) {
      const day = new Date().toISOString().slice(0, 10);
      const n = (counters.get(day) ?? 0) + calls;
      counters.set(day, n);
      if (n > dailyCap) throw new HttpError(503, 'budget_exhausted', 'The public demo has reached today’s AI usage budget. Sample assessments and the what-if simulator still work.');
    },
    async chunksForProvisions(ids, perId = 2) {
      const out: Chunk[] = [];
      for (const id of [...new Set(ids)].slice(0, 14)) {
        const prefix = provisionToChunkPrefix(id);
        const hits = index.chunks.filter((c) => (prefix.includes('#') ? c.chunk_id === prefix || c.chunk_id.startsWith(`${prefix}-`) : c.provision_id === prefix)).slice(0, perId);
        for (const h of hits) if (!out.includes(h)) out.push(h);
      }
      return out;
    },
    async hybridSearch(q, k = 8) {
      return { chunks: index.search(q, k), methods: ['keyword (BM25)'] };
    },
  };
}

export function memoryRegulation(index: Bm25, meta: Record<string, string>) {
  const byProvision = new Map<string, Chunk[]>();
  for (const c of index.chunks) byProvision.set(c.provision_id, [...(byProvision.get(c.provision_id) ?? []), c]);
  return {
    status: () => ({
      meta,
      counts: index.chunks.reduce<Record<string, number>>((a, c) => ((a[c.kind] = (a[c.kind] ?? 0) + 1), a), {}),
      monitor: null,
      semanticSearch: false,
    }),
    toc: () => ({ items: [...byProvision.values()].map((l) => ({ provision_id: l[0].provision_id, kind: l[0].kind, number: l[0].number, title: l[0].title, amended: l.some((c) => c.amended) ? 1 : 0 })) }),
    provision: (id: string) => {
      const list = byProvision.get(id);
      if (!list) throw new HttpError(404, 'not_found', 'That provision is not in the knowledge base.');
      return { id, kind: list[0].kind, number: list[0].number, title: list[0].title, binding: list[0].binding, url: `${list[0].source_url}#${id}`, version: list[0].version, amended: list.some((c) => c.amended), paragraphs: list.map((c) => ({ chunk_id: c.chunk_id, paragraph: c.paragraph, text: c.text, amended: Boolean(c.amended) })) };
    },
    search: (q: string) => {
      const m = q.match(/^\s*(?:art(?:icle)?\.?\s*)(\d+[a-z]?)\s*$/i);
      const a = q.match(/^\s*annex\s+([ivx]+)\s*$/i);
      const id = m ? `art_${m[1].toLowerCase()}` : a ? `anx_${a[1].toUpperCase()}` : null;
      if (id && byProvision.has(id)) {
        const c = byProvision.get(id)![0];
        return { results: [{ chunk_id: c.chunk_id, provision_id: id, label: label(c), title: c.title, excerpt: c.text.slice(0, 280), binding: c.binding }], methods: ['direct reference'] };
      }
      return { results: index.search(q, 12).map((c) => ({ chunk_id: c.chunk_id, provision_id: c.provision_id, label: label(c), title: c.title, excerpt: c.text.slice(0, 280), binding: c.binding })), methods: ['keyword (BM25)'] };
    },
  };
}
