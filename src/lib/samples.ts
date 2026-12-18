import { SCENARIOS } from '@shared/engine/scenarios';
import type { ObligationProgress } from '@shared/engine/readiness';
import { applyAnalysis, newSystem } from './derive';
import { getDemo } from './demo';
import type { AISystem } from './model';

// Sample workspace for demos. Facts come from the evaluation scenarios; progress values are
// illustrative and the UI labels every sample system as sample data. AI analyses on samples are
// real production responses recorded once (src/data/demo-ai.json) and labelled as demonstrations;
// nothing is hand-written.

const PICKS: { id: string; owner: string; progress: Record<string, ObligationProgress['status']>; evidence?: string[]; done?: number }[] = [
  { id: 'cv-screening', owner: 'Priya Natarajan, Head of Product', progress: { hr_risk_management: 'in_progress', hr_data_governance: 'implemented', hr_technical_documentation: 'in_progress', hr_human_oversight: 'not_started', hr_qms: 'in_progress', ai_literacy: 'verified' }, evidence: ['datasheet', 'literacy_programme'], done: 2 },
  { id: 'credit-scoring', owner: 'Marc Lefèvre, Credit Risk', progress: { dep_use_per_instructions: 'implemented', dep_human_oversight: 'verified', dep_logs: 'implemented', dep_fria: 'in_progress', dep_explanation: 'not_started', ai_literacy: 'implemented' }, evidence: ['oversight_roster'], done: 3 },
  { id: 'support-chatbot', owner: 'Ana Costa, CX Operations', progress: { t_interaction_disclosure: 'verified', t_synthetic_marking: 'in_progress', ai_literacy: 'implemented' }, evidence: ['ai_disclosure_ux'], done: 1 },
  { id: 'medical-device', owner: 'Dr. Jonas Weber, Regulatory Affairs', progress: { hr_risk_management: 'implemented', hr_technical_documentation: 'in_progress', hr_qms: 'verified', hr_post_market: 'in_progress' }, evidence: ['qms_manual'], done: 2 },
  { id: 'hr-profiling-unknown', owner: 'Sam Okafor, People Analytics', progress: {}, done: 0 },
  { id: 'recommendation-engine', owner: 'Lea Hoffmann, Data Science', progress: { ai_literacy: 'in_progress' }, done: 0 },
];

export function buildSampleWorkspace(): AISystem[] {
  return PICKS.map((p) => {
    const sc = SCENARIOS.find((s) => s.id === p.id)!;
    const meta = Object.fromEntries(Object.keys(flatten(sc.facts)).map((k) => [k, { source: 'template' as const }]));
    let sys = newSystem({ name: sc.title, description: sc.description, summary: sc.description, facts: sc.facts, meta, isSample: true, owner: p.owner });
    for (const [oid, status] of Object.entries(p.progress)) {
      const ob = sys.result.obligations.find((o) => o.id === oid);
      if (!ob) continue;
      const evidence: ObligationProgress['evidence'] = {};
      for (const e of ob.evidence) if (status === 'verified' || p.evidence?.includes(e.id)) evidence[e.id] = { provided: true, note: 'Sample evidence', updatedAt: sys.createdAt };
      sys.progress[oid] = { status, evidence, owner: p.owner.split(',')[0] };
    }
    const DEMO = getDemo();
    const demo = DEMO.analyses[p.id];
    if (demo) {
      sys = applyAnalysis(sys, demo);
      if (sys.analysis) sys.analysis = { ...sys.analysis, demo: true, generatedAt: DEMO.generatedAt ?? sys.analysis.generatedAt };
    }
    sys.actions = sys.actions.map((a, i) => ({ ...a, owner: p.owner.split(',')[0], status: i < (p.done ?? 0) ? 'done' : i === (p.done ?? 0) ? 'doing' : 'todo' }));
    sys.risks = sys.risks.map((r) => ({ ...r, owner: p.owner.split(',')[0] }));
    return sys;
  });
}

function flatten(o: object, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, flatten(v, key));
    else out[key] = v;
  }
  return out;
}
