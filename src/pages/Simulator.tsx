import { ArrowRight, ExternalLink, Minus, Plus, RotateCcw, Save, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { classify } from '@shared/engine/classify';
import { ANNEX_III_USE_CASES, getFact, setFact } from '@shared/engine/catalog';
import { SCENARIOS } from '@shared/engine/scenarios';
import type { ClassificationResult, Facts } from '@shared/engine/types';
import { Button, DeterminationTag, InfoNote, PageHeader, Panel, ProvisionChip, RiskBadge, Select } from '@/components/ui';
import { AllowanceNote, aiLive, exhausted, useAllowance } from '@/components/Allowance';
import { demoLabel, useDemo } from '@/lib/demo';
import { DEMO_SIMULATIONS, applyLever as applyDemoLever, simulationFacts } from '@shared/demo/definitions';
import { ActivityTimeline } from '@/components/Trace';
import { ApiError, api, type SimulateResponse } from '@/lib/api';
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

const applyLever = applyDemoLever;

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
  const allowance = useAllowance();
  const DEMO = useDemo();
  const [explain, setExplain] = useState<SimulateResponse | null>(null);
  const [explainErr, setExplainErr] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const material = baseResult.category !== result.category || diff.added.length > 0 || diff.removed.length > 0;
  const live = aiLive(allowance);
  // A pre-generated explanation exists for this exact before/after pair (demonstration scenarios).
  const demoSim = DEMO_SIMULATIONS.find((d) => {
    const { before, after } = simulationFacts(d);
    return JSON.stringify(before) === JSON.stringify(base.facts) && JSON.stringify(after) === JSON.stringify(facts);
  });
  const demoExplain = demoSim ? DEMO.simulations[demoSim.id] : undefined;
  const shown = explain ?? (!live ? demoExplain ?? null : null);
  function loadDemo(id: string) {
    const d = DEMO_SIMULATIONS.find((x) => x.id === id)!;
    setBaseId(`scn:${d.base}`);
    setFacts(simulationFacts(d).after);
  }
  useEffect(() => {
    setExplain(null);
    setExplainErr(null);
  }, [facts, baseId]);

  async function runExplain() {
    setExplaining(true);
    setExplainErr(null);
    try {
      const change = changed.map((c) => `${c.label}: ${c.options.find((o) => o.value === leverValue(base.facts, c.path))?.label ?? '?'} → ${c.options.find((o) => o.value === leverValue(facts, c.path))?.label ?? '?'}`).join('; ');
      setExplain(await api.simulate(base.facts, facts, change));
    } catch (e) {
      setExplainErr(e instanceof ApiError ? e.message : 'The AI explanation is unavailable right now. The comparison above is unaffected.');
    } finally {
      setExplaining(false);
    }
  }

  return (
    <>
      <PageHeader title="What-if simulator" description="Change how a system is designed or deployed and compare the regulatory consequences before you build. The comparison is deterministic, instant and unlimited; an optional AI explanation cites the regulation text." />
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
          {changed.length > 0 && (
            <Panel title="Why it changes" action={<span className="text-[12.5px] text-muted">Live AI, grounded in the regulation text</span>}>
              {!shown && (
                <div className="flex flex-col gap-2 items-start">
                  <p className="text-[14px] text-ink-2 max-w-2xl">{material ? 'Ask the model to explain this delta for a product team: what drives it, with quoted provisions, and what to change in the product. It cannot alter the rule engine’s result.' : 'These changes do not alter the classification or obligations, so there is nothing for the model to explain.'}</p>
                  {material && (
                    <Button variant="primary" size="sm" onClick={runExplain} loading={explaining} disabled={exhausted(allowance, 'simulation')} icon={<Sparkles className="size-3.5" />}>Explain this change</Button>
                  )}
                  {material && <AllowanceNote kind="simulation" />}
                  {explainErr && <p className="text-[13px] text-prohibited">{explainErr}</p>}
                </div>
              )}
              {shown?.explanation && (
                <div className="flex flex-col gap-4">
                  {!explain && <InfoNote>{demoLabel()}</InfoNote>}
                  <p className="text-[15px]">{shown.explanation.summary}</p>
                  {shown.explanation.drivers.length > 0 && (
                    <ul className="flex flex-col gap-3">
                      {shown.explanation.drivers.map((d) => (
                        <li key={d.chunk_id + d.point} className="text-[14px]">
                          <p>{d.point}</p>
                          <blockquote className="mt-1 border-l-2 border-cite pl-3 text-[13.5px] text-ink-2">“{d.quote}”{' '}
                            <a href={d.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-cite font-semibold whitespace-nowrap">{d.label}<ExternalLink className="size-3" aria-hidden /></a>
                          </blockquote>
                        </li>
                      ))}
                    </ul>
                  )}
                  {shown.explanation.productActions.length > 0 && (
                    <div>
                      <div className="text-[13px] font-semibold mb-1">Product actions</div>
                      <ul className="list-disc pl-5 text-[14px] text-ink-2 flex flex-col gap-1">{shown.explanation.productActions.map((a) => <li key={a}>{a}</li>)}</ul>
                    </div>
                  )}
                  {shown.explanation.uncertainties.length > 0 && (
                    <InfoNote>{shown.explanation.uncertainties.join(' ')}</InfoNote>
                  )}
                  {shown.explanation.rejected > 0 && <p className="text-[12.5px] text-muted">{shown.explanation.rejected} point{shown.explanation.rejected > 1 ? 's' : ''} removed because the quoted text could not be verified.</p>}
                  <details className="text-[13px]"><summary className="cursor-pointer text-ink-2">How this was produced</summary><div className="mt-2"><ActivityTimeline steps={shown.trace} /></div></details>
                </div>
              )}
              {shown && !shown.explanation && <p className="text-[14px] text-ink-2">{shown.note}</p>}
            </Panel>
          )}
          <Panel title="Try these">
            <ul className="grid md:grid-cols-2 gap-3 text-[14px] text-ink-2">
              {DEMO_SIMULATIONS.map((d) => (
                <li key={d.id}>
                  <button onClick={() => loadDemo(d.id)} className="text-left w-full h-full px-3 py-2.5 rounded-[var(--radius-control)] border border-line hover:border-brand bg-surface">
                    <strong className="text-ink block">{d.title}</strong>
                    <span>{d.hint}</span>
                  </button>
                </li>
              ))}
              <li>Mark a deployer as a public body to see when a fundamental rights impact assessment is needed.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
