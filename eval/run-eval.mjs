#!/usr/bin/env node
// Runs the test suites and writes src/data/eval-results.json, which the About page displays.
// Numbers shown in the product come from this file only.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const out = JSON.parse(fs.existsSync('src/data/eval-results.json') ? fs.readFileSync('src/data/eval-results.json', 'utf8') : '{}');

// 1. Unit tests + rule-engine scenarios (vitest JSON reporter)
execSync('npx vitest run --reporter=json --outputFile=build/vitest.json', { stdio: 'inherit' });
const v = JSON.parse(fs.readFileSync('build/vitest.json', 'utf8'));
const tests = v.testResults.flatMap((f) => f.assertionResults);
const scen = tests.filter((t) => t.ancestorTitles.includes('rule engine: evaluation scenarios'));
const SCENARIOS = JSON.parse(fs.readFileSync('build/scenario-tags.json', 'utf8'));
const byTag = {};
for (const t of scen) {
  const id = t.title.split(':')[0];
  const sc = SCENARIOS.find((s) => s.id === id);
  for (const tag of sc?.tags ?? []) {
    byTag[tag] ??= { total: 0, passed: 0 };
    byTag[tag].total++;
    if (t.status === 'passed') byTag[tag].passed++;
  }
}
out.rules = { total: scen.length, passed: scen.filter((t) => t.status === 'passed').length, byTag };
out.unitTests = { total: tests.length, passed: tests.filter((t) => t.status === 'passed').length };

// 2. Integration results are written by tests/integration/run-all.sh when available.
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const runs = ['good', 'bad', 'vercel-good', 'vercel-bad'].map((m) => [m, read(`build/integration-${m}.json`)]).filter(([, r]) => r);
if (runs.length) {
  const sum = (f, pred = () => true) => runs.filter(([m]) => pred(m)).reduce((a, [, r]) => a + r[f], 0);
  out.integration = { total: sum('total'), passed: sum('passed'), adversarialTotal: sum('total', (m) => m.endsWith('bad')), adversarialPassed: sum('passed', (m) => m.endsWith('bad')), runtimes: runs.some(([m]) => m.startsWith('vercel')) ? 2 : 1 };
}
out.integration ??= { total: 0, passed: 0, adversarialTotal: 0, adversarialPassed: 0 };
const retr = read('build/retrieval.json');
if (retr) {
  // Keep metrics only (misses and per-topic detail live in build/retrieval.json and docs/EVALUATION.md).
  const slim = (x) => ({ queries: x.queries, recallAt1: x.recallAt1, recallAt5: x.recallAt5, mrr: x.mrr });
  out.retrieval = Object.fromEntries(Object.entries(retr).map(([split, v]) => [split, { baseline: slim(v.baseline), improved: slim(v.improved) }]));
}
out.generatedAt = new Date().toISOString();
fs.writeFileSync('src/data/eval-results.json', JSON.stringify(out, null, 2) + '\n');
console.log(`Rules ${out.rules.passed}/${out.rules.total}, unit ${out.unitTests.passed}/${out.unitTests.total}, integration ${out.integration.passed}/${out.integration.total}`);
