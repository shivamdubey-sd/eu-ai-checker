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
const good = read('build/integration-good.json');
const bad = read('build/integration-bad.json');
if (good || bad) out.integration = { total: (good?.total ?? 0) + (bad?.total ?? 0), passed: (good?.passed ?? 0) + (bad?.passed ?? 0), adversarialTotal: bad?.total ?? 0, adversarialPassed: bad?.passed ?? 0 };
out.integration ??= { total: 0, passed: 0, adversarialTotal: 0, adversarialPassed: 0 };
out.generatedAt = new Date().toISOString();
fs.writeFileSync('src/data/eval-results.json', JSON.stringify(out, null, 2) + '\n');
console.log(`Rules ${out.rules.passed}/${out.rules.total}, unit ${out.unitTests.passed}/${out.unitTests.total}, integration ${out.integration.passed}/${out.integration.total}`);
