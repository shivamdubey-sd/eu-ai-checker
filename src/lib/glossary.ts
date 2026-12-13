// Plain-language explanations of regulatory terms, shown as tooltips. Paraphrased, not quoted.
export const GLOSSARY = {
  provider: { term: 'Provider', def: 'The organisation that develops an AI system (or has it developed) and places it on the market or puts it into service under its own name or trademark. Carries most obligations.' },
  deployer: { term: 'Deployer', def: 'An organisation using an AI system under its authority in a professional context, for example a bank using a vendor’s credit model.' },
  highRisk: { term: 'High-risk', def: 'AI systems listed in Annex III (such as hiring, credit scoring, education) or safety components of regulated products under Annex I. Subject to requirements on risk management, data, documentation, oversight and conformity assessment.' },
  annexIII: { term: 'Annex III', def: 'The list of use cases that make an AI system high-risk, grouped into eight areas such as employment, education and access to essential services.' },
  derogation: { term: 'Article 6(3) derogation', def: 'An Annex III system is not high-risk if it does not materially influence decisions, for example when it only performs a narrow procedural or preparatory task. Never available when the system profiles people. The provider must document this assessment.' },
  profiling: { term: 'Profiling', def: 'Automated evaluation of personal aspects of an individual, such as performance, economic situation, health, behaviour or reliability, to analyse or predict them.' },
  gpai: { term: 'General-purpose AI model', def: 'A model trained on broad data that can perform a wide range of tasks and be integrated into many systems. Its providers have separate duties under Chapter V.' },
  fria: { term: 'Fundamental rights impact assessment', def: 'An assessment some deployers must complete before first using a high-risk system: public bodies, private entities providing public services, and deployers of credit scoring or life and health insurance pricing systems.' },
  conformity: { term: 'Conformity assessment', def: 'The procedure showing a high-risk system meets the requirements before it is placed on the market. Ends with an EU declaration of conformity and CE marking.' },
  omnibus: { term: 'Digital Omnibus on AI', def: 'Regulation (EU) 2026/1744, in force since 27 July 2026. It postponed high-risk obligations (Annex III to 2 Dec 2027, Annex I to 2 Aug 2028), softened the AI literacy duty and added two prohibitions from 2 Dec 2026.' },
  readiness: { term: 'Readiness score', def: 'How far your controls have progressed against the obligations that apply. Weighted by criticality. It is separate from the risk category, which says which rules apply.' },
  determination: { term: 'Determination', def: 'Whether the classification is final on the facts given (determined), could change if open questions are answered (provisional), or cannot be made yet (insufficient).' },
} as const;
