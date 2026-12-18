# Case study: Proviso – AI Compliance Checker

*AI-Powered Regulatory Intelligence for the EU AI Act.*

*Shivam Dubey, AI Product Manager. Product strategy, UX, AI architecture, engineering and evaluation.*

**Live:** https://eu-ai-checker.vercel.app · **Source:** this repository

---

## 1. Business problem

The EU AI Act regulates AI by **use case and role**, not by technology. The same model can be minimal risk in a product recommender and high-risk in a hiring tool, with dozens of provider obligations attached. Since the Digital Omnibus (Regulation (EU) 2026/1744, in force 27 July 2026), Annex III high-risk duties apply from 2 December 2027 and Annex I product duties from 2 August 2028. Article 50 transparency duties and the prohibitions already apply.

Organisations face three recurring questions per AI system: *Which rules apply to us? What evidence will we need? What do we do first?* Answering them today means reading a 144-page regulation, paying for counsel on every system, or buying an enterprise governance suite before knowing the size of the problem.

## 2. Users and personas

| Persona | Job to be done | What they need from the product |
|---|---|---|
| **Priya, Head of Product** at a HR-tech scale-up | Decide whether a ranking feature is worth building in the EU | A fast, defensible classification and the cost of compliance before committing |
| **Marc, compliance lead** at a bank (deployer) | Sign off a vendor credit model | Role-specific obligations, evidence checklist, audit trail |
| **Lea, AI governance lead** in a multi-product company | Keep an inventory and report to leadership | Portfolio view, readiness, deadlines, exportable reports |

## 3. Product vision

*Make EU AI Act compliance understandable and traceable for every AI system, from the first conversation to audit-ready evidence.*

Proviso sits between free one-off checkers and enterprise suites: answer the first question in minutes, then keep the answer alive as obligations, evidence, actions, risks and history.

## 4. Competitive analysis

Based on public product pages, documentation and announcements reviewed in December 2026. Capabilities change quickly; this is a summary, not a feature audit.

| Product | Positioning (from public sources) | Strengths to learn from | Gap Proviso targets |
|---|---|---|---|
| European Commission AI Act compliance checker (AI Act Service Desk) | Free, official, questionnaire-based eligibility checker | Authority; question flow that mirrors the Act | No persistence, no evidence or action tracking, no tailored explanation |
| OneTrust AI Governance | Part of a broad privacy and GRC platform | Inventory, assessments, workflows, regulatory content | Enterprise onboarding; AI Act is one module among many |
| Credo AI | AI governance platform with policy packs | Policy-to-evidence mapping, governance workflows | Sales-led; built for central governance teams |
| Holistic AI | AI governance and risk management | Inventory, risk assessments, AI Act readiness | Enterprise focus |
| IBM watsonx.governance | Lifecycle governance for models, integrated with IBM stack | Model monitoring, factsheets, compliance accelerators | Heavy for a first assessment; model-centric |
| Saidot | AI governance with a regulatory knowledge library | System cards, curated regulatory knowledge | Enterprise focus |
| FairNow | AI governance with bias and HR-law focus | Compliance automation for HR use cases | Narrower jurisdictional focus |
| ModelOp | Model operations governance | Inventory and lifecycle controls at scale | Operations-centric, less on legal interpretation |
| AI Verify (Singapore) | Open-source testing framework and toolkit | Technical testing of models | Not an EU AI Act obligation tracker |

**What I adopted:** an inventory as the backbone (all suites), obligation-to-evidence mapping (Credo AI's policy-pack idea), question-driven classification (Commission checker), and system-level records (Saidot's system cards).

**Where Proviso differs:** explainable, rule-based classification with citations on every step; verified-citation RAG; readiness that only counts recorded evidence; a what-if simulator for design decisions; and zero-setup value with sample data. It is deliberately narrower: one regulation, no model monitoring, no integrations.

## 5. Strategy and prioritisation

**North-star outcome:** a team can go from a description to a defensible classification and an owned remediation plan in one session.

Prioritisation used *user value × differentiation ÷ (effort × risk)*:

| Shipped first | Why |
|---|---|
| Assessment workflow with follow-up questions | Core job; vague input was the #1 failure in v1 |
| Deterministic, explainable classification | Trust is the product in a regulatory domain |
| Obligations → evidence → readiness | Turns an answer into work; differentiates from free checkers |
| What-if simulator | Memorable; directly supports build/buy decisions; no AI cost |
| Grounded copilot | Natural-language access to the law with verification |
| Reports and audit trail | What compliance teams need to hand over |

| Deferred | Why |
|---|---|
| Document upload and evidence extraction | Privacy and cost exposure before core loop is proven |
| Commission guidelines and codes of practice in the KB | Need careful labelling as non-binding; next KB iteration |
| Team roles and approvals | Single-owner workspaces validate value first |

## 6. User journey

1. **Land** → understand the value in one screen; open the guided demo or describe a system.
2. **Describe** → plain-language text or an industry template.
3. **Review** → see extracted facts with the quote behind each; answer 1–3 targeted questions; correct anything wrong. The result updates live.
4. **Analyse** → the agent retrieves the regulation, drafts gaps and a plan, validates them, and shows its activity timeline.
5. **Act** → obligations become evidence checklists; actions get owners and dates; risks get a matrix.
6. **Explore** → the what-if simulator shows how design changes alter obligations; the copilot answers questions with verified quotes.
7. **Report** → PDF for leadership, CSV for trackers, a hash-chained audit trail for auditors.

## 7. Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md). In short: a React app on Vercel; a Cloudflare Worker API; Claude Haiku for extraction and Claude Sonnet for analysis and copilot; D1 for data and full-text search; Vectorize and Workers AI for embeddings; KV for caching; Turnstile for abuse protection; GitHub Actions for CI, ingestion and deployment.

## 8. Generative AI implementation

- **Structured extraction** of ~40 facts with JSON-schema structured outputs, evidence quotes and confidence.
- **Question generation** constrained to fixed fact paths: the model rewrites wording, it cannot invent questions.
- **Analysis drafting:** executive summary, classification explanation, key points with citations, gaps, prioritised remediation with owners and effort, risks and limitations.
- **Prompt design:** user text in delimited blocks declared as data; explicit rules for "unknown" versus "no"; citations restricted to supplied IDs.

## 9. Agentic AI implementation

A **single orchestrator with tool steps**, chosen over multi-agent designs because steps must be auditable, deterministic in order, and cheap. It demonstrates:

| Capability | Implementation |
|---|---|
| Goal understanding | Extraction into a typed fact model |
| Planning and conditional logic | Rule engine decides which questions matter; analysis only runs when information is sufficient |
| Tool use | Retrieval (direct lookup + keyword-led search with semantic backfill), rule engine, cache |
| Context management | Only decisive provisions and the obligation list are sent; excerpts truncated; facts summarised |
| Missing-information detection | Ranked open questions with priority (decisive, important, optional) |
| Validation and controlled retry | Obligation, citation and consistency checks; one retry with concrete errors; removal of residual invalid items |
| Human in the loop | Answers, edits, overrides with justification, sign-off |
| Traceability | Activity timeline per run; hash-chained audit trail |

## 10. RAG architecture

Official EUR-Lex HTML → parser (articles by paragraph, annexes by point, recitals) → amendment flags and version metadata → D1 + FTS5 and Vectorize embeddings → keyword-led retrieval with semantic backfill (equal-weight fusion was measured and rejected) → citation verification by exact quote match. Binding provisions and recitals are labelled throughout. A daily monitor flags newer consolidated versions.

## 11. Responsible AI and governance

- The model never sets the risk category.
- No forced conclusions: "provisional" and "needs more information" are first-class outcomes.
- Hallucination controls: verbatim-quote verification, ID-constrained outputs, contradiction checks.
- Prompt-injection defence in depth: delimiting, detection, stripping (v1), and rule-based decisions (v2).
- Readiness is a published formula and cannot reach 100% without evidence.
- Privacy: no accounts needed; passkeys without email; user-scoped storage; export and deletion; retention purge.

## 12. Technical trade-offs

| Decision | Alternative | Why |
|---|---|---|
| Deterministic classification | LLM classification | Reproducible, testable, explainable; resistant to injection |
| Single orchestrator | Multi-agent | Lower cost and latency; simpler audit |
| Hybrid retrieval | Vector-only | Legal text is term-heavy; exact references matter |
| Cloudflare free tier | Managed vector DB + server | Zero fixed cost; commercial use allowed |
| Browser-first storage | Mandatory accounts | Instant value; privacy by default |
| Small corpus, high precision | Broad web corpus | Authority of sources over coverage |

## 13. Evaluation methodology

See [EVALUATION.md](EVALUATION.md). Three layers: rule-engine scenarios with expected outcomes and their legal basis; API integration checks with a well-behaved and an adversarial model; live checks against production.

## 14. Measured results

Numbers are generated by the pipeline into `src/data/eval-results.json` and shown on the product's *Behind the product* page.

- Rule-engine scenarios: **30/30** (prohibited practices including the December 2026 additions, Annex I/III, derogation, transparency, GPAI, out of scope, ambiguous and empty input, injection).
- Unit tests: **71/71** (engine, readiness, parser, retrieval set).
- API integration checks: **52/52** across two runtimes (Cloudflare Workers and Vercel Functions), including **26/26 with an adversarial model** (fabricated quotes, invented obligation IDs, contradictory narrative, unknown citations).
- Retrieval on the real EUR-Lex corpus: **recall@5 93%, MRR 0.74** on an 84-query held-out set written after tuning (dev set: 93%, 0.81). Keyword search beat semantic (71%) and equal-weight hybrid (89%) retrieval, so production is keyword-led with semantic backfill.
- Live evaluation (17 Dec 2026, production, real model calls): **23/28 (82%)** descriptions classified correctly on a first pass and **0 wrong categories presented as determined**; 100% of Copilot quotations verified; all analysis drafts passed validation; 8.3% of model evidence quotes were invented and caught before display. Cost: $0.0009 per extraction, $0.036 per analysis.
- Public demo runs at zero cost when idle: live AI is owner-only by default, visitors see recorded, labelled AI responses.
- Incident learning: the live P0 investigation found (a) a masked key compiled into the public bundle, (b) model API changes (forced tool use and `temperature` unsupported on the current model), and (c) a successful prompt-injection downgrade in the single-prompt v1. Each fix is covered by a regression test.

## 15. Roadmap

1. Commission guidelines and codes of practice in the knowledge base, labelled non-binding.
2. Document upload with evidence extraction and gap detection.
3. Team workspaces with roles, approvals and reminders.
4. A practitioner-reviewed evaluation set with inter-rater agreement.
5. Additional frameworks (ISO/IEC 42001 mapping) on the same obligation model.
