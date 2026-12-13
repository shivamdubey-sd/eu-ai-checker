// Curated regulatory change log. Each entry was checked against its source on 13 Dec 2026.
// `affects` decides which assessed systems are impacted (used for impact analysis).
import type { ClassificationResult } from '../engine/types';

export interface RegChange {
  id: string;
  date: string;
  title: string;
  status: 'binding' | 'non_binding_guidance' | 'draft' | 'consultation';
  summary: string;
  source: { label: string; url: string };
  affects: (r: ClassificationResult) => boolean;
  impact: string;
}

export const CHANGES: RegChange[] = [
  {
    id: 'omnibus-2026-1744',
    date: '2026-07-27',
    title: 'Digital Omnibus on AI in force (Regulation (EU) 2026/1744)',
    status: 'binding',
    summary: 'High-risk obligations postponed to 2 Dec 2027 (Annex III) and 2 Aug 2028 (Annex I). AI literacy became an obligation to take supporting measures. Two new prohibitions added.',
    source: { label: 'EUR-Lex, Regulation (EU) 2026/1744', url: 'https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng' },
    affects: (r) => r.category === 'high_risk',
    impact: 'Deadlines for your high-risk systems moved. Proviso dates already reflect the amended Article 113.',
  },
  {
    id: 'new-prohibitions',
    date: '2026-12-02',
    title: 'New prohibitions apply: non-consensual intimate imagery and child sexual abuse material',
    status: 'binding',
    summary: 'Article 5(1)(ba) and (bb) apply from 2 Dec 2026 to AI systems that generate such material, including where it is a reasonably foreseeable outcome without adequate safeguards.',
    source: { label: 'AI Act Article 113 (consolidated)', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727#art_113' },
    affects: (r) => r.obligations.some((o) => o.id === 't_synthetic_marking'),
    impact: 'Generative systems should confirm safeguards against these outputs are in place.',
  },
  {
    id: 'marking-legacy',
    date: '2026-12-02',
    title: 'Deadline for marking synthetic content from systems already on the market',
    status: 'binding',
    summary: 'Generative AI systems placed on the market before 2 Aug 2026 had until 2 Dec 2026 to comply with machine-readable marking under Article 50(2).',
    source: { label: 'AI Act Article 111(4) (consolidated)', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727#art_111' },
    affects: (r) => r.obligations.some((o) => o.id === 't_synthetic_marking'),
    impact: 'Marking of generated content now applies to all in-scope generative systems.',
  },
  {
    id: 'art50-applies',
    date: '2026-08-02',
    title: 'Article 50 transparency obligations apply',
    status: 'binding',
    summary: 'Disclosure of AI interaction, marking of synthetic content and labelling of deepfakes apply from 2 Aug 2026.',
    source: { label: 'AI Act Article 113', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727#art_113' },
    affects: (r) => r.obligations.some((o) => o.id.startsWith('t_')),
    impact: 'Transparency duties for these systems are already applicable.',
  },
  {
    id: 'gpai-obligations',
    date: '2025-08-02',
    title: 'General-purpose AI model obligations apply',
    status: 'binding',
    summary: 'Providers of general-purpose AI models must meet Article 53 duties; models placed on the market earlier have until 2 Aug 2027.',
    source: { label: 'AI Act Articles 53 and 111(3)', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727#art_53' },
    affects: (r) => r.gpai.applies,
    impact: 'Model documentation, copyright policy and training-content summary are required.',
  },
];
