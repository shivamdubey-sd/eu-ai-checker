import clsx from 'clsx';
import { AlertTriangle, BookOpen, Check, Cpu, Database, ListChecks, MinusCircle, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { ProvisionChip } from './ui';
import type { RuleStep } from '@shared/engine/types';
import type { TraceStep } from '@/lib/model';
import { usd } from '@/lib/format';

const KIND_ICON: Record<TraceStep['kind'], typeof Cpu> = { guardrail: ShieldCheck, llm: Sparkles, rules: ListChecks, retrieval: BookOpen, validation: Check, cache: Database };
const KIND_LABEL: Record<TraceStep['kind'], string> = { guardrail: 'Guardrail', llm: 'Model', rules: 'Rules', retrieval: 'Retrieval', validation: 'Validation', cache: 'Cache' };

/** Agent activity timeline: what ran, in what order, with which sources, and whether it passed validation.
 *  Shows outcomes and evidence, never the model's private reasoning. */
export function ActivityTimeline({ steps, running }: { steps: TraceStep[]; running?: string }) {
  const total = steps.reduce((a, s) => a + (s.costUsd ?? 0), 0);
  return (
    <div>
      <ol className="relative">
        {steps.map((s, i) => {
          const Icon = KIND_ICON[s.kind];
          return (
            <li key={`${s.id}-${i}`} className="trace-in relative pl-9 pb-4 last:pb-0" style={{ animationDelay: `${i * 60}ms` }}>
              {i < steps.length - 1 && <span className="absolute left-[13px] top-7 bottom-0 w-px bg-line" aria-hidden />}
              <span className={clsx('absolute left-0 top-0.5 size-[27px] rounded-full grid place-items-center border', s.status === 'warn' ? 'bg-high-tint border-high/30 text-high' : s.status === 'error' ? 'bg-prohibited-tint border-prohibited/30 text-prohibited' : s.status === 'skipped' ? 'bg-neutral-tint border-line text-muted' : 'bg-brand-tint border-brand/20 text-brand')}>
                {s.status === 'warn' ? <AlertTriangle className="size-3.5" /> : s.status === 'skipped' ? <MinusCircle className="size-3.5" /> : s.status === 'error' ? <X className="size-3.5" /> : <Icon className="size-3.5" />}
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-semibold text-[14px]">{s.label}</span>
                <span className="text-[12px] text-muted">{KIND_LABEL[s.kind]}{s.model ? `, ${s.model}` : ''}</span>
                <span className="text-[12px] text-muted tabular ml-auto">{s.ms ? `${(s.ms / 1000).toFixed(1)}s` : ''}{s.costUsd ? `, ${usd(s.costUsd)}` : ''}</span>
              </div>
              <p className="text-[13.5px] text-ink-2 leading-snug mt-0.5">{s.detail}</p>
              {s.sources && s.sources.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {s.sources.slice(0, 8).map((src) => (
                    <span key={src} className="text-[11.5px] font-semibold px-1.5 py-[1px] rounded bg-cite-tint text-cite">{src}</span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
        {running && (
          <li className="relative pl-9 pt-1">
            <span className="absolute left-0 top-0.5 size-[27px] rounded-full grid place-items-center border border-dashed border-brand/40">
              <span className="size-2 rounded-full bg-brand animate-pulse" />
            </span>
            <span className="text-[14px] text-ink-2">{running}</span>
          </li>
        )}
      </ol>
      {total > 0 && <p className="text-[12px] text-muted mt-3 tabular">Model cost for this run: {usd(total)}</p>}
    </div>
  );
}

const OUTCOME: Record<RuleStep['outcome'], { label: string; cls: string }> = {
  triggered: { label: 'Applies', cls: 'text-high bg-high-tint' },
  not_triggered: { label: 'Does not apply', cls: 'text-minimal bg-minimal-tint' },
  uncertain: { label: 'Unresolved', cls: 'text-ink-2 bg-neutral-tint border border-dashed border-line-strong' },
  info: { label: 'In scope', cls: 'text-brand-ink bg-brand-tint' },
};

/** Explainable classification: each rule, the facts it used, its legal basis and the outcome. */
export function DecisionTrace({ steps, evidence }: { steps: RuleStep[]; evidence?: (path: string) => ReactNode }) {
  return (
    <ol className="divide-y divide-line">
      {steps.map((s, i) => (
        <li key={i} className="py-3 first:pt-0 last:pb-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          <div className="text-[14px] font-medium text-ink">{s.question}</div>
          <span className={clsx('text-[12px] font-semibold px-2 py-0.5 rounded h-fit whitespace-nowrap', OUTCOME[s.outcome].cls)}>{OUTCOME[s.outcome].label}</span>
          <div className="col-span-2 text-[13.5px] text-ink-2">{s.note}</div>
          <div className="col-span-2 flex flex-wrap items-center gap-1.5 mt-0.5">
            {s.provisions.map((p) => (
              <ProvisionChip key={p.id} p={p} />
            ))}
            {evidence && s.facts.map((f) => <span key={f.path}>{evidence(f.path)}</span>)}
          </div>
        </li>
      ))}
    </ol>
  );
}
