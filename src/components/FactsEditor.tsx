import clsx from 'clsx';
import { Quote } from 'lucide-react';
import { ANNEX_III_AREAS, ANNEX_III_USE_CASES, SECTORS, getFact } from '@shared/engine/catalog';
import type { FactMeta, Facts } from '@shared/engine/types';
import { ROLE_OPTIONS } from '@/lib/format';
import { Select } from './ui';

const TRI = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'Not stated' },
];

export interface FactField {
  path: string;
  label: string;
  options: { value: string; label: string }[];
  group: string;
}

export const FACT_FIELDS: FactField[] = [
  { group: 'Context', path: 'role', label: 'Your organisation’s role', options: ROLE_OPTIONS },
  { group: 'Context', path: 'sector', label: 'Sector', options: SECTORS.map((s) => ({ value: s.id, label: s.label })) },
  { group: 'Context', path: 'euNexus', label: 'Offered or used in the EU', options: TRI },
  { group: 'Context', path: 'isAISystem', label: 'Infers outputs with some autonomy (AI system)', options: TRI },
  { group: 'High-risk', path: 'annexIIIArea', label: 'Annex III area', options: [{ value: 'none', label: 'None of these areas' }, ...ANNEX_III_AREAS.map((a) => ({ value: a.id, label: a.label })), { value: 'unknown', label: 'Not stated' }] },
  { group: 'High-risk', path: 'annexIIIUseCase', label: 'Annex III use case', options: [{ value: '', label: 'Not selected' }, ...ANNEX_III_USE_CASES.map((u) => ({ value: u.id, label: u.label }))] },
  { group: 'High-risk', path: 'profiling', label: 'Profiles individuals', options: TRI },
  { group: 'High-risk', path: 'derogation.narrowProceduralTask', label: 'Only a narrow procedural task', options: TRI },
  { group: 'High-risk', path: 'derogation.preparatoryTask', label: 'Only a preparatory task; a person decides', options: TRI },
  { group: 'High-risk', path: 'annexI.safetyComponentOrProduct', label: 'Safety component of a regulated product', options: TRI },
  { group: 'High-risk', path: 'annexI.thirdPartyConformityAssessment', label: 'Product needs third-party conformity assessment', options: TRI },
  { group: 'Transparency', path: 'transparency.interactsWithPeople', label: 'People interact with it directly', options: TRI },
  { group: 'Transparency', path: 'transparency.generatesSyntheticContent', label: 'Generates text, images, audio or video', options: TRI },
  { group: 'Transparency', path: 'transparency.deepfake', label: 'Produces deepfakes', options: TRI },
  { group: 'Transparency', path: 'transparency.emotionRecognitionOrBiometricCategorisation', label: 'Emotion recognition or biometric categorisation', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.socialScoring', label: 'Social scoring', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.manipulation', label: 'Harmful manipulation', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.exploitVulnerabilities', label: 'Exploits vulnerabilities', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.emotionRecognitionWorkEducation', label: 'Emotion recognition at work or school', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.biometricCategorisationSensitive', label: 'Infers sensitive traits from biometrics', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.facialImageScraping', label: 'Untargeted facial image scraping', options: TRI },
  { group: 'Prohibited practices', path: 'prohibited.nonConsensualIntimateImagery', label: 'Non-consensual intimate imagery', options: TRI },
  { group: 'General-purpose AI', path: 'gpai.providesGPAIModel', label: 'You provide a general-purpose model', options: TRI },
  { group: 'General-purpose AI', path: 'gpai.systemicRisk', label: 'Model has systemic risk', options: TRI },
  { group: 'Deployment', path: 'deployerContext.publicBodyOrPublicService', label: 'Public body or public service', options: TRI },
  { group: 'Deployment', path: 'automationLevel', label: 'Automation level', options: [{ value: 'advisory', label: 'Advisory only' }, { value: 'human_in_the_loop', label: 'Human approves each decision' }, { value: 'fully_automated', label: 'Fully automated' }, { value: 'unknown', label: 'Not stated' }] },
  { group: 'Deployment', path: 'humanOversight', label: 'Human oversight', options: [{ value: 'meaningful', label: 'Meaningful' }, { value: 'limited', label: 'Limited' }, { value: 'none', label: 'None' }, { value: 'unknown', label: 'Not stated' }] },
];

export function SourceTag({ meta }: { meta?: FactMeta }) {
  if (!meta) return <span className="text-[11.5px] text-muted">Not stated</span>;
  const label = meta.source === 'answer' ? 'Your answer' : meta.source === 'manual_edit' ? 'Edited by you' : meta.source === 'template' ? 'Template' : meta.evidence ? 'From your text' : 'Inferred';
  return (
    <span className={clsx('inline-flex items-center gap-1 text-[11.5px] font-semibold px-1.5 py-[1px] rounded', meta.source === 'description' && !meta.evidence ? 'bg-neutral-tint text-ink-2 border border-dashed border-line-strong' : 'bg-brand-tint text-brand-ink')} title={meta.evidence ? `“${meta.evidence}”` : undefined}>
      {label}
    </span>
  );
}

export function FactsEditor({ facts, meta, onChange, compact }: { facts: Facts; meta: Record<string, FactMeta>; onChange: (path: string, value: string) => void; compact?: boolean }) {
  const groups = [...new Set(FACT_FIELDS.map((f) => f.group))];
  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => (
        <fieldset key={g} id={`facts-${g.split(' ')[0].toLowerCase()}`} className="scroll-mt-20">
          <legend className="text-[13px] font-semibold text-muted mb-2">{g}</legend>
          <div className="flex flex-col divide-y divide-line border border-line rounded-[var(--radius-control)]">
            {FACT_FIELDS.filter((f) => f.group === g).map((f) => {
              const v = String(getFact(facts, f.path) ?? '');
              const m = meta[f.path];
              const opts = f.path === 'annexIIIUseCase' ? [{ value: '', label: 'Not selected' }, ...ANNEX_III_USE_CASES.filter((u) => u.area === facts.annexIIIArea).map((u) => ({ value: u.id, label: u.label }))] : f.options;
              if (f.path === 'annexIIIUseCase' && (facts.annexIIIArea === 'none' || facts.annexIIIArea === 'unknown')) return null;
              return (
                <div key={f.path} className={clsx('grid gap-2 px-3 py-2.5 items-center', compact ? 'grid-cols-1 sm:grid-cols-[1fr_200px]' : 'grid-cols-1 sm:grid-cols-[1fr_240px]')}>
                  <div className="min-w-0">
                    <div className="text-[14px] text-ink">{f.label}</div>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      <SourceTag meta={m} />
                      {m?.evidence && (
                        <span className="text-[12px] text-ink-2 truncate inline-flex items-center gap-1 min-w-0">
                          <Quote className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">{m.evidence}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <Select ariaLabel={f.label} value={v} onChange={(nv) => onChange(f.path, nv)} options={opts} className={clsx('h-9 text-[13.5px]', v === 'unknown' && 'border-dashed text-ink-2')} />
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
