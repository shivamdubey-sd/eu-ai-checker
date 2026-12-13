import { ArrowRight, Minus, Plus, RotateCcw, Save } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { classify } from '@shared/engine/classify';
import { ANNEX_III_USE_CASES, getFact, setFact } from '@shared/engine/catalog';
import { SCENARIOS } from '@shared/engine/scenarios';
import type { ClassificationResult, Facts } from '@shared/engine/types';
import { Button, DeterminationTag, InfoNote, PageHeader, Panel, ProvisionChip, RiskBadge, Select } from '@/components/ui';
import { newSystem } from '@/lib/derive';
import { ROLE_OPTIONS, fmtDate } from '@/lib/format';
import { useStore } from '@/lib/store';

const TRI = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unknown', label: 'Unknown' }];

const LEVERS: { path: string; label: string; options: { value: string; label: string }[]; help: string }[] = [
  { path: 'role', label: 'Your role', options: ROLE_OPTIONS, help: 'Building versus buying changes who carries which duties.' },
  { path: 'annexIIIUseCase', label: 'Use case', options: [{ value: '__none', label: 'No Annex III use case' }, ...ANNEX_III_USE_CASES.map((u) => ({ value: u.id, label: u.label }))], help: 'The intended purpose decides whether Annex III applies.' },
  { path: 'profiling', label: 'Profiles individuals', options: TRI, help: 'Profiling removes the Article 6(3) way out.' },
  { path: 'derogation.preparatoryTask', label: 'Only prepares a human decision', options: TRI, help: 'A preparatory task can take an Annex III system out of high-risk.' },
  { path: 'derogation.narrowProceduralTask', label: 'Only a narrow procedural task', options: TRI, help: 'For example de-duplicating or formatting records.' },
  { path: 'transparency.interactsWithPeople', label: 'Chat or voice interface', options: TRI, help: 'Triggers the AI-interaction disclosure.' },
  { path: 'transparency.generatesSyntheticContent', label: 'Generates content', options: TRI, help: 'Triggers machine-readable marking.' },
  { path: 'deployerContext.publicBodyOrPublicService', label: 'Public body or public service', options: TRI, help: 'Adds a fundamental rights impact assessment for deployers.' },
  { path: 'euNexus', label: 'Used in the EU', options: TRI, help: 'No EU market, use or output means out of scope.' },
];

function leverValue(f: Facts, path: string) {
  if (path === 'annexIIIUseCase') return f.annexIIIArea === 'none' ? '__none' : f.annexIIIUseCase || '__none';
  return String(getFact(f, path));
}

function applyLever(f: Facts, path: string, v: string): Facts {
  if (path === 'annexIIIUseCase') {
    if (v === '__none') return { ...setFact(f, 'annexIIIArea', 'none'), annexIIIUseCase: '' };
    const uc = ANNEX_III_USE_CASES.find((u) => u.id === v)!;
    return setFact(setFact(f, 'annexIIIArea', uc.area), 'annexIIIUseCase', uc.id);
  }
  return setFact(f, path, v);
}

function Column({ title, r, diff }: { title: string; r: ClassificationResult; diff?: { added: string[]; removed: string[] } }) {
  const next = r.deadlines.find((d) => d.relevant && !d.passed);
  return (
    <Panel title={title} dashed={r.determination !== 'determined'}>
      <div className="flex flex-wrap gap-2 items-center"><RiskBadge category={r.category} provisional={r.determination !== 'determined'} /><DeterminationTag d={r.determination} /></div>
      <p className="text-[14px] mt-3 min-h-[42px]">{r.headline}</p>
      <dl className="grid grid-cols-2 gap-3 mt-4 text-[13.5px]">
        <div><dt className="text-muted">Obligations</dt><dd className="font-display text-[22px] font-bold tabular">{r.obligations.length}</dd></div>
        <div><dt className="text-muted">Next deadline</dt><dd className="font-semibold mt-1.5">{next ? fmtDate(next.date) : 'None'}</dd></div>
      </dl>
      {diff && (diff.added.length > 0 || diff.removed.length > 0) && (
        <div className="mt-4 flex flex-col gap-1.5">
          {diff.added.map((t) => <div key={t} className="text-[13.5px] flex gap-2"><Plus className="size-4 text-high shrink-0" aria-label="Added" />{t}</div>)}
          {diff.removed.map((t) => <div key={t} className="text-[13.5px] flex gap-2 text-ink-2"><Minus className="size-4 text-minimal shrink-0" aria-label="Removed" />{t}</div>)}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 mt-4">
        {[...new Map(r.steps.filter((s) => s.outcome === 'triggered').flatMap((s) => s.provisions).map((p) => [p.id, p])).values()].slice(0, 6).map((p) => <ProvisionChip key={p.id} p={p} />)}
      </div>
    </Panel>
  );
}

export default function Simulator() {
  const { systems, save } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const sources = [...systems.map((s) => ({ id: s.id, label: s.name, facts: s.facts })), ...SCENARIOS.filter((s) => s.facts.intendedPurpose).map((s) => ({ id: `scn:${s.id}`, label: `Example: ${s.title}`, facts: s.facts }))];
  const [baseId, setBaseId] = useState(params.get('system') ?? sources[0]?.id ?? '');
  const base = sources.find((s) => s.id === baseId) ?? sources[0];
  const [facts, setFacts] = useState<Facts>(base.facts);
  const baseResult = useMemo(() => classify(base.facts), [base]);
  const result = useMemo(() => classify(facts), [facts]);
  const baseIds = new Set(baseResult.obligations.map((o) => o.id));
  const nowIds = new Set(result.obligations.map((o) => o.id));
  const diff = { added: result.obligations.filter((o) => !baseIds.has(o.id)).map((o) => o.title), removed: baseResult.obligations.filter((o) => !nowIds.has(o.id)).map((o) => o.title) };
  const changed = LEVERS.filter((l) => leverValue(facts, l.path) !== leverValue(base.facts, l.path));

  return (
    <>
      <PageHeader title="What-if simulator" description="Change how a system is designed or deployed and compare the regulatory consequences before you build. Deterministic and instant: no AI call is made." />
      <div className="grid xl:grid-cols-[360px_1fr] gap-5 items-start">
        <Panel title="Scenario">
          <div data-tour="sim" className="flex flex-col gap-4">
            <label className="block">
              <span className="text-[13px] font-semibold block mb-1">Start from</span>
              <Select ariaLabel="Base system" value={base.id} onChange={(v) => { setBaseId(v); setFacts((sources.find((s) => s.id === v) ?? sources[0]).facts); }} options={sources.map((s) => ({ value: s.id, label: s.label }))} />
            </label>
            {LEVERS.map((l) => (
              <label key={l.path} className="block">
                <span className="text-[13px] font-semibold block mb-1">{l.label}{changed.includes(l) && <span className="ml-1.5 text-[11.5px] text-brand">changed</span>}</span>
                <Select ariaLabel={l.label} value={leverValue(facts, l.path)} onChange={(v) => setFacts((f) => applyLever(f, l.path, v))} options={l.options} className="h-9 text-[13.5px]" />
                <span className="text-[12px] text-muted">{l.help}</span>
              </label>
            ))}
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setFacts(base.facts)} icon={<RotateCcw className="size-3.5" />}>Reset</Button>
              <Button size="sm" disabled={!changed.length} icon={<Save className="size-3.5" />} onClick={() => { const s = newSystem({ name: `${base.label.replace('Example: ', '')} (scenario)`, description: `What-if scenario: ${changed.map((c) => c.label).join(', ')} changed.`, facts: { ...facts, systemName: `${base.label} (scenario)` }, meta: {} }); save(s, { type: 'system_created', summary: `Saved what-if scenario ${s.name}`, payload: { changed: changed.map((c) => c.path) } }); nav(`/app/systems/${s.id}`); }}>Save as new system</Button>
            </div>
          </div>
        </Panel>
        <div className="flex flex-col gap-5 min-w-0">
          <div className="grid lg:grid-cols-[1fr_auto_1fr] gap-4 items-stretch">
            <Column title="Current design" r={baseResult} />
            <div className="hidden lg:grid place-items-center text-muted"><ArrowRight className="size-5" aria-hidden /></div>
            <Column title={changed.length ? `Scenario (${changed.length} change${changed.length > 1 ? 's' : ''})` : 'Scenario (no changes yet)'} r={result} diff={diff} />
          </div>
          {changed.length > 0 && baseResult.category !== result.category && (
            <InfoNote tone="brand">This change moves the system from <strong>{baseResult.category.replace('_', ' ')}</strong> to <strong>{result.category.replace('_', ' ')}</strong>. Design decisions like this are cheapest to make before build. Confirm with counsel before relying on them.</InfoNote>
          )}
          <Panel title="Try these">
            <ul className="grid md:grid-cols-2 gap-3 text-[14px] text-ink-2">
              <li>Start from <strong className="text-ink">TalentRank CV screening</strong>, set profiling to No and “Only prepares a human decision” to Yes. Profiling was what kept the derogation unavailable.</li>
              <li>Start from <strong className="text-ink">Consumer credit decisioning</strong> and change the role to Provider: the conformity assessment and technical documentation duties appear.</li>
              <li>Add a chat interface to any minimal-risk system to see the Article 50 disclosure duty.</li>
              <li>Mark a deployer as a public body to see when a fundamental rights impact assessment is needed.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
