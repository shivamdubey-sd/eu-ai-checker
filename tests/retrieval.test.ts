import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { Bm25 } from '../worker/src/memory';
import type { Chunk } from '../worker/src/retrieval';

// Retrieval evaluation on the real EUR-Lex corpus (kb/corpus.json, built by CI).
// A query hits when any expected provision appears in the top 5 results.
const hasKb = fs.existsSync('kb/corpus.json');
const set: { q: string; expect: string[] }[] = JSON.parse(fs.readFileSync('eval/retrieval-set.json', 'utf8'));

describe.skipIf(!hasKb)('retrieval quality (BM25, real corpus)', () => {
  const { chunks } = JSON.parse(fs.readFileSync('kb/corpus.json', 'utf8')) as { chunks: Chunk[] };
  const index = new Bm25(chunks);
  let hits = 0;
  let rr = 0;
  for (const item of set) {
    it(item.q, () => {
      const res = index.search(item.q, 10).map((c) => c.provision_id);
      const rank = res.findIndex((p) => item.expect.includes(p));
      if (rank >= 0 && rank < 5) hits++;
      if (rank >= 0) rr += 1 / (rank + 1);
      expect(res.length).toBeGreaterThan(0);
    });
  }
  afterAll(() => {
    const out = { queries: set.length, recallAt5: Math.round((hits / set.length) * 100), mrr: Number((rr / set.length).toFixed(2)) };
    fs.mkdirSync('build', { recursive: true });
    fs.writeFileSync('build/retrieval.json', JSON.stringify(out));
    console.log('retrieval', out);
    expect(out.recallAt5).toBeGreaterThanOrEqual(80);
  });
});
