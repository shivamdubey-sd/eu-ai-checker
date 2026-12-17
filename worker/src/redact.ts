// Visitors see what the assistant did and whether it passed validation, but not operational
// details (model names, token counts, latency, cost). Administrators see everything.
const HIDDEN = new Set(['model', 'modelNote', 'tokens', 'costUsd', 'ms', 'latencyMs']);

export function redactForVisitor<T>(value: T): T {
  if (Array.isArray(value)) return value.map(redactForVisitor) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!HIDDEN.has(k)) out[k] = redactForVisitor(v);
    return out as T;
  }
  return value;
}
