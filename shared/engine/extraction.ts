import { ANNEX_III_USE_CASES, emptyFacts, getFact, setFact } from './catalog';
import type { FactMeta, Facts } from './types';

// Maps the LLM's flat tool output onto the Facts model, validating every field.
// Invalid enum values become "unknown"; evidence quotes that do not appear verbatim
// in the description are discarded (hallucinated evidence is never shown to users).

const FIELD_MAP: Record<string, string> = {
  is_ai_system: 'isAISystem',
  eu_nexus: 'euNexus',
  excl_military: 'exclusions.militaryDefence',
  excl_research_only: 'exclusions.scientificResearchOnly',
  excl_personal_use: 'exclusions.personalNonProfessional',
  p_manipulation: 'prohibited.manipulation',
  p_exploit_vulnerabilities: 'prohibited.exploitVulnerabilities',
  p_nonconsensual_intimate_imagery: 'prohibited.nonConsensualIntimateImagery',
  p_csam: 'prohibited.childSexualAbuseMaterial',
  p_social_scoring: 'prohibited.socialScoring',
  p_crime_prediction_profiling: 'prohibited.crimePredictionProfiling',
  p_facial_scraping: 'prohibited.facialImageScraping',
  p_emotion_workplace_education: 'prohibited.emotionRecognitionWorkEducation',
  p_biometric_categorisation_sensitive: 'prohibited.biometricCategorisationSensitive',
  p_realtime_rbi_law_enforcement: 'prohibited.realTimeRemoteBiometricIdLawEnforcement',
  annex_i_safety_component_or_product: 'annexI.safetyComponentOrProduct',
  annex_i_third_party_conformity: 'annexI.thirdPartyConformityAssessment',
  profiling: 'profiling',
  d_narrow_procedural: 'derogation.narrowProceduralTask',
  d_improves_completed_human_activity: 'derogation.improvesCompletedHumanActivity',
  d_detects_patterns_with_review: 'derogation.detectsPatternsWithHumanReview',
  d_preparatory: 'derogation.preparatoryTask',
  t_interacts_with_people: 'transparency.interactsWithPeople',
  t_generates_synthetic_content: 'transparency.generatesSyntheticContent',
  t_emotion_or_biometric_categorisation: 'transparency.emotionRecognitionOrBiometricCategorisation',
  t_deepfake: 'transparency.deepfake',
  t_public_interest_text: 'transparency.publicInterestText',
  g_provides_gpai_model: 'gpai.providesGPAIModel',
  g_systemic_risk: 'gpai.systemicRisk',
  g_open_source: 'gpai.openSourceRelease',
  public_body_or_public_service: 'deployerContext.publicBodyOrPublicService',
};

const ENUMS: Record<string, string[]> = {
  sector: ['recruitment_hr', 'banking_credit', 'insurance', 'healthcare', 'education', 'ecommerce_retail', 'customer_service', 'media_content', 'public_sector', 'law_enforcement', 'transport_infrastructure', 'manufacturing_products', 'software_platform', 'other', 'unknown'],
  role: ['provider', 'deployer', 'provider_and_deployer', 'importer', 'distributor', 'unknown'],
  annexIIIArea: ['none', 'biometrics', 'critical_infrastructure', 'education', 'employment', 'essential_services', 'law_enforcement', 'migration', 'justice_democracy', 'unknown'],
  automationLevel: ['advisory', 'human_in_the_loop', 'fully_automated', 'unknown'],
  humanOversight: ['meaningful', 'limited', 'none', 'unknown'],
};

const tri = (v: unknown) => (v === 'yes' || v === 'no' ? v : 'unknown');
const pick = (v: unknown, allowed: string[], fallback = 'unknown') => (typeof v === 'string' && allowed.includes(v) ? v : fallback);
const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export interface ExtractionOutcome {
  facts: Facts;
  meta: Record<string, FactMeta>;
  summary: string;
  injectionDetected: boolean;
  validation: { invalidValues: number; droppedEvidence: number; keptEvidence: number; inconsistentUseCase: boolean };
}

export function mapExtraction(raw: Record<string, unknown>, description: string): ExtractionOutcome {
  let facts = emptyFacts();
  const meta: Record<string, FactMeta> = {};
  let invalidValues = 0;

  const s = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).slice(0, 400) : '');
  facts.systemName = s('system_name').slice(0, 80) || 'Untitled AI system';
  facts.intendedPurpose = s('intended_purpose');
  facts.affectedPersons = s('affected_persons');

  const setEnum = (path: string, key: string, allowed: string[], fallback = 'unknown') => {
    const v = pick(raw[key], allowed, fallback);
    if (raw[key] !== undefined && v !== raw[key]) invalidValues++;
    facts = setFact(facts, path, v);
  };
  setEnum('sector', 'sector', ENUMS.sector);
  setEnum('role', 'role', ENUMS.role);
  setEnum('annexIIIArea', 'annex_iii_area', ENUMS.annexIIIArea);
  setEnum('automationLevel', 'automation_level', ENUMS.automationLevel);
  setEnum('humanOversight', 'human_oversight', ENUMS.humanOversight);

  for (const [k, path] of Object.entries(FIELD_MAP)) {
    if (raw[k] !== undefined && tri(raw[k]) !== raw[k]) invalidValues++;
    facts = setFact(facts, path, tri(raw[k]));
  }

  // Use case must belong to the selected area; otherwise drop it.
  let inconsistentUseCase = false;
  const uc = ANNEX_III_USE_CASES.find((u) => u.id === raw.annex_iii_use_case);
  if (uc && uc.area === facts.annexIIIArea) facts.annexIIIUseCase = uc.id;
  else if (uc) inconsistentUseCase = true;

  // Evidence: keep only verbatim quotes.
  let dropped = 0;
  let kept = 0;
  const d = norm(description);
  const ev = Array.isArray(raw.evidence) ? (raw.evidence as { field?: string; quote?: string; confidence?: number }[]) : [];
  for (const e of ev.slice(0, 40)) {
    const field = String(e.field ?? '');
    const path = FIELD_MAP[field] ?? ({ sector: 'sector', role: 'role', annex_iii_area: 'annexIIIArea', annex_iii_use_case: 'annexIIIUseCase', intended_purpose: 'intendedPurpose' } as Record<string, string>)[field];
    const quote = String(e.quote ?? '').slice(0, 300);
    if (!path || !quote || !d.includes(norm(quote))) {
      dropped++;
      continue;
    }
    kept++;
    meta[path] = { source: 'description', evidence: quote, confidence: typeof e.confidence === 'number' ? Math.max(0, Math.min(1, e.confidence)) : undefined };
  }
  // Every non-unknown fact without evidence is still recorded as extracted (lower trust).
  for (const path of [...Object.values(FIELD_MAP), 'sector', 'role', 'annexIIIArea', 'annexIIIUseCase']) {
    const v = getFact(facts, path);
    if (v && v !== 'unknown' && !meta[path]) meta[path] = { source: 'description', confidence: 0.5 };
  }

  return {
    facts,
    meta,
    summary: s('summary'),
    injectionDetected: raw.injection_detected === true,
    validation: { invalidValues, droppedEvidence: dropped, keptEvidence: kept, inconsistentUseCase },
  };
}

/** Human answers and manual edits always win over re-extraction. */
export function mergeFacts(prev: { facts: Facts; meta: Record<string, FactMeta> } | null, next: ExtractionOutcome): { facts: Facts; meta: Record<string, FactMeta> } {
  if (!prev) return { facts: next.facts, meta: next.meta };
  let facts = next.facts;
  const meta = { ...next.meta };
  for (const [path, m] of Object.entries(prev.meta)) {
    if (m.source === 'answer' || m.source === 'manual_edit' || m.source === 'template') {
      facts = setFact(facts, path, getFact(prev.facts, path));
      meta[path] = m;
    }
  }
  return { facts, meta };
}
