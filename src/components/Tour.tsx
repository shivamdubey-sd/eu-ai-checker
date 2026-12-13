import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { effectiveCategory } from '@/lib/model';
import { Button } from './ui';

// Guided product tour. Steps are sequential, so they are numbered.
interface Step {
  route: (ctx: { hrId?: string }) => string;
  anchor: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  { route: () => '/app', anchor: 'kpis', title: 'Your AI portfolio at a glance', body: 'Risk category and readiness are tracked separately: one says which rules apply, the other how far along your controls are. Every number here is computed from the systems below.' },
  { route: ({ hrId }) => `/app/systems/${hrId}`, anchor: 'decision', title: 'Explainable classification', body: 'Deterministic rules decide the category. Each step shows the facts it used and its legal basis. Violet chips open the regulation text.' },
  { route: ({ hrId }) => `/app/systems/${hrId}`, anchor: 'tabs', title: 'From obligations to evidence', body: 'Each applicable obligation lists the evidence an auditor would expect. Readiness only reaches 100% when that evidence is recorded.' },
  { route: () => '/app/simulator', anchor: 'sim', title: 'What-if simulator', body: 'Change the purpose, role, profiling or oversight and see how the category, obligations and deadlines move. Runs instantly, with no AI call.' },
  { route: () => '/app/copilot', anchor: 'copilot', title: 'Copilot with verified citations', body: 'Answers come only from retrieved regulation text. Every quote is checked word for word; unverifiable citations are removed before you see them.' },
  { route: () => '/app/assess', anchor: 'describe', title: 'Assess your own system', body: 'Describe it in plain language. The agent extracts facts, asks targeted follow-ups, applies the rules and drafts a remediation plan you can review and correct.' },
];

export function startTour() {
  window.dispatchEvent(new CustomEvent('proviso:tour'));
}

export function Tour() {
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const nav = useNavigate();
  const { systems, loadSamples } = useStore();
  const hrId = systems.find((s) => effectiveCategory(s) === 'high_risk')?.id ?? systems[0]?.id;

  useEffect(() => {
    const h = () => {
      if (!systems.length) loadSamples();
      setI(0);
    };
    window.addEventListener('proviso:tour', h);
    return () => window.removeEventListener('proviso:tour', h);
  }, [systems.length, loadSamples]);

  useEffect(() => {
    if (i === null || !hrId) return;
    nav(STEPS[i].route({ hrId }));
  }, [i, hrId, nav]);

  useLayoutEffect(() => {
    if (i === null) return;
    let tries = 0;
    const find = () => {
      const el = document.querySelector(`[data-tour="${STEPS[i].anchor}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => setRect(el.getBoundingClientRect()), 350);
      } else if (tries++ < 20) setTimeout(find, 120);
      else setRect(null);
    };
    find();
    const onResize = () => {
      const el = document.querySelector(`[data-tour="${STEPS[i].anchor}"]`);
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [i, hrId]);

  useEffect(() => {
    if (i === null) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setI(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [i]);

  if (i === null) return null;
  const s = STEPS[i];
  const w = Math.min(360, window.innerWidth - 24);
  const top = rect ? Math.min(window.innerHeight - 220, rect.bottom + 12) : window.innerHeight / 2 - 100;
  const left = rect ? Math.max(12, Math.min(window.innerWidth - w - 12, rect.left)) : window.innerWidth / 2 - w / 2;

  return (
    <div className="fixed inset-0 z-[60] pointer-events-none no-print" aria-live="polite">
      {rect && <div className="absolute rounded-[10px] ring-2 ring-brand ring-offset-2 ring-offset-paper transition-all" style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: Math.min(rect.height + 8, window.innerHeight) }} />}
      <div role="dialog" aria-label={s.title} className="pointer-events-auto absolute bg-ink text-white rounded-xl p-4 shadow-xl" style={{ top, left, width: w }}>
        <div className="flex items-start justify-between gap-3">
          <div className="text-[12px] text-white/70 tabular">Step {i + 1} of {STEPS.length}</div>
          <button onClick={() => setI(null)} aria-label="End tour" className="text-white/70 hover:text-white">
            <X className="size-4" />
          </button>
        </div>
        <h3 className="text-white text-[16px] font-semibold mt-1">{s.title}</h3>
        <p className="text-[14px] text-white/85 mt-1 leading-snug">{s.body}</p>
        <div className="flex justify-between mt-3">
          <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" disabled={i === 0} onClick={() => setI(i - 1)}>Back</Button>
          {i < STEPS.length - 1 ? (
            <Button size="sm" variant="primary" className="bg-white text-ink hover:bg-white/90" onClick={() => setI(i + 1)}>Next</Button>
          ) : (
            <Button size="sm" variant="primary" className="bg-white text-ink hover:bg-white/90" onClick={() => setI(null)}>Finish</Button>
          )}
        </div>
      </div>
    </div>
  );
}
