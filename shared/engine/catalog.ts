import type { AnnexIIIArea, Facts, Sector } from './types';

// Annex III use cases, paraphrased (not quoted) from the consolidated text of 27 Jul 2026.
// Each id maps to a provision id used for citations.
export const ANNEX_III_USE_CASES: {
  id: string;
  area: AnnexIIIArea;
  provision: string;
  label: string;
}[] = [
  { id: 'bio_rbi', area: 'biometrics', provision: 'anx_III.1.a', label: 'Remote biometric identification (not 1:1 verification)' },
  { id: 'bio_categorisation', area: 'biometrics', provision: 'anx_III.1.b', label: 'Biometric categorisation by sensitive or protected attributes' },
  { id: 'bio_emotion', area: 'biometrics', provision: 'anx_III.1.c', label: 'Emotion recognition' },
  { id: 'ci_safety', area: 'critical_infrastructure', provision: 'anx_III.2', label: 'Safety component in critical digital infrastructure, road traffic, or water, gas, heating or electricity supply' },
  { id: 'edu_admission', area: 'education', provision: 'anx_III.3.a', label: 'Admission or assignment to education and training institutions' },
  { id: 'edu_outcomes', area: 'education', provision: 'anx_III.3.b', label: 'Evaluating learning outcomes' },
  { id: 'edu_level', area: 'education', provision: 'anx_III.3.c', label: 'Assessing the level of education a person will receive or access' },
  { id: 'edu_proctoring', area: 'education', provision: 'anx_III.3.d', label: 'Monitoring prohibited behaviour of students during tests' },
  { id: 'emp_recruitment', area: 'employment', provision: 'anx_III.4.a', label: 'Recruitment or selection: targeted job ads, filtering applications, evaluating candidates' },
  { id: 'emp_management', area: 'employment', provision: 'anx_III.4.b', label: 'Decisions on work terms, promotion or termination; task allocation; monitoring or evaluating workers' },
  { id: 'ess_public_benefits', area: 'essential_services', provision: 'anx_III.5.a', label: 'Eligibility for essential public assistance benefits and services (by or for public authorities)' },
  { id: 'ess_credit', area: 'essential_services', provision: 'anx_III.5.b', label: 'Creditworthiness or credit scoring of natural persons (excluding financial fraud detection)' },
  { id: 'ess_insurance', area: 'essential_services', provision: 'anx_III.5.c', label: 'Risk assessment and pricing for life and health insurance' },
  { id: 'ess_emergency', area: 'essential_services', provision: 'anx_III.5.d', label: 'Emergency call classification, dispatch prioritisation, or patient triage' },
  { id: 'le_victim_risk', area: 'law_enforcement', provision: 'anx_III.6.a', label: 'Assessing the risk of a person becoming a victim of crime' },
  { id: 'le_polygraph', area: 'law_enforcement', provision: 'anx_III.6.b', label: 'Polygraphs or similar tools for law enforcement' },
  { id: 'le_evidence', area: 'law_enforcement', provision: 'anx_III.6.c', label: 'Evaluating the reliability of evidence' },
  { id: 'le_offending_risk', area: 'law_enforcement', provision: 'anx_III.6.d', label: 'Assessing the risk of offending or re-offending (not solely based on profiling)' },
  { id: 'le_profiling', area: 'law_enforcement', provision: 'anx_III.6.e', label: 'Profiling in the detection, investigation or prosecution of crime' },
  { id: 'mig_polygraph', area: 'migration', provision: 'anx_III.7.a', label: 'Polygraphs or similar tools in migration and border control' },
  { id: 'mig_risk', area: 'migration', provision: 'anx_III.7.b', label: 'Assessing security, irregular migration or health risk of persons entering a Member State' },
  { id: 'mig_applications', area: 'migration', provision: 'anx_III.7.c', label: 'Examining asylum, visa or residence permit applications' },
  { id: 'mig_identification', area: 'migration', provision: 'anx_III.7.d', label: 'Detecting, recognising or identifying persons in migration and border contexts' },
  { id: 'jus_judicial', area: 'justice_democracy', provision: 'anx_III.8.a', label: 'Assisting judicial authorities or alternative dispute resolution' },
  { id: 'jus_elections', area: 'justice_democracy', provision: 'anx_III.8.b', label: 'Influencing the outcome of elections or referenda or voting behaviour' },
];

export const ANNEX_III_AREAS: { id: AnnexIIIArea; label: string; provision: string }[] = [
  { id: 'biometrics', label: 'Biometrics', provision: 'anx_III.1' },
  { id: 'critical_infrastructure', label: 'Critical infrastructure', provision: 'anx_III.2' },
  { id: 'education', label: 'Education and vocational training', provision: 'anx_III.3' },
  { id: 'employment', label: 'Employment and workers’ management', provision: 'anx_III.4' },
  { id: 'essential_services', label: 'Essential private and public services', provision: 'anx_III.5' },
  { id: 'law_enforcement', label: 'Law enforcement', provision: 'anx_III.6' },
  { id: 'migration', label: 'Migration, asylum and border control', provision: 'anx_III.7' },
  { id: 'justice_democracy', label: 'Administration of justice and democratic processes', provision: 'anx_III.8' },
];

export const SECTORS: { id: Sector; label: string }[] = [
  { id: 'recruitment_hr', label: 'Recruitment and HR' },
  { id: 'banking_credit', label: 'Banking and credit' },
  { id: 'insurance', label: 'Insurance' },
  { id: 'healthcare', label: 'Healthcare' },
  { id: 'education', label: 'Education' },
  { id: 'ecommerce_retail', label: 'E-commerce and retail' },
  { id: 'customer_service', label: 'Customer service' },
  { id: 'media_content', label: 'Media and content' },
  { id: 'public_sector', label: 'Public sector' },
  { id: 'law_enforcement', label: 'Law enforcement' },
  { id: 'transport_infrastructure', label: 'Transport and infrastructure' },
  { id: 'manufacturing_products', label: 'Manufacturing and regulated products' },
  { id: 'software_platform', label: 'Software platform' },
  { id: 'other', label: 'Other' },
  { id: 'unknown', label: 'Not specified' },
];

/** Sectors where an Annex III area is plausible and must not be assumed away. */
export const SENSITIVE_SECTORS: Sector[] = [
  'recruitment_hr',
  'banking_credit',
  'insurance',
  'healthcare',
  'education',
  'public_sector',
  'law_enforcement',
  'transport_infrastructure',
];

export function emptyFacts(): Facts {
  const u = 'unknown' as const;
  return {
    systemName: '',
    intendedPurpose: '',
    sector: 'unknown',
    role: 'unknown',
    isAISystem: u,
    euNexus: u,
    exclusions: { militaryDefence: u, scientificResearchOnly: u, personalNonProfessional: u },
    prohibited: {
      manipulation: u,
      exploitVulnerabilities: u,
      nonConsensualIntimateImagery: u,
      childSexualAbuseMaterial: u,
      socialScoring: u,
      crimePredictionProfiling: u,
      facialImageScraping: u,
      emotionRecognitionWorkEducation: u,
      biometricCategorisationSensitive: u,
      realTimeRemoteBiometricIdLawEnforcement: u,
    },
    annexI: { safetyComponentOrProduct: u, thirdPartyConformityAssessment: u },
    annexIIIArea: 'unknown',
    annexIIIUseCase: '',
    profiling: u,
    derogation: {
      narrowProceduralTask: u,
      improvesCompletedHumanActivity: u,
      detectsPatternsWithHumanReview: u,
      preparatoryTask: u,
    },
    transparency: {
      interactsWithPeople: u,
      generatesSyntheticContent: u,
      emotionRecognitionOrBiometricCategorisation: u,
      deepfake: u,
      publicInterestText: u,
    },
    gpai: { providesGPAIModel: u, systemicRisk: u, openSourceRelease: u },
    deployerContext: { publicBodyOrPublicService: u },
    automationLevel: 'unknown',
    humanOversight: 'unknown',
    affectedPersons: '',
  };
}

/** Read a nested fact by dotted path. */
export function getFact(f: Facts, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), f);
}

/** Immutable set of a nested fact by dotted path. */
export function setFact(f: Facts, path: string, value: unknown): Facts {
  const keys = path.split('.');
  const clone: Facts = JSON.parse(JSON.stringify(f));
  let o = clone as unknown as Record<string, unknown>;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]] as Record<string, unknown>;
  o[keys[keys.length - 1]] = value;
  return clone;
}
