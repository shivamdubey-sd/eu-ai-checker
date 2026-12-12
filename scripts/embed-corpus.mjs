#!/usr/bin/env node
// Embed build/corpus.json with Workers AI (bge-small-en-v1.5, 384 dims) via the Cloudflare REST API
// and write build/vectors.ndjson for `wrangler vectorize upsert`.
// Requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (CI secrets).
import fs from 'node:fs';

const { CLOUDFLARE_ACCOUNT_ID: acct, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!acct || !token) { console.error('Missing Cloudflare credentials'); process.exit(1); }
const chunks = JSON.parse(fs.readFileSync('build/corpus.json', 'utf8'));
const url = `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/@cf/baai/bge-small-en-v1.5`;
const out = fs.createWriteStream('build/vectors.ndjson');
const BATCH = 50;
for (let i = 0; i < chunks.length; i += BATCH) {
  const batch = chunks.slice(i, i + BATCH);
  const text = batch.map((c) => `${c.title}\n${c.text}`.slice(0, 2000));
  let data;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
    if (r.ok) { data = (await r.json()).result.data; break; }
    console.warn(`embed batch ${i} attempt ${attempt} -> ${r.status}`);
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
  }
  if (!data) { console.error('Embedding failed'); process.exit(1); }
  batch.forEach((c, j) => out.write(JSON.stringify({ id: c.chunk_id, values: data[j], metadata: { kind: c.kind, provision_id: c.provision_id } }) + '\n'));
  process.stdout.write(`\rEmbedded ${Math.min(i + BATCH, chunks.length)}/${chunks.length}`);
}
out.end();
console.log('\nWrote build/vectors.ndjson');
