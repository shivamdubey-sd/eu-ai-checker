import { ExternalLink, Radar } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CHANGES } from '@shared/regulatory/changes';
import { InfoNote, PageHeader, Panel } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useStore } from '@/lib/store';

const STATUS: Record<string, { label: string; cls: string }> = {
  binding: { label: 'Binding law', cls: 'bg-brand-tint text-brand-ink' },
  non_binding_guidance: { label: 'Non-binding guidance', cls: 'bg-neutral-tint text-ink-2' },
  draft: { label: 'Draft', cls: 'bg-transparency-tint text-transparency' },
  consultation: { label: 'Consultation', cls: 'bg-transparency-tint text-transparency' },
};

export default function Updates() {
  const { systems } = useStore();
  const [kb, setKb] = useState<Awaited<ReturnType<typeof api.kbStatus>> | null>(null);
  const [kbErr, setKbErr] = useState(false);
  useEffect(() => {
    api.kbStatus().then(setKb).catch(() => setKbErr(true));
  }, []);
  const changes = [...CHANGES].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <PageHeader title="Regulatory updates" description="Verified changes to the EU AI Act framework and which of your assessed systems each one affects." />
      <div className="grid xl:grid-cols-[1fr_340px] gap-5 items-start">
        <ol className="flex flex-col gap-4">
          {changes.map((c) => {
            const hit = systems.filter((s) => c.affects(s.result));
            return (
              <li key={c.id} className="panel p-5">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <span className="font-semibold tabular">{fmtDate(c.date)}</span>
                  <span className={`px-2 py-0.5 rounded font-semibold ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                </div>
                <h2 className="text-[17px] font-semibold mt-1.5">{c.title}</h2>
                <p className="text-[14px] text-ink-2 mt-1">{c.summary}</p>
                <div className="mt-3 p-3 rounded bg-paper border border-line">
                  <div className="text-[13px] font-semibold">Impact on your inventory: {hit.length ? `${hit.length} system${hit.length > 1 ? 's' : ''}` : 'none'}</div>
                  {hit.length > 0 && (
                    <>
                      <p className="text-[13px] text-ink-2 mt-0.5">{c.impact}</p>
                      <div className="flex flex-wrap gap-1.5 mt-2">{hit.map((s) => <Link key={s.id} to={`/app/systems/${s.id}`} className="text-[12.5px] px-2 py-0.5 rounded border border-line-strong hover:border-brand">{s.name}</Link>)}</div>
                    </>
                  )}
                </div>
                <a href={c.source.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand mt-3 hover:underline">{c.source.label} <ExternalLink className="size-3" /></a>
              </li>
            );
          })}
        </ol>
        <aside className="flex flex-col gap-4 xl:sticky xl:top-20">
          <Panel title="Knowledge base monitor">
            <div className="flex gap-3">
              <Radar className="size-5 text-brand shrink-0" aria-hidden />
              <div className="text-[13.5px]">
                {kb ? (
                  <>
                    <p>Ingested: consolidated version <strong>{kb.meta.consolidated_version ?? 'unknown'}</strong>, {kb.counts.article ?? 0} article, {kb.counts.annex ?? 0} annex and {kb.counts.recital ?? 0} recital passages.</p>
                    <p className="text-ink-2 mt-2">{kb.monitor ? `Last check ${fmtDate(kb.monitor.checked_at)}: ${kb.monitor.detail}` : 'The daily EUR-Lex check has not run yet.'}</p>
                    <p className="text-ink-2 mt-2">Semantic search: {kb.semanticSearch ? 'on (Vectorize)' : 'keyword only'}.</p>
                  </>
                ) : kbErr ? (
                  <p className="text-ink-2">Knowledge base status is unavailable right now.</p>
                ) : (
                  <p className="text-ink-2">Loading…</p>
                )}
              </div>
            </div>
          </Panel>
          <InfoNote>A scheduled job checks EUR-Lex daily for a newer consolidated version of the AI Act and flags when the knowledge base needs re-ingestion. Changes listed here are curated and linked to their official source.</InfoNote>
        </aside>
      </div>
    </>
  );
}
