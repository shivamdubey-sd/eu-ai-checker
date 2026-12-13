import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { uid } from '@/lib/format';
import type { AISystem, Risk } from '@/lib/model';
import { Button, Empty, Select, inputCls } from './ui';

const LV = ['', 'Low', 'Medium', 'High'];
const STATUS = [
  { value: 'open', label: 'Open' },
  { value: 'mitigating', label: 'Mitigating' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'closed', label: 'Closed' },
];
export const severity = (r: Pick<Risk, 'likelihood' | 'impact'>) => r.likelihood * r.impact;
const sevCls = (n: number) => (n >= 6 ? 'bg-high-tint text-high' : n >= 3 ? 'bg-transparency-tint text-transparency' : 'bg-minimal-tint text-minimal');

export function RisksTable({ rows, onChange, onAdd, showSystem }: { rows: { r: Risk; s: AISystem }[]; onChange: (r: Risk, s: AISystem) => void; onAdd?: (r: Risk) => void; showSystem?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const sorted = [...rows].sort((a, b) => severity(b.r) - severity(a.r));
  return (
    <div className="panel overflow-hidden">
      {onAdd && (
        <div className="px-4 py-3 border-b border-line flex justify-between items-center gap-2">
          <span className="text-[13px] text-ink-2">Severity = likelihood × impact (1 to 9).</span>
          <Button size="sm" onClick={() => setAdding((x) => !x)} icon={<Plus className="size-3.5" />}>Add risk</Button>
        </div>
      )}
      {adding && onAdd && (
        <div className="px-4 py-3 border-b border-line flex gap-2">
          <input className={inputCls} placeholder="Describe the risk" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Button variant="primary" disabled={title.trim().length < 3} onClick={() => { onAdd({ id: uid('r_'), title: title.trim(), description: '', likelihood: 2, impact: 2, owner: '', status: 'open', origin: 'manual' }); setTitle(''); setAdding(false); }}>Add</Button>
        </div>
      )}
      {sorted.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[14px] min-w-[760px]">
            <thead className="bg-paper text-left text-[12.5px] text-ink-2">
              <tr>
                <th className="font-semibold px-4 py-2.5">Risk</th>
                {showSystem && <th className="font-semibold px-3 py-2.5">System</th>}
                <th className="font-semibold px-3 py-2.5">Likelihood</th>
                <th className="font-semibold px-3 py-2.5">Impact</th>
                <th className="font-semibold px-3 py-2.5">Severity</th>
                <th className="font-semibold px-3 py-2.5 w-[140px]">Status</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(({ r, s }) => (
                <tr key={r.id} className="border-t border-line align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.title}</div>
                    {r.description && <div className="text-[12.5px] text-ink-2 mt-0.5">{r.description}</div>}
                    <div className="text-[12px] text-muted mt-0.5">{r.origin === 'ai' ? 'Identified by AI analysis' : r.origin === 'engine' ? 'From classification rules' : 'Added manually'}</div>
                  </td>
                  {showSystem && <td className="px-3 py-3"><Link className="hover:underline" to={`/app/systems/${s.id}?tab=risks`}>{s.name}</Link></td>}
                  <td className="px-3 py-3"><Select ariaLabel="Likelihood" value={String(r.likelihood)} onChange={(v) => onChange({ ...r, likelihood: Number(v) as Risk['likelihood'] }, s)} options={[1, 2, 3].map((n) => ({ value: String(n), label: LV[n] }))} className="h-8 text-[13px] w-28" /></td>
                  <td className="px-3 py-3"><Select ariaLabel="Impact" value={String(r.impact)} onChange={(v) => onChange({ ...r, impact: Number(v) as Risk['impact'] }, s)} options={[1, 2, 3].map((n) => ({ value: String(n), label: LV[n] }))} className="h-8 text-[13px] w-28" /></td>
                  <td className="px-3 py-3"><span className={`tabular text-[13px] font-semibold px-2 py-0.5 rounded ${sevCls(severity(r))}`}>{severity(r)}</span></td>
                  <td className="px-3 py-3"><Select ariaLabel="Status" value={r.status} onChange={(v) => onChange({ ...r, status: v as Risk['status'] }, s)} options={STATUS} className="h-8 text-[13px]" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No risks recorded" body="Risks come from classification rules and AI analysis, or you can add your own." />
      )}
    </div>
  );
}

export function RiskMatrix({ risks }: { risks: Risk[] }) {
  const open = risks.filter((r) => r.status !== 'closed');
  return (
    <div>
      <div className="grid grid-cols-[auto_repeat(3,1fr)] gap-1 text-[12px]" role="table" aria-label="Risk matrix">
        <div />
        {[1, 2, 3].map((i) => <div key={i} className="text-center text-muted pb-1">{LV[i]}</div>)}
        {[3, 2, 1].map((l) => (
          <div key={l} className="contents" role="row">
            <div className="text-muted pr-2 self-center text-right">{LV[l]}</div>
            {[1, 2, 3].map((i) => {
              const n = open.filter((r) => r.likelihood === l && r.impact === i).length;
              return (
                <div key={i} className={`h-12 rounded grid place-items-center font-semibold tabular text-[15px] ${sevCls(l * i)}`} role="cell" aria-label={`Likelihood ${LV[l]}, impact ${LV[i]}: ${n}`}>
                  {n || ''}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[11.5px] text-muted mt-2 pl-14"><span>Impact →</span><span>Rows: likelihood</span></div>
    </div>
  );
}
