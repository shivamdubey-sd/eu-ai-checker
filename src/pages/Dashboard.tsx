import { AlertTriangle, ArrowRight, CalendarClock, Compass, FileDown, Plus, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, ButtonLink, Meter, PageHeader, Panel, RiskBadge, Term } from '@/components/ui';
import { startTour } from '@/components/Tour';
import { CATEGORY, daysUntil, fmtDate, relDays } from '@/lib/format';
import { effectiveCategory, type AISystem } from '@/lib/model';
import { readinessOf } from '@/lib/derive';
import { useStore } from '@/lib/store';
import { exportPortfolioPdf } from '@/lib/report';
import type { RiskCategory } from '@shared/engine/types';

function Stat({ label, value, sub, tone }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="panel px-5 py-4">
      <div className="text-[13px] text-ink-2">{label}</div>
      <div className="font-display text-[30px] font-bold leading-tight mt-1 tabular" style={tone ? { color: tone } : undefined}>{value}</div>
      {sub && <div className="text-[12.5px] text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

export function portfolioReadiness(systems: AISystem[]) {
  let num = 0;
  let den = 0;
  for (const s of systems) {
    const r = readinessOf(s);
    if (r.score === null) continue;
    const w = r.rows.filter((x) => x.credit !== null).reduce((a, x) => a + x.weight, 0);
    num += r.score * w;
    den += w;
  }
  return den ? Math.round(num / den) : null;
}

function Onboarding() {
  const { loadSamples } = useStore();
  return (
    <div className="grid lg:grid-cols-[1.25fr_1fr] gap-5">
      <div className="panel p-7">
        <h2 className="text-[22px] font-bold">Start with one AI system</h2>
        <p className="text-ink-2 mt-2 max-w-xl">Describe a system in plain language. Proviso works out your role, checks prohibited practices and high-risk use cases, explains the result with its legal basis, and drafts a remediation plan.</p>
        <div className="flex flex-wrap gap-2 mt-5">
          <ButtonLink to="/app/assess" variant="primary" icon={<Plus className="size-4" />}>Assess an AI system</ButtonLink>
          <Button onClick={loadSamples} icon={<Sparkles className="size-4" />}>Load sample workspace</Button>
        </div>
      </div>
      <div className="panel p-7">
        <h3 className="text-[16px] font-semibold">Exploring for the first time?</h3>
        <p className="text-ink-2 mt-1.5 text-[14.5px]">The two-minute tour loads six realistic sample systems (recruitment, banking, retail, healthcare) and walks through classification, evidence tracking, the simulator and the copilot.</p>
        <Button className="mt-4" onClick={startTour} icon={<Compass className="size-4" />}>Take the tour</Button>
        <p className="text-[12.5px] text-muted mt-4">Sample data is labelled throughout and stays in your browser.</p>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { systems, events } = useStore();
  if (!systems.length)
    return (
      <>
        <PageHeader title="Overview" description="Regulatory risk and compliance readiness across your AI systems." />
        <Onboarding />
      </>
    );

  const byCat = (Object.keys(CATEGORY) as RiskCategory[]).map((c) => ({ c, n: systems.filter((s) => effectiveCategory(s) === c).length })).filter((x) => x.n);
  const highOrWorse = systems.filter((s) => ['high_risk', 'prohibited'].includes(effectiveCategory(s))).length;
  const avg = portfolioReadiness(systems);
  const openP1 = systems.flatMap((s) => s.actions.filter((a) => a.priority === 'P1' && a.status !== 'done').map((a) => ({ a, s })));
  const today = new Date().toISOString().slice(0, 10);
  const overdue = systems.flatMap((s) => s.actions.filter((a) => a.status !== 'done' && a.due < today).map((a) => ({ a, s })));
  const deadlines = systems
    .flatMap((s) => s.result.deadlines.filter((d) => d.relevant && !d.passed).map((d) => ({ d, s })))
    .sort((x, y) => x.d.date.localeCompare(y.d.date));
  const nextDeadline = deadlines[0];
  const attention = [
    ...systems.filter((s) => effectiveCategory(s) === 'prohibited').map((s) => ({ s, why: 'Matches a prohibited practice', tone: 'var(--color-prohibited)' })),
    ...systems.filter((s) => s.result.determination !== 'determined').map((s) => ({ s, why: `${s.result.missing.length} open question${s.result.missing.length === 1 ? '' : 's'} could change the category`, tone: 'var(--color-ink-2)' })),
    ...systems.filter((s) => effectiveCategory(s) === 'high_risk' && (readinessOf(s).score ?? 0) < 40).map((s) => ({ s, why: `High-risk with ${readinessOf(s).score ?? 0}% readiness`, tone: 'var(--color-high)' })),
  ].reduce<{ s: AISystem; why: string; tone: string }[]>((acc, x) => {
    const hit = acc.find((y) => y.s.id === x.s.id);
    if (hit) hit.why += `. ${x.why}`;
    else acc.push({ ...x });
    return acc;
  }, []).slice(0, 6);
  const readinessData = systems
    .map((s) => ({ name: s.name.length > 26 ? `${s.name.slice(0, 25)}…` : s.name, score: readinessOf(s).score ?? 0, cat: effectiveCategory(s), id: s.id }))
    .sort((a, b) => a.score - b.score);

  return (
    <>
      <PageHeader
        title="Overview"
        description="Regulatory risk and compliance readiness across your AI systems."
        actions={
          <>
            <Button onClick={() => exportPortfolioPdf(systems)} icon={<FileDown className="size-4" />}>Portfolio report</Button>
            <ButtonLink to="/app/assess" variant="primary" icon={<Plus className="size-4" />}>New assessment</ButtonLink>
          </>
        }
      />

      <div data-tour="kpis" className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <Stat label="AI systems in inventory" value={systems.length} sub={`${systems.filter((s) => s.result.determination === 'determined').length} with a determined classification`} />
        <Stat label="High-risk or prohibited" value={highOrWorse} tone={highOrWorse ? 'var(--color-high)' : undefined} sub={`of ${systems.length} systems, reviewer overrides applied`} />
        <Stat label={<Term k="readiness">Portfolio readiness</Term>} value={avg === null ? 'n/a' : `${avg}%`} sub="Weighted by obligation criticality" />
        <Stat label="Next applicable deadline" value={nextDeadline ? `${daysUntil(nextDeadline.d.date)}d` : 'None'} sub={nextDeadline ? `${fmtDate(nextDeadline.d.date)}, ${nextDeadline.s.name}` : 'No upcoming dates for your systems'} />
      </div>

      <div className="grid xl:grid-cols-[1fr_1fr] gap-5 mb-5">
        <Panel title="Risk distribution">
          <ul className="flex flex-col gap-3" aria-label="Systems by risk category">
            {byCat.map(({ c, n }) => (
              <li key={c} className="grid grid-cols-[150px_1fr_32px] items-center gap-3">
                <RiskBadge category={c} size="sm" />
                <div className="h-3 rounded bg-neutral-tint overflow-hidden">
                  <div className="h-full rounded" style={{ width: `${(n / systems.length) * 100}%`, background: CATEGORY[c].fg }} />
                </div>
                <span className="tabular text-[14px] font-semibold text-right">{n}</span>
              </li>
            ))}
          </ul>
          <p className="text-[12.5px] text-muted mt-4">Category is decided by deterministic rules over confirmed facts, not by a model score.</p>
        </Panel>

        <Panel title="Readiness by system">
          <div className="h-[220px]" role="img" aria-label="Readiness score per AI system">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={readinessData} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12, fill: '#5f6e7c' }} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 12.5, fill: '#14202b' }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#f0f2f5' }} formatter={(v) => [`${v}%`, 'Readiness']} contentStyle={{ borderRadius: 8, border: '1px solid #e2e6eb', fontSize: 13 }} />
                <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={14}>
                  {readinessData.map((d) => (
                    <Cell key={d.id} fill={CATEGORY[d.cat].fg} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[12.5px] text-muted mt-2">Bar colour shows each system’s risk category.</p>
        </Panel>
      </div>

      <div className="grid xl:grid-cols-3 gap-5">
        <Panel title="Needs attention" className="xl:col-span-1">
          {attention.length ? (
            <ul className="flex flex-col divide-y divide-line -my-2">
              {attention.map(({ s, why, tone }, i) => (
                <li key={`${s.id}-${i}`}>
                  <Link to={`/app/systems/${s.id}`} className="flex items-start gap-3 py-2.5 group">
                    <AlertTriangle className="size-4 mt-0.5 shrink-0" style={{ color: tone }} aria-hidden />
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] group-hover:underline">{s.name}</div>
                      <div className="text-[13px] text-ink-2">{why}</div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2 text-[14px]">Nothing urgent. All systems have determined classifications and no prohibited practices.</p>
          )}
        </Panel>

        <Panel title="Priority actions" action={<Link to="/app/actions" className="text-[13px] font-semibold text-brand hover:underline">All actions</Link>}>
          <div className="text-[13px] text-ink-2 mb-3"><span className="tabular font-semibold text-ink">{openP1.length}</span> open P1 actions, <span className="tabular font-semibold" style={{ color: overdue.length ? 'var(--color-prohibited)' : undefined }}>{overdue.length}</span> overdue</div>
          <ul className="flex flex-col gap-2.5">
            {openP1.slice(0, 5).map(({ a, s }) => (
              <li key={a.id} className="text-[14px]">
                <Link to={`/app/systems/${s.id}?tab=actions`} className="hover:underline font-medium">{a.title}</Link>
                <div className="text-[12.5px] text-muted">{s.name}, due {fmtDate(a.due)}</div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Upcoming deadlines">
          <ul className="flex flex-col gap-3">
            {deadlines.slice(0, 5).map(({ d, s }, i) => (
              <li key={i} className="flex gap-3">
                <CalendarClock className="size-4 mt-0.5 text-ink-2 shrink-0" aria-hidden />
                <div>
                  <div className="text-[14px] font-medium">{d.label}</div>
                  <div className="text-[12.5px] text-muted">{fmtDate(d.date)} ({relDays(d.date)}), {s.name}</div>
                </div>
              </li>
            ))}
            {!deadlines.length && <li className="text-[14px] text-ink-2">No upcoming dates apply to your systems.</li>}
          </ul>
        </Panel>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
        <span>{events.length} audit events recorded in this workspace.</span>
        <Link to="/app/audit" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">Open audit trail <ArrowRight className="size-3.5" /></Link>
      </div>
    </>
  );
}
