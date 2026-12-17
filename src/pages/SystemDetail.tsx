import { ArrowLeft, Check, ExternalLink, FileDown, FlaskConical, Pencil, RefreshCw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { setFact } from '@shared/engine/catalog';
import { STATUS_LABEL, type ObligationStatus } from '@shared/engine/readiness';
import type { RiskCategory } from '@shared/engine/types';
import { FactsEditor } from '@/components/FactsEditor';
import { ActionsTable } from '@/components/ActionsTable';
import { RiskMatrix, RisksTable } from '@/components/RisksTable';
import { ActivityTimeline, DecisionTrace } from '@/components/Trace';
import { Button, DeterminationTag, Empty, Field, InfoNote, Meter, Panel, ProvisionChip, RiskBadge, Select, Tabs, Term, inputCls } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { AllowanceNote, aiLive, useAllowance } from '@/components/Allowance';
import { demoLabel } from '@/lib/demo';
import { applyAnalysis, readinessOf, reclassify } from '@/lib/derive';
import { CATEGORY, fmtDate, relDays } from '@/lib/format';
import { effectiveCategory, type AISystem } from '@/lib/model';
import { exportSystemCsv, exportSystemPdf } from '@/lib/report';
import { useStore } from '@/lib/store';

type Tab = 'assessment' | 'obligations' | 'actions' | 'risks' | 'facts' | 'history';

export default function SystemDetail() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { get, save, remove, log, events } = useStore();
  const nav = useNavigate();
  const s = get(id);
  const tab = (params.get('tab') as Tab) ?? 'assessment';
  const setTab = (t: Tab) => setParams((p) => { p.set('tab', t); p.delete('analysis'); p.delete('reason'); return p; }, { replace: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(params.get('analysis') === 'failed' ? params.get('reason') || 'AI analysis is unavailable right now.' : null);

  if (!s)
    return <Empty title="System not found" body="It may have been deleted, or it lives in another browser. Sign in to sync workspaces across devices." action={<Link to="/app/systems" className="text-brand font-semibold">Back to AI systems</Link>} />;

  const readiness = readinessOf(s);
  const cat = effectiveCategory(s);
  const r = s.result;

  async function regenerate(sys: AISystem) {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.analyze(sys.description || sys.facts.intendedPurpose, sys.facts, sys.meta);
      save(applyAnalysis(sys, res), { type: 'analysis_generated', summary: `AI analysis generated: ${res.analysis.gaps.length} gaps, ${res.analysis.remediation.length} actions`, payload: { issues: res.validation.issues.length, costUsd: res.costUsd } });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'AI analysis failed. Your rule-based assessment is unaffected.');
    } finally {
      setBusy(false);
    }
  }

  const history = events.filter((e) => e.systemId === s.id);

  return (
    <>
      <Link to="/app/systems" className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink mb-3"><ArrowLeft className="size-3.5" /> AI systems</Link>
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <RiskBadge category={cat} provisional={r.determination !== 'determined'} />
            <DeterminationTag d={r.determination} />
            {s.override && <span className="text-[12px] font-semibold px-2 py-0.5 rounded border border-line-strong text-ink-2">Reviewer override</span>}
            {s.review && <span className="inline-flex items-center gap-1 text-[12px] font-semibold px-2 py-0.5 rounded bg-minimal-tint text-minimal"><ShieldCheck className="size-3.5" /> Reviewed by {s.review.by}</span>}
            {s.isSample && <span className="text-[12px] px-2 py-0.5 rounded border border-dashed border-line-strong text-ink-2">Sample data</span>}
          </div>
          <h1 className="text-[28px] font-bold leading-tight">{s.name}</h1>
          <p className="text-ink-2 mt-1 max-w-3xl">{s.facts.intendedPurpose}</p>
          <p className="text-[13px] text-muted mt-1">{r.roleLabel}{s.owner ? `, owned by ${s.owner}` : ''}. Updated {fmtDate(s.updatedAt)}.</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Button onClick={() => nav(`/app/simulator?system=${s.id}`)} icon={<FlaskConical className="size-4" />}>What-if</Button>
          <Button onClick={() => { exportSystemPdf(s); log({ type: 'report_exported', summary: `Exported PDF report for ${s.name}`, systemId: s.id, systemName: s.name }); }} icon={<FileDown className="size-4" />}>PDF report</Button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-4 mb-5">
        <div className="panel px-5 py-4">
          <div className="text-[13px] text-ink-2">Regulatory category</div>
          <div className="font-display text-[20px] font-bold mt-1" style={{ color: CATEGORY[cat].fg }}>{CATEGORY[cat].label}</div>
          <div className="text-[12.5px] text-muted mt-0.5">{CATEGORY[cat].description}</div>
        </div>
        <div className="panel px-5 py-4">
          <div className="text-[13px] text-ink-2"><Term k="readiness">Compliance readiness</Term></div>
          <div className="mt-2.5"><Meter value={readiness.score} /></div>
          <div className="text-[12.5px] text-muted mt-1.5">{readiness.counts.verified} verified, {readiness.counts.implemented} implemented, {readiness.counts.in_progress} in progress of {r.obligations.length - readiness.counts.not_applicable} obligations. Evidence coverage {readiness.evidenceCoverage ?? 0}%.</div>
        </div>
        <div className="panel px-5 py-4">
          <div className="text-[13px] text-ink-2">Next deadline for this system</div>
          {(() => {
            const d = r.deadlines.find((x) => x.relevant && !x.passed);
            return d ? (
              <>
                <div className="font-display text-[20px] font-bold mt-1 tabular">{fmtDate(d.date)}</div>
                <div className="text-[12.5px] text-muted mt-0.5">{d.label} ({relDays(d.date)})</div>
              </>
            ) : (
              <div className="text-[14px] text-ink-2 mt-2">No upcoming date-specific obligations.</div>
            );
          })()}
        </div>
      </div>

      <div data-tour="tabs">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'assessment', label: 'Assessment' },
            { id: 'obligations', label: 'Obligations and evidence', count: r.obligations.length },
            { id: 'actions', label: 'Actions', count: s.actions.filter((a) => a.status !== 'done').length },
            { id: 'risks', label: 'Risks', count: s.risks.filter((x) => x.status !== 'closed').length },
            { id: 'facts', label: 'Facts and review' },
            { id: 'history', label: 'History', count: history.length },
          ]}
        />
      </div>

      <div className="mt-5">
        {tab === 'assessment' && <AssessmentTab s={s} busy={busy} err={err} onGenerate={() => regenerate(s)} />}
        {tab === 'obligations' && <ObligationsTab s={s} />}
        {tab === 'actions' && <ActionsTable rows={s.actions.map((a) => ({ a, s }))} onChange={(a) => { save({ ...s, actions: s.actions.map((x) => (x.id === a.id ? a : x)) }, { type: 'action_updated', summary: `Action "${a.title}" set to ${a.status}` }); }} onAdd={(a) => save({ ...s, actions: [a, ...s.actions] }, { type: 'action_updated', summary: `Added action "${a.title}"` })} obligations={r.obligations} />}
        {tab === 'risks' && (
          <div className="grid xl:grid-cols-[1fr_320px] gap-5 items-start">
            <RisksTable rows={s.risks.map((x) => ({ r: x, s }))} onChange={(x) => save({ ...s, risks: s.risks.map((y) => (y.id === x.id ? x : y)) }, { type: 'risk_updated', summary: `Risk "${x.title}" set to ${x.status}` })} onAdd={(x) => save({ ...s, risks: [x, ...s.risks] }, { type: 'risk_updated', summary: `Added risk "${x.title}"` })} />
            <Panel title="Likelihood and impact"><RiskMatrix risks={s.risks} /></Panel>
          </div>
        )}
        {tab === 'facts' && <FactsTab s={s} />}
        {tab === 'history' && (
          <Panel title="Change history">
            {history.length ? (
              <ol className="flex flex-col gap-3">
                {history.map((e) => (
                  <li key={e.id} className="grid grid-cols-[140px_1fr] gap-3 text-[14px]">
                    <span className="text-muted tabular text-[13px]">{new Date(e.ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    <span>{e.summary}</span>
                  </li>
                ))}
              </ol>
            ) : <p className="text-ink-2 text-[14px]">No events yet.</p>}
          </Panel>
        )}
      </div>

      <div className="mt-10 pt-5 border-t border-line flex flex-wrap gap-2 justify-between">
        <Button size="sm" variant="ghost" onClick={() => exportSystemCsv(s)}>Export obligations and actions (CSV)</Button>
        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => { if (confirm(`Delete ${s.name}? This removes it from this workspace.`)) { remove(s.id); nav('/app/systems'); } }}>Delete system</Button>
      </div>
    </>
  );
}

function AssessmentTab({ s, busy, err, onGenerate }: { s: AISystem; busy: boolean; err: string | null; onGenerate: () => void }) {
  const r = s.result;
  const a = s.analysis?.draft;
  const live = aiLive(useAllowance());
  const evidence = (path: string) => {
    const m = s.meta[path];
    return m?.evidence ? <span className="text-[12px] text-ink-2 italic">“{m.evidence}”</span> : null;
  };
  return (
    <div className="grid xl:grid-cols-[1fr_380px] gap-5 items-start">
      <div className="flex flex-col gap-5 min-w-0">
        <Panel title="Result" dashed={r.determination !== 'determined'}>
          <p className="text-[16px] font-medium">{r.headline}</p>
          {s.override && <InfoNote tone="brand">A reviewer recorded <strong>{CATEGORY[s.override.category].label}</strong> on {fmtDate(s.override.at)}: {s.override.justification}</InfoNote>}
          {r.assumptions.length > 0 && (
            <div className="mt-4">
              <div className="text-[13px] font-semibold mb-1">Assumptions</div>
              <ul className="list-disc ml-5 text-[14px] text-ink-2 flex flex-col gap-1">{r.assumptions.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          )}
          {r.missing.length > 0 && (
            <div className="mt-4">
              <div className="text-[13px] font-semibold mb-1">Open questions that could change this result</div>
              <ul className="list-disc ml-5 text-[14px] text-ink-2 flex flex-col gap-1">{r.missing.slice(0, 6).map((m) => <li key={m.path}>{m.question}</li>)}</ul>
              <Link to={`/app/systems/${s.id}?tab=facts`} className="inline-block mt-2 text-[13px] font-semibold text-brand hover:underline">Answer in Facts and review</Link>
            </div>
          )}
        </Panel>

        <Panel title="How this was decided" action={<span className="text-[12.5px] text-muted">Rules engine v{r.engineVersion}</span>}>
          <div data-tour="decision"><DecisionTrace steps={r.steps.filter((x) => x.outcome !== 'not_triggered' || x.rule !== 'transparency')} evidence={evidence} /></div>
        </Panel>

        {a ? (
          <Panel title="AI analysis" action={live ? <Button size="sm" variant="ghost" loading={busy} onClick={onGenerate} icon={<RefreshCw className="size-3.5" />}>Regenerate</Button> : undefined}>
            {s.analysis?.demo && <div className="mb-3"><InfoNote>{demoLabel()}</InfoNote></div>}
            <p className="text-[15px] leading-relaxed">{a.executive_summary}</p>
            <p className="text-[14px] text-ink-2 mt-3">{a.classification_explanation}</p>
            {a.key_points.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2">
                {a.key_points.map((k, i) => (
                  <li key={i} className="text-[14px] flex flex-wrap items-baseline gap-1.5">
                    <Check className="size-3.5 text-minimal translate-y-0.5" aria-hidden /> {k.point}
                    {k.chunk_ids.map((cid) => {
                      const src = s.analysis!.sources.find((x) => x.chunk_id === cid);
                      return src ? <a key={cid} href={src.url} target="_blank" rel="noreferrer" className="text-[12px] font-semibold px-1.5 rounded bg-cite-tint text-cite hover:underline">{src.label}</a> : null;
                    })}
                  </li>
                ))}
              </ul>
            )}
            {a.gaps.length > 0 && (
              <div className="mt-5">
                <div className="text-[13px] font-semibold mb-2">Gaps identified</div>
                <ul className="flex flex-col divide-y divide-line border border-line rounded-[var(--radius-control)]">
                  {a.gaps.map((g, i) => (
                    <li key={i} className="px-3 py-2.5 text-[14px] grid grid-cols-[70px_1fr] gap-3">
                      <span className={`text-[12px] font-semibold h-fit px-1.5 py-0.5 rounded text-center ${g.severity === 'high' ? 'bg-high-tint text-high' : g.severity === 'medium' ? 'bg-transparency-tint text-transparency' : 'bg-neutral-tint text-ink-2'}`}>{g.severity}</span>
                      <div>
                        <div>{g.gap}</div>
                        <div className="text-[12.5px] text-muted mt-0.5">{r.obligations.find((o) => o.id === g.obligation_id)?.title}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {a.limitations.length > 0 && <p className="text-[12.5px] text-muted mt-4">Limitations: {a.limitations.join(' ')}</p>}
            {s.analysis!.issues.length > 0 && <p className="text-[12.5px] text-muted mt-2">{s.analysis!.issues.length} model output item(s) failed validation and were removed before display.</p>}
          </Panel>
        ) : (
          <Panel title="AI analysis">
            <p className="text-[14.5px] text-ink-2">Generate a tailored explanation, gap analysis and remediation plan. The draft is validated: every gap must map to an applicable obligation and every citation to retrieved regulation text.</p>
            {err && <div className="mt-3"><InfoNote tone="warn">{err} The rule-based classification and plan below remain valid.</InfoNote></div>}
            <Button className="mt-4" variant="primary" loading={busy} onClick={onGenerate} disabled={r.category === 'insufficient_information' || !live} icon={<Sparkles className="size-4" />}>Generate analysis</Button>
            <AllowanceNote kind="assessment" className="mt-2" />
          </Panel>
        )}
      </div>

      <aside className="flex flex-col gap-5">
        {(s.analysis?.trace?.length || s.extractionTrace?.length) ? (
          <Panel title="Assessment activity">
            <ActivityTimeline steps={[...(s.extractionTrace ?? []), ...(s.analysis?.trace ?? [])]} />
          </Panel>
        ) : null}
        {s.analysis?.sources?.length ? (
          <Panel title="Regulation text consulted">
            <ul className="flex flex-col gap-2.5">
              {s.analysis.sources.map((src) => (
                <li key={src.chunk_id} className="text-[13.5px]">
                  <a href={src.url} target="_blank" rel="noreferrer" className="font-semibold text-cite hover:underline inline-flex items-center gap-1">{src.label} <ExternalLink className="size-3" /></a>
                  <span className="text-ink-2"> {src.title}</span>
                  {src.binding === 'recital' && <span className="ml-1 text-[11.5px] text-muted">(recital, interpretive)</span>}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
        <Panel title="Key dates">
          <ul className="flex flex-col gap-2.5">
            {r.deadlines.filter((d) => d.relevant).map((d) => (
              <li key={d.date + d.label} className={`text-[13.5px] ${d.passed ? 'text-muted' : ''}`}>
                <div className="font-semibold tabular">{fmtDate(d.date)}{d.passed ? ' (applies now)' : ''}</div>
                <div className="text-ink-2">{d.label}</div>
              </li>
            ))}
          </ul>
        </Panel>
      </aside>
    </div>
  );
}

function ObligationsTab({ s }: { s: AISystem }) {
  const { save } = useStore();
  const readiness = readinessOf(s);
  const [open, setOpen] = useState<string | null>(s.result.obligations[0]?.id ?? null);
  const update = (oid: string, patch: Partial<AISystem['progress'][string]>, summary: string) => {
    const cur = s.progress[oid] ?? { status: 'not_started' as ObligationStatus, evidence: {} };
    save({ ...s, progress: { ...s.progress, [oid]: { ...cur, ...patch } } }, { type: patch.evidence ? 'evidence_updated' : 'obligation_updated', summary });
  };
  if (!s.result.obligations.length) return <Empty title="No obligations identified" body="On the current facts, no obligations apply. If the category is undetermined, answer the open questions first." />;
  return (
    <div className="grid xl:grid-cols-[1fr_320px] gap-5 items-start">
      <ul className="flex flex-col gap-3">
        {s.result.obligations.map((o) => {
          const p = s.progress[o.id];
          const row = readiness.rows.find((x) => x.obligationId === o.id)!;
          const isOpen = open === o.id;
          return (
            <li key={o.id} className="panel">
              <button className="w-full text-left px-5 py-3.5 grid grid-cols-[1fr_auto] gap-3 items-center" onClick={() => setOpen(isOpen ? null : o.id)} aria-expanded={isOpen}>
                <div className="min-w-0">
                  <div className="font-semibold text-[15px]">{o.title}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    {o.provisions.map((pr) => <ProvisionChip key={pr.id} p={pr} />)}
                    <span className="text-[12.5px] text-muted">applies from {fmtDate(o.appliesFrom)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[13px] font-semibold">{STATUS_LABEL[p?.status ?? 'not_started']}</div>
                  <div className="text-[12px] text-muted tabular">Evidence {row.evidenceProvided}/{row.evidenceTotal}</div>
                </div>
              </button>
              {isOpen && (
                <div className="px-5 pb-5 border-t border-line pt-4">
                  <p className="text-[14px] text-ink-2">{o.summary}</p>
                  {o.appliesFromNote && <p className="text-[13px] text-muted mt-1">{o.appliesFromNote}</p>}
                  <div className="grid sm:grid-cols-2 gap-4 mt-4">
                    <Field label="Status">
                      <Select value={p?.status ?? 'not_started'} onChange={(v) => update(o.id, { status: v as ObligationStatus }, `${o.title}: ${STATUS_LABEL[v as ObligationStatus]}`)} options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))} />
                    </Field>
                    <Field label="Owner">
                      <input className={inputCls} defaultValue={p?.owner ?? ''} onBlur={(e) => e.target.value !== (p?.owner ?? '') && update(o.id, { owner: e.target.value }, `${o.title}: owner set to ${e.target.value || 'none'}`)} placeholder="Name or role" />
                    </Field>
                  </div>
                  {p?.status === 'not_applicable' && (
                    <Field label="Justification (required for not applicable)">
                      <input className={`${inputCls} mt-1`} defaultValue={p?.justification ?? ''} onBlur={(e) => update(o.id, { justification: e.target.value }, `${o.title}: justification recorded`)} />
                    </Field>
                  )}
                  <div className="mt-4">
                    <div className="text-[13px] font-semibold mb-2">Evidence an auditor would expect</div>
                    <ul className="flex flex-col gap-2">
                      {o.evidence.map((e) => {
                        const ev = p?.evidence?.[e.id];
                        return (
                          <li key={e.id} className="flex flex-wrap items-center gap-3 text-[14px]">
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" className="size-4 accent-[var(--color-brand)]" checked={!!ev?.provided} onChange={(x) => update(o.id, { evidence: { ...(p?.evidence ?? {}), [e.id]: { provided: x.target.checked, note: ev?.note, updatedAt: new Date().toISOString() } } }, `${o.title}: evidence "${e.label}" ${x.target.checked ? 'recorded' : 'removed'}`)} />
                              {e.label}
                            </label>
                            <input aria-label={`Reference for ${e.label}`} className="flex-1 min-w-[180px] h-8 px-2 rounded border border-line text-[13px]" placeholder="Link or document reference" defaultValue={ev?.note ?? ''} onBlur={(x) => x.target.value !== (ev?.note ?? '') && update(o.id, { evidence: { ...(p?.evidence ?? {}), [e.id]: { provided: !!ev?.provided, note: x.target.value, updatedAt: new Date().toISOString() } } }, `${o.title}: evidence reference updated`)} />
                          </li>
                        );
                      })}
                    </ul>
                    {row.capped && <p className="text-[12.5px] text-high mt-2">Marked verified, but not all evidence is recorded, so it counts as implemented in the readiness score.</p>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <aside className="flex flex-col gap-4 xl:sticky xl:top-20">
        <Panel title="Readiness breakdown">
          <Meter value={readiness.score} />
          <table className="w-full mt-4 text-[13px]">
            <thead><tr className="text-left text-muted"><th className="font-semibold pb-1.5">Obligation</th><th className="font-semibold pb-1.5 text-right">Weight</th><th className="font-semibold pb-1.5 text-right">Credit</th></tr></thead>
            <tbody>
              {readiness.rows.map((x) => (
                <tr key={x.obligationId} className="border-t border-line">
                  <td className="py-1.5 pr-2">{x.title}</td>
                  <td className="py-1.5 text-right tabular">{x.weight}</td>
                  <td className="py-1.5 text-right tabular">{x.credit === null ? 'n/a' : `${Math.round(x.credit * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[12.5px] text-muted mt-3">Score = Σ(weight × credit) ÷ Σ(weight). Credit: not started 0, in progress 25%, implemented 75%, verified with all evidence 100%. Not-applicable items are excluded and need a justification.</p>
        </Panel>
      </aside>
    </div>
  );
}

function FactsTab({ s }: { s: AISystem }) {
  const { save } = useStore();
  const [overrideCat, setOverrideCat] = useState<RiskCategory>(s.override?.category ?? s.result.category);
  const [just, setJust] = useState(s.override?.justification ?? '');
  const [reviewer, setReviewer] = useState(s.review?.by ?? '');
  const [note, setNote] = useState('');
  const changed = useMemo(() => s.result.category, [s.result.category]);
  return (
    <div className="grid xl:grid-cols-[1fr_360px] gap-5 items-start">
      <Panel title="Facts used by the rules" action={<span className="text-[12.5px] text-muted inline-flex items-center gap-1"><Pencil className="size-3.5" /> Edits re-run the rules immediately</span>}>
        <FactsEditor
          facts={s.facts}
          meta={s.meta}
          onChange={(path, value) => {
            const before = s.result.category;
            const next = reclassify(s, setFact(s.facts, path, value), { ...s.meta, [path]: { source: 'manual_edit' } });
            const moved = next.result.category !== before;
            save(next, { type: moved ? 'classification_changed' : 'facts_edited', summary: moved ? `Edited ${path}; category changed from ${before} to ${next.result.category}` : `Edited ${path} to ${value}`, payload: { path, value, from: before, to: next.result.category } });
          }}
        />
      </Panel>
      <aside className="flex flex-col gap-5">
        <Panel title="Human review">
          <p className="text-[13.5px] text-ink-2 mb-3">Sign off the assessment once a responsible person has checked the facts and result. The sign-off is recorded in the audit trail.</p>
          <Field label="Reviewer"><input className={inputCls} value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Name and role" /></Field>
          <Field label="Note"><input className={`${inputCls} mt-1`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
          <Button className="mt-3" variant="primary" disabled={reviewer.trim().length < 2} icon={<ShieldCheck className="size-4" />} onClick={() => save({ ...s, review: { by: reviewer.trim(), at: new Date().toISOString(), note } }, { type: 'review_signed', summary: `Assessment reviewed and signed off by ${reviewer.trim()}`, payload: { category: changed, note } })}>Record sign-off</Button>
          {s.review && <p className="text-[12.5px] text-muted mt-2">Last signed off by {s.review.by} on {fmtDate(s.review.at)}.</p>}
        </Panel>
        <Panel title="Reviewer override">
          <p className="text-[13.5px] text-ink-2 mb-3">If counsel reaches a different conclusion, record it here. The rule result stays visible alongside the override.</p>
          <Field label="Category">
            <Select value={overrideCat} onChange={setOverrideCat} options={(Object.keys(CATEGORY) as RiskCategory[]).map((c) => ({ value: c, label: CATEGORY[c].label }))} />
          </Field>
          <Field label="Justification"><textarea className={`${inputCls} h-auto py-2 mt-1`} rows={3} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Legal reasoning or reference to advice" /></Field>
          <div className="flex gap-2 mt-3">
            <Button disabled={just.trim().length < 10} onClick={() => save({ ...s, override: { category: overrideCat, justification: just.trim(), by: reviewer || 'Reviewer', at: new Date().toISOString() } }, { type: 'override_recorded', summary: `Override recorded: ${s.result.category} → ${overrideCat}`, payload: { justification: just.trim() } })}>Record override</Button>
            {s.override && <Button variant="ghost" onClick={() => save({ ...s, override: undefined }, { type: 'override_recorded', summary: 'Override removed' })}>Remove</Button>}
          </div>
          {just.trim().length > 0 && just.trim().length < 10 && <p className="text-[12.5px] text-muted mt-1.5">Write at least a short justification.</p>}
        </Panel>
      </aside>
    </div>
  );
}
