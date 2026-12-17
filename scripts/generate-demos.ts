// Generates the pre-generated AI demonstrations by calling the production API as administrator.
// Usage (GitHub Actions, live-eval.yml): PROVISO_URL=... ADMIN_PASSPHRASE=... npx tsx scripts/generate-demos.ts
// Writes src/data/demo-ai.json. Aborts if model cost passes MAX_USD (default $0.45).
import fs from 'node:fs';
import { DEMO_ANALYSES, DEMO_EXTRACTIONS, DEMO_QUESTIONS, DEMO_SIMULATIONS, simulationFacts } from '../shared/demo/definitions';
import { SCENARIOS } from '../shared/engine/scenarios';
import { TEMPLATES } from '../src/data/templates';

const BASE = (process.env.PROVISO_URL ?? 'https://eu-ai-checker.vercel.app').replace(/\/$/, '');
const ORIGIN = process.env.PROVISO_ORIGIN ?? BASE;
const MAX_USD = Number(process.env.MAX_USD ?? 0.45);
if (!process.env.ADMIN_PASSPHRASE) throw new Error('ADMIN_PASSPHRASE is required');

const jar = new Map<string, string>();
let spent = 0;
const models = new Set<string>();
async function call(path: string, body?: unknown): Promise<any> {
  const r = await fetch(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const sc of r.headers.getSetCookie()) { const [pair] = sc.split(';'); const i = pair.indexOf('='); jar.set(pair.slice(0, i), pair.slice(i + 1)); }
  const json = await r.json();
  if (r.status !== 200) throw new Error(`${path}: ${r.status} ${JSON.stringify(json).slice(0, 200)}`);
  for (const t of json.trace ?? []) { spent += t.costUsd ?? 0; if (t.model) models.add(t.model); }
  if (spent > MAX_USD) throw new Error(`Budget guard: $${spent.toFixed(3)} exceeds $${MAX_USD}`);
  return json;
}
// Keep provenance (which model), drop operational detail from what visitors download.
const strip = (x: any): any => (Array.isArray(x) ? x.map(strip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !['tokens', 'costUsd', 'ms', 'latencyMs', 'ticket'].includes(k)).map(([k, v]) => [k, strip(v)])) : x);

await call('/api/verify-human', { token: 'demo-generation' });
await call('/api/admin/login', { passphrase: process.env.ADMIN_PASSPHRASE });

const extractions: Record<string, unknown> = {};
for (const id of DEMO_EXTRACTIONS) extractions[id] = strip(await call('/api/assess/extract', { description: TEMPLATES.find((t) => t.id === id)!.text }));
const analyses: Record<string, unknown> = {};
for (const id of DEMO_ANALYSES) { const s = SCENARIOS.find((x) => x.id === id)!; analyses[id] = strip(await call('/api/assess/analyze', { description: s.description, facts: s.facts, meta: {} })); }
const copilot = [];
for (const q of DEMO_QUESTIONS) copilot.push({ question: q, ...strip(await call('/api/copilot', { question: q, context: null })) });
const simulations: Record<string, unknown> = {};
for (const d of DEMO_SIMULATIONS) { const { before, after } = simulationFacts(d); simulations[d.id] = strip(await call('/api/simulate', { before, after, change: d.title })); }
await call('/api/admin/logout', {});

const out = { generatedAt: new Date().toISOString(), models: [...models], costUsd: Number(spent.toFixed(4)), note: 'Real responses from the production API, recorded once and replayed to visitors while live AI is off.', extractions, analyses, copilot, simulations };
fs.writeFileSync('src/data/demo-ai.json', JSON.stringify(out, null, 1) + '\n');
console.log(`Demo content generated: $${spent.toFixed(4)} using ${[...models].join(', ')}`);
