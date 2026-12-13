import { useState } from 'react';
import { ActionsTable } from '@/components/ActionsTable';
import { PageHeader, Select } from '@/components/ui';
import { useStore } from '@/lib/store';

export default function Actions() {
  const { systems, save } = useStore();
  const [status, setStatus] = useState<'open' | 'all' | 'done'>('open');
  const [prio, setPrio] = useState<'all' | 'P1' | 'P2' | 'P3'>('all');
  const rows = systems
    .flatMap((s) => s.actions.map((a) => ({ a, s })))
    .filter(({ a }) => (status === 'all' || (status === 'open' ? a.status !== 'done' : a.status === 'done')) && (prio === 'all' || a.priority === prio))
    .sort((x, y) => x.a.priority.localeCompare(y.a.priority) || x.a.due.localeCompare(y.a.due));
  return (
    <>
      <PageHeader title="Action centre" description="Remediation tasks across all systems, prioritised by obligation criticality and deadline." />
      <div className="flex flex-wrap gap-2 mb-4">
        <Select ariaLabel="Status filter" value={status} onChange={setStatus} className="w-44" options={[{ value: 'open', label: 'Open actions' }, { value: 'done', label: 'Completed' }, { value: 'all', label: 'All actions' }]} />
        <Select ariaLabel="Priority filter" value={prio} onChange={setPrio} className="w-40" options={[{ value: 'all', label: 'All priorities' }, { value: 'P1', label: 'P1 only' }, { value: 'P2', label: 'P2 only' }, { value: 'P3', label: 'P3 only' }]} />
        <span className="self-center text-[13px] text-muted tabular">{rows.length} shown</span>
      </div>
      <ActionsTable showSystem rows={rows} onChange={(a, s) => save({ ...s, actions: s.actions.map((x) => (x.id === a.id ? a : x)) }, { type: 'action_updated', summary: `Action "${a.title}" set to ${a.status}` })} />
    </>
  );
}
