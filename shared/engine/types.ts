// Core domain types for the Proviso regulatory engine.
// The engine is deterministic: the LLM extracts facts, the rules decide.

export type Tri = 'yes' | 'no' | 'unknown';

export type Role =
  | 'provider'
  | 'deployer'
  | 'provider_and_deployer'
  | 'importer'
  | 'distributor'
  | 'unknown';

export type AnnexIIIArea =
  | 'none'
  | 'biometrics'
  | 'critical_infrastructure'
  | 'education'
  | 'employment'
  | 'essential_services'
  | 'law_enforcement'
  | 'migration'
  | 'justice_democracy'
  | 'unknown';

export type Sector =
  | 'recruitment_hr'
  | 'banking_credit'
  | 'insurance'
  | 'healthcare'
  | 'education'
  | 'ecommerce_retail'
  | 'customer_service'
  | 'media_content'
  | 'public_sector'
  | 'law_enforcement'
  | 'transport_infrastructure'
  | 'manufacturing_products'
  | 'software_platform'
  | 'other'
  | 'unknown';

export interface Facts {
  systemName: string;
  intendedPurpose: string;
  sector: Sector;
  role: Role;
  /** Art. 3(1): is it an AI system at all (machine-based, infers outputs, some autonomy)? */
  isAISystem: Tri;
  /** Art. 2(1): placed on the EU market, used in the EU, or output used in the EU. */
  euNexus: Tri;
  exclusions: {
    militaryDefence: Tri; // Art. 2(3)
    scientificResearchOnly: Tri; // Art. 2(6)
    personalNonProfessional: Tri; // Art. 2(10)
  };
  /** Art. 5(1) screening. */
  prohibited: {
    manipulation: Tri; // (a)
    exploitVulnerabilities: Tri; // (b)
    nonConsensualIntimateImagery: Tri; // (ba), from 2 Dec 2026
    childSexualAbuseMaterial: Tri; // (bb), from 2 Dec 2026
    socialScoring: Tri; // (c)
    crimePredictionProfiling: Tri; // (d)
    facialImageScraping: Tri; // (e)
    emotionRecognitionWorkEducation: Tri; // (f)
    biometricCategorisationSensitive: Tri; // (g)
    realTimeRemoteBiometricIdLawEnforcement: Tri; // (h)
  };
  /** Art. 6(1) + Annex I. */
  annexI: {
    safetyComponentOrProduct: Tri;
    thirdPartyConformityAssessment: Tri;
  };
  /** Art. 6(2) + Annex III. */
  annexIIIArea: AnnexIIIArea;
  annexIIIUseCase: string; // id from ANNEX_III_USE_CASES or '' when unknown/none
  /** Art. 6(3) final subparagraph: profiling of natural persons is always high-risk. */
  profiling: Tri;
  /** Art. 6(3)(a)-(d) derogation conditions. */
  derogation: {
    narrowProceduralTask: Tri;
    improvesCompletedHumanActivity: Tri;
    detectsPatternsWithHumanReview: Tri;
    preparatoryTask: Tri;
  };
  /** Art. 50 transparency triggers. */
  transparency: {
    interactsWithPeople: Tri; // 50(1)
    generatesSyntheticContent: Tri; // 50(2)
    emotionRecognitionOrBiometricCategorisation: Tri; // 50(3)
    deepfake: Tri; // 50(4) first subpara
    publicInterestText: Tri; // 50(4) second subpara
  };
  /** Chapter V general-purpose AI models. */
  gpai: {
    providesGPAIModel: Tri;
    systemicRisk: Tri;
    openSourceRelease: Tri;
  };
  /** Art. 27 fundamental rights impact assessment triggers for deployers. */
  deployerContext: {
    publicBodyOrPublicService: Tri;
  };
  /** Context used by the What-if simulator and explanations (not decisive on its own). */
  automationLevel: 'advisory' | 'human_in_the_loop' | 'fully_automated' | 'unknown';
  humanOversight: 'meaningful' | 'limited' | 'none' | 'unknown';
  affectedPersons: string;
}

export type FactPath = string; // e.g. "prohibited.socialScoring"

export interface FactMeta {
  source: 'description' | 'answer' | 'manual_edit' | 'default' | 'template';
  evidence?: string; // short quote from the user's description supporting the value
  confidence?: number; // 0..1 from extraction
}

export type RiskCategory =
  | 'prohibited'
  | 'high_risk'
  | 'transparency'
  | 'minimal'
  | 'out_of_scope'
  | 'insufficient_information';

export type Determination = 'determined' | 'provisional' | 'insufficient';

export interface ProvisionRef {
  id: string; // e.g. "art_6.3", "anx_III.4.a"
  label: string; // human label e.g. "Article 6(3)"
}

export interface RuleStep {
  rule: string; // rule id
  question: string; // what the rule checks, plain language
  outcome: 'triggered' | 'not_triggered' | 'uncertain' | 'info';
  facts: { path: FactPath; value: string }[];
  provisions: ProvisionRef[];
  note: string;
}

export interface MissingFact {
  path: FactPath;
  question: string;
  why: string;
  priority: 'blocking' | 'important' | 'nice_to_have';
  provisions: ProvisionRef[];
  options?: { value: string; label: string }[];
}

export interface Obligation {
  id: string;
  title: string;
  summary: string; // plain-language summary, not a quotation
  provisions: ProvisionRef[];
  appliesFrom: string; // ISO date
  appliesFromNote?: string;
  criticality: 1 | 2 | 3;
  domain:
    | 'governance'
    | 'risk'
    | 'data'
    | 'documentation'
    | 'transparency'
    | 'oversight'
    | 'robustness'
    | 'conformity'
    | 'registration'
    | 'monitoring'
    | 'gpai'
    | 'rights';
  evidence: { id: string; label: string }[];
  binding: 'binding';
}

export interface Deadline {
  date: string;
  label: string;
  provisions: ProvisionRef[];
  relevant: boolean;
  passed: boolean;
}

export interface ClassificationResult {
  engineVersion: string;
  knowledgeBaseVersion: string;
  category: RiskCategory;
  determination: Determination;
  highRiskRoute?: 'annex_i' | 'annex_iii';
  derogationClaimed?: boolean;
  headline: string;
  roleLabel: string;
  steps: RuleStep[];
  prohibitedFindings: RuleStep[];
  transparencyDuties: string[]; // obligation ids
  gpai: { applies: boolean; systemic: boolean };
  obligations: Obligation[];
  missing: MissingFact[];
  assumptions: string[];
  deadlines: Deadline[];
}
