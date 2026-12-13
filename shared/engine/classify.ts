import { KB_VERSION, ref } from '../regulatory/sources';
import { ANNEX_III_USE_CASES, SENSITIVE_SECTORS, getFact } from './catalog';
import { DATES, GROUPS, OBLIGATION_BY_ID } from './obligations';
import type {
  ClassificationResult,
  Deadline,
  Facts,
  MissingFact,
  Obligation,
  ProvisionRef,
  RiskCategory,
  RuleStep,
  Tri,
} from './types';

export const ENGINE_VERSION = '2.0.0';

const YN = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const PROHIBITED_RULES: {
  key: keyof Facts['prohibited'];
  provision: string;
  question: string;
  from: string;
}[] = [
  { key: 'manipulation', provision: 'art_5.1.a', from: DATES.prohibitions, question: 'Does the system use subliminal, manipulative or deceptive techniques that materially distort people’s behaviour and are likely to cause significant harm?' },
  { key: 'exploitVulnerabilities', provision: 'art_5.1.b', from: DATES.prohibitions, question: 'Does it exploit vulnerabilities linked to age, disability or a specific social or economic situation in a way likely to cause significant harm?' },
  { key: 'nonConsensualIntimateImagery', provision: 'art_5.1.ba', from: DATES.newProhibitions, question: 'Can it generate or manipulate realistic intimate or sexually explicit imagery of identifiable people without their explicit consent?' },
  { key: 'childSexualAbuseMaterial', provision: 'art_5.1.bb', from: DATES.newProhibitions, question: 'Can it generate or manipulate child sexual abuse material?' },
  { key: 'socialScoring', provision: 'art_5.1.c', from: DATES.prohibitions, question: 'Does it score people over time based on social behaviour or personal characteristics, leading to unjustified or unrelated detrimental treatment?' },
  { key: 'crimePredictionProfiling', provision: 'art_5.1.d', from: DATES.prohibitions, question: 'Does it predict the risk of a person committing a crime based solely on profiling or personality traits?' },
  { key: 'facialImageScraping', provision: 'art_5.1.e', from: DATES.prohibitions, question: 'Does it build or expand facial recognition databases by untargeted scraping of images from the internet or CCTV?' },
  { key: 'emotionRecognitionWorkEducation', provision: 'art_5.1.f', from: DATES.prohibitions, question: 'Does it infer emotions of people in the workplace or in education, other than for medical or safety reasons?' },
  { key: 'biometricCategorisationSensitive', provision: 'art_5.1.g', from: DATES.prohibitions, question: 'Does it categorise people from biometric data to infer race, political opinions, trade union membership, religious beliefs, sex life or sexual orientation?' },
  { key: 'realTimeRemoteBiometricIdLawEnforcement', provision: 'art_5.1.h', from: DATES.prohibitions, question: 'Is it used for real-time remote biometric identification in publicly accessible spaces for law enforcement?' },
];

const PROHIBITED_LABEL: Record<keyof Facts['prohibited'], string> = {
  manipulation: 'harmful manipulation',
  exploitVulnerabilities: 'exploiting vulnerabilities',
  nonConsensualIntimateImagery: 'non-consensual intimate imagery',
  childSexualAbuseMaterial: 'child sexual abuse material',
  socialScoring: 'social scoring',
  crimePredictionProfiling: 'crime prediction from profiling alone',
  facialImageScraping: 'untargeted facial image scraping',
  emotionRecognitionWorkEducation: 'emotion recognition at work or school',
  biometricCategorisationSensitive: 'inferring sensitive traits from biometrics',
  realTimeRemoteBiometricIdLawEnforcement: 'real-time remote biometric ID for law enforcement',
};

const DEROGATION_KEYS: { key: keyof Facts['derogation']; provision: string; label: string }[] = [
  { key: 'narrowProceduralTask', provision: 'art_6.3.a', label: 'performs a narrow procedural task' },
  { key: 'improvesCompletedHumanActivity', provision: 'art_6.3.b', label: 'improves the result of a previously completed human activity' },
  { key: 'detectsPatternsWithHumanReview', provision: 'art_6.3.c', label: 'detects decision patterns without replacing human assessment' },
  { key: 'preparatoryTask', provision: 'art_6.3.d', label: 'performs a preparatory task to an Annex III assessment' },
];

const ROLE_LABEL: Record<Facts['role'], string> = {
  provider: 'Provider',
  deployer: 'Deployer',
  provider_and_deployer: 'Provider and deployer',
  importer: 'Importer',
  distributor: 'Distributor',
  unknown: 'Role not yet confirmed',
};

const isProvider = (r: Facts['role']) => r === 'provider' || r === 'provider_and_deployer';
const isDeployer = (r: Facts['role']) => r === 'deployer' || r === 'provider_and_deployer';

function step(
  rule: string,
  question: string,
  outcome: RuleStep['outcome'],
  facts: [string, unknown][],
  provisions: ProvisionRef[],
  note: string,
): RuleStep {
  return { rule, question, outcome, facts: facts.map(([path, v]) => ({ path, value: String(v) })), provisions, note };
}

export function classify(facts: Facts, today: string = new Date().toISOString().slice(0, 10)): ClassificationResult {
  const steps: RuleStep[] = [];
  const missing: MissingFact[] = [];
  const assumptions: string[] = [];
  const prohibitedFindings: RuleStep[] = [];
  const ask = (m: MissingFact) => {
    if (!missing.some((x) => x.path === m.path)) missing.push(m);
  };

  const done = (
    category: RiskCategory,
    determination: ClassificationResult['determination'],
    headline: string,
    extra: Partial<ClassificationResult> = {},
  ): ClassificationResult => {
    const obligations = extra.obligations ?? [];
    return {
      engineVersion: ENGINE_VERSION,
      knowledgeBaseVersion: KB_VERSION,
      category,
      determination,
      headline,
      roleLabel: ROLE_LABEL[facts.role],
      steps,
      prohibitedFindings,
      transparencyDuties: obligations.filter((o) => o.id.startsWith('t_')).map((o) => o.id),
      gpai: extra.gpai ?? { applies: false, systemic: false },
      obligations,
      missing: missing.sort((a, b) => prio(a.priority) - prio(b.priority)),
      assumptions,
      deadlines: buildDeadlines(category, extra.highRiskRoute, obligations, today),
      ...extra,
    };
  };

  // 0. Purpose is the anchor of every classification (Art. 3(12) intended purpose).
  if (!facts.intendedPurpose.trim()) {
    ask({
      path: 'intendedPurpose',
      question: 'What is the intended purpose of the system: what does it do, for whom, and what decisions does it inform?',
      why: 'Classification under the AI Act turns on the intended purpose.',
      priority: 'blocking',
      provisions: [ref('art_3')],
    });
    steps.push(step('purpose', 'Is the intended purpose described?', 'uncertain', [['intendedPurpose', '(empty)']], [ref('art_3')], 'No purpose was provided.'));
    return done('insufficient_information', 'insufficient', 'More information is needed before any classification.');
  }

  // 1. Scope: AI system definition (Art. 3(1)).
  if (facts.isAISystem === 'no') {
    steps.push(step('scope_ai_system', 'Is it an AI system within Article 3(1)?', 'not_triggered', [['isAISystem', 'no']], [ref('art_3.1')], 'Described as not inferring outputs from inputs with some autonomy, so the AI Act does not apply.'));
    return done('out_of_scope', 'provisional', 'Likely outside the AI Act: not an AI system as defined in Article 3(1).');
  }
  if (facts.isAISystem === 'unknown') {
    assumptions.push('Treated as an AI system under Article 3(1) because it was not stated otherwise.');
    ask({ path: 'isAISystem', question: 'Does the system infer outputs such as predictions, content, recommendations or decisions from the inputs it receives, with some level of autonomy?', why: 'Only AI systems as defined in Article 3(1) are in scope.', priority: 'nice_to_have', provisions: [ref('art_3.1')], options: YN });
  }
  steps.push(step('scope_ai_system', 'Is it an AI system within Article 3(1)?', facts.isAISystem === 'yes' ? 'info' : 'uncertain', [['isAISystem', facts.isAISystem]], [ref('art_3.1')], facts.isAISystem === 'yes' ? 'Meets the definition.' : 'Assumed to meet the definition.'));

  // 2. Exclusions (Art. 2).
  const excl: [keyof Facts['exclusions'], string, string][] = [
    ['militaryDefence', 'art_2.3', 'used exclusively for military, defence or national security purposes'],
    ['scientificResearchOnly', 'art_2.6', 'developed and put into service solely for scientific research and development'],
    ['personalNonProfessional', 'art_2.10', 'used by a natural person in a purely personal, non-professional activity'],
  ];
  for (const [k, p, label] of excl) {
    if (facts.exclusions[k] === 'yes') {
      steps.push(step('scope_exclusion', `Is the system ${label}?`, 'triggered', [[`exclusions.${k}`, 'yes']], [ref(p)], 'An exclusion from scope applies.'));
      return done('out_of_scope', 'provisional', `Likely excluded from the AI Act: ${label}.`);
    }
  }

  // 3. Territorial scope (Art. 2(1)).
  if (facts.euNexus === 'no') {
    steps.push(step('scope_territorial', 'Is it placed on the EU market, used in the EU, or are its outputs used in the EU?', 'not_triggered', [['euNexus', 'no']], [ref('art_2.1')], 'No EU nexus.'));
    return done('out_of_scope', 'provisional', 'Likely outside the AI Act: no EU market, use or output.');
  }
  if (facts.euNexus === 'unknown') {
    assumptions.push('Assumed the system is placed on the EU market, used in the EU, or its outputs are used in the EU.');
    ask({ path: 'euNexus', question: 'Is the system offered or used in the EU, or are its outputs used in the EU?', why: 'The AI Act applies on an EU-nexus basis (Article 2(1)).', priority: 'important', provisions: [ref('art_2.1')], options: YN });
  }

  // 4. Role (Art. 3(3)-(7)).
  if (facts.role === 'unknown') {
    ask({
      path: 'role',
      question: 'Did your organisation develop the system (or have it developed) and put it on the market under its own name, or does it use a system supplied by someone else?',
      why: 'Obligations differ substantially between providers and deployers.',
      priority: 'important',
      provisions: [ref('art_3.3'), ref('art_3.4')],
      options: [
        { value: 'provider', label: 'We built it and offer it under our name (provider)' },
        { value: 'deployer', label: 'We use a system from a vendor (deployer)' },
        { value: 'provider_and_deployer', label: 'We built it and use it ourselves' },
        { value: 'importer', label: 'We import it into the EU' },
        { value: 'distributor', label: 'We distribute it' },
      ],
    });
  }

  // 5. Prohibited practices (Art. 5).
  let prohibitedHit = false;
  let prohibitedUnknown = 0;
  for (const r of PROHIBITED_RULES) {
    const v = facts.prohibited[r.key];
    const path = `prohibited.${r.key}`;
    if (v === 'yes') {
      prohibitedHit = true;
      const s = step('prohibited', r.question, 'triggered', [[path, 'yes']], [ref(r.provision)], r.from > today ? `Applies from ${r.from}.` : 'Prohibited practice.');
      steps.push(s);
      prohibitedFindings.push(s);
    } else if (v === 'unknown') {
      prohibitedUnknown++;
    }
  }
  if (!prohibitedHit && prohibitedUnknown) {
    // One grouped screening question instead of up to ten separate ones.
    const open = PROHIBITED_RULES.filter((r) => facts.prohibited[r.key] === 'unknown');
    ask({
      path: 'prohibited.*',
      question: 'Do any of these prohibited practices apply to the system?',
      why: `Prohibited practices must be ruled out first. Still open: ${open.map((r) => PROHIBITED_LABEL[r.key]).join('; ')}.`,
      priority: 'important',
      provisions: open.slice(0, 4).map((r) => ref(r.provision)),
      options: [
        { value: 'none', label: 'None of these apply' },
        { value: 'review', label: 'Review each one' },
      ],
    });
  }
  if (!prohibitedHit) {
    steps.push(step('prohibited', 'Does any Article 5 prohibited practice apply?', prohibitedUnknown ? 'uncertain' : 'not_triggered', [['prohibited.*', prohibitedUnknown ? `${prohibitedUnknown} unanswered` : 'all no']], [ref('art_5')], prohibitedUnknown ? `${prohibitedUnknown} screening questions are still open.` : 'No prohibited practice indicated.'));
  }
  if (prohibitedHit) {
    const lit = OBLIGATION_BY_ID['ai_literacy'];
    return done(
      'prohibited',
      'determined',
      'This use appears to fall under a prohibited AI practice in Article 5. It cannot be placed on the EU market or used as described.',
      { obligations: [lit] },
    );
  }

  // 6. High-risk via Annex I (Art. 6(1)).
  let highRisk = false;
  let route: 'annex_i' | 'annex_iii' | undefined;
  let hrUncertain = false;
  let derogationClaimed = false;
  const a1 = facts.annexI;
  if (a1.safetyComponentOrProduct === 'yes' && a1.thirdPartyConformityAssessment === 'yes') {
    highRisk = true;
    route = 'annex_i';
    steps.push(step('high_risk_annex_i', 'Is it a safety component of, or itself, a product under Annex I legislation that requires third-party conformity assessment?', 'triggered', [['annexI.safetyComponentOrProduct', 'yes'], ['annexI.thirdPartyConformityAssessment', 'yes']], [ref('art_6.1'), ref('anx_I')], 'Both cumulative conditions of Article 6(1) are met.'));
  } else if (a1.safetyComponentOrProduct === 'yes' && a1.thirdPartyConformityAssessment !== 'no') {
    hrUncertain = true;
    steps.push(step('high_risk_annex_i', 'Does the product require third-party conformity assessment?', 'uncertain', [['annexI.thirdPartyConformityAssessment', a1.thirdPartyConformityAssessment]], [ref('art_6.1.b')], 'Second condition of Article 6(1) unresolved.'));
    ask({ path: 'annexI.thirdPartyConformityAssessment', question: 'Under the product legislation that applies (for example medical devices or machinery), must the product undergo third-party conformity assessment?', why: 'Article 6(1) requires both conditions.', priority: 'blocking', provisions: [ref('art_6.1.b'), ref('anx_I')], options: YN });
  } else if (a1.safetyComponentOrProduct === 'unknown' && (facts.sector === 'manufacturing_products' || facts.sector === 'healthcare' || facts.sector === 'transport_infrastructure')) {
    ask({ path: 'annexI.safetyComponentOrProduct', question: 'Is the AI a safety component of a regulated product (for example a medical device, machinery, vehicle or toy), or is it such a product itself?', why: 'Products under Annex I legislation can be high-risk under Article 6(1).', priority: 'important', provisions: [ref('art_6.1.a'), ref('anx_I')], options: YN });
  }

  // 7. High-risk via Annex III (Art. 6(2)-(3)).
  if (!highRisk) {
    const area = facts.annexIIIArea;
    const uc = ANNEX_III_USE_CASES.find((u) => u.id === facts.annexIIIUseCase);
    if (area === 'unknown') {
      const sensitive = SENSITIVE_SECTORS.includes(facts.sector);
      if (sensitive) hrUncertain = true;
      ask({ path: 'annexIIIArea', question: 'Is the system used in any of these areas: biometrics, critical infrastructure, education, employment, access to essential services such as credit or insurance, law enforcement, migration, or justice and elections?', why: 'Annex III lists the use cases that are high-risk under Article 6(2).', priority: sensitive ? 'blocking' : 'important', provisions: [ref('art_6.2'), ref('anx_III')] });
      steps.push(step('high_risk_annex_iii', 'Does an Annex III use case apply?', 'uncertain', [['annexIIIArea', 'unknown']], [ref('art_6.2'), ref('anx_III')], sensitive ? 'The sector makes an Annex III use case plausible.' : 'Not yet confirmed.'));
    } else if (area !== 'none') {
      const ucRef = uc ? [ref(uc.provision)] : [ref('anx_III')];
      if (!uc) {
        ask({ path: 'annexIIIUseCase', question: 'Which specific Annex III use case best matches the system?', why: 'Each Annex III area lists specific use cases; the match must be specific.', priority: 'important', provisions: [ref('anx_III')], options: ANNEX_III_USE_CASES.filter((u) => u.area === area).map((u) => ({ value: u.id, label: u.label })) });
      }
      // Profiling override (Art. 6(3) last subparagraph)
      if (facts.profiling === 'yes') {
        highRisk = true;
        route = 'annex_iii';
        steps.push(step('high_risk_annex_iii', 'Does an Annex III use case apply and does the system profile natural persons?', 'triggered', [['annexIIIUseCase', uc?.label ?? area], ['profiling', 'yes']], [...ucRef, ref('art_6.3')], 'Annex III systems that profile natural persons are always high-risk; the derogation is unavailable.'));
      } else {
        const met = DEROGATION_KEYS.filter((d) => facts.derogation[d.key] === 'yes');
        const unknownD = DEROGATION_KEYS.filter((d) => facts.derogation[d.key] === 'unknown');
        if (facts.profiling === 'unknown') {
          ask({ path: 'profiling', question: 'Does the system profile individuals, for example by evaluating personal aspects such as performance, reliability, behaviour or economic situation?', why: 'Profiling makes an Annex III system high-risk regardless of the Article 6(3) derogation.', priority: 'blocking', provisions: [ref('art_6.3')], options: YN });
        }
        if (met.length) {
          derogationClaimed = true;
          hrUncertain = hrUncertain || facts.profiling === 'unknown';
          steps.push(step('derogation', 'Does an Article 6(3) derogation condition apply?', 'triggered', met.map((d) => [`derogation.${d.key}`, 'yes'] as [string, string]), met.map((d) => ref(d.provision)), `The system ${met.map((d) => d.label).join(' and ')}. It may not be high-risk if it also does not materially influence decision outcomes. This must be documented (Article 6(4)).`));
          assumptions.push('Article 6(3) derogation applied on the basis of the stated conditions; the provider must document this assessment and remains subject to registration.');
        } else if (unknownD.length === DEROGATION_KEYS.length && facts.profiling !== 'unknown') {
          ask({ path: 'derogation.preparatoryTask', question: 'Does the system only perform a narrow procedural or preparatory task, leaving the substantive assessment to a person?', why: 'If so, the Article 6(3) derogation may apply.', priority: 'important', provisions: [ref('art_6.3')], options: YN });
        }
        if (!derogationClaimed) {
          highRisk = true;
          route = 'annex_iii';
          const uncertain = facts.profiling === 'unknown' || unknownD.length > 0;
          steps.push(step('high_risk_annex_iii', 'Does an Annex III use case apply without a valid derogation?', uncertain ? 'uncertain' : 'triggered', [['annexIIIUseCase', uc?.label ?? area], ['profiling', facts.profiling]], [...ucRef, ref('art_6.2')], uncertain ? 'Treated as high-risk until the derogation questions are answered.' : 'High-risk under Article 6(2).'));
          if (uncertain) hrUncertain = true;
        }
      }
    } else {
      steps.push(step('high_risk_annex_iii', 'Does an Annex III use case apply?', 'not_triggered', [['annexIIIArea', 'none']], [ref('anx_III')], 'No Annex III area indicated.'));
    }
  }

  // 8. Transparency (Art. 50).
  const t = facts.transparency;
  const role = facts.role;
  const obligations: Obligation[] = [];
  const addOb = (id: string, appliesFrom?: string) => {
    if (obligations.some((o) => o.id === id)) return;
    const base = OBLIGATION_BY_ID[id];
    obligations.push(appliesFrom ? { ...base, appliesFrom } : base);
  };
  const tUnknown = (k: keyof Facts['transparency'], q: string, p: string) => {
    if (t[k] === 'unknown') ask({ path: `transparency.${k}`, question: q, why: 'Article 50 transparency duties apply from 2 August 2026.', priority: 'nice_to_have', provisions: [ref(p)], options: YN });
  };
  const roleKnownOrAssumed = (fn: (r: Facts['role']) => boolean) => role === 'unknown' || fn(role);
  if (t.interactsWithPeople === 'yes' && roleKnownOrAssumed(isProvider)) addOb('t_interaction_disclosure');
  if (t.generatesSyntheticContent === 'yes' && roleKnownOrAssumed(isProvider)) addOb('t_synthetic_marking');
  if (t.emotionRecognitionOrBiometricCategorisation === 'yes' && roleKnownOrAssumed(isDeployer)) addOb('t_emotion_notice');
  if ((t.deepfake === 'yes' || t.publicInterestText === 'yes') && roleKnownOrAssumed(isDeployer)) addOb('t_deepfake_label');
  tUnknown('interactsWithPeople', 'Do people interact directly with the system (for example through chat or voice)?', 'art_50.1');
  tUnknown('generatesSyntheticContent', 'Does the system generate synthetic text, images, audio or video?', 'art_50.2');
  const transparencyHit = obligations.length > 0;
  steps.push(step('transparency', 'Do Article 50 transparency duties apply?', transparencyHit ? 'triggered' : 'not_triggered', Object.entries(t).map(([k, v]) => [`transparency.${k}`, v as Tri]), [ref('art_50')], transparencyHit ? obligations.map((o) => o.title).join('; ') : 'No transparency trigger indicated.'));
  if (role === 'unknown' && transparencyHit) assumptions.push('Transparency duties shown for both provider and deployer roles because the role is not confirmed.');

  // 9. GPAI (Chapter V).
  const gpaiApplies = facts.gpai.providesGPAIModel === 'yes';
  const systemic = gpaiApplies && facts.gpai.systemicRisk === 'yes';
  if (gpaiApplies) {
    addOb('gpai_core');
    if (systemic) addOb('gpai_systemic');
    steps.push(step('gpai', 'Does the organisation provide a general-purpose AI model?', 'triggered', [['gpai.providesGPAIModel', 'yes'], ['gpai.systemicRisk', facts.gpai.systemicRisk]], [ref('art_53'), ...(systemic ? [ref('art_55')] : [])], systemic ? 'Systemic-risk duties apply in addition to core model duties.' : facts.gpai.openSourceRelease === 'yes' ? 'Open-source release: parts of Article 53(1) do not apply, but the copyright policy and training content summary still do.' : 'Core model provider duties apply.'));
    if (facts.gpai.systemicRisk === 'unknown') ask({ path: 'gpai.systemicRisk', question: 'Has the model been, or is it expected to be, classified as having systemic risk (for example trained with more than 10^25 FLOPs)?', why: 'Systemic-risk models carry additional duties under Article 55.', priority: 'important', provisions: [ref('art_51')], options: YN });
  } else if (facts.gpai.providesGPAIModel === 'unknown' && facts.sector === 'software_platform') {
    ask({ path: 'gpai.providesGPAIModel', question: 'Do you train and release a general-purpose AI model (a foundation model others can build on), rather than only use one?', why: 'General-purpose model providers have separate duties under Chapter V.', priority: 'nice_to_have', provisions: [ref('art_53')], options: YN });
  }

  // 10. High-risk obligations by role.
  const hrFrom = route === 'annex_i' ? DATES.highRiskAnnexI : DATES.highRiskAnnexIII;
  if (highRisk) {
    if (roleKnownOrAssumed(isProvider)) GROUPS.hrProvider.forEach((id) => addOb(id, hrFrom));
    if (roleKnownOrAssumed(isDeployer)) {
      GROUPS.hrDeployer.forEach((id) => addOb(id, hrFrom));
      const fria =
        facts.deployerContext.publicBodyOrPublicService === 'yes' ||
        facts.annexIIIUseCase === 'ess_credit' ||
        facts.annexIIIUseCase === 'ess_insurance';
      if (fria && facts.annexIIIArea !== 'critical_infrastructure') addOb('dep_fria', hrFrom);
      if (facts.deployerContext.publicBodyOrPublicService === 'unknown' && route === 'annex_iii') {
        ask({ path: 'deployerContext.publicBodyOrPublicService', question: 'Is the deploying organisation a public body or a private entity providing public services?', why: 'This triggers a fundamental rights impact assessment (Article 27).', priority: 'nice_to_have', provisions: [ref('art_27')], options: YN });
      }
    }
    if (facts.annexIIIUseCase !== 'emp_recruitment' && facts.annexIIIUseCase !== 'emp_management') {
      const idx = obligations.findIndex((o) => o.id === 'dep_inform_workers');
      if (idx >= 0) {
        obligations.splice(idx, 1);
        assumptions.push('Worker information duty (Article 26(7)) omitted: it applies only if the system is used at the workplace by an employer.');
      }
    }
  } else if (derogationClaimed && roleKnownOrAssumed(isProvider)) {
    addOb('derogation_documentation');
  }
  addOb('ai_literacy');

  // 11. Decide category and determination.
  let category: RiskCategory;
  if (highRisk) category = 'high_risk';
  else if (transparencyHit) category = 'transparency';
  else category = 'minimal';

  const blocking = missing.some((m) => m.priority === 'blocking');
  let determination: ClassificationResult['determination'] = 'determined';
  if (hrUncertain || prohibitedUnknown > 0 || missing.some((m) => m.priority === 'important')) determination = 'provisional';
  if (blocking && !highRisk) {
    category = 'insufficient_information';
    determination = 'insufficient';
  }

  const headline =
    category === 'high_risk'
      ? `${determination === 'determined' ? 'High-risk' : 'Likely high-risk'} AI system under ${route === 'annex_i' ? 'Article 6(1) and Annex I' : 'Article 6(2) and Annex III'}.`
      : category === 'transparency'
        ? 'Not high-risk on the information given, but Article 50 transparency duties apply.'
        : category === 'insufficient_information'
          ? 'A risk category cannot be determined yet. Answer the open questions to continue.'
          : derogationClaimed
            ? 'Annex III use case, but the Article 6(3) derogation may apply. Document the assessment.'
            : 'Minimal risk on the information given: no high-risk or transparency trigger identified.';

  return done(category, determination, headline, {
    highRiskRoute: route,
    derogationClaimed,
    gpai: { applies: gpaiApplies, systemic },
    obligations,
  });
}

function prio(p: MissingFact['priority']) {
  return p === 'blocking' ? 0 : p === 'important' ? 1 : 2;
}

function buildDeadlines(
  category: RiskCategory,
  route: 'annex_i' | 'annex_iii' | undefined,
  obligations: Obligation[],
  today: string,
): Deadline[] {
  const d = (date: string, label: string, provisions: ProvisionRef[], relevant: boolean): Deadline => ({ date, label, provisions, relevant, passed: date <= today });
  const has = (prefix: string) => obligations.some((o) => o.id.startsWith(prefix));
  return [
    d(DATES.prohibitions, 'Prohibited practices (Article 5(1)(a)-(h)) apply', [ref('art_113')], true),
    d(DATES.gpai, 'General-purpose AI model obligations apply', [ref('art_113')], has('gpai')),
    d(DATES.literacyAmended, 'Amended AI literacy duty (Article 4) applies', [ref('art_4')], true),
    d(DATES.transparency, 'Article 50 transparency duties apply', [ref('art_113')], has('t_')),
    d(DATES.newProhibitions, 'New prohibitions (Article 5(1)(ba), (bb)) and legacy synthetic-content marking deadline', [ref('art_113'), ref('art_111.4')], true),
    d(DATES.gpaiLegacyModels, 'Deadline for general-purpose models placed on the market before 2 Aug 2025', [ref('art_111.3')], has('gpai')),
    d(DATES.highRiskAnnexIII, 'High-risk obligations apply to Annex III systems', [ref('art_113')], category === 'high_risk' && route === 'annex_iii'),
    d(DATES.highRiskAnnexI, 'High-risk obligations apply to Annex I product systems', [ref('art_113')], category === 'high_risk' && route === 'annex_i'),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

export { getFact };
