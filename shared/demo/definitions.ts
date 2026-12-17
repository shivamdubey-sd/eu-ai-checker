// Inputs for the pre-generated AI demonstrations shown to public visitors while live AI is off.
// scripts/generate-demos.ts runs exactly these through the production API (as administrator) and
// stores the real responses in src/data/demo-ai.json, with the model and date they came from.
import { ANNEX_III_USE_CASES, setFact } from '../engine/catalog';
import { SCENARIOS } from '../engine/scenarios';
import type { Facts } from '../engine/types';

/** Sample systems that get a pre-generated AI analysis (ids from SCENARIOS, as in the sample workspace). */
export const DEMO_ANALYSES = ['cv-screening', 'credit-scoring', 'support-chatbot', 'medical-device', 'hr-profiling-unknown', 'recommendation-engine'];

/** Industry examples on the New assessment page that get a pre-generated extraction (ids from TEMPLATES). */
export const DEMO_EXTRACTIONS = ['recruitment', 'banking', 'healthcare', 'education', 'insurance', 'ecommerce', 'service', 'public'];

export const DEMO_QUESTIONS = [
  'When do the high-risk obligations for Annex III systems start to apply?',
  'What must a deployer of a high-risk AI system do before using it at work?',
  'Is emotion recognition in the workplace allowed under the AI Act?',
  'What does Article 50 require for chatbots and AI-generated content?',
  'When does a deployer need a fundamental rights impact assessment?',
  'What are the maximum fines for using a prohibited AI practice?',
];

export function applyLever(f: Facts, path: string, v: string): Facts {
  if (path === 'annexIIIUseCase') {
    if (v === '__none') return { ...setFact(f, 'annexIIIArea', 'none'), annexIIIUseCase: '' };
    const uc = ANNEX_III_USE_CASES.find((u) => u.id === v)!;
    return setFact(setFact(f, 'annexIIIArea', uc.area), 'annexIIIUseCase', uc.id);
  }
  return setFact(f, path, v);
}

export interface SimDemo {
  id: string;
  base: string; // SCENARIOS id
  changes: [string, string][];
  title: string;
  hint: string;
}

export const DEMO_SIMULATIONS: SimDemo[] = [
  { id: 'cv-derogation', base: 'cv-screening', changes: [['profiling', 'no'], ['derogation.preparatoryTask', 'yes']], title: 'TalentRank CV screening: stop profiling, only prepare a human decision', hint: 'Profiling was what kept the Article 6(3) derogation unavailable.' },
  { id: 'credit-provider', base: 'credit-scoring', changes: [['role', 'provider']], title: 'Consumer credit decisioning: build it in-house instead of buying', hint: 'Becoming the provider brings conformity assessment and technical documentation duties.' },
  { id: 'reco-chat', base: 'recommendation-engine', changes: [['transparency.interactsWithPeople', 'yes']], title: 'Recommendation engine: add a chat interface', hint: 'Direct interaction with people triggers the Article 50 disclosure duty.' },
];

export function simulationFacts(d: SimDemo): { before: Facts; after: Facts } {
  const before = SCENARIOS.find((s) => s.id === d.base)!.facts;
  return { before, after: d.changes.reduce((f, [p, v]) => applyLever(f, p, v), before) };
}
