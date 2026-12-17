import type { ClassificationResult, FactMeta, Facts, MissingFact, RiskCategory } from '@shared/engine/types';
import type { ObligationProgress } from '@shared/engine/readiness';
import type { AssessmentDraft } from '@shared/engine/validation';

export interface TraceStep {
  id: string;
  label: string;
  kind: 'guardrail' | 'llm' | 'rules' | 'retrieval' | 'validation' | 'cache';
  status: 'ok' | 'warn' | 'skipped' | 'error';
  detail: string;
  ms: number;
  model?: string;
  tokens?: { input: number; output: number; cacheRead: number };
  costUsd?: number;
  sources?: string[];
}

export interface SourceRef {
  chunk_id: string;
  label: string;
  title: string;
  url: string;
  binding: 'operative' | 'recital';
  excerpt: string;
}

export interface Action {
  id: string;
  title: string;
  obligationId: string;
  rationale: string;
  priority: 'P1' | 'P2' | 'P3';
  effort: 'S' | 'M' | 'L';
  owner: string;
  due: string; // ISO date
  status: 'todo' | 'doing' | 'done';
  origin: 'ai' | 'baseline' | 'manual';
}

export interface Risk {
  id: string;
  title: string;
  description: string;
  likelihood: 1 | 2 | 3;
  impact: 1 | 2 | 3;
  owner: string;
  status: 'open' | 'mitigating' | 'accepted' | 'closed';
  obligationId?: string;
  origin: 'ai' | 'engine' | 'manual';
}

export interface Analysis {
  draft: AssessmentDraft;
  sources: SourceRef[];
  issues: string[];
  generatedAt: string;
  costUsd: number;
  trace: TraceStep[];
  /** Pre-generated demonstration attached to a sample system, not a run for this user. */
  demo?: boolean;
}

export interface Override {
  category: RiskCategory;
  justification: string;
  by: string;
  at: string;
}

export interface AISystem {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
  description: string;
  summary: string;
  owner: string;
  facts: Facts;
  meta: Record<string, FactMeta>;
  result: ClassificationResult;
  questions?: (MissingFact & { generic?: string })[];
  extractionTrace?: TraceStep[];
  injectionDetected?: boolean;
  analysis?: Analysis;
  override?: Override;
  review?: { by: string; at: string; note: string };
  progress: Record<string, ObligationProgress>;
  actions: Action[];
  risks: Risk[];
}

export interface AuditEvent {
  id: string;
  ts: string;
  type:
    | 'system_created'
    | 'facts_edited'
    | 'question_answered'
    | 'classification_changed'
    | 'analysis_generated'
    | 'override_recorded'
    | 'review_signed'
    | 'obligation_updated'
    | 'evidence_updated'
    | 'action_updated'
    | 'risk_updated'
    | 'report_exported'
    | 'system_deleted'
    | 'workspace_imported';
  systemId?: string;
  systemName?: string;
  summary: string;
  payload: Record<string, unknown>;
  hash: string;
  prevHash: string | null;
}

export const effectiveCategory = (s: AISystem): RiskCategory => s.override?.category ?? s.result.category;
