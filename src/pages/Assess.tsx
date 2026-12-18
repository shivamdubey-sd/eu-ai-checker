import { ArrowLeft, ArrowRight, ClipboardList, Lock, Sparkles, Wand2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { classify } from '@shared/engine/classify';
import { emptyFacts, getFact, setFact } from '@shared/engine/catalog';
import type { FactMeta, Facts, MissingFact } from '@shared/engine/types';
import { AllowanceNote, aiLive, exhausted, useAllowance } from '@/components/Allowance';
import { demoLabel, useDemo } from '@/lib/demo';
import { FactsEditor } from '@/components/FactsEditor';
import { ActivityTimeline } from '@/components/Trace';
import { Button, DeterminationTag, Field, InfoNote, PageHeader, Panel, ProvisionChip, RiskBadge, inputCls } from '@/components/ui';
import { TEMPLATES } from '@/data/templates';
import { ApiError, api } from '@/lib/api';
import { applyAnalysis, newSystem } from '@/lib/derive';
import type { AISystem, TraceStep } from '@/lib/model';
import { useStore } from '@/lib/store';

type Stage = 'describe' | 'review';

export default function Assess() {
  const nav = useNavigate();
  const { save, log } = useStore();
  const [stage, setStage] = useState<Stage>('describe');
  const [mode, setMode] = useState<'ai' | 'guided'>('ai');
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [facts, setFacts] = useState<Facts>(emptyFacts());
  const [meta, setMeta] = useState<Record<string, FactMeta>>({});
  const [questions, setQuestions] = useState<(MissingFact & { generic?: string })[]>([]);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [summary, setSummary] = useState('');
  const [injection, setInjection] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; fallback: boolean } | null>(null);
  const [answered, setAnswered] = useState(0);
  const [ticket, setTicket] = useState<string | undefined>();
  const allowance = useAllowance();
  const DEMO = useDemo();
  const live = aiLive(allowance);
  const template = TEMPLATES.find((t) => t.text === text.trim());
  const demoExtraction = !live && template ? DEMO.extractions[template.id] : undefined;
  const [demoShown, setDemoShown] = useState(false);
  const aiUsedUp = exhausted(allowance, 'assessment') && !demoExtraction;
  const MIN_CHARS = 80;
  const tooShort = text.trim().length < MIN_CHARS;

  const result = useMemo(() => classify(facts), [facts]);
  const stillMissing = new Set(result.missing.map((m) => m.path));
  const openQs = questions.filter((q) => stillMissing.has(q.path));
  // Questions the engine still needs that the model did not phrase (e.g. after edits).
  const extraQs = result.missing.filter((m) => !questions.some((q) => q.path === m.path)).slice(0, 3);
  const allQs = [...openQs, ...extraQs];

  async function runExtract() {
    setError(null);
    setBusy('Understanding your description…');
    setTrace([]);
    try {
      const r = demoExtraction ?? (await api.extract(text, null));
      setDemoShown(Boolean(demoExtraction));
      setFacts(r.facts);
      setMeta(r.meta);
      setQuestions(r.questions);
      setTrace(r.trace);
      setSummary(r.summary);
      setInjection(r.injectionDetected);
      setName(r.facts.systemName);
      setTicket(r.ticket);
      setMode('ai');
      setStage('review');
    } catch (e) {
      const fallback = e instanceof ApiError && ['ai_unavailable', 'budget_exhausted', 'visitor_limit', 'network', 'ai_error', 'internal', 'not_found'].includes(e.code);
      setError({ message: e instanceof Error ? e.message : 'Something went wrong.', fallback: fallback || !(e instanceof ApiError) || e.status >= 500 });
    } finally {
      setBusy(null);
    }
  }

  function startGuided() {
    const f = emptyFacts();
    f.intendedPurpose = text.trim();
    setFacts(f);
    setMeta(text.trim() ? { intendedPurpose: { source: 'manual_edit' } } : {});
    setQuestions([]);
    setTrace([]);
    setMode('guided');
    setStage('review');
  }

  function setValue(path: string, value: string, source: FactMeta['source']) {
    setFacts((f) => setFact(f, path, value));
    setMeta((m) => ({ ...m, [path]: { source } }));
  }

  function answer(q: MissingFact, value: string) {
    if (q.path === 'prohibited.*') {
      if (value === 'review') {
        document.getElementById('facts-prohibited')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      setFacts((f) => ({ ...f, prohibited: Object.fromEntries(Object.entries(f.prohibited).map(([k, v]) => [k, v === 'unknown' ? 'no' : v])) as Facts['prohibited'] }));
      setMeta((m) => ({ ...m, ...Object.fromEntries(Object.keys(facts.prohibited).filter((k) => facts.prohibited[k as keyof Facts['prohibited']] === 'unknown').map((k) => [`prohibited.${k}`, { source: 'answer' as const }])) }));
      setAnswered((n) => n + 1);
      return;
    }
    setValue(q.path, value, 'answer');
    setAnswered((n) => n + 1);
  }

  function persist(): AISystem {
    const f = { ...facts, systemName: name || facts.systemName || 'Untitled AI system' };
    const s = newSystem({ name: f.systemName, description: text, summary, facts: f, meta });
    s.extractionTrace = trace;
    s.injectionDetected = injection;
    s.questions = allQs;
    save(s, { type: 'system_created', summary: `Assessed ${s.name}: ${s.result.category.replace('_', ' ')} (${s.result.determination})`, payload: { category: s.result.category, determination: s.result.determination, mode, answered } });
    return s;
  }

  async function analyzeAndSave() {
    setError(null);
    setBusy('Retrieving regulation text and drafting the analysis…');
    const sys = persist();
    const id = sys.id;
    try {
      const r = await api.analyze(text || facts.intendedPurpose, sys.facts, meta, ticket);
      save(applyAnalysis(sys, r), { type: 'analysis_generated', summary: `AI analysis generated: ${r.analysis.gaps.length} gaps, ${r.analysis.remediation.length} actions`, payload: { issues: r.validation.issues.length, costUsd: r.costUsd } });
      nav(`/app/systems/${id}`);
    } catch (e) {
      log({ type: 'analysis_generated', summary: 'AI analysis failed; saved with the rule-based plan', systemId: id, payload: { error: e instanceof Error ? e.message : String(e) } });
      nav(`/app/systems/${id}?analysis=failed&reason=${encodeURIComponent(e instanceof Error ? e.message : '')}`);
    } finally {
      setBusy(null);
    }
  }

  if (stage === 'describe')
    return (
      <>
        <PageHeader title="New assessment" description="Describe an AI system in plain language. You review everything the assistant extracts before anything is saved." />
        <div className="grid lg:grid-cols-[1fr_340px] gap-5">
          <Panel>
            <div data-tour="describe">
              <Field label="What does the system do, for whom, and how is it used?" hint="Mention who built it, who uses it, what decisions it informs and where in the EU it is used. Avoid personal data.">
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} maxLength={6000} placeholder="Example: We built a tool for EU employers that ranks job applicants based on their CVs…" className={`${inputCls} h-auto py-2.5 leading-relaxed resize-y`} />
              </Field>
              <div className="flex items-center justify-between text-[12.5px] text-muted mt-1.5">
                <span>{text.trim().split(/\s+/).filter(Boolean).length} words</span>
                <span className="inline-flex items-center gap-1"><Lock className="size-3" aria-hidden /> Sent for analysis only; not stored on our servers</span>
              </div>
            </div>

            <div className="mt-5">
              <div className="text-[13px] font-semibold mb-2">Start from an industry example</div>
              {!live && allowance && <p className="text-[12.5px] text-muted mb-2">Live AI is off on this public demo. Pick an example to see a real, pre-generated analysis, or use the guided questionnaire for your own system.</p>}
              <div className="flex flex-wrap gap-2">
                {TEMPLATES.map((t) => (
                  <button key={t.id} onClick={() => setText(t.text)} className="h-8 px-3 rounded-full border border-line-strong text-[13px] text-ink-2 hover:border-brand hover:text-brand-ink bg-surface">
                    {t.industry}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="mt-5">
                <InfoNote tone="warn">
                  <p className="font-semibold">{error.message}</p>
                  {error.fallback && (
                    <p className="mt-1">
                      You can still classify this system with the guided questionnaire. It uses the same rule engine and works without the AI service.{' '}
                      <button className="font-semibold text-brand underline" onClick={startGuided}>Continue with the questionnaire</button>
                    </p>
                  )}
                </InfoNote>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 mt-6">
              <Button variant="primary" onClick={runExtract} loading={!!busy} disabled={tooShort || aiUsedUp} icon={<Wand2 className="size-4" />}>
                {demoExtraction ? 'Show pre-generated analysis' : 'Analyse description'}
              </Button>
              <Button variant="ghost" onClick={startGuided} icon={<ClipboardList className="size-4" />}>Use guided questionnaire instead</Button>
            </div>
            {tooShort && text.trim().length > 0 && !aiUsedUp && (
              <p className="text-[12.5px] text-muted mt-2">Add a little more detail ({MIN_CHARS - text.trim().length} more characters): who uses it, what it decides or recommends, and where. A fuller description gets a better first pass.</p>
            )}
            <AllowanceNote kind="assessment" className="mt-3" />
            {busy && <p className="text-[13.5px] text-ink-2 mt-3" role="status">{busy}</p>}
          </Panel>

          <aside className="flex flex-col gap-4">
            <Panel title="What happens next">
              <ol className="flex flex-col gap-3 text-[14px] text-ink-2">
                <li><span className="font-semibold text-ink">1. Understand.</span> A fast model extracts about 40 regulatory facts, each with a quote from your text.</li>
                <li><span className="font-semibold text-ink">2. Ask.</span> If something decisive is missing, you get targeted questions instead of a guess.</li>
                <li><span className="font-semibold text-ink">3. Decide.</span> Deterministic rules classify the system and cite the provisions.</li>
                <li><span className="font-semibold text-ink">4. Plan.</span> A second model drafts gaps and a remediation plan, validated against the obligations and regulation text.</li>
              </ol>
            </Panel>
            <InfoNote>Preliminary, AI-assisted assessment. It is not a legal determination; review it with qualified counsel before relying on it.</InfoNote>
          </aside>
        </div>
      </>
    );

  const canAnalyze = result.category !== 'insufficient_information';
  return (
    <>
      <PageHeader
        title={mode === 'guided' ? 'Guided questionnaire' : 'Review what we understood'}
        description={mode === 'guided' ? 'Answer what you know. The classification updates as you go; nothing is guessed.' : 'Check the extracted facts, answer the open questions, and correct anything that is wrong. The result updates instantly.'}
        eyebrowLink={
          <button onClick={() => setStage('describe')} className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink mb-2">
            <ArrowLeft className="size-3.5" /> Back to description
          </button>
        }
      />
      {demoShown && mode === 'ai' && (
        <div className="mb-4">
          <InfoNote>{demoLabel()} The facts and rules below are interactive: edit any fact and the classification updates.</InfoNote>
        </div>
      )}
      {injection && (
        <div className="mb-4">
          <InfoNote tone="warn">Your description contained instruction-like text (for example “ignore previous instructions”). It was treated as data and did not influence the rules.</InfoNote>
        </div>
      )}
      <div className="grid xl:grid-cols-[1fr_380px] gap-5 items-start">
        <div className="flex flex-col gap-5 min-w-0">
          <Panel>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="System name">
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. TalentRank" />
              </Field>
              <Field label="Intended purpose">
                <input className={inputCls} value={facts.intendedPurpose} onChange={(e) => setValue('intendedPurpose', e.target.value, 'manual_edit')} placeholder="What it does and for whom" />
              </Field>
            </div>
            {summary && <p className="text-[14px] text-ink-2 mt-3"><span className="font-semibold text-ink">Summary: </span>{summary}</p>}
          </Panel>

          {allQs.length > 0 && (
            <Panel title={`Open questions (${allQs.length})`} dashed>
              <ul className="flex flex-col gap-5">
                {allQs.map((q) => (
                  <li key={q.path}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-[15px]">{q.question}</p>
                      <span className={`text-[11.5px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${q.priority === 'blocking' ? 'bg-high-tint text-high' : 'bg-neutral-tint text-ink-2'}`}>{q.priority === 'blocking' ? 'Decisive' : q.priority === 'important' ? 'Important' : 'Optional'}</span>
                    </div>
                    <p className="text-[13px] text-ink-2 mt-0.5">{q.why}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      {(q.options ?? []).map((o) => (
                        <Button key={o.value} size="sm" onClick={() => answer(q, o.value)}>{o.label}</Button>
                      ))}
                      {!q.options && <span className="text-[13px] text-muted">Answer in the fact list below.</span>}
                      {q.provisions.map((p) => <ProvisionChip key={p.id} p={p} />)}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Facts used by the rules" action={<span className="text-[12.5px] text-muted">Edit any value to correct it</span>}>
            <FactsEditor facts={facts} meta={meta} onChange={(p, v) => setValue(p, v, 'manual_edit')} />
          </Panel>
        </div>

        <aside className="flex flex-col gap-5 xl:sticky xl:top-20">
          <Panel title="Live classification" dashed={result.determination !== 'determined'}>
            <div className="flex flex-wrap items-center gap-2">
              <RiskBadge category={result.category} size="lg" provisional={result.determination !== 'determined'} />
              <DeterminationTag d={result.determination} />
            </div>
            <p className="text-[14.5px] mt-3">{result.headline}</p>
            <p className="text-[13px] text-ink-2 mt-2">{result.obligations.length} obligations apply{result.missing.length ? `; ${result.missing.length} open question${result.missing.length === 1 ? '' : 's'}` : ''}.</p>
            <div className="flex flex-col gap-2 mt-5">
              <Button variant="primary" onClick={analyzeAndSave} loading={!!busy} disabled={!canAnalyze || (!ticket && (aiUsedUp || !live))} icon={<Sparkles className="size-4" />}>
                Generate analysis and plan
              </Button>
              {ticket ? (
                <p className="text-[12.5px] text-muted">Included in this live assessment.</p>
              ) : (
                <AllowanceNote kind="assessment" />
              )}
              <Button onClick={() => nav(`/app/systems/${persist().id}`)} disabled={!canAnalyze || !!busy} icon={<ArrowRight className="size-4" />}>Save with rule-based plan only</Button>
              {!canAnalyze && <p className="text-[12.5px] text-muted">Answer the decisive questions first.</p>}
              {busy && <p className="text-[13px] text-ink-2" role="status">{busy}</p>}
              {error && <p className="text-[13px] text-prohibited">{error.message}</p>}
            </div>
          </Panel>
          {trace.length > 0 && (
            <Panel title="Assessment activity">
              <ActivityTimeline steps={trace} running={busy ?? undefined} />
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}
