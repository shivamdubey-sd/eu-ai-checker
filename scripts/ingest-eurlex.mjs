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

// EUR-Lex sometimes answers automated clients with HTTP 202 and a JavaScript challenge page instead
// of the document. That used to pass the status check and fail later on counts. Now: check the body
// for the document markers, retry with backoff, then use the Publications Office's machine-access
// endpoint for the same CELEX document (the official channel for programmatic retrieval).
const CELLAR = (celex) => `https://publications.europa.eu/resource/celex/${celex}`;
const HEADERS = {
  'user-agent': 'Proviso knowledge-base ingestion (github.com/shivamdubey-sd/eu-ai-checker)',
  accept: 'text/html,application/xhtml+xml',
  'accept-language': 'en',
};
const log = [];
async function attempt(url, marker, extra = {}) {
  const r = await fetch(url, { headers: { ...HEADERS, ...extra }, redirect: 'follow' });
  const body = await r.text();
  const ok = r.status === 200 && marker.test(body);
  log.push(`${url} -> HTTP ${r.status}, ${body.length} bytes, document markers ${ok ? 'found' : 'missing'}`);
  return ok ? body : null;
}
async function get(urls, marker) {
  for (let round = 0; round < 3; round++) {
    for (const [url, extra] of urls) {
      try {
        const body = await attempt(url, marker, extra);
        if (body) return { body, url };
      } catch (e) {
        log.push(`${url} -> ${e.message}`);
      }
    }
    await new Promise((r) => setTimeout(r, 5000 * (round + 1)));
  }
  fs.mkdirSync('build', { recursive: true });
  fs.writeFileSync('build/ingest-log.txt', log.join('\n'));
  throw new Error(`Could not retrieve a valid document:\n${log.join('\n')}`);
}

const consRes = await get([[CONS], [CELLAR(`02024R1689-${version}`), { 'accept-language': 'eng' }]], /id="art_5"/);
const ojRes = await get([[OJ], ['https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1689'], [CELLAR('32024R1689'), { 'accept-language': 'eng' }]], /id="rct_1"/);
const cons = consRes.body;
const oj = ojRes.body;
console.log(log.join('\n'));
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
  fs.mkdirSync('build', { recursive: true });
  fs.writeFileSync('build/ingest-log.txt', [...log, `Sanity check failed: ${arts.size} articles, ${anx.size} annexes, ${rct.size} recitals`].join('\n'));
  process.exit(1);
}
for (const must of ['art_5', 'art_6', 'art_50', 'art_113', 'anx_III', 'art_4a']) {
  if (!arts.has(must) && !anx.has(must)) { console.error(`Missing required provision ${must}`); process.exit(1); }
}
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/ingest-log.txt', log.join('\n'));
fs.writeFileSync('build/corpus.json', JSON.stringify(chunks));
fs.writeFileSync('build/corpus.sql', toSql(chunks, { consolidated_version: version, ingested_at: new Date().toISOString(), chunk_count: String(chunks.length), articles: String(arts.size), annexes: String(anx.size), recitals: String(rct.size), source: CONS }));
console.log(`Parsed ${chunks.length} chunks: ${arts.size} articles, ${anx.size} annexes, ${rct.size} recitals (${chunks.filter((c) => c.amended).length} amended chunks).`);
