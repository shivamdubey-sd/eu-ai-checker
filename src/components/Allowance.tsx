import { ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, onUsageChange, type UsageKind, type UsageSummary } from '@/lib/api';

const NOUN: Record<UsageKind, [string, string]> = {
  assessment: ['live assessment', 'live assessments'],
  copilot: ['Copilot question', 'Copilot questions'],
  simulation: ['AI change explanation', 'AI change explanations'],
};

/** Shared, refreshed-on-change view of the visitor's daily AI allowances. */
export function useAllowance() {
  const [u, setU] = useState<UsageSummary | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.usage().then((r) => alive && setU(r)).catch(() => alive && setU(null));
    load();
    const off = onUsageChange(load);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return u;
}

function renews(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return ` Renews ${d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.`;
}

/** True when this browser may call live AI: the administrator, or anyone while the owner has opened it. */
export function aiLive(u: UsageSummary | null) {
  return Boolean(u && (u.admin || u.publicAi?.enabled));
}

/** Inline note showing what this page's live AI feature has left today. Quiet when allowance remains. */
export function AllowanceNote({ kind, className = '' }: { kind: UsageKind; className?: string }) {
  const u = useAllowance();
  if (!u) return null;
  if (!aiLive(u))
    return (
      <p className={`text-[12.5px] text-muted flex items-center gap-1.5 ${className}`} role="status">
        <Sparkles className="size-3.5 shrink-0" aria-hidden />
        Live AI is off on this public demo so it costs nothing to run. Pre-generated AI demonstrations are shown instead.
      </p>
    );
  if (u.admin)
    return (
      <p className={`text-[12.5px] text-brand flex items-center gap-1.5 ${className}`}>
        <ShieldCheck className="size-3.5" aria-hidden /> Administrator access: visitor limits do not apply on this browser.
      </p>
    );
  const a = u.usage[kind];
  const [one, many] = NOUN[kind];
  const left = a.remaining;
  return (
    <p className={`text-[12.5px] flex items-center gap-1.5 ${left ? 'text-muted' : 'text-high'} ${className}`} role="status">
      <Sparkles className="size-3.5 shrink-0" aria-hidden />
      {left
        ? `${left} of ${a.limit} ${a.limit === 1 ? one : many} left today on this public demo.`
        : `Today’s ${a.limit === 1 ? one : many} ${a.limit === 1 ? 'is' : 'are'} used.${renews(a.resetsAt)} `}
      {!left && (
        <span>
          Samples, the simulator and the <Link to="/app/regulation" className="underline">regulation explorer</Link> stay unlimited.
        </span>
      )}
    </p>
  );
}

export function exhausted(u: UsageSummary | null, kind: UsageKind) {
  return !aiLive(u) || Boolean(u && !u.admin && u.usage[kind].remaining <= 0);
}
