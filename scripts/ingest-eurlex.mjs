#!/usr/bin/env node
// Fetch the AI Act from EUR-Lex, parse it into chunks, and write:
//   build/corpus.json  (chunks)   build/corpus.sql  (D1 load)
// Usage: node scripts/ingest-eurlex.mjs [--version 20260727]
// Runs in CI (GitHub Actions), where EUR-Lex is reachable.
import fs from 'node:fs';
import { parseConsolidated, parseRecitals, toSql } from './eurlex-parser.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const version = arg('--version', '20260727');
const CONS = `https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-${version}`;
const OJ = 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng';

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Proviso knowledge-base ingestion (github.com/shivamdubey-sd/eu-ai-checker)' } });
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  return r.text();
}

const [cons, oj] = await Promise.all([get(CONS), get(OJ)]);
const chunks = [
  ...parseConsolidated(cons, { sourceUrl: CONS, version: `02024R1689-${version}` }),
  ...parseRecitals(oj, { sourceUrl: OJ, version: 'OJ L 2024/1689' }),
];
const arts = new Set(chunks.filter((c) => c.kind === 'article').map((c) => c.provision_id));
const anx = new Set(chunks.filter((c) => c.kind === 'annex').map((c) => c.provision_id));
const rct = new Set(chunks.filter((c) => c.kind === 'recital').map((c) => c.provision_id));
// Sanity gates: fail the pipeline rather than load a broken knowledge base.
if (arts.size < 113 || anx.size < 13 || rct.size < 180) {
  console.error(`Sanity check failed: ${arts.size} articles, ${anx.size} annexes, ${rct.size} recitals`);
  process.exit(1);
}
for (const must of ['art_5', 'art_6', 'art_50', 'art_113', 'anx_III', 'art_4a']) {
  if (!arts.has(must) && !anx.has(must)) { console.error(`Missing required provision ${must}`); process.exit(1); }
}
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/corpus.json', JSON.stringify(chunks));
fs.writeFileSync('build/corpus.sql', toSql(chunks, { consolidated_version: version, ingested_at: new Date().toISOString(), chunk_count: String(chunks.length), articles: String(arts.size), annexes: String(anx.size), recitals: String(rct.size), source: CONS }));
console.log(`Parsed ${chunks.length} chunks: ${arts.size} articles, ${anx.size} annexes, ${rct.size} recitals (${chunks.filter((c) => c.amended).length} amended chunks).`);
