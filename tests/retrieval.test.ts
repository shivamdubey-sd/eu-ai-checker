import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { Bm25, type Chunk } from '../shared/retrieval/core';

// Retrieval evaluation on the real EUR-Lex corpus (kb/corpus.json, built by CI).
// Two labelled sets: a development set (used while tuning query expansion and diversification)
// and a held-out set written afterwards and never used for tuning. A query hits when any
// expected provision appears in the top 5 results. This measures retrieval only, not the
// accuracy of compliance conclusions.
type Item = { q: string; expect: string[]; topic?: string };
const hasKb = fs.existsSync('kb/corpus.json');
const sets: Record<'dev' | 'heldout', Item[]> = {
  dev: JSON.parse(fs.readFileSync('eval/retrieval-dev.json', 'utf8')),
  heldout: JSON.parse(fs.readFileSync('eval/retrieval-heldout.json', 'utf8')),
};

function score(index: Bm25, items: Item[], opts: { expand?: boolean; diversify?: boolean }) {
  let hits = 0;
  let rr = 0;
  let hit1 = 0;
  const misses: string[] = [];
  const byTopic: Record<string, { n: number; hits: number }> = {};
  for (const item of items) {
    const res = index.search(item.q, 10, opts).map((c) => c.provision_id);
    const rank = res.findIndex((p) => item.expect.includes(p));
    const hit = rank >= 0 && rank < 5;
    if (hit) hits++;
    else misses.push(item.q);
    if (rank === 0) hit1++;
    if (rank >= 0) rr += 1 / (rank + 1);
    const t = (byTopic[item.topic ?? 'all'] ??= { n: 0, hits: 0 });
    t.n++;
    if (hit) t.hits++;
  }
  const n = items.length;
  return { queries: n, recallAt1: Math.round((hit1 / n) * 100), recallAt5: Math.round((hits / n) * 100), mrr: Number((rr / n).toFixed(2)), byTopic, misses };
}

describe.skipIf(!hasKb)('retrieval quality (keyword BM25, real corpus)', () => {
  const { chunks } = JSON.parse(fs.readFileSync('kb/corpus.json', 'utf8')) as { chunks: Chunk[] };
  const index = new Bm25(chunks);
  const out: Record<string, unknown> = {};
  it('every chunk id is unique (D1 primary key; citations resolve to one passage)', () => {
    const ids = chunks.map((c) => c.chunk_id);
    expect(ids.length - new Set(ids).size).toBe(0);
  });
  for (const split of ['dev', 'heldout'] as const) {
    it(`${split}: every query returns results`, () => {
      for (const item of sets[split]) expect(index.search(item.q, 10).length).toBeGreaterThan(0);
    });
    it(`${split}: baseline vs improved`, () => {
      out[split] = { baseline: score(index, sets[split], { expand: false, diversify: false }), improved: score(index, sets[split], {}) };
    });
  }
  afterAll(() => {
    fs.mkdirSync('build', { recursive: true });
    fs.writeFileSync('build/retrieval.json', JSON.stringify(out, null, 2));
    const s = (x: string) => (out[x] as { improved: { recallAt5: number } }).improved.recallAt5;
    console.log('retrieval dev', s('dev'), 'held-out', s('heldout'));
    // Regression gates. The held-out gate is a floor against breakage, not a tuning target.
    expect(s('dev')).toBeGreaterThanOrEqual(80);
    expect(s('heldout')).toBeGreaterThanOrEqual(50);
  });
});
