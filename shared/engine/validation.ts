// Guardrails applied to every LLM output before it reaches the user.

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’′]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export interface CitationCheck {
  chunk_id: string;
  quote: string;
  valid: boolean;
  reason?: 'unknown_chunk' | 'quote_not_found' | 'quote_too_long';
}

/** A citation is valid only if its chunk was retrieved and its quote appears verbatim in that chunk. */
export function checkCitations(
  citations: { chunk_id: string; quote: string }[],
  chunks: { chunk_id: string; text: string }[],
): CitationCheck[] {
  const byId = new Map(chunks.map((c) => [c.chunk_id, norm(c.text)]));
  return citations.map((c) => {
    const text = byId.get(c.chunk_id);
    if (!text) return { ...c, valid: false, reason: 'unknown_chunk' as const };
    const q = norm(c.quote).replace(/^["'.…\s]+|["'.…\s]+$/g, '');
    if (q.split(' ').length > 40) return { ...c, valid: false, reason: 'quote_too_long' as const };
    if (!q || !text.includes(q)) return { ...c, valid: false, reason: 'quote_not_found' as const };
    return { ...c, valid: true };
  });
}

export interface AssessmentDraft {
  executive_summary: string;
  classification_explanation: string;
  key_points: { point: string; chunk_ids: string[] }[];
  gaps: { obligation_id: string; gap: string; missing_evidence?: string[]; severity: 'high' | 'medium' | 'low' }[];
  remediation: { obligation_id: string; action: string; rationale: string; priority: 'P1' | 'P2' | 'P3'; effort: 'S' | 'M' | 'L'; suggested_owner: string }[];
  risks: { title: string; description: string; likelihood: number; impact: number; obligation_id?: string }[];
  limitations: string[];
}

export interface AssessmentValidation {
  issues: string[];
  removed: { gaps: number; remediation: number; chunkRefs: number; risks: number };
  contradictsEngine: boolean;
}

const CONTRADICTIONS: Record<string, RegExp[]> = {
  high_risk: [/\bis not (a )?high[- ]risk\b/i, /\bminimal[- ]risk (system|category)\b/i],
  minimal: [/\bis (a )?high[- ]risk (ai )?system\b/i, /\bis prohibited\b/i],
  transparency: [/\bis (a )?high[- ]risk (ai )?system\b/i, /\bis prohibited\b/i],
  prohibited: [/\bis (a )?high[- ]risk (ai )?system\b/i, /\bminimal[- ]risk\b/i],
};

/** Validate and clean an assessment draft. Returns issues for a controlled retry. */
export function validateAssessment(
  draft: AssessmentDraft,
  ctx: { obligationIds: string[]; chunkIds: string[]; category: string },
): { cleaned: AssessmentDraft; report: AssessmentValidation } {
  const issues: string[] = [];
  const ob = new Set(ctx.obligationIds);
  const ch = new Set(ctx.chunkIds);
  const removed = { gaps: 0, remediation: 0, chunkRefs: 0, risks: 0 };

  const gaps = (draft.gaps ?? []).filter((g) => {
    const ok = ob.has(g.obligation_id);
    if (!ok) {
      removed.gaps++;
      issues.push(`gap references unknown obligation_id "${g.obligation_id}"`);
    }
    return ok;
  });
  const remediation = (draft.remediation ?? []).filter((r) => {
    const ok = ob.has(r.obligation_id);
    if (!ok) {
      removed.remediation++;
      issues.push(`remediation references unknown obligation_id "${r.obligation_id}"`);
    }
    return ok;
  });
  const risks = (draft.risks ?? [])
    .filter((r) => {
      const ok = !r.obligation_id || ob.has(r.obligation_id);
      if (!ok) removed.risks++;
      return ok;
    })
    .map((r) => ({ ...r, likelihood: clamp(r.likelihood), impact: clamp(r.impact) }));
  const key_points = (draft.key_points ?? []).map((k) => {
    const ids = (k.chunk_ids ?? []).filter((id) => {
      const ok = ch.has(id);
      if (!ok) {
        removed.chunkRefs++;
        issues.push(`key point cites chunk "${id}" that was not provided`);
      }
      return ok;
    });
    return { ...k, chunk_ids: ids };
  });

  const text = `${draft.executive_summary} ${draft.classification_explanation}`;
  const contradictsEngine = (CONTRADICTIONS[ctx.category] ?? []).some((re) => re.test(text));
  if (contradictsEngine) issues.push(`narrative contradicts the engine category "${ctx.category}"`);
  if (!draft.executive_summary?.trim()) issues.push('executive_summary is empty');

  return {
    cleaned: { ...draft, gaps, remediation, risks, key_points, limitations: (draft.limitations ?? []).slice(0, 4) },
    report: { issues, removed, contradictsEngine },
  };
}

function clamp(n: number) {
  return Math.max(1, Math.min(3, Math.round(Number(n) || 1)));
}

// ---- What-if explanations: the summary must agree with the engine ----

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

const ASSERT = String.raw`\b(?:makes?|making|keeps?|remains?|stays?|is still|still|is now|becomes?|would be|will be|is classified as|is)\s+(?:the system\s+|it\s+|this system\s+)?(?:an?\s+)?`;

/** A summary contradicts the engine if it names a category the engine did not produce, or, when the
 *  category changed, asserts that the system is (still) in the old category. "No longer high-risk" is fine. */
export function contradictsEngine(summary: string, before: string, after: string): boolean {
  const allowed = new Set([before, after]);
  if (mentionedCategories(summary).some((c) => !allowed.has(c))) return true;
  if (before === after) return false;
  const words = CATEGORY_WORDS.find(([, c]) => c === before)?.[0].source.replace(/^\\b|\\b$/g, '');
  if (!words) return false;
  return new RegExp(`${ASSERT}${words}`, 'i').test(summary.replace(/\bno longer\b|\bnot\b/gi, '#'));
}
