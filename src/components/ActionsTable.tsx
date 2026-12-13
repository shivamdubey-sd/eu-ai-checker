import { Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Obligation } from '@shared/engine/types';
import { addDays } from '@/lib/derive';
import { fmtDate, uid } from '@/lib/format';
import type { Action, AISystem } from '@/lib/model';
import { Button, Empty, Select, inputCls } from './ui';

const STATUS = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'In progress' },
  { value: 'done', label: 'Done' },
];
const PRIO_CLS = { P1: 'bg-high-tint text-high', P2: 'bg-transparency-tint text-transparency', P3: 'bg-neutral-tint text-ink-2' };

export function ActionsTable({ rows, onChange, onAdd, obligations, showSystem }: { rows: { a: Action; s: AISystem }[]; onChange: (a: Action, s: AISystem) => void; onAdd?: (a: Action) => void; obligations?: Obligation[]; showSystem?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [ob, setOb] = useState(obligations?.[0]?.id ?? '');
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="panel overflow-hidden">
      {onAdd && (
        <div className="px-4 py-3 border-b border-line flex flex-wrap gap-2 items-center justify-between">
          <span className="text-[13px] text-ink-2">
            <Sparkles className="inline size-3.5 text-brand mr-1" aria-hidden />AI-drafted actions are tailored to the system; rule-based actions cover every applicable obligation.
          </span>
          <Button size="sm" onClick={() => setAdding((x) => !x)} icon={<Plus className="size-3.5" />}>Add action</Button>
        </div>
      )}
      {adding && onAdd && (
        <div className="px-4 py-3 border-b border-line grid md:grid-cols-[1fr_260px_auto] gap-2">
          <input className={inputCls} placeholder="What needs to happen" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select value={ob} onChange={setOb} options={(obligations ?? []).map((o) => ({ value: o.id, label: o.title }))} ariaLabel="Obligation" />
          <Button variant="primary" disabled={title.trim().length < 3} onClick={() => { onAdd({ id: uid('a_'), title: title.trim(), obligationId: ob, rationale: '', priority: 'P2', effort: 'M', owner: '', due: addDays(today, 60), status: 'todo', origin: 'manual' }); setTitle(''); setAdding(false); }}>Add</Button>
        </div>
      )}
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px] min-w-[760px]">
            <thead className="bg-paper text-left text-[12.5px] text-ink-2">
              <tr>
                <th className="font-semibold px-4 py-2.5">Action</th>
                {showSystem && <th className="font-semibold px-3 py-2.5">System</th>}
                <th className="font-semibold px-3 py-2.5">Priority</th>
                <th className="font-semibold px-3 py-2.5">Owner</th>
                <th className="font-semibold px-3 py-2.5">Due</th>
                <th className="font-semibold px-3 py-2.5 w-[140px]">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ a, s }) => {
                const ob = s.result.obligations.find((o) => o.id === a.obligationId);
                const overdue = a.status !== 'done' && a.due < today;
                return (
                  <tr key={a.id} className="border-t border-line align-top">
                    <td className="px-4 py-3">
                      <div className={`font-medium ${a.status === 'done' ? 'line-through text-muted' : ''}`}>{a.title}</div>
                      <div className="text-[12.5px] text-muted mt-0.5">{ob?.title ?? 'General'}{a.origin === 'ai' ? ', AI-drafted' : a.origin === 'baseline' ? ', rule-based' : ''}</div>
                      {a.rationale && a.origin === 'ai' && <div className="text-[12.5px] text-ink-2 mt-0.5">{a.rationale}</div>}
                    </td>
                    {showSystem && <td className="px-3 py-3"><Link className="hover:underline" to={`/app/systems/${s.id}?tab=actions`}>{s.name}</Link></td>}
                    <td className="px-3 py-3"><span className={`text-[12px] font-semibold px-1.5 py-0.5 rounded ${PRIO_CLS[a.priority]}`}>{a.priority}</span></td>
                    <td className="px-3 py-3">
                      <input aria-label="Owner" defaultValue={a.owner} placeholder="Unassigned" onBlur={(e) => e.target.value !== a.owner && onChange({ ...a, owner: e.target.value }, s)} className="w-full min-w-[120px] bg-transparent border-b border-transparent hover:border-line focus:border-brand focus:outline-none text-[14px]" />
                    </td>
                    <td className={`px-3 py-3 tabular whitespace-nowrap ${overdue ? 'text-prohibited font-semibold' : ''}`}>{fmtDate(a.due)}{overdue ? ' (overdue)' : ''}</td>
                    <td className="px-3 py-3"><Select ariaLabel="Status" value={a.status} onChange={(v) => onChange({ ...a, status: v as Action['status'] }, s)} options={STATUS} className="h-8 text-[13px]" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No actions yet" body="Actions appear when obligations apply to a system. Assess a system or load the sample workspace." />
      )}
    </div>
  );
}
