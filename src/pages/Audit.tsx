import { Download, ShieldCheck, ShieldX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Empty, PageHeader, Panel } from '@/components/ui';
import { useStore } from '@/lib/store';

export default function Audit() {
  const { events, verifyChain } = useStore();
  const [check, setCheck] = useState<Awaited<ReturnType<typeof verifyChain>> | null>(null);
  const download = () => {
    const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'proviso-audit-trail.json' });
    a.click();
  };
  return (
    <>
      <PageHeader title="Audit trail" description="Every assessment, edit, override, sign-off and export, in order. Each event is chained to the previous one with a SHA-256 hash, so later tampering is detectable." actions={<><Button onClick={async () => setCheck(await verifyChain())} icon={<ShieldCheck className="size-4" />}>Verify integrity</Button><Button onClick={download} icon={<Download className="size-4" />}>Export JSON</Button></>} />
      {check && (
        <div className={`mb-4 flex items-center gap-2 text-[14px] p-3 rounded border ${check.ok ? 'bg-minimal-tint border-minimal/30 text-minimal' : 'bg-prohibited-tint border-prohibited/30 text-prohibited'}`}>
          {check.ok ? <ShieldCheck className="size-4" /> : <ShieldX className="size-4" />}
          {check.ok ? `Hash chain intact across ${check.checked} events.` : `Chain broken at event ${check.brokenAt}. Records may have been altered.`}
        </div>
      )}
      <Panel>
        {events.length ? (
          <div className="overflow-x-auto -m-5">
            <table className="w-full text-[14px] min-w-[720px]">
              <thead className="bg-paper text-left text-[12.5px] text-ink-2"><tr><th className="font-semibold px-5 py-2.5">Time</th><th className="font-semibold px-3 py-2.5">Event</th><th className="font-semibold px-3 py-2.5">System</th><th className="font-semibold px-3 py-2.5">Hash</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-t border-line align-top">
                    <td className="px-5 py-2.5 text-ink-2 tabular whitespace-nowrap">{new Date(e.ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' })}</td>
                    <td className="px-3 py-2.5">{e.summary}<div className="text-[12px] text-muted">{e.type.replace(/_/g, ' ')}</div></td>
                    <td className="px-3 py-2.5">{e.systemId ? <Link to={`/app/systems/${e.systemId}`} className="hover:underline">{e.systemName}</Link> : ''}</td>
                    <td className="px-3 py-2.5 text-[12px] text-muted tabular" title={e.hash}>{e.hash.slice(0, 12)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="No events yet" body="Events are recorded as you assess systems and update their compliance status." />}
      </Panel>
    </>
  );
}
