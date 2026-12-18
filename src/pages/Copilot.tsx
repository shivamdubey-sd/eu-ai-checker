import { BadgeCheck, ExternalLink, Send, ShieldAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { ActivityTimeline } from '@/components/Trace';
import { AllowanceNote, aiLive, exhausted, useAllowance } from '@/components/Allowance';
import { demoLabel, useDemo } from '@/lib/demo';
import { Button, InfoNote, PageHeader, Panel, Select } from '@/components/ui';
import { ApiError, api, type CopilotResponse } from '@/lib/api';
import { CATEGORY } from '@/lib/format';
import { effectiveCategory } from '@/lib/model';
import { useStore } from '@/lib/store';

interface Turn {
  q: string;
  a?: CopilotResponse;
  error?: string;
  demo?: boolean;
}

const SUGGESTED = [
  'What must a provider do before placing a high-risk AI system on the market?',
  'When do deployers need a fundamental rights impact assessment?',
  'What does Article 50 require for chatbots?',
  'Which practices are prohibited under Article 5?',
  'What changed for AI literacy obligations?',
  'When can an Annex III system avoid being high-risk?',
];

/** Minimal, safe markdown: paragraphs, bullets and bold. No HTML injection. */
function Md({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));
  return (
    <div className="prose-proviso text-[15px]">
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*•]\s/.test(l))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*•]\s/, ''))}</li>)}</ul>;
        return <p key={i}>{inline(b)}</p>;
      })}
    </div>
  );
}

export default function Copilot() {
  const allowance = useAllowance();
  const DEMO = useDemo();
  const demoReady = Boolean(DEMO.generatedAt);
  const { systems } = useStore();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [ctxId, setCtxId] = useState('none');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const live = aiLive(allowance);
  function showDemo(question: string) {
    const d = DEMO.copilot.find((x) => x.question === question);
    if (!d) return;
    setTurns((t) => [...t, { q: question, a: d, demo: true }]);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    if (!live) return showDemo(question);
    const sys = systems.find((s) => s.id === ctxId);
    const ctx = sys ? { systemName: sys.name, category: CATEGORY[effectiveCategory(sys)].label, purpose: sys.facts.intendedPurpose, obligations: sys.result.obligations.map((o) => o.title) } : null;
    setTurns((t) => [...t, { q: question }]);
    setQ('');
    setBusy(true);
    try {
      const a = await api.copilot(question, ctx);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: e instanceof ApiError ? e.message : 'The copilot is unavailable right now.' } : x)));
    } finally {
      setBusy(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }

  return (
    <>
      <PageHeader title="Copilot" description="Ask about the AI Act or about one of your systems. Answers are grounded in retrieved regulation text, and every quotation is checked word for word before you see it." />
      <div className="grid xl:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {(!turns.length || (!live && allowance)) && (
            <Panel title={live || !allowance ? 'Suggested questions' : 'Demonstration questions'}>
              {!live && allowance && <p className="text-[13.5px] text-ink-2 mb-3">{demoReady ? 'Pick a question to see a real answer recorded from the live Copilot, with its verified citations.' : 'Demonstration answers are being prepared.'}</p>}
              <div className="grid sm:grid-cols-2 gap-2">
                {(live || !allowance ? SUGGESTED : DEMO.copilot.map((d) => d.question)).map((s) => (
                  <button key={s} onClick={() => ask(s)} className="text-left text-[14px] px-3 py-2.5 rounded-[var(--radius-control)] border border-line hover:border-brand bg-surface">{s}</button>
                ))}
              </div>
            </Panel>
          )}
          {turns.map((t, i) => (
            <div key={i} className="flex flex-col gap-3">
              <div className="self-end max-w-[85%] bg-brand text-white px-4 py-2.5 rounded-2xl rounded-br-md text-[15px]">{t.q}</div>
              {t.a ? (
                <div className="panel p-5">
                  {t.demo && <div className="mb-3"><InfoNote>{demoLabel()}</InfoNote></div>}
                  {!t.a.answerable && <div className="mb-3"><InfoNote>Not answerable from the knowledge base, so no answer was invented.</InfoNote></div>}
                  <Md text={t.a.answer} />
                  {t.a.citations.length > 0 && (
                    <div className="mt-4 flex flex-col gap-2">
                      {t.a.citations.map((c, j) => (
                        <figure key={j} className="border-l-2 border-cite pl-3">
                          <blockquote className="text-[14px] text-ink">“{c.quote}”</blockquote>
                          <figcaption className="text-[12.5px] mt-1 flex flex-wrap items-center gap-2">
                            <a href={c.url} target="_blank" rel="noreferrer" className="font-semibold text-cite hover:underline inline-flex items-center gap-1">{c.label}<ExternalLink className="size-3" /></a>
                            <span className="text-muted">{c.title}</span>
                            <span className="inline-flex items-center gap-1 text-minimal font-semibold"><BadgeCheck className="size-3.5" />Quote verified</span>
                            {c.binding === 'recital' && <span className="text-muted">Recital: interpretive, not binding on its own</span>}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  )}
                  {t.a.rejected > 0 && <p className="text-[12.5px] text-muted mt-3 inline-flex items-center gap-1"><ShieldAlert className="size-3.5" />{t.a.rejected} citation{t.a.rejected > 1 ? 's' : ''} could not be verified against the text and {t.a.rejected > 1 ? 'were' : 'was'} removed.</p>}
                  {!t.demo && t.a.followUps && t.a.followUps.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-4">
                      {t.a.followUps.map((f) => <button key={f} onClick={() => ask(f)} className="text-[13px] px-3 py-1.5 rounded-full border border-line-strong hover:border-brand">{f}</button>)}
                    </div>
                  )}
                  {t.a.trace && <details className="mt-4"><summary className="text-[13px] text-ink-2 cursor-pointer">How this answer was produced{t.a.cached ? ' (cached)' : ''}</summary><div className="mt-3"><ActivityTimeline steps={t.a.trace} /></div></details>}
                </div>
              ) : t.error ? (
                <InfoNote tone="warn">{t.error}</InfoNote>
              ) : (
                <div className="text-[14px] text-ink-2 px-1" role="status">Retrieving regulation text and verifying citations…</div>
              )}
            </div>
          ))}
          <div ref={endRef} />
          <form data-tour="copilot" onSubmit={(e) => { e.preventDefault(); ask(q); }} className="panel p-3 flex gap-2 sticky bottom-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={800} disabled={!live} placeholder={live ? 'Ask about obligations, deadlines or a specific article…' : 'Live questions are off on this public demo'} className="flex-1 h-10 px-3 text-[15px] bg-transparent focus:outline-none" aria-label="Question" />
            <Button variant="primary" type="submit" loading={busy} disabled={q.trim().length < 5 || exhausted(allowance, 'copilot')} icon={<Send className="size-4" />}>Ask</Button>
          </form>
          <AllowanceNote kind="copilot" className="px-1 -mt-2" />
        </div>
        <aside className="flex flex-col gap-4 xl:sticky xl:top-20">
          <Panel title="Context">
            <p className="text-[13.5px] text-ink-2 mb-2">Optionally ground answers in one of your systems.</p>
            <Select ariaLabel="System context" value={ctxId} onChange={setCtxId} options={[{ value: 'none', label: 'General question' }, ...systems.map((s) => ({ value: s.id, label: s.name }))]} />
            <p className="text-[12.5px] text-muted mt-2">Only the system name, purpose, category and obligation titles are sent.</p>
          </Panel>
          <InfoNote>Information, not legal advice. Answers cite the consolidated AI Act text of 27 July 2026. Recitals help interpretation but are not binding on their own.</InfoNote>
        </aside>
      </div>
    </>
  );
}
