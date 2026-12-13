import { ArrowRight, BadgeCheck, Check, Code2, Compass, UserRound } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { classify } from '@shared/engine/classify';
import { SCENARIOS } from '@shared/engine/scenarios';
import { Logo } from '@/components/Logo';
import { startTour } from '@/components/Tour';
import { ProvisionChip, RiskBadge } from '@/components/ui';
import { useStore } from '@/lib/store';

function HeroTrace() {
  const sc = SCENARIOS.find((s) => s.id === 'cv-screening')!;
  const r = useMemo(() => classify(sc.facts), [sc]);
  const shown = r.steps.filter((s) => ['scope_ai_system', 'prohibited', 'high_risk_annex_iii', 'transparency'].includes(s.rule));
  return (
    <div className="panel p-5 md:p-6 shadow-[0_1px_0_rgba(20,32,43,0.04),0_12px_32px_-12px_rgba(20,32,43,0.18)]" aria-label="Example assessment">
      <div className="text-[12.5px] text-muted">Example assessment</div>
      <p className="text-[15px] mt-1 leading-snug">“…parses CVs, <mark className="bg-cite-tint text-ink px-0.5 rounded">scores each candidate</mark> against the job description and <mark className="bg-cite-tint text-ink px-0.5 rounded">ranks applicants</mark> so recruiters can decide who to interview.”</p>
      <ol className="mt-4 flex flex-col gap-2.5">
        {shown.map((s, i) => (
          <li key={i} className="trace-in grid grid-cols-[20px_1fr] gap-2.5" style={{ animationDelay: `${300 + i * 260}ms` }}>
            <span className={`mt-0.5 size-5 rounded-full grid place-items-center ${s.outcome === 'triggered' ? 'bg-high-tint text-high' : s.outcome === 'info' ? 'bg-brand-tint text-brand' : 'bg-minimal-tint text-minimal'}`}>
              <Check className="size-3" aria-hidden />
            </span>
            <div>
              <div className="text-[14px] font-medium">{s.question}</div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className={`text-[12px] font-semibold ${s.outcome === 'triggered' ? 'text-high' : s.outcome === 'info' ? 'text-brand-ink' : 'text-minimal'}`}>{s.outcome === 'triggered' ? 'Applies' : s.outcome === 'info' ? 'Yes, in scope' : 'Does not apply'}</span>
                {s.provisions.slice(0, 2).map((p) => <ProvisionChip key={p.id} p={p} external />)}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="trace-in mt-5 pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3" style={{ animationDelay: `${300 + shown.length * 260}ms` }}>
        <RiskBadge category={r.category} size="lg" />
        <span className="text-[13px] text-ink-2 tabular">{r.obligations.length} obligations from 2 Dec 2027</span>
      </div>
    </div>
  );
}

export default function Landing() {
  const nav = useNavigate();
  const { systems, loadSamples } = useStore();
  const demo = () => {
    if (!systems.length) loadSamples();
    nav('/app');
    setTimeout(startTour, 400);
  };
  return (
    <div className="bg-paper">
      <header className="max-w-[1200px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between">
        <Link to="/" aria-label="Proviso – AI Compliance Checker, home"><Logo descriptor /></Link>
        <nav className="flex items-center gap-1 md:gap-3 text-[14.5px]">
          <Link to="/about" className="px-3 py-2 text-ink-2 hover:text-ink hidden sm:inline">Behind the product</Link>
          <Link to="/app" className="px-3 py-2 text-ink-2 hover:text-ink hidden sm:inline">Open the app</Link>
          <Link to="/app/assess" className="h-9 px-4 inline-flex items-center rounded-[var(--radius-control)] bg-brand text-white font-semibold hover:bg-brand-strong">Assess a system</Link>
        </nav>
      </header>

      <section className="max-w-[1200px] mx-auto px-5 md:px-8 pt-10 md:pt-16 pb-16 grid lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-14 items-center">
        <div>
          <p className="text-[15px] font-semibold text-brand mb-4">AI-Powered Regulatory Intelligence</p>
          <h1 className="font-display text-[40px] md:text-[54px] leading-[1.04] font-bold tracking-[-0.03em] max-w-[14ch]">Understand your AI risks. Navigate EU AI Act compliance.</h1>
          <p className="text-[18px] text-ink-2 mt-5 max-w-[52ch] leading-relaxed">Describe an AI system in plain language. Proviso finds the rules that apply, explains why with citations to the regulation, and turns the gaps into a plan your team can track.</p>
          <div className="flex flex-wrap gap-3 mt-8">
            <button onClick={demo} className="h-11 px-5 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-brand text-white font-semibold text-[15px] hover:bg-brand-strong"><Compass className="size-4" />Explore the live demo</button>
            <Link to="/app/assess" className="h-11 px-5 inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface font-semibold text-[15px] hover:border-ink-2">Assess your AI system <ArrowRight className="size-4" /></Link>
          </div>
          <p className="text-[13px] text-muted mt-4">No sign-up. Sample data included. Preliminary assessments, not legal advice.</p>
        </div>
        <HeroTrace />
      </section>

      <section className="border-y border-line bg-surface">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-5 grid sm:grid-cols-3 gap-4 text-[14px]">
          <div><div className="font-semibold">Current law, not last year’s</div><div className="text-ink-2">Consolidated AI Act of 27 July 2026, including the Digital Omnibus amendments.</div></div>
          <div><div className="font-semibold">High-risk duties from 2 Dec 2027</div><div className="text-ink-2">Annex I products from 2 Aug 2028. Article 50 transparency already applies.</div></div>
          <div><div className="font-semibold">Answers you can verify</div><div className="text-ink-2">Every regulatory claim links to the article it relies on, on EUR-Lex.</div></div>
        </div>
      </section>

      <section className="max-w-[1200px] mx-auto px-5 md:px-8 py-20">
        <h2 className="text-[30px] font-bold max-w-[24ch]">From a paragraph of text to a tracked compliance plan</h2>
        <ol className="grid md:grid-cols-4 gap-8 mt-10">
          {[
            ['Describe', 'Write what the system does in your own words, or start from an industry example.'],
            ['Clarify', 'If a decisive fact is missing, you get a specific question instead of a guess.'],
            ['Classify', 'Deterministic rules decide the category and show each step with its legal basis.'],
            ['Act', 'Obligations become evidence checklists and a prioritised plan with owners and dates.'],
          ].map(([t, d], i) => (
            <li key={t}>
              <div className="font-display text-[15px] font-bold text-brand tabular">{i + 1}</div>
              <div className="text-[18px] font-semibold mt-1">{t}</div>
              <p className="text-ink-2 mt-1.5 text-[15px] leading-relaxed">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-ink text-white">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-20 grid lg:grid-cols-[1fr_1.2fr] gap-12">
          <div>
            <h2 className="text-[30px] font-bold text-white">Built so you can check its work</h2>
            <p className="text-white/75 mt-3 text-[16px] leading-relaxed max-w-[46ch]">Compliance decisions need to be traceable. Proviso separates what the rules decide from what the model writes, and shows both.</p>
            <Link to="/about" className="inline-flex items-center gap-1.5 mt-6 font-semibold text-white underline underline-offset-4">How the AI works <ArrowRight className="size-4" /></Link>
          </div>
          <dl className="grid sm:grid-cols-2 gap-x-10 gap-y-8">
            {[
              ['Rules decide, AI explains', 'Language models extract facts and draft explanations. The risk category comes from deterministic rules over facts you confirm.'],
              ['Citations are verified', 'Copilot quotes are checked word for word against retrieved regulation text. Anything that fails is removed before you see it.'],
              ['Uncertainty is visible', 'Missing information produces “provisional” or “needs more information”, never a forced classification.'],
              ['People stay accountable', 'Edit any fact, record a reviewer override with reasons, and sign off. Every change lands in a hash-chained audit trail.'],
            ].map(([t, d]) => (
              <div key={t}>
                <dt className="font-semibold text-[16px] flex items-center gap-2"><BadgeCheck className="size-4 text-[#7fc7d3]" aria-hidden />{t}</dt>
                <dd className="text-white/75 mt-1.5 text-[14.5px] leading-relaxed">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="max-w-[1200px] mx-auto px-5 md:px-8 py-20">
        <h2 className="text-[30px] font-bold">One workspace for AI governance</h2>
        <div className="grid md:grid-cols-2 gap-x-14 mt-8 divide-y divide-line md:divide-y-0">
          {[
            ['AI system inventory', 'Every system with its category, role, readiness and next deadline.'],
            ['Obligations and evidence', 'Each applicable obligation lists the evidence an auditor expects. Readiness only counts what is evidenced.'],
            ['What-if simulator', 'Change purpose, role, profiling or oversight and compare the regulatory outcome before you build.'],
            ['Copilot with sources', 'Ask about the Act or your systems. Answers cite the passages they rely on.'],
            ['Action centre and risk register', 'Prioritised remediation with owners and due dates, and a likelihood-impact view of open risks.'],
            ['Reports and audit trail', 'Board-ready PDF reports, CSV exports and a tamper-evident history of decisions.'],
          ].map(([t, d]) => (
            <div key={t} className="py-5 md:border-t md:border-line">
              <div className="text-[17px] font-semibold">{t}</div>
              <p className="text-ink-2 mt-1 text-[15px]">{d}</p>
            </div>
          ))}
        </div>
        <div className="mt-12 panel p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <div className="text-[20px] font-bold">See it with realistic examples</div>
            <p className="text-ink-2 mt-1">Six sample systems across recruitment, banking, retail and healthcare. Nothing to configure.</p>
          </div>
          <button onClick={demo} className="h-11 px-5 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-brand text-white font-semibold hover:bg-brand-strong shrink-0"><Compass className="size-4" />Start the guided demo</button>
        </div>
      </section>

      <footer className="border-t border-line bg-surface">
        <div className="max-w-[1200px] mx-auto px-5 md:px-8 py-8 flex flex-col md:flex-row justify-between gap-6 text-[13.5px] text-ink-2">
          <div className="max-w-[60ch]">
            <Logo size={22} descriptor />
            <p className="mt-3 font-semibold text-ink">AI-Powered Regulatory Intelligence</p>
            <p className="mt-2">Proviso provides preliminary, AI-assisted assessments for information purposes. It is not legal advice and does not replace a conformity assessment or advice from qualified counsel.</p>
          </div>
          <div className="flex flex-col gap-2">
            <span>Designed and built by Shivam Dubey</span>
            <div className="flex gap-4">
              <a className="inline-flex items-center gap-1.5 hover:text-ink" href="https://www.linkedin.com/in/shivamdubey-productmanager/" target="_blank" rel="noreferrer"><UserRound className="size-4" />LinkedIn</a>
              <a className="inline-flex items-center gap-1.5 hover:text-ink" href="https://github.com/shivamdubey-sd/eu-ai-checker" target="_blank" rel="noreferrer"><Code2 className="size-4" />Source</a>
              <Link className="hover:text-ink" to="/about">Behind the product</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
