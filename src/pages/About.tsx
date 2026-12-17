import { ArrowLeft, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { ApiError, api } from '@/lib/api';

// "Behind the product" is internal: its content is served only to an authenticated administrator
// by /api/admin/about and is not part of the public bundle.
export default function About() {
  const [state, setState] = useState<{ toc: [string, string][]; html: string; runtime: { platform: string; semanticSearch: boolean } } | 'denied' | 'error' | null>(null);
  useEffect(() => {
    api.adminAbout().then(setState).catch((e) => setState(e instanceof ApiError && (e.status === 403 || e.status === 401) ? 'denied' : 'error'));
  }, []);
  return (
    <div className="bg-paper min-h-screen">
      <header className="max-w-[1100px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between">
        <Link to="/" aria-label="Proviso – AI Compliance Checker, home"><Logo descriptor /></Link>
        <Link to="/app" className="h-9 px-4 inline-flex items-center rounded-[var(--radius-control)] bg-brand text-white font-semibold text-[14px] hover:bg-brand-strong">Open the app</Link>
      </header>
      {state === null && <p className="max-w-[1100px] mx-auto px-5 md:px-8 py-10 text-ink-2 text-[14px]" role="status">Loading…</p>}
      {(state === 'denied' || state === 'error') && (
        <div className="max-w-[620px] mx-auto px-5 py-20 text-center">
          <Lock className="size-6 mx-auto text-muted" aria-hidden />
          <h1 className="text-[24px] font-bold mt-3">{state === 'denied' ? 'This page is not public' : 'This page could not be loaded'}</h1>
          <p className="text-ink-2 mt-2">{state === 'denied' ? 'It is available to the administrator only.' : 'Try again in a moment.'}</p>
          <Link to="/app" className="inline-block mt-6 font-semibold text-brand underline underline-offset-4">Explore the live demo</Link>
        </div>
      )}
      {typeof state === 'object' && state && (
        <div className="max-w-[1100px] mx-auto px-5 md:px-8 pb-20 grid lg:grid-cols-[220px_1fr] gap-10">
          <nav aria-label="On this page" className="hidden lg:block sticky top-20 h-fit pt-10">
            <Link to="/app" className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink mb-4"><ArrowLeft className="size-3.5" />Back to the app</Link>
            <ul className="flex flex-col gap-1.5 text-[14px]">
              {state.toc.map(([id, t]) => <li key={id}><a href={`#${id}`} className="text-ink-2 hover:text-ink">{t}</a></li>)}
            </ul>
          </nav>
          <article>
            <div className="pt-8 pb-8">
              <h1 className="text-[38px] md:text-[44px] font-bold leading-tight tracking-[-0.02em] max-w-[20ch]">Behind the product</h1>
              <p className="text-[18px] text-ink-2 mt-4 max-w-[62ch] leading-relaxed">How Proviso turns a plain-language description into a traceable EU AI Act assessment, why it is built the way it is, and how it is evaluated. Written by Shivam Dubey, who designed and built it.</p>
              <p className="text-[14px] px-3 py-2 mt-4 rounded bg-brand-tint text-brand-ink inline-block">Administrator view. Production API right now: {state.runtime.platform === 'vercel' ? 'Vercel Functions (keyword retrieval, browser-only workspaces)' : 'Cloudflare Workers (hybrid retrieval, accounts and sync)'}.</p>
            </div>
            {/* Trusted HTML: rendered at build time from internal/AboutContent.tsx, served by our own API. */}
            <div dangerouslySetInnerHTML={{ __html: state.html }} />
          </article>
        </div>
      )}
    </div>
  );
}
