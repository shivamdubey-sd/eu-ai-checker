import { classify } from '@shared/engine/classify';
import { computeReadiness } from '@shared/engine/readiness';
import type { FactMeta, Facts } from '@shared/engine/types';
import type { Action, AISystem, Risk } from './model';
import type { AnalyzeResponse } from './api';
import { uid } from './format';

/** Deterministic baseline plan: one action per applicable obligation, due 90 days before it applies. */
export function baselineActions(result: AISystem['result'], existing: Action[] = []): Action[] {
  const have = new Set(existing.map((a) => a.obligationId));
  return result.obligations
    .filter((o) => !have.has(o.id))
    .map((o) => {
      const due = new Date(`${o.appliesFrom}T00:00:00Z`);
      due.setUTCDate(due.getUTCDate() - 90);
      const today = new Date().toISOString().slice(0, 10);
      const dueIso = due.toISOString().slice(0, 10);
      return {
        id: uid('a_'),
        title: o.title,
        obligationId: o.id,
        rationale: o.summary,
        priority: o.criticality === 3 ? 'P1' : o.criticality === 2 ? 'P2' : 'P3',
        effort: o.criticality === 3 ? 'L' : 'M',
        owner: '',
        due: dueIso < today ? addDays(today, 30) : dueIso,
        status: 'todo',
        origin: 'baseline',
      } satisfies Action;
    });
}

/** Risks the engine can state without an LLM: decisive classification outcomes. */
export function engineRisks(result: AISystem['result']): Risk[] {
  const out: Risk[] = [];
  if (result.category === 'prohibited')
    out.push({ id: uid('r_'), title: 'Prohibited AI practice', description: 'The described use matches an Article 5 prohibition. Continuing exposes the organisation to the highest fine tier.', likelihood: 3, impact: 3, owner: '', status: 'open', origin: 'engine' });
  if (result.category === 'high_risk')
    out.push({ id: uid('r_'), title: 'Non-conformity at application date', description: `High-risk obligations apply from ${result.obligations[0]?.appliesFrom ?? 'the application date'}. Missing controls at that date mean the system cannot lawfully be placed on the market or used.`, likelihood: 2, impact: 3, owner: '', status: 'open', origin: 'engine' });
  if (result.determination !== 'determined')
    out.push({ id: uid('r_'), title: 'Classification not yet confirmed', description: `${result.missing.length} open question(s) could change the regulatory category and the obligations that apply.`, likelihood: 2, impact: 2, owner: '', status: 'open', origin: 'engine' });
  return out;
}

export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function newSystem(init: { name: string; description: string; summary?: string; facts: Facts; meta: Record<string, FactMeta>; isSample?: boolean; owner?: string }): AISystem {
  const now = new Date().toISOString();
  const result = classify(init.facts);
  return {
    id: uid('s_'),
    name: init.name,
    createdAt: now,
    updatedAt: now,
    isSample: init.isSample,
    description: init.description,
    summary: init.summary ?? '',
    owner: init.owner ?? '',
    facts: init.facts,
    meta: init.meta,
    result,
    progress: {},
    actions: baselineActions(result),
    risks: engineRisks(result),
  };
}

/** Re-run the rules after facts change; keep progress, add actions for newly applicable obligations. */
export function reclassify(s: AISystem, facts: Facts, meta: Record<string, FactMeta>): AISystem {
  const result = classify(facts);
  const applicable = new Set(result.obligations.map((o) => o.id));
  const actions = [...s.actions.filter((a) => a.origin === 'manual' || applicable.has(a.obligationId)), ...baselineActions(result, s.actions)];
  return { ...s, facts, meta, result, actions, updatedAt: new Date().toISOString() };
}

export function readinessOf(s: AISystem) {
  return computeReadiness(s.result.obligations, s.progress);
}

/** Merge a validated AI analysis into a system: AI actions replace baseline actions for the same obligation. */
export function applyAnalysis(s: AISystem, r: AnalyzeResponse): AISystem {
  const aiActions: Action[] = r.analysis.remediation.map((x) => {
    const ob = r.result.obligations.find((o) => o.id === x.obligation_id);
    const due = ob ? addDays(ob.appliesFrom, x.priority === 'P1' ? -180 : x.priority === 'P2' ? -120 : -60) : addDays(new Date().toISOString().slice(0, 10), 90);
    const today = new Date().toISOString().slice(0, 10);
    return { id: uid('a_'), title: x.action, obligationId: x.obligation_id, rationale: x.rationale, priority: x.priority, effort: x.effort, owner: x.suggested_owner, due: due < today ? addDays(today, 30) : due, status: 'todo', origin: 'ai' };
  });
  const covered = new Set(aiActions.map((a) => a.obligationId));
  const kept = s.actions.filter((a) => a.origin !== 'baseline' || !covered.has(a.obligationId) || a.status !== 'todo');
  const aiRisks: Risk[] = r.analysis.risks.map((x) => ({ id: uid('r_'), title: x.title, description: x.description, likelihood: x.likelihood as 1 | 2 | 3, impact: x.impact as 1 | 2 | 3, owner: '', status: 'open', obligationId: x.obligation_id, origin: 'ai' }));
  return {
    ...s,
    result: r.result,
    analysis: { draft: r.analysis, sources: r.sources, issues: r.validation.issues, generatedAt: new Date().toISOString(), costUsd: r.costUsd, trace: r.trace },
    actions: [...aiActions, ...kept],
    risks: [...s.risks.filter((x) => x.origin !== 'ai'), ...aiRisks],
  };
}
