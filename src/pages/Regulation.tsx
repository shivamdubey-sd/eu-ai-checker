import { ExternalLink, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Empty, InfoNote, PageHeader, Panel, inputCls } from '@/components/ui';
import { api } from '@/lib/api';
import { SOURCES } from '@shared/regulatory/sources';

type Toc = Awaited<ReturnType<typeof api.toc>>['items'];
type Prov = Awaited<ReturnType<typeof api.provision>>;
type Results = Awaited<ReturnType<typeof api.search>>;

export default function Regulation() {
  const { id } = useParams();
  const nav = useNavigate();
  const [toc, setToc] = useState<Toc | null>(null);
  const [tocErr, setTocErr] = useState(false);
  const [prov, setProv] = useState<Prov | null>(null);
  const [provErr, setProvErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Results | null>(null);
  const [filter, setFilter] = useState<'article' | 'annex' | 'recital'>('article');

  useEffect(() => {
    api.toc().then((r) => setToc(r.items)).catch(() => setTocErr(true));
  }, []);
  useEffect(() => {
    if (!id) return setProv(null);
    setProvErr(null);
    api.provision(id).then(setProv).catch((e) => setProvErr(e.message));
  }, [id]);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setRes(await api.search(q).catch(() => ({ results: [], methods: [] })));
  }

  if (tocErr)
    return (
      <>
        <PageHeader title="Regulation explorer" />
        <Panel><Empty title="Knowledge base unavailable" body="The regulation text could not be loaded. You can read the official consolidated text on EUR-Lex in the meantime." action={<a className="font-semibold text-brand inline-flex items-center gap-1" href={SOURCES.ai_act_consolidated.url} target="_blank" rel="noreferrer">Open on EUR-Lex <ExternalLink className="size-3.5" /></a>} /></Panel>
      </>
    );

  return (
    <>
      <PageHeader title="Regulation explorer" description="Search and read the AI Act as consolidated on 27 July 2026, including the amendments made by the Digital Omnibus. Amended passages are marked." />
      <div className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
        <aside className="panel p-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-110px)] flex flex-col">
          <form onSubmit={search} className="relative mb-3">
            <Search className="size-4 absolute left-3 top-3 text-muted" aria-hidden />
            <input className={`${inputCls} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, or type “Article 50”" aria-label="Search the regulation" />
          </form>
          {res ? (
            <div className="overflow-y-auto">
              <div className="flex justify-between text-[12px] text-muted px-1 mb-2"><span>{res.results.length} results via {res.methods.join(' + ') || 'search'}</span><button className="font-semibold text-brand" onClick={() => setRes(null)}>Clear</button></div>
              <ul className="flex flex-col gap-1">
                {res.results.map((r) => (
                  <li key={r.chunk_id}>
                    <button onClick={() => nav(`/app/regulation/${r.provision_id}`)} className="w-full text-left p-2 rounded hover:bg-neutral-tint">
                      <div className="text-[13px] font-semibold text-cite">{r.label} <span className="text-ink font-medium">{r.title}</span></div>
                      <div className="text-[12.5px] text-ink-2 line-clamp-2">{r.excerpt}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <div className="flex gap-1 mb-2" role="tablist">
                {(['article', 'annex', 'recital'] as const).map((k) => (
                  <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`flex-1 h-8 text-[13px] font-semibold rounded ${filter === k ? 'bg-brand-tint text-brand-ink' : 'text-ink-2 hover:bg-neutral-tint'}`}>{k === 'article' ? 'Articles' : k === 'annex' ? 'Annexes' : 'Recitals'}</button>
                ))}
              </div>
              <ul className="overflow-y-auto flex flex-col">
                {!toc && <li className="text-[13px] text-ink-2 p-2">Loading…</li>}
                {toc?.filter((t) => t.kind === filter).map((t) => (
                  <li key={t.provision_id}>
                    <Link to={`/app/regulation/${t.provision_id}`} className={`block px-2 py-1.5 rounded text-[13.5px] ${id === t.provision_id ? 'bg-brand-tint text-brand-ink font-semibold' : 'hover:bg-neutral-tint'}`}>
                      <span className="font-semibold tabular">{t.kind === 'article' ? `Art. ${t.number}` : t.kind === 'annex' ? `Annex ${t.number}` : `(${t.number})`}</span> {t.kind !== 'recital' && <span className="text-ink-2">{t.title}</span>}
                      {t.amended ? <span className="ml-1 text-[11px] font-semibold text-cite">amended</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
        <div className="min-w-0">
          {prov ? (
            <article className="panel p-6 md:p-8">
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] mb-2">
                <span className={`px-2 py-0.5 rounded font-semibold ${prov.binding === 'recital' ? 'bg-neutral-tint text-ink-2' : 'bg-brand-tint text-brand-ink'}`}>{prov.binding === 'recital' ? 'Recital: aids interpretation, not operative' : 'Operative provision'}</span>
                {prov.amended && <span className="px-2 py-0.5 rounded font-semibold bg-cite-tint text-cite">Amended by Regulation (EU) 2026/1744</span>}
                <span className="text-muted">Source version {prov.version}</span>
              </div>
              <h2 className="text-[24px] font-bold">{prov.kind === 'article' ? `Article ${prov.number}` : prov.kind === 'annex' ? `Annex ${prov.number}` : `Recital ${prov.number}`}</h2>
              {prov.kind !== 'recital' && <p className="text-[17px] text-ink-2 mt-0.5">{prov.title}</p>}
              <div className="mt-5 flex flex-col gap-4 max-w-[72ch]">
                {prov.paragraphs.map((p) => (
                  <div key={p.chunk_id} className={`text-[15.5px] leading-[1.65] whitespace-pre-line ${p.amended ? 'border-l-2 border-cite pl-3' : ''}`}>
                    {p.paragraph && !p.paragraph.includes('-') && p.paragraph !== '0' && <span className="font-semibold mr-1.5 tabular">{p.paragraph}.</span>}
                    {p.text}
                  </div>
                ))}
              </div>
              <a href={prov.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-6 text-[13.5px] font-semibold text-brand hover:underline">Verify on EUR-Lex <ExternalLink className="size-3.5" /></a>
            </article>
          ) : provErr ? (
            <Panel><Empty title="Provision not found" body={provErr} /></Panel>
          ) : (
            <div className="flex flex-col gap-4">
              <InfoNote tone="brand">{SOURCES.ai_act_consolidated.statusNote}</InfoNote>
              <Panel title="Good places to start">
                <ul className="grid sm:grid-cols-2 gap-3 text-[14px]">
                  {[['art_5', 'Article 5', 'Prohibited AI practices'], ['art_6', 'Article 6', 'Classification rules for high-risk systems'], ['anx_III', 'Annex III', 'High-risk use cases'], ['art_26', 'Article 26', 'Obligations of deployers'], ['art_50', 'Article 50', 'Transparency obligations'], ['art_113', 'Article 113', 'Application dates (as amended)']].map(([pid, l, t]) => (
                    <li key={pid}><Link to={`/app/regulation/${pid}`} className="block p-3 rounded border border-line hover:border-brand"><span className="font-semibold text-cite">{l}</span><span className="block text-ink-2">{t}</span></Link></li>
                  ))}
                </ul>
              </Panel>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
