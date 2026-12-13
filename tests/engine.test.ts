import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { classify } from '../shared/engine/classify';
import { SCENARIOS } from '../shared/engine/scenarios';
import { computeReadiness } from '../shared/engine/readiness';
import { ALL_OBLIGATIONS } from '../shared/engine/obligations';
import { provisionLabel } from '../shared/regulatory/sources';

const TODAY = '2026-12-12';

describe('rule engine: evaluation scenarios', () => {
  for (const s of SCENARIOS) {
    it(`${s.id}: ${s.expected.category}`, () => {
      const r = classify(s.facts, TODAY);
      expect(r.category).toBe(s.expected.category);
      if (s.expected.determination) expect(r.determination).toBe(s.expected.determination);
      if (s.expected.route) expect(r.highRiskRoute).toBe(s.expected.route);
      const ids = r.obligations.map((o) => o.id);
      for (const id of s.expected.obligationsInclude ?? []) expect(ids).toContain(id);
      for (const id of s.expected.obligationsExclude ?? []) expect(ids).not.toContain(id);
      for (const p of s.expected.asksAbout ?? []) expect(r.missing.map((m) => m.path)).toContain(p);
      // explainability invariant: every rule step cites at least one provision
      for (const st of r.steps) expect(st.provisions.length).toBeGreaterThan(0);
    });
  }
});

describe('rule engine invariants', () => {
  it('never returns a determined result while blocking questions remain', () => {
    for (const s of SCENARIOS) {
      const r = classify(s.facts, TODAY);
      if (r.missing.some((m) => m.priority === 'blocking')) expect(r.determination).not.toBe('determined');
    }
  });
  it('high-risk Annex I obligations apply from 2 Aug 2028, Annex III from 2 Dec 2027', () => {
    const a1 = classify(SCENARIOS.find((s) => s.id === 'medical-device')!.facts, TODAY);
    expect(a1.obligations.find((o) => o.id === 'hr_conformity')!.appliesFrom).toBe('2028-08-02');
    const a3 = classify(SCENARIOS.find((s) => s.id === 'cv-screening')!.facts, TODAY);
    expect(a3.obligations.find((o) => o.id === 'hr_conformity')!.appliesFrom).toBe('2027-12-02');
  });
  it('labels provisions correctly', () => {
    expect(provisionLabel('art_6.3')).toBe('Article 6(3)');
    expect(provisionLabel('art_5.1.ba')).toBe('Article 5(1), point (ba)');
    expect(provisionLabel('anx_III.4.a')).toBe('Annex III, point 4(a)');
  });
});

describe('readiness score', () => {
  const obs = ALL_OBLIGATIONS.filter((o) => ['hr_risk_management', 'hr_qms'].includes(o.id)); // weights 3 and 2
  it('is null with nothing applicable and 0 when nothing started', () => {
    expect(computeReadiness([], {}).score).toBeNull();
    expect(computeReadiness(obs, {}).score).toBe(0);
  });
  it('weights by criticality', () => {
    const r = computeReadiness(obs, { hr_risk_management: { status: 'implemented', evidence: {} } });
    expect(r.score).toBe(Math.round(((3 * 0.75) / 5) * 100));
  });
  it('caps verified without full evidence at implemented', () => {
    const r = computeReadiness(obs, { hr_qms: { status: 'verified', evidence: {} } });
    expect(r.rows.find((x) => x.obligationId === 'hr_qms')!.capped).toBe(true);
    expect(r.score).toBe(Math.round(((2 * 0.75) / 5) * 100));
  });
  it('excludes not-applicable obligations from the denominator', () => {
    const r = computeReadiness(obs, { hr_qms: { status: 'not_applicable', evidence: {}, justification: 'x' }, hr_risk_management: { status: 'verified', evidence: { risk_register: { provided: true }, test_plan: { provided: true } } } });
    expect(r.score).toBe(100);
  });
});

afterAll(() => {
  fs.mkdirSync('build', { recursive: true });
  fs.writeFileSync('build/scenario-tags.json', JSON.stringify(SCENARIOS.map((s) => ({ id: s.id, tags: s.tags }))));
});
