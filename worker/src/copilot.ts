import { checkCitations } from '../../shared/engine/validation';
import type { TraceStep } from './assess';
import type { Env } from './env';
import { HttpError, sha256Hex } from './http';
import { callTool } from './llm';
import { COPILOT_SYSTEM, COPILOT_TOOL } from './prompts';
import { formatExcerpts, hybridSearch, label } from './retrieval';
import { llmBudget, screenUserText } from './security';

interface CopilotBody {
  question?: string;
  context?: { systemName?: string; category?: string; obligations?: string[]; purpose?: string } | null;
}

export async function handleCopilot(env: Env, body: CopilotBody) {
  const trace: TraceStep[] = [];
  const q = screenUserText(String(body.question ?? '')).clean.slice(0, 800);
  if (q.trim().length < 5) throw new HttpError(400, 'too_short', 'Ask a question about the AI Act or your assessed system.');
  const ctx = body.context
    ? { systemName: String(body.context.systemName ?? '').slice(0, 80), category: String(body.context.category ?? '').slice(0, 40), purpose: String(body.context.purpose ?? '').slice(0, 300), obligations: (body.context.obligations ?? []).slice(0, 20).map((o) => String(o).slice(0, 80)) }
    : null;

  const cacheKey = `c:v2:${await sha256Hex(JSON.stringify({ q: q.toLowerCase().trim(), ctx }))}`;
  const cached = await env.CACHE.get(cacheKey, 'json');
  if (cached) return { ...(cached as object), cached: true };

  let t = Date.now();
  const retrievalQuery = ctx ? `${q} ${ctx.purpose}` : q;
  const { chunks, methods } = await hybridSearch(env, retrievalQuery, 8);
  trace.push({ id: 'retrieve', label: 'Retrieve regulation text', kind: 'retrieval', status: chunks.length ? 'ok' : 'warn', detail: chunks.length ? `${chunks.length} passages via ${methods.join(' + ')}.` : 'No matching passages found.', ms: Date.now() - t, sources: chunks.map((c) => label(c)) });
  if (!chunks.length) {
    return { answer: 'I could not find passages in the AI Act knowledge base that address this question, so I won’t guess. Try rephrasing with specific terms, or browse the Regulation Explorer.', answerable: false, citations: [], rejected: 0, sources: [], trace };
  }

  await llmBudget(env);
  const user = `${ctx ? `<workspace_context>\nSystem: ${ctx.systemName}\nPurpose: ${ctx.purpose}\nEngine category: ${ctx.category}\nApplicable obligations: ${ctx.obligations.join('; ')}\n</workspace_context>\n\n` : ''}<user_question>\n${q}\n</user_question>\n\n${formatExcerpts(chunks, 2000)}`;
  const call = await callTool<{ answer: string; answerable: boolean; citations: { chunk_id: string; quote: string }[]; follow_ups?: string[] }>(env, {
    model: env.MODEL_SMART,
    system: COPILOT_SYSTEM,
    user,
    tool: COPILOT_TOOL,
    maxTokens: 900,
  });
  trace.push({ id: 'answer', label: 'Draft grounded answer', kind: 'llm', status: 'ok', detail: 'Answer with quoted citations as structured output.', ms: call.latencyMs, model: call.model, tokens: call.usage, costUsd: call.costUsd });

  t = Date.now();
  const checks = checkCitations(call.output.citations ?? [], chunks);
  const valid = checks.filter((c) => c.valid);
  const rejected = checks.length - valid.length;
  let answer = String(call.output.answer ?? '').slice(0, 2500);
  let answerable = Boolean(call.output.answerable);
  if (answerable && !valid.length) {
    answerable = false;
    answer = 'I drafted an answer but could not verify any of its citations against the regulation text, so I’m not showing it. The passages below are the most relevant ones I found.';
  }
  trace.push({ id: 'verify', label: 'Verify citations', kind: 'validation', status: rejected ? 'warn' : 'ok', detail: `${valid.length} of ${checks.length} citations verified word-for-word against retrieved passages${rejected ? `; ${rejected} rejected and removed` : ''}.`, ms: Date.now() - t });

  const byId = new Map(chunks.map((c) => [c.chunk_id, c]));
  const out = {
    answer,
    answerable,
    citations: valid.map((c) => {
      const ch = byId.get(c.chunk_id)!;
      return { chunk_id: c.chunk_id, quote: c.quote, label: label(ch), title: ch.title, binding: ch.binding, url: `${ch.source_url}#${ch.provision_id}` };
    }),
    rejected,
    followUps: (call.output.follow_ups ?? []).slice(0, 3).map((f) => String(f).slice(0, 160)),
    sources: chunks.map((c) => ({ chunk_id: c.chunk_id, label: label(c), title: c.title, binding: c.binding })),
    costUsd: call.costUsd,
    trace,
  };
  if (answerable) await env.CACHE.put(cacheKey, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 7 });
  return out;
}
