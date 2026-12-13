import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ButtonLink, DeterminationTag, Empty, Meter, PageHeader, RiskBadge, Select, inputCls } from '@/components/ui';
import { readinessOf } from '@/lib/derive';
import { CATEGORY, fmtDate } from '@/lib/format';
import { effectiveCategory } from '@/lib/model';
import { useStore } from '@/lib/store';
import type { RiskCategory } from '@shared/engine/types';

export default function Systems() {
  const { systems, loadSamples } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | RiskCategory>('all');
  const list = systems
    .filter((s) => (cat === 'all' || effectiveCategory(s) === cat) && `${s.name} ${s.facts.intendedPurpose} ${s.owner}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => CATEGORY[effectiveCategory(a)].order - CATEGORY[effectiveCategory(b)].order || a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="AI systems" description="Your inventory of AI systems, their regulatory category and how far each is towards compliance." actions={<ButtonLink to="/app/assess" variant="primary" icon={<Plus className="size-4" />}>New assessment</ButtonLink>} />
      {systems.length ? (
        <>
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <div className="relative flex-1">
              <Search className="size-4 absolute left-3 top-3 text-muted" aria-hidden />
              <input className={`${inputCls} pl-9`} placeholder="Search by name, purpose or owner" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search systems" />
            </div>
            <Select ariaLabel="Filter by category" value={cat} onChange={setCat} className="sm:w-60" options={[{ value: 'all', label: 'All categories' }, ...(Object.keys(CATEGORY) as RiskCategory[]).map((c) => ({ value: c, label: CATEGORY[c].label }))]} />
          </div>
          <div className="panel overflow-x-auto">
            <table className="w-full text-[14px] min-w-[820px]">
              <thead className="bg-paper text-left text-[12.5px] text-ink-2">
                <tr>
                  <th className="font-semibold px-4 py-2.5">System</th>
                  <th className="font-semibold px-3 py-2.5">Category</th>
                  <th className="font-semibold px-3 py-2.5">Role</th>
                  <th className="font-semibold px-3 py-2.5 w-[200px]">Readiness</th>
                  <th className="font-semibold px-3 py-2.5">Open actions</th>
                  <th className="font-semibold px-3 py-2.5">Updated</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className="border-t border-line hover:bg-paper/60">
                    <td className="px-4 py-3">
                      <Link to={`/app/systems/${s.id}`} className="font-semibold hover:underline">{s.name}</Link>
                      <div className="text-[12.5px] text-ink-2 line-clamp-1 max-w-[360px]">{s.facts.intendedPurpose}</div>
                      {s.isSample && <span className="text-[11.5px] text-muted">Sample data</span>}
                    </td>
                    <td className="px-3 py-3"><div className="flex flex-col items-start gap-1"><RiskBadge category={effectiveCategory(s)} size="sm" provisional={s.result.determination !== 'determined'} />{s.result.determination !== 'determined' && <DeterminationTag d={s.result.determination} />}</div></td>
                    <td className="px-3 py-3 text-ink-2">{s.result.roleLabel}</td>
                    <td className="px-3 py-3"><Meter value={readinessOf(s).score} /></td>
                    <td className="px-3 py-3 tabular">{s.actions.filter((a) => a.status !== 'done').length}</td>
                    <td className="px-3 py-3 text-ink-2 whitespace-nowrap">{fmtDate(s.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <p className="p-6 text-ink-2 text-[14px]">No systems match your filters.</p>}
          </div>
        </>
      ) : (
        <div className="panel"><Empty title="No AI systems yet" body="Assess your first system or load the sample workspace to explore." action={<div className="flex gap-2"><ButtonLink to="/app/assess" variant="primary">Assess a system</ButtonLink><button onClick={loadSamples} className="h-10 px-4 font-semibold text-brand">Load samples</button></div>} /></div>
      )}
    </>
  );
}
