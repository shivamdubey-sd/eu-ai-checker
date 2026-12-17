import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { ArchitectureDiagram } from '@/components/ArchitectureDiagram';
import evalResults from '@/data/eval-results.json';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

function RuntimeNote() {
  const [h, setH] = useState<{ platform?: string; semanticSearch: boolean } | null>(null);
  useEffect(() => {
    api.health().then(setH).catch(() => setH(null));
  }, []);
  if (!h) return null;
  return <p className="text-[14px] px-3 py-2 rounded bg-brand-tint text-brand-ink">Production API right now: {h.platform === 'vercel' ? 'Vercel Functions (keyword retrieval, browser-only workspaces)' : 'Cloudflare Workers (hybrid retrieval, accounts and sync)'}.</p>;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="py-10 border-t border-line scroll-mt-20">
      <h2 className="text-[24px] font-bold mb-4">{title}</h2>
      <div className="text-[16px] text-ink-2 leading-relaxed flex flex-col gap-4 max-w-[72ch]">{children}</div>
    </section>
  );
}

const TOC = [
  ['problem', 'Problem and users'],
  ['strategy', 'Product strategy'],
  ['architecture', 'Architecture'],
  ['agent', 'Agentic workflow'],
  ['rag', 'Retrieval (RAG)'],
  ['responsible', 'Responsible AI'],
  ['evaluation', 'Evaluation'],
  ['security', 'Security and privacy'],
  ['cost', 'Cost and performance'],
  ['differentiation', 'Differentiation'],
  ['limits', 'Limitations and roadmap'],
];

export default function About() {
  const e = evalResults as { generatedAt: string; rules: { total: number; passed: number; byTag: Record<string, { total: number; passed: number }> }; unitTests: { total: number; passed: number }; integration: { total: number; passed: number; adversarialPassed: number; adversarialTotal: number }; live?: { date: string; cases: number; correct: number; notes: string }; retrieval?: Record<'dev' | 'heldout', Record<'baseline' | 'improved', { queries: number; recallAt1: number; recallAt5: number; mrr: number }>> };
  return (
    <div className="bg-paper min-h-screen">
      <header className="max-w-[1100px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between">
        <Link to="/" aria-label="Proviso – AI Compliance Checker, home"><Logo descriptor /></Link>
        <Link to="/app" className="h-9 px-4 inline-flex items-center rounded-[var(--radius-control)] bg-brand text-white font-semibold text-[14px] hover:bg-brand-strong">Open the app</Link>
      </header>
      <div className="max-w-[1100px] mx-auto px-5 md:px-8 pb-20 grid lg:grid-cols-[220px_1fr] gap-10">
        <nav aria-label="On this page" className="hidden lg:block sticky top-20 h-fit pt-10">
          <Link to="/" className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink mb-4"><ArrowLeft className="size-3.5" />Home</Link>
          <ul className="flex flex-col gap-1.5 text-[14px]">
            {TOC.map(([id, t]) => <li key={id}><a href={`#${id}`} className="text-ink-2 hover:text-ink">{t}</a></li>)}
          </ul>
        </nav>
        <article>
          <div className="pt-8 pb-8">
            <h1 className="text-[38px] md:text-[44px] font-bold leading-tight tracking-[-0.02em] max-w-[20ch]">Behind the product</h1>
            <p className="text-[18px] text-ink-2 mt-4 max-w-[62ch] leading-relaxed">How Proviso turns a plain-language description into a traceable EU AI Act assessment, why it is built the way it is, and how it is evaluated. Written by Shivam Dubey, who designed and built it.</p>
          </div>

          <Section id="problem" title="Problem and users">
            <p>The EU AI Act applies obligations by use case and by role, not by technology. The same language model can be minimal risk in a product recommender and high-risk in a hiring tool. Teams that build or buy AI need to know, early and per system, which rules apply, what evidence they will need, and when.</p>
            <p>Three groups need this: <strong className="text-ink">product and engineering leads</strong> deciding what to build, <strong className="text-ink">compliance and legal teams</strong> who must sign off, and <strong className="text-ink">AI governance leads</strong> keeping an inventory across the organisation. Enterprise governance suites serve the last group well but are heavy for a team’s first assessment; free checkers answer one question and stop there.</p>
          </Section>

          <Section id="strategy" title="Product strategy">
            <p>Proviso sits between a one-off checker and an enterprise suite: a fast first assessment that becomes a living record with obligations, evidence, actions, risks and history.</p>
            <ul className="list-disc ml-5 flex flex-col gap-2">
              <li><strong className="text-ink">Trust before breadth.</strong> In a regulatory product a confident wrong answer is worse than none. So the classification is deterministic, uncertainty is shown, and every claim links to its source. This shaped every other decision.</li>
              <li><strong className="text-ink">Value without sign-up.</strong> Sample systems, a guided tour and browser storage let someone see the whole product in two minutes. Accounts (passkeys) exist only for people who want to keep data across devices.</li>
              <li><strong className="text-ink">Prioritisation.</strong> I built the assessment workflow, explainable classification, evidence-based readiness, the what-if simulator and the grounded copilot first, because they answer the questions buyers ask first. Document upload and analysis is deferred: it adds privacy and cost exposure before the core loop is proven.</li>
              <li><strong className="text-ink">Resilience as a feature.</strong> The rules run in the browser, so classification, the questionnaire and the simulator keep working if the AI service is down or the daily budget is reached.</li>
            </ul>
          </Section>

          <Section id="architecture" title="Architecture">
            <ArchitectureDiagram />
            <RuntimeNote />
            <p>The React front end is served by Vercel on the original URL. The API handlers are written once and run on two runtimes. On Cloudflare Workers they get D1 (accounts, saved systems, audit trail, regulation text with a full-text index), Vectorize with Workers AI embeddings for semantic search, KV caching and passkey accounts. On Vercel Functions the same handlers run with an in-memory BM25 index over the same EUR-Lex chunks, so the product keeps working without the Cloudflare backend; accounts and sync are switched off there. Claude models from Anthropic do extraction and drafting. A single rule engine in TypeScript is shared by the browser and the Worker, so the server always re-checks what the client shows.</p>
          </Section>

          <Section id="agent" title="Agentic workflow">
            <p>An assessment is a planned, multi-step workflow with tools, conditional branching, validation and a human checkpoint. It is orchestrated deterministically rather than by free-running agents, because every step must be auditable and cost must be bounded.</p>
            <ol className="list-decimal ml-5 flex flex-col gap-2">
              <li><strong className="text-ink">Screen input.</strong> Bound length, strip control characters, flag instruction-like text.</li>
              <li><strong className="text-ink">Understand.</strong> A fast model (Claude Haiku) extracts about 40 regulatory facts as schema-constrained JSON, each with a quote from the user’s text.</li>
              <li><strong className="text-ink">Validate.</strong> Invalid values reset to unknown; quotes that do not appear verbatim in the text are discarded.</li>
              <li><strong className="text-ink">Decide.</strong> The rule engine evaluates scope, prohibited practices, Annex I and Annex III, the Article 6(3) derogation, Article 50 and general-purpose AI duties, and lists what is missing.</li>
              <li><strong className="text-ink">Ask.</strong> If information is missing, the agent ranks open questions by their effect on the result and rewrites them for the specific system. The person answers, edits facts or overrides; the rules re-run instantly.</li>
              <li><strong className="text-ink">Retrieve.</strong> Passages for the decisive provisions are fetched directly, plus semantic neighbours of the system’s purpose.</li>
              <li><strong className="text-ink">Draft.</strong> A stronger model (Claude Sonnet) writes the explanation, gaps, risks and remediation plan as structured output.</li>
              <li><strong className="text-ink">Verify and retry.</strong> Every gap and action must map to an applicable obligation, every citation to a retrieved passage, and the narrative must not contradict the rules. On failure the model gets the specific errors and one retry; anything still invalid is removed.</li>
            </ol>
            <p>Users see this as an activity timeline: each step, its sources, its validation result, latency and cost. The model’s private reasoning is not shown; its outputs and their checks are.</p>
          </Section>

          <Section id="rag" title="Retrieval-augmented generation">
            <p>The knowledge base is the AI Act from EUR-Lex: the consolidated text of 27 July 2026 (including the Digital Omnibus, Regulation (EU) 2026/1744) for articles and annexes, and the Official Journal text for recitals. An ingestion pipeline parses the official HTML into paragraph-level chunks, keeps article and paragraph numbers, marks amended passages, and records source URL and version. It refuses to load if article, annex or recital counts look wrong.</p>
            <p>Retrieval is hybrid: semantic search (bge-small embeddings in Vectorize) and keyword search (SQLite FTS5 with BM25 in D1), merged with reciprocal rank fusion. Exact references such as “Article 50” bypass search. Binding provisions and recitals are labelled differently everywhere.</p>
            <p>A daily job checks EUR-Lex for a newer consolidated version and flags the knowledge base as stale when one appears.</p>
          </Section>

          <Section id="responsible" title="Responsible AI and guardrails">
            <ul className="list-disc ml-5 flex flex-col gap-2">
              <li><strong className="text-ink">Hallucination control.</strong> Copilot citations must quote retrieved text word for word or they are dropped; if nothing verifiable remains, the answer is withheld. Analyses may only cite provided passages and obligations.</li>
              <li><strong className="text-ink">No forced conclusions.</strong> Missing decisive facts produce “provisional” or “needs more information”.</li>
              <li><strong className="text-ink">Prompt injection.</strong> User text is delimited and declared as data, instruction-like sentences are flagged, and the decisive step is rule-based, so injected text cannot change a category.</li>
              <li><strong className="text-ink">Human oversight.</strong> Facts are editable, overrides need a written justification, sign-off is recorded, and every change is chained into a SHA-256 audit trail.</li>
              <li><strong className="text-ink">Honest framing.</strong> Readiness is a documented formula, not a model score, and it cannot reach 100% without recorded evidence. Every report states that it is preliminary and not legal advice.</li>
            </ul>
          </Section>

          <Section id="evaluation" title="Evaluation">
            <p>Evaluation is part of the build. These numbers are generated by the test pipeline, not written by hand.</p>
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 not-prose">
              <div className="panel p-4"><div className="text-[13px] text-ink-2">Rule engine scenarios</div><div className="font-display text-[28px] font-bold text-ink tabular">{e.rules.passed}/{e.rules.total}</div><div className="text-[12.5px] text-muted">expected category, obligations and questions</div></div>
              <div className="panel p-4"><div className="text-[13px] text-ink-2">Unit tests</div><div className="font-display text-[28px] font-bold text-ink tabular">{e.unitTests.passed}/{e.unitTests.total}</div><div className="text-[12.5px] text-muted">engine, readiness, parser, validators</div></div>
              <div className="panel p-4"><div className="text-[13px] text-ink-2">API integration checks</div><div className="font-display text-[28px] font-bold text-ink tabular">{e.integration.passed}/{e.integration.total}</div><div className="text-[12.5px] text-muted">two runtimes, incl. {e.integration.adversarialPassed}/{e.integration.adversarialTotal} with a deliberately faulty model</div></div>
              {e.retrieval?.heldout && <div className="panel p-4"><div className="text-[13px] text-ink-2">Retrieval recall@5, held-out set</div><div className="font-display text-[28px] font-bold text-ink tabular">{e.retrieval.heldout.improved.recallAt5}%</div><div className="text-[12.5px] text-muted">{e.retrieval.heldout.improved.queries} unseen queries, MRR {e.retrieval.heldout.improved.mrr}. Measures finding the right provision, not the accuracy of compliance conclusions.</div></div>}
            </div>
            <p>The scenario set covers prohibited practices (including the two added in December 2026), Annex I and Annex III high-risk systems, the Article 6(3) derogation, transparency duties, general-purpose models, out-of-scope cases, vague and empty descriptions, and a prompt-injection attempt. Each scenario records the provision its expected outcome turns on.</p>
            <p>Retrieval is measured on a labelled set of everyday questions (“chatbot must tell users…”, “fines for non-compliance”) mapped to the provisions that answer them. Two fixes came directly from this evaluation: diversifying results so one long article cannot fill the top five, and a small vocabulary bridge between everyday wording and the Act’s drafting (for example “deepfake” to “deep fake”).</p>
            <p>The adversarial run replaces the model with one that cites non-existent articles, invents obligations, contradicts the rules and fabricates quotes. The guardrails must catch every case before output reaches the user.</p>
            {e.live && <p>Live check on {e.live.date}: {e.live.correct} of {e.live.cases} realistic descriptions classified as expected through the production endpoint. {e.live.notes}</p>}
            <p className="text-[14px]">Results generated {new Date(e.generatedAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}.</p>
          </Section>

          <Section id="security" title="Security and privacy">
            <ul className="list-disc ml-5 flex flex-col gap-2">
              <li>API keys live only in server-side secrets. The browser never talks to the model provider.</li>
              <li>Each visitor gets one live assessment, three Copilot questions and one AI what-if explanation per 24 hours, keyed by a salted IP hash and a signed cookie, under a global daily cap on model calls. Samples, the simulator, the regulation explorer and reports are unlimited and make no model calls.</li>
              <li>Passkey sign-in: no passwords and no email addresses. Sessions are random tokens stored only as hashes.</li>
              <li>Every database query is scoped to the account from the server session. Users can export or delete everything; inactive accounts are purged after 12 months.</li>
              <li>Strict Content Security Policy, origin checks on writes, and request size limits.</li>
            </ul>
          </Section>

          <Section id="cost" title="Cost and performance">
            <p>The model choice follows the task: the cheaper, faster model handles extraction and question wording; the stronger model only drafts the analysis and copilot answers. Static instructions use prompt caching, identical extractions and copilot answers are cached, and the rules run locally at no cost. Each run shows its model cost in the activity timeline.</p>
            <p>Hosting runs within free tiers: Vercel for the front end and Cloudflare Workers, D1, KV, Vectorize, Workers AI and Turnstile for the back end. The only variable cost is model usage, capped per day.</p>
          </Section>

          <Section id="differentiation" title="Differentiation">
            <p>Compared with the European Commission’s free compliance checker, Proviso keeps the result: an inventory, evidence, actions and history, plus a simulator and copilot. Compared with enterprise governance platforms such as OneTrust, Credo AI, Holistic AI, IBM watsonx.governance, Saidot, FairNow and ModelOp, it is narrower in scope (EU AI Act only, no model monitoring or integrations) but faster to first value, transparent about how each conclusion was reached, and open about its limits. Those products cover far more frameworks and enterprise workflows; Proviso does not claim to replace them.</p>
          </Section>

          <Section id="limits" title="Limitations and roadmap">
            <ul className="list-disc ml-5 flex flex-col gap-2">
              <li>Covers the AI Act text itself. Implementing guidelines, harmonised standards and codes of practice are not yet in the knowledge base.</li>
              <li>Facts come from the user’s description. A misleading description gives a misleading result; that is why facts are shown and editable.</li>
              <li>Not legal advice, and not a conformity assessment.</li>
              <li>Next: Commission guidance documents (labelled as non-binding), document upload with evidence extraction, team roles and approvals, and an evaluation set reviewed by legal practitioners.</li>
            </ul>
          </Section>
        </article>
      </div>
    </div>
  );
}
