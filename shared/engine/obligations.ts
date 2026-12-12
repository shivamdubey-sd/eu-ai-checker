import { ref } from '../regulatory/sources';
import type { Obligation } from './types';

// Obligation library. Summaries are plain-language paraphrases written for this product;
// they are not quotations and not legal advice. Each obligation cites its provisions.
// Dates reflect Article 113 as amended by Regulation (EU) 2026/1744.

export const DATES = {
  prohibitions: '2025-02-02',
  newProhibitions: '2026-12-02',
  literacyAmended: '2026-07-27',
  gpai: '2025-08-02',
  gpaiLegacyModels: '2027-08-02',
  transparency: '2026-08-02',
  transparencyMarkingLegacy: '2026-12-02',
  highRiskAnnexIII: '2027-12-02',
  highRiskAnnexI: '2028-08-02',
} as const;

type Def = Omit<Obligation, 'binding' | 'appliesFrom'> & { appliesFrom?: string };

const ev = (...pairs: [string, string][]) => pairs.map(([id, label]) => ({ id, label }));

const HR_PROVIDER: Def[] = [
  {
    id: 'hr_risk_management',
    title: 'Risk management system',
    summary:
      'Run a documented, continuous process across the lifecycle that identifies foreseeable risks to health, safety and fundamental rights, evaluates them, and adopts measures to address them, including testing.',
    provisions: [ref('art_9')],
    criticality: 3,
    domain: 'risk',
    evidence: ev(['risk_register', 'Risk register with mitigation decisions'], ['test_plan', 'Pre-release test plan and results']),
  },
  {
    id: 'hr_data_governance',
    title: 'Data and data governance',
    summary:
      'Training, validation and testing data must be subject to governance practices covering origin, preparation, relevance, representativeness and examination for possible biases.',
    provisions: [ref('art_10')],
    criticality: 3,
    domain: 'data',
    evidence: ev(['datasheet', 'Dataset documentation (datasheets)'], ['bias_eval', 'Bias examination and mitigation record']),
  },
  {
    id: 'hr_technical_documentation',
    title: 'Technical documentation',
    summary: 'Prepare technical documentation before release and keep it up to date, covering the elements listed in Annex IV.',
    provisions: [ref('art_11'), ref('anx_IV')],
    criticality: 3,
    domain: 'documentation',
    evidence: ev(['annex_iv_dossier', 'Annex IV technical documentation dossier']),
  },
  {
    id: 'hr_record_keeping',
    title: 'Automatic logging',
    summary: 'Design the system to automatically record events over its lifetime so that its functioning can be traced and monitored.',
    provisions: [ref('art_12'), ref('art_19')],
    criticality: 2,
    domain: 'monitoring',
    evidence: ev(['logging_spec', 'Logging specification and retention policy']),
  },
  {
    id: 'hr_instructions',
    title: 'Transparency and instructions for use',
    summary:
      'Provide deployers with clear instructions for use covering intended purpose, accuracy levels, known limitations, human oversight measures and input data expectations.',
    provisions: [ref('art_13')],
    criticality: 2,
    domain: 'transparency',
    evidence: ev(['instructions_for_use', 'Instructions for use for deployers']),
  },
  {
    id: 'hr_human_oversight',
    title: 'Human oversight by design',
    summary:
      'Design the system so that people can effectively oversee it while in use, understand its limits, avoid automation bias, and override or stop it.',
    provisions: [ref('art_14')],
    criticality: 3,
    domain: 'oversight',
    evidence: ev(['oversight_design', 'Human oversight design and override controls']),
  },
  {
    id: 'hr_accuracy_robustness',
    title: 'Accuracy, robustness and cybersecurity',
    summary:
      'Achieve and declare appropriate accuracy, resilience to errors and inconsistencies, and protection against attempts to manipulate the system or its data.',
    provisions: [ref('art_15')],
    criticality: 3,
    domain: 'robustness',
    evidence: ev(['accuracy_metrics', 'Declared accuracy metrics and test evidence'], ['security_assessment', 'Security and adversarial testing report']),
  },
  {
    id: 'hr_qms',
    title: 'Quality management system',
    summary: 'Put in place a documented quality management system proportionate to the organisation’s size.',
    provisions: [ref('art_17')],
    criticality: 2,
    domain: 'governance',
    evidence: ev(['qms_manual', 'Quality management system documentation']),
  },
  {
    id: 'hr_conformity',
    title: 'Conformity assessment, declaration and CE marking',
    summary:
      'Complete the applicable conformity assessment before release, draw up the EU declaration of conformity and affix the CE marking.',
    provisions: [ref('art_43'), ref('art_47'), ref('art_48')],
    criticality: 3,
    domain: 'conformity',
    evidence: ev(['conformity_record', 'Conformity assessment record'], ['eu_declaration', 'EU declaration of conformity']),
  },
  {
    id: 'hr_registration',
    title: 'EU database registration',
    summary: 'Register the system in the EU database before placing it on the market or putting it into service, where Article 49 requires.',
    provisions: [ref('art_49')],
    criticality: 2,
    domain: 'registration',
    evidence: ev(['eu_db_registration', 'EU database registration confirmation']),
  },
  {
    id: 'hr_post_market',
    title: 'Post-market monitoring and serious incidents',
    summary:
      'Collect and analyse performance data after release under a post-market monitoring plan, and report serious incidents to market surveillance authorities.',
    provisions: [ref('art_72'), ref('art_73')],
    criticality: 2,
    domain: 'monitoring',
    evidence: ev(['pmm_plan', 'Post-market monitoring plan'], ['incident_procedure', 'Serious incident reporting procedure']),
  },
];

const HR_DEPLOYER: Def[] = [
  {
    id: 'dep_use_per_instructions',
    title: 'Use in line with instructions',
    summary: 'Take technical and organisational measures to use the system in accordance with the provider’s instructions for use.',
    provisions: [ref('art_26.1')],
    criticality: 2,
    domain: 'governance',
    evidence: ev(['usage_procedure', 'Internal usage procedure aligned to instructions']),
  },
  {
    id: 'dep_human_oversight',
    title: 'Assign competent human oversight',
    summary: 'Assign human oversight to people with the necessary competence, training, authority and support.',
    provisions: [ref('art_26.2')],
    criticality: 3,
    domain: 'oversight',
    evidence: ev(['oversight_roster', 'Named oversight owners and training records']),
  },
  {
    id: 'dep_input_data',
    title: 'Relevant input data',
    summary: 'Where the deployer controls input data, ensure it is relevant and sufficiently representative for the intended purpose.',
    provisions: [ref('art_26.4')],
    criticality: 2,
    domain: 'data',
    evidence: ev(['input_data_checks', 'Input data quality checks']),
  },
  {
    id: 'dep_monitoring',
    title: 'Monitor operation and report risks',
    summary: 'Monitor the system in operation, inform the provider and authorities of risks or serious incidents, and suspend use where needed.',
    provisions: [ref('art_26.5')],
    criticality: 2,
    domain: 'monitoring',
    evidence: ev(['monitoring_runbook', 'Operational monitoring runbook']),
  },
  {
    id: 'dep_logs',
    title: 'Keep automatically generated logs',
    summary: 'Keep logs generated by the system, to the extent under the deployer’s control, for at least six months unless other law provides otherwise.',
    provisions: [ref('art_26.6')],
    criticality: 2,
    domain: 'monitoring',
    evidence: ev(['log_retention', 'Log retention configuration']),
  },
  {
    id: 'dep_inform_workers',
    title: 'Inform workers before workplace use',
    summary: 'Employers inform workers’ representatives and affected workers before putting a high-risk system into use at the workplace.',
    provisions: [ref('art_26.7')],
    criticality: 2,
    domain: 'transparency',
    evidence: ev(['worker_notice', 'Worker and representative notification']),
  },
  {
    id: 'dep_inform_persons',
    title: 'Inform people subject to decisions',
    summary: 'Inform natural persons that they are subject to the use of a high-risk system when it makes or assists decisions about them.',
    provisions: [ref('art_26.11')],
    criticality: 2,
    domain: 'transparency',
    evidence: ev(['affected_person_notice', 'Notice to affected persons']),
  },
  {
    id: 'dep_explanation',
    title: 'Right to explanation of individual decisions',
    summary: 'Be able to provide affected persons with a clear and meaningful explanation of the role of the system in decisions that significantly affect them.',
    provisions: [ref('art_86')],
    criticality: 2,
    domain: 'rights',
    evidence: ev(['explanation_process', 'Explanation request handling process']),
  },
];

const FRIA: Def = {
  id: 'dep_fria',
  title: 'Fundamental rights impact assessment',
  summary:
    'Before first use, assess the impact on fundamental rights where the deployer is a public body or private entity providing public services, or uses credit scoring or life and health insurance pricing systems.',
  provisions: [ref('art_27')],
  criticality: 3,
  domain: 'rights',
  evidence: ev(['fria', 'Completed fundamental rights impact assessment']),
};

const LITERACY: Def = {
  id: 'ai_literacy',
  title: 'Support AI literacy of staff',
  summary:
    'Take measures to support the AI literacy of staff and others operating the system on your behalf. Since 27 July 2026 this is an obligation of effort, not a guaranteed level.',
  provisions: [ref('art_4')],
  appliesFrom: DATES.literacyAmended,
  criticality: 1,
  domain: 'governance',
  evidence: ev(['literacy_programme', 'AI literacy training programme and attendance']),
};

const DEROGATION_DOC: Def = {
  id: 'derogation_documentation',
  title: 'Document the not-high-risk assessment and register',
  summary:
    'A provider relying on the Article 6(3) derogation must document why the system is not high-risk before release, and remains subject to registration under Article 49(2).',
  provisions: [ref('art_6.4'), ref('art_49.2')],
  criticality: 3,
  domain: 'documentation',
  evidence: ev(['derogation_assessment', 'Signed Article 6(3) assessment'], ['eu_db_registration', 'EU database registration confirmation']),
};

const T_INTERACT: Def = {
  id: 't_interaction_disclosure',
  title: 'Disclose AI interaction',
  summary: 'Design the system so people are told they are interacting with AI, unless that is obvious from the context.',
  provisions: [ref('art_50.1')],
  criticality: 2,
  domain: 'transparency',
  evidence: ev(['ai_disclosure_ux', 'AI disclosure in the user interface']),
};
const T_MARKING: Def = {
  id: 't_synthetic_marking',
  title: 'Machine-readable marking of synthetic content',
  summary:
    'Mark generated audio, image, video or text in a machine-readable, detectable way. Systems on the market before 2 Aug 2026 had until 2 Dec 2026.',
  provisions: [ref('art_50.2'), ref('art_111.4')],
  criticality: 2,
  domain: 'transparency',
  evidence: ev(['marking_implementation', 'Watermarking or metadata marking implementation']),
};
const T_EMOTION: Def = {
  id: 't_emotion_notice',
  title: 'Inform people exposed to emotion recognition or biometric categorisation',
  summary: 'Deployers inform people exposed to such systems and process personal data in line with data protection law.',
  provisions: [ref('art_50.3')],
  criticality: 2,
  domain: 'transparency',
  evidence: ev(['exposure_notice', 'Notice to exposed persons']),
};
const T_DEEPFAKE: Def = {
  id: 't_deepfake_label',
  title: 'Label deepfakes and public-interest AI text',
  summary:
    'Deployers disclose that deepfake content, or AI-generated text published to inform the public on matters of public interest, has been artificially generated or manipulated.',
  provisions: [ref('art_50.4')],
  criticality: 2,
  domain: 'transparency',
  evidence: ev(['content_labels', 'Content labelling policy and implementation']),
};

const GPAI_ALL: Def = {
  id: 'gpai_core',
  title: 'General-purpose AI model provider duties',
  summary:
    'Maintain model technical documentation, share information with downstream providers, adopt a copyright policy, and publish a summary of training content. Open-source releases are partly exempt unless the model has systemic risk.',
  provisions: [ref('art_53')],
  appliesFrom: DATES.gpai,
  appliesFromNote: 'Models placed on the market before 2 Aug 2025 must comply by 2 Aug 2027 (Article 111(3)).',
  criticality: 3,
  domain: 'gpai',
  evidence: ev(['model_documentation', 'Model technical documentation'], ['copyright_policy', 'Copyright policy'], ['training_summary', 'Public training content summary']),
};
const GPAI_SYSTEMIC: Def = {
  id: 'gpai_systemic',
  title: 'Systemic-risk model duties',
  summary:
    'Notify the Commission, perform model evaluations including adversarial testing, assess and mitigate systemic risks, report serious incidents, and ensure cybersecurity protection.',
  provisions: [ref('art_52'), ref('art_55')],
  appliesFrom: DATES.gpai,
  criticality: 3,
  domain: 'gpai',
  evidence: ev(['systemic_eval', 'Model evaluation and red-teaming report'], ['incident_log', 'Serious incident log']),
};

function finalize(def: Def, appliesFrom: string): Obligation {
  return { ...def, appliesFrom: def.appliesFrom ?? appliesFrom, binding: 'binding' };
}

export const ALL_OBLIGATIONS: Obligation[] = [
  ...HR_PROVIDER.map((d) => finalize(d, DATES.highRiskAnnexIII)),
  ...HR_DEPLOYER.map((d) => finalize(d, DATES.highRiskAnnexIII)),
  finalize(FRIA, DATES.highRiskAnnexIII),
  finalize(LITERACY, DATES.literacyAmended),
  finalize(DEROGATION_DOC, DATES.highRiskAnnexIII),
  finalize(T_INTERACT, DATES.transparency),
  finalize(T_MARKING, DATES.transparency),
  finalize(T_EMOTION, DATES.transparency),
  finalize(T_DEEPFAKE, DATES.transparency),
  finalize(GPAI_ALL, DATES.gpai),
  finalize(GPAI_SYSTEMIC, DATES.gpai),
];

export const OBLIGATION_BY_ID = Object.fromEntries(ALL_OBLIGATIONS.map((o) => [o.id, o]));

export const GROUPS = {
  hrProvider: HR_PROVIDER.map((d) => d.id),
  hrDeployer: HR_DEPLOYER.map((d) => d.id),
};
