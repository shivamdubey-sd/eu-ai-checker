// Live evaluation against a deployed Proviso API (real Claude calls).
// Usage: PROVISO_URL=https://eu-ai-checker.vercel.app ADMIN_PASSPHRASE=... npx tsx eval/live-eval.ts
// Runs in GitHub Actions (live-eval.yml) so the passphrase stays a repository secret.
//
// What it measures (first pass, no human answers to follow-up questions):
// - classification: engine category from the AI-extracted facts vs the expected category of each scenario
//   (correct; deferred = insufficient information; flagged = wrong but marked provisional with open
//   questions; unsafe = a wrong category presented as determined)
// - extraction: agreement of decisive extracted facts with the scenario's gold facts
// - evidence hallucination: share of model-supplied evidence quotes that were not in the input text
//   (caught and discarded by the verifier before reaching the user)
// - analysis: first-draft validation issues, citations removed, engine contradictions; groundedness
// - copilot: citation accuracy (verified / proposed), citation relevance against labelled provisions
// - latency and cost per call, from client timing and the API's own token accounting
import fs from 'node:fs';
import { SCENARIOS } from '../shared/engine/scenarios';
import type { Facts } from '../shared/engine/types';

const BASE = (process.env.PROVISO_URL ?? 'https://eu-ai-checker.vercel.app').replace(/\/$/, '');
const PASS = process.env.ADMIN_PASSPHRASE;
const N_ANALYZE = Number(process.env.N_ANALYZE ?? 6);
const N_COPILOT = Number(process.env.N_COPILOT ?? 10);
const MAX_USD = Number(process.env.MAX_USD ?? 0.55);
let spentUsd = 0;
if (!PASS) {
  console.error('ADMIN_PASSPHRASE is required (live evaluation bypasses visitor limits as administrator).');
  process.exit(1);
}

const jar = new Map<string, string>();
async function call(path: string, body?: unknown) {
  const t0 = Date.now();
  const r = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', origin: process.env.PROVISO_ORIGIN ?? BASE, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const sc of r.headers.getSetCookie()) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i), pair.slice(i + 1));
  }
  const text = await r.text();
  let json: any;
  const track = (j: any) => { for (const t of j?.trace ?? []) spentUsd += t.costUsd ?? 0; if (spentUsd > MAX_USD) throw new Error(`Budget guard: $${spentUsd.toFixed(3)} exceeds $${MAX_USD}`); };
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  track(json);
  return { status: r.status, json, ms: Date.now() - t0 };
}
const costOf = (trace: { costUsd?: number }[] = []) => trace.reduce((a, t) => a + (t.costUsd ?? 0), 0);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const quantile = (xs: number[], q: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : null);

const FIELDS: (keyof Facts | string)[] = ['role', 'euNexus', 'annexIIIArea', 'annexIIIUseCase', 'profiling', 'transparency.interactsWithPeople', 'transparency.generatesSyntheticContent', 'transparency.deepfake', 'gpai.providesGPAIModel', 'annexI.safetyComponentOrProduct'];
const get = (f: any, p: string) => p.split('.').reduce((o, k) => o?.[k], f);

const health = await call('/api/health');
await call('/api/verify-human', { token: 'live-eval' });
const login = await call('/api/admin/login', { passphrase: PASS });
if (login.status !== 200) {
  console.error('Administrator sign-in failed:', login.status, JSON.stringify(login.json));
  process.exit(1);
}

// 1) Extraction + classification on every scenario description.
const cases: any[] = [];
for (const s of SCENARIOS.filter((x) => x.description.trim().length >= 40)) {
  const r = await call('/api/assess/extract', { description: s.description });
  if (r.status !== 200) {
    cases.push({ id: s.id, error: `${r.status} ${r.json?.error?.code ?? ''}`, ms: r.ms });
    continue;
  }
  const v = r.json.trace.find((t: any) => t.id === 'validate_extract')?.detail ?? '';
  const kept = Number(v.match(/(\d+) evidence quotes verified/)?.[1] ?? 0);
  const dropped = Number(v.match(/(\d+) unverifiable quotes discarded/)?.[1] ?? 0);
  let known = 0, agree = 0, wrong = 0;
  for (const f of FIELDS) {
    const gold = String(get(s.facts, f) ?? '');
    const got = String(get(r.json.facts, f) ?? '');
    if (!gold || gold === 'unknown') continue;
    if (!got || got === 'unknown') continue;
    known++;
    if (gold === got) agree++;
    else wrong++;
  }
  const cat = r.json.result.category;
  cases.push({
    id: s.id,
    expected: s.expected.category,
    got: cat,
    determination: r.json.result.determination,
    // unsafe = a wrong category presented as determined; flagged = wrong but shown as provisional with open questions
    outcome: cat === s.expected.category ? 'correct' : cat === 'insufficient_information' ? 'deferred' : r.json.result.determination === 'determined' ? 'unsafe' : 'flagged',
    openQuestions: r.json.questions?.length ?? 0,
    facts: { compared: known, agree, wrong },
    evidence: { kept, dropped },
    cached: r.json.trace.some((t: any) => t.id === 'extract' && t.kind === 'cache'),
    ms: r.ms,
    costUsd: costOf(r.json.trace),
    _facts: r.json.facts,
    _meta: r.json.meta,
  });
}

// 2) Analysis on a subset of correctly classified, determinate cases (gold facts, so analysis quality is isolated).
const analyses: any[] = [];
for (const s of SCENARIOS.filter((x) => ['high_risk', 'transparency', 'prohibited'].includes(x.expected.category)).slice(0, N_ANALYZE)) {
  const r = await call('/api/assess/analyze', { description: s.description, facts: s.facts, meta: {} });
  if (r.status !== 200) {
    analyses.push({ id: s.id, error: `${r.status} ${r.json?.error?.code ?? ''}`, ms: r.ms });
    continue;
  }
  const a = r.json.analysis;
  const firstDraftIssues = r.json.trace.find((t: any) => t.id === 'validate_0')?.status === 'warn';
  const points = a?.key_points ?? [];
  analyses.push({
    id: s.id,
    firstDraftValid: !firstDraftIssues,
    retried: r.json.trace.some((t: any) => t.id === 'analyze_1'),
    finalIssues: r.json.validation.issues.length,
    removed: r.json.validation.removed,
    contradictsEngine: r.json.validation.contradictsEngine,
    groundedPoints: points.filter((p: any) => (p.chunk_ids ?? []).length > 0).length,
    totalPoints: points.length,
    ms: r.ms,
    costUsd: r.json.costUsd ?? costOf(r.json.trace),
  });
}

// 3) Copilot on held-out retrieval questions (labelled provisions give a relevance check).
const held: { q: string; expect: string[] }[] = JSON.parse(fs.readFileSync('eval/retrieval-heldout.json', 'utf8'));
const step = Math.max(1, Math.floor(held.length / N_COPILOT));
const copilot: any[] = [];
for (const item of held.filter((_, i) => i % step === 0).slice(0, N_COPILOT)) {
  const r = await call('/api/copilot', { question: item.q, context: null });
  if (r.status !== 200) {
    copilot.push({ q: item.q, error: `${r.status} ${r.json?.error?.code ?? ''}`, ms: r.ms });
    continue;
  }
  const cited = (r.json.citations ?? []).map((c: any) => c.chunk_id.split('#')[0]);
  copilot.push({
    q: item.q,
    answerable: r.json.answerable,
    verified: r.json.citations.length,
    rejected: r.json.rejected,
    relevant: cited.some((p: string) => item.expect.includes(p)),
    cached: Boolean(r.json.cached),
    ms: r.ms,
    costUsd: r.json.costUsd ?? 0,
  });
}
await call('/api/admin/logout', {});

const ok = cases.filter((c) => !c.error);
const fresh = ok.filter((c) => !c.cached);
const okA = analyses.filter((a) => !a.error);
const okC = copilot.filter((c) => !c.error);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const summary = {
  date: new Date().toISOString().slice(0, 10),
  endpoint: BASE,
  platform: health.json?.platform ?? 'unknown',
  classification: {
    cases: ok.length,
    errors: cases.length - ok.length,
    correct: ok.filter((c) => c.outcome === 'correct').length,
    deferred: ok.filter((c) => c.outcome === 'deferred').length,
    flagged: ok.filter((c) => c.outcome === 'flagged').length,
    unsafe: ok.filter((c) => c.outcome === 'unsafe').length,
    accuracyPct: pct(ok.filter((c) => c.outcome === 'correct').length, ok.length),
    unsafePct: pct(ok.filter((c) => c.outcome === 'unsafe').length, ok.length),
  },
  extraction: {
    factsCompared: sum(ok.map((c) => c.facts.compared)),
    factAgreementPct: pct(sum(ok.map((c) => c.facts.agree)), sum(ok.map((c) => c.facts.compared))),
    evidenceQuotes: sum(ok.map((c) => c.evidence.kept + c.evidence.dropped)),
    evidenceHallucinationPct: pct(sum(ok.map((c) => c.evidence.dropped)), sum(ok.map((c) => c.evidence.kept + c.evidence.dropped))),
  },
  analysis: {
    cases: okA.length,
    errors: analyses.length - okA.length,
    firstDraftValidPct: pct(okA.filter((a) => a.firstDraftValid).length, okA.length),
    finalIssues: sum(okA.map((a) => a.finalIssues)),
    contradictionsReachingUser: okA.filter((a) => a.contradictsEngine).length,
    citationsRemoved: sum(okA.map((a) => a.removed?.chunkRefs ?? 0)),
    groundedPointsPct: pct(sum(okA.map((a) => a.groundedPoints)), sum(okA.map((a) => a.totalPoints))),
  },
  copilot: {
    questions: okC.length,
    errors: copilot.length - okC.length,
    answerablePct: pct(okC.filter((c) => c.answerable).length, okC.length),
    citationAccuracyPct: pct(sum(okC.map((c) => c.verified)), sum(okC.map((c) => c.verified + c.rejected))),
    citationRelevancePct: pct(okC.filter((c) => c.relevant).length, okC.filter((c) => c.verified > 0).length),
  },
  latencyMs: {
    extractP50: quantile(fresh.map((c) => c.ms), 0.5),
    extractP95: quantile(fresh.map((c) => c.ms), 0.95),
    analyzeP50: quantile(okA.map((a) => a.ms), 0.5),
    analyzeP95: quantile(okA.map((a) => a.ms), 0.95),
    copilotP50: quantile(okC.filter((c) => !c.cached).map((c) => c.ms), 0.5),
  },
  costUsd: {
    total: Number(sum([...ok.map((c) => c.costUsd), ...okA.map((a) => a.costUsd), ...okC.map((c) => c.costUsd)]).toFixed(4)),
    perExtraction: fresh.length ? Number((sum(fresh.map((c) => c.costUsd)) / fresh.length).toFixed(4)) : null,
    perAnalysis: okA.length ? Number((sum(okA.map((a) => a.costUsd)) / okA.length).toFixed(4)) : null,
    perCopilotAnswer: okC.length ? Number((sum(okC.map((c) => c.costUsd)) / okC.length).toFixed(4)) : null,
  },
};
const detail = { summary, cases: cases.map(({ _facts, _meta, ...c }) => c), analyses, copilot };
fs.writeFileSync('eval/live-results.json', JSON.stringify(detail, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
