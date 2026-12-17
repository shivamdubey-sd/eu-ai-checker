import { describe, expect, it } from 'vitest';
import { contradictsEngine } from '../shared/engine/validation';

// The live what-if explanation is withheld when it contradicts the rule engine.
describe('change-explanation consistency guardrail', () => {
  const cases: [string, string, string, boolean][] = [
    ['Removing profiling means the system is no longer high-risk; the derogation may apply.', 'high_risk', 'minimal', false],
    ['Turning on profiling keeps the system high-risk and removes the Article 6(3) route.', 'high_risk', 'high_risk', false],
    ['Without profiling the derogation can apply, so the high-risk requirements fall away.', 'high_risk', 'minimal', false],
    ['This change makes the system minimal risk.', 'minimal', 'high_risk', true],
    ['The system remains high-risk despite the change.', 'high_risk', 'minimal', true],
    ['This is now a prohibited practice.', 'high_risk', 'minimal', true],
  ];
  for (const [summary, before, after, expected] of cases) it(summary, () => expect(contradictsEngine(summary, before, after)).toBe(expected));
});
