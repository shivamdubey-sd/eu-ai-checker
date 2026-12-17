import { classify } from '../../shared/engine/classify';
import type { Facts } from '../../shared/engine/types';
import { checkCitations } from '../../shared/engine/validation';
import type { TraceStep } from './assess';
import type { Env } from './env';
import { HttpError, sha256Hex } from './http';
import { callTool } from './llm';
import type { Platform } from './platform';
import { SIMULATE_SYSTEM, SIMULATE_TOOL } from './prompts';
import { formatExcerpts, label } from './retrieval';
import { screenUserText } from './security';

interface SimulateBody {
  before?: Facts;
  after?: Facts;
  change?: string;
}

/** Deterministic before/after delta. The LLM only explains it; it never changes it. */
export function simulationDelta(before: Facts, after: Facts) {
  const a = classify(before);
  const b = classify(after);
  const aIds = new Set(a.obligations.map((o) => o.id));
  const bIds = new Set(b.obligations.map((o) => o.id));
  return {
    before: { category: a.category, determination: a.determination, headline: a.headline },
    after: { category: b.category, determination: b.determination, headline: b.headline },
    added: b.obligations.filter((o) => !aIds.has(o.id)),
    removed: a.obligations.filter((o) => !bIds.has(o.id)),
    afterResult: b,
  };
}

function isFacts(f: unknown): f is Facts {
  return Boolean(f && typeof f === 'object' && 'prohibited' in (f as object) && 'transparency' in (f as object));
}

export async function handleSimulate(env: Env, p: Platform, body: SimulateBody) {
  if (!isFacts(body.before) || !isFacts(body.after)) throw new HttpError(400, 'bad_request', 'Send the before and after facts of the system.');
  const change = screenUserText(String(body.change ?? '')).clean.slice(0, 600);
  const trace: TraceStep[] = [];
  let t = Date.now();
  const d = simulationDelta(body.before, body.after);
  trace.push({ id: 'engine', label: 'Compute delta with the rule engine', kind: 'rules', status: 'ok', detail: `${d.before.category} → ${d.after.category}; ${d.added.length} obligations added, ${d.removed.length} removed.`, ms: Date.now() - t });

  const cacheKey = `s:v1:${await sha256Hex(JSON.stringify({ b: body.before, a: body.after }))}`;
  const cached = await p.cacheGet(cacheKey);
  if (cached) return { ...(cached as object), cached: true };

  t = Date.now();
  // Provisions behind the classification come first (they explain the category), then the obligations.
  const provIds = [...new Set([...d.afterResult.steps.filter((s) => s.outcome === 'triggered').flatMap((s) => s.provisions.map((r) => r.id)), ...[...d.added, ...d.removed].flatMap((o) => o.provisions.map((r) => r.id))])].slice(0, 14);
  const chunks = await p.chunksForProvisions(provIds, 1);
  trace.push({ id: 'retrieve', label: 'Retrieve affected provisions', kind: 'retrieval', status: chunks.length ? 'ok' : 'warn', detail: `${chunks.length} passages for ${provIds.length} provisions.`, ms: Date.now() - t, sources: chunks.map((c) => label(c)) });
  if (!d.added.length && !d.removed.length && d.before.category === d.after.category) {
    return { delta: strip(d), explanation: null, note: 'This change does not alter the classification or obligations, so there is nothing to explain.', trace };
  }
  if (!chunks.length) {
    // No regulation text to ground an explanation: do not call the model.
    return { delta: strip(d), explanation: null, note: 'The regulation text for the affected provisions is not available on this deployment, so no AI explanation was generated. The comparison above is unaffected.', trace };
  }

  await p.budget();
  const user = `<change>\n${change || '(not described)'}\n</change>\n\n<engine_result>\nBefore: ${d.before.category} (${d.before.determination}) — ${d.before.headline}\nAfter: ${d.after.category} (${d.after.determination}) — ${d.after.headline}\nObligations added: ${d.added.map((o) => `${o.title} [${o.provisions.map((r) => r.label).join(', ')}]`).join('; ') || 'none'}\nObligations removed: ${d.removed.map((o) => `${o.title} [${o.provisions.map((r) => r.label).join(', ')}]`).join('; ') || 'none'}\n</engine_result>\n\n${formatExcerpts(chunks, 1600)}`;
  const call = await callTool<{ summary: string; drivers: { point: string; chunk_id: string; quote: string }[]; product_actions: string[]; uncertainties: string[] }>(env, {
    model: env.MODEL_SMART,
    system: SIMULATE_SYSTEM,
    user,
    tool: SIMULATE_TOOL,
    maxTokens: 2000,
  });
  trace.push({ id: 'explain', label: 'Explain the delta', kind: 'llm', status: 'ok', detail: 'Grounded explanation as structured output.', ms: call.latencyMs, model: call.model, tokens: call.usage, costUsd: call.costUsd });

  t = Date.now();
  const drivers = (call.output.drivers ?? []).slice(0, 4);
  const checks = checkCitations(drivers.map((x) => ({ chunk_id: x.chunk_id, quote: x.quote })), chunks);
  const byId = new Map(chunks.map((c) => [c.chunk_id, c]));
  const verified = drivers
    .map((x, i) => ({ x, ok: checks[i]?.valid }))
    .filter((r) => r.ok)
    .map(({ x }) => {
      const ch = byId.get(x.chunk_id)!;
      return { point: String(x.point).slice(0, 300), quote: x.quote, chunk_id: x.chunk_id, label: label(ch), url: `${ch.source_url}#${ch.provision_id}` };
    });
  const rejected = drivers.length - verified.length;
  trace.push({ id: 'verify', label: 'Verify citations', kind: 'validation', status: rejected ? 'warn' : 'ok', detail: `${verified.length} of ${drivers.length} drivers verified word-for-word${rejected ? `; ${rejected} removed` : ''}.`, ms: Date.now() - t });

  // Guardrail: the summary may only name the categories the engine computed.
  let summary = String(call.output.summary ?? '').slice(0, 600);
  const named = mentionedCategories(summary);
  const allowed = new Set<string>([d.before.category, d.after.category]);
  // Any category named must be one the engine produced, and a summary that names categories must name the outcome.
  const contradicts = named.some((c) => !allowed.has(c)) || (named.length > 0 && !named.includes(d.after.category));
  if (contradicts) summary = `The rule engine classifies the changed system as ${d.after.category.replace(/_/g, ' ')} (previously ${d.before.category.replace(/_/g, ' ')}). The model’s summary named a different category and was withheld.`;
  trace.push({ id: 'consistency', label: 'Check against the rule engine', kind: 'validation', status: contradicts ? 'warn' : 'ok', detail: contradicts ? 'Summary contradicted the engine’s category and was replaced.' : 'Summary is consistent with the engine’s categories.', ms: 0 });

  const out = {
    delta: strip(d),
    explanation: {
      summary,
      drivers: verified,
      productActions: (call.output.product_actions ?? []).slice(0, 4).map((s) => String(s).slice(0, 220)),
      uncertainties: (call.output.uncertainties ?? []).slice(0, 3).map((s) => String(s).slice(0, 220)),
      rejected,
    },
    costUsd: call.costUsd,
    trace,
  };
  await p.cachePut(cacheKey, JSON.stringify(out), 60 * 60 * 24 * 7);
  return out;
}

function strip(d: ReturnType<typeof simulationDelta>) {
  return { before: d.before, after: d.after, added: d.added.map((o) => ({ id: o.id, title: o.title })), removed: d.removed.map((o) => ({ id: o.id, title: o.title })) };
}

const CATEGORY_WORDS: [RegExp, string][] = [
  [/\bprohibited\b/i, 'prohibited'],
  [/\bhigh[- ]risk\b/i, 'high_risk'],
  [/\b(limited[- ]risk|transparency[- ]risk)\b/i, 'transparency'],
  [/\bminimal[- ]risk\b/i, 'minimal'],
  [/\bout of scope\b/i, 'out_of_scope'],
];

export function mentionedCategories(text: string): string[] {
  return CATEGORY_WORDS.filter(([re]) => re.test(text)).map(([, c]) => c);
}
