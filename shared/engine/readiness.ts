import type { Obligation } from './types';

// Compliance readiness is deliberately separate from regulatory risk classification.
// Classification answers "which rules apply?"; readiness answers "how far along are we?".
// The score is a transparent weighted average. No LLM is involved in computing it.

export type ObligationStatus = 'not_started' | 'in_progress' | 'implemented' | 'verified' | 'not_applicable';

export const STATUS_CREDIT: Record<ObligationStatus, number | null> = {
  not_started: 0,
  in_progress: 0.25,
  implemented: 0.75,
  verified: 1,
  not_applicable: null,
};

export const STATUS_LABEL: Record<ObligationStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  implemented: 'Implemented',
  verified: 'Verified with evidence',
  not_applicable: 'Not applicable (justified)',
};

export interface ObligationProgress {
  status: ObligationStatus;
  evidence: Record<string, { provided: boolean; note?: string; updatedAt?: string }>;
  justification?: string; // required for not_applicable
  owner?: string;
}

export interface ReadinessBreakdownRow {
  obligationId: string;
  title: string;
  weight: number;
  credit: number | null;
  evidenceProvided: number;
  evidenceTotal: number;
  capped: boolean;
}

export interface Readiness {
  score: number | null; // 0-100, null when nothing applicable
  rows: ReadinessBreakdownRow[];
  evidenceCoverage: number | null; // share of evidence items marked provided
  counts: Record<ObligationStatus, number>;
}

/**
 * Score = sum(weight x credit) / sum(weight) x 100, over applicable obligations.
 * weight = obligation criticality (1-3).
 * Rule: "verified" requires every listed evidence item to be marked provided;
 * otherwise credit is capped at "implemented" (0.75). This prevents self-attested 100%.
 */
export function computeReadiness(obligations: Obligation[], progress: Record<string, ObligationProgress | undefined>): Readiness {
  const counts: Record<ObligationStatus, number> = { not_started: 0, in_progress: 0, implemented: 0, verified: 0, not_applicable: 0 };
  let num = 0;
  let den = 0;
  let evP = 0;
  let evT = 0;
  const rows: ReadinessBreakdownRow[] = obligations.map((o) => {
    const p = progress[o.id];
    const status: ObligationStatus = p?.status ?? 'not_started';
    counts[status]++;
    const provided = o.evidence.filter((e) => p?.evidence?.[e.id]?.provided).length;
    let credit = STATUS_CREDIT[status];
    let capped = false;
    if (status === 'verified' && provided < o.evidence.length) {
      credit = STATUS_CREDIT.implemented;
      capped = true;
    }
    if (credit !== null) {
      num += o.criticality * credit;
      den += o.criticality;
      evP += provided;
      evT += o.evidence.length;
    }
    return { obligationId: o.id, title: o.title, weight: o.criticality, credit, evidenceProvided: provided, evidenceTotal: o.evidence.length, capped };
  });
  return {
    score: den ? Math.round((num / den) * 100) : null,
    rows,
    evidenceCoverage: evT ? Math.round((evP / evT) * 100) : null,
    counts,
  };
}
