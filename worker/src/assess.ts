import { classify } from '../../shared/engine/classify';
import { mapExtraction, mergeFacts } from '../../shared/engine/extraction';
import type { FactMeta, Facts } from '../../shared/engine/types';
import { validateAssessment, type AssessmentDraft } from '../../shared/engine/validation';
import type { Env } from './env';
import { HttpError, sha256Hex } from './http';
import { callTool } from './llm';
import { ANALYZE_SYSTEM, ANALYZE_TOOL, EXTRACT_SYSTEM, EXTRACT_TOOL, QUESTIONS_SYSTEM, QUESTIONS_TOOL } from './prompts';
import { chunksForProvisions, formatExcerpts, hybridSearch, label, type Chunk } from './retrieval';
import { llmBudget, screenUserText } from './security';

export interface TraceStep {
  id: string;
  label: string;
  kind: 'guardrail' | 'llm' | 'rules' | 'retrieval' | 'validation' | 'cache';
  status: 'ok' | 'warn' | 'skipped' | 'error';
  detail: string;
  ms: number;
  model?: string;
  tokens?: { input: number; output: number; cacheRead: number };
  costUsd?: number;
  sources?: string[];
}

const PROMPT_VERSION = 'extract-v3';

function timer() {
  const t = Date.now();
  return () => Date.now() - t;
}

export async function handleExtract(env: Env, body: { description?: string; previous?: { facts: Facts; meta: Record<string, FactMeta> } | null }) {
  const trace: TraceStep[] = [];
  const description = String(body.description ?? '');
  if (description.trim().length < 15) throw new HttpError(400, 'too_short', 'Describe the system in at least a sentence: what it does, for whom, and how it is used.');

  // 1. Input guardrail
  let t = timer();
  const { clean, injectionSuspected } = screenUserText(description);
  trace.push({ id: 'guard', label: 'Screen input', kind: 'guardrail', status: injectionSuspected ? 'warn' : 'ok', detail: injectionSuspected ? 'Instruction-like text detected; treated as data, not instructions.' : 'No instruction-like content detected. Input bounded to 6,000 characters.', ms: t() });

  // 2. Extraction (cached by content hash)
  t = timer();
  const cacheKey = `x:${PROMPT_VERSION}:${env.MODEL_FAST}:${await sha256Hex(clean)}`;
  let raw = (await env.CACHE.get(cacheKey, 'json')) as Record<string, unknown> | null;
  if (raw) {
    trace.push({ id: 'extract', label: 'Understand the system', kind: 'cache', status: 'ok', detail: 'Reused a cached extraction for identical text (no model call).', ms: t() });
  } else {
    await llmBudget(env);
    const call = await callTool<Record<string, unknown>>(env, {
      model: env.MODEL_FAST,
      system: EXTRACT_SYSTEM,
      user: `<system_description>\n${clean}\n</system_description>`,
      tool: EXTRACT_TOOL,
      maxTokens: 1800,
    });
    raw = call.output;
    await env.CACHE.put(cacheKey, JSON.stringify(raw), { expirationTtl: 60 * 60 * 24 * 30 });
    trace.push({ id: 'extract', label: 'Understand the system', kind: 'llm', status: 'ok', detail: 'Extracted intended purpose, role and 40 regulatory facts as structured output.', ms: call.latencyMs, model: call.model, tokens: call.usage, costUsd: call.costUsd });
  }

  // 3. Validate extraction
  t = timer();
  const ex = mapExtraction(raw, clean);
  const merged = mergeFacts(body.previous ?? null, ex);
  const v = ex.validation;
  trace.push({
    id: 'validate_extract',
    label: 'Validate extracted facts',
    kind: 'validation',
    status: v.invalidValues || v.droppedEvidence || v.inconsistentUseCase ? 'warn' : 'ok',
    detail: `${v.keptEvidence} evidence quotes verified against your text${v.droppedEvidence ? `, ${v.droppedEvidence} unverifiable quotes discarded` : ''}${v.invalidValues ? `, ${v.invalidValues} invalid values reset to unknown` : ''}${v.inconsistentUseCase ? ', mismatched use case removed' : ''}.`,
    ms: t(),
  });

  // 4. Deterministic classification
  t = timer();
  const result = classify(merged.facts);
  trace.push({ id: 'classify', label: 'Apply regulatory rules', kind: 'rules', status: 'ok', detail: `${result.steps.length} rules evaluated. Result: ${result.category.replace('_', ' ')} (${result.determination}).`, ms: t(), sources: [...new Set(result.steps.flatMap((s) => s.provisions.map((p) => p.label)))].slice(0, 8) });

  // 5. Tailor follow-up questions (only when information is missing)
  const top = result.missing.slice(0, 6);
  let questions = top.map((m) => ({ ...m, generic: m.question }));
  if (top.length) {
    t = timer();
    try {
      await llmBudget(env);
      const call = await callTool<{ questions: { path: string; question: string }[] }>(env, {
        model: env.MODEL_FAST,
        system: QUESTIONS_SYSTEM,
        user: `<system_description>\n${clean.slice(0, 2500)}\n</system_description>\n\nQuestions to rewrite:\n${top.map((m) => `- path: ${m.path}\n  question: ${m.question}`).join('\n')}`,
        tool: QUESTIONS_TOOL,
        maxTokens: 700,
      });
      const byPath = new Map(call.output.questions.filter((q) => typeof q.question === 'string' && q.question.length < 300).map((q) => [q.path, q.question]));
      questions = top.map((m) => ({ ...m, generic: m.question, question: byPath.get(m.path) ?? m.question }));
      trace.push({ id: 'questions', label: 'Plan follow-up questions', kind: 'llm', status: 'ok', detail: `${top.length} open points ranked by impact on the result; wording tailored to your system.`, ms: call.latencyMs, model: call.model, tokens: call.usage, costUsd: call.costUsd });
    } catch {
      trace.push({ id: 'questions', label: 'Plan follow-up questions', kind: 'rules', status: 'warn', detail: 'Used standard question wording (tailoring unavailable).', ms: t() });
    }
  } else {
    trace.push({ id: 'questions', label: 'Plan follow-up questions', kind: 'rules', status: 'skipped', detail: 'No open questions: all decisive facts are known.', ms: 0 });
  }

  return { facts: merged.facts, meta: merged.meta, summary: ex.summary, injectionDetected: ex.injectionDetected || injectionSuspected, result, questions, trace };
}

export async function handleAnalyze(env: Env, body: { description?: string; facts?: Facts; meta?: Record<string, FactMeta> }) {
  if (!body.facts) throw new HttpError(400, 'missing_facts', 'Facts are required.');
  const trace: TraceStep[] = [];
  const { clean } = screenUserText(String(body.description ?? body.facts.intendedPurpose ?? ''));

  // Never trust a client-side classification: recompute.
  let t = timer();
  const result = classify(body.facts);
  if (result.category === 'insufficient_information') throw new HttpError(409, 'insufficient', 'Answer the open questions before generating the analysis.');
  trace.push({ id: 'classify', label: 'Re-run rules on confirmed facts', kind: 'rules', status: 'ok', detail: `${result.category.replace('_', ' ')} (${result.determination}), ${result.obligations.length} obligations.`, ms: t() });

  // Retrieval: decisive provisions + semantic neighbours of the purpose.
  t = timer();
  const decisive = [...new Set([...result.steps.filter((s) => s.outcome !== 'not_triggered').flatMap((s) => s.provisions.map((p) => p.id)), ...result.obligations.flatMap((o) => o.provisions.map((p) => p.id))])];
  const [direct, sem] = await Promise.all([chunksForProvisions(env, decisive, 1), hybridSearch(env, `${body.facts.intendedPurpose} ${result.headline}`, 4)]);
  const chunks: Chunk[] = [];
  for (const c of [...direct, ...sem.chunks]) if (!chunks.some((x) => x.chunk_id === c.chunk_id) && chunks.length < 14) chunks.push(c);
  trace.push({ id: 'retrieve', label: 'Retrieve regulation text', kind: 'retrieval', status: chunks.length ? 'ok' : 'warn', detail: chunks.length ? `${chunks.length} passages: ${direct.length} by provision lookup, rest by ${sem.methods.join(' + ')}.` : 'Knowledge base not available; analysis will cite obligations only.', ms: t(), sources: chunks.map((c) => label(c)) });

  const context = {
    engine_result: { category: result.category, determination: result.determination, headline: result.headline, route: result.highRiskRoute ?? null, role: result.roleLabel, assumptions: result.assumptions, open_questions: result.missing.map((m) => m.question) },
    decisive_rules: result.steps.filter((s) => s.outcome !== 'not_triggered').map((s) => ({ question: s.question, outcome: s.outcome, provisions: s.provisions.map((p) => p.label), note: s.note })),
    obligations: result.obligations.map((o) => ({ obligation_id: o.id, title: o.title, applies_from: o.appliesFrom, evidence_expected: o.evidence.map((e) => e.label) })),
    facts: summariseFacts(body.facts),
  };
  const user = `<system_description>\n${clean.slice(0, 4000)}\n</system_description>\n\n<engine_context>\n${JSON.stringify(context)}\n</engine_context>\n\n${formatExcerpts(chunks, 1600)}`;

  // Generate, validate, retry once with explicit feedback.
  let draft: AssessmentDraft | null = null;
  let report;
  let totalCost = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    await llmBudget(env);
    const call = await callTool<AssessmentDraft>(env, {
      model: env.MODEL_SMART,
      system: ANALYZE_SYSTEM,
      user: attempt === 0 ? user : `${user}\n\nYour previous draft failed validation:\n- ${report!.issues.slice(0, 8).join('\n- ')}\nFix these issues. Use only obligation_id and chunk_id values provided above.`,
      tool: ANALYZE_TOOL,
      maxTokens: 3500,
      temperature: 0.2,
    });
    totalCost += call.costUsd;
    trace.push({ id: `analyze_${attempt}`, label: attempt === 0 ? 'Draft analysis and remediation plan' : 'Regenerate after validation feedback', kind: 'llm', status: 'ok', detail: attempt === 0 ? 'Explanation, gaps, risks and remediation plan as structured output.' : 'Second and final attempt.', ms: call.latencyMs, model: call.model, tokens: call.usage, costUsd: call.costUsd });
    const t2 = timer();
    const v = validateAssessment(call.output, { obligationIds: result.obligations.map((o) => o.id), chunkIds: chunks.map((c) => c.chunk_id), category: result.category });
    draft = v.cleaned;
    report = v.report;
    const ok = !report.issues.length;
    trace.push({ id: `validate_${attempt}`, label: 'Validate citations and consistency', kind: 'validation', status: ok ? 'ok' : 'warn', detail: ok ? 'Every gap and action maps to an applicable obligation; every citation maps to a retrieved passage; narrative is consistent with the rules.' : `${report.issues.length} issue(s): ${report.issues.slice(0, 2).join('; ')}${attempt === 0 ? '. Retrying once.' : '. Invalid items removed.'}`, ms: t2() });
    if (ok) break;
  }
  if (report?.contradictsEngine) {
    draft!.classification_explanation = result.headline;
    draft!.executive_summary = `${result.headline} ${draft!.executive_summary.split('. ').slice(1).join('. ')}`.trim();
  }

  return {
    result,
    analysis: draft,
    validation: report,
    sources: chunks.map((c) => ({ chunk_id: c.chunk_id, label: label(c), title: c.title, url: `${c.source_url}#${c.provision_id}`, binding: c.binding, excerpt: c.text.slice(0, 600) })),
    costUsd: totalCost,
    trace,
  };
}

function summariseFacts(f: Facts) {
  return {
    name: f.systemName,
    purpose: f.intendedPurpose,
    sector: f.sector,
    role: f.role,
    annex_iii_area: f.annexIIIArea,
    annex_iii_use_case: f.annexIIIUseCase,
    profiling: f.profiling,
    automation: f.automationLevel,
    oversight: f.humanOversight,
    affected_persons: f.affectedPersons,
    transparency: f.transparency,
    gpai: f.gpai,
  };
}
