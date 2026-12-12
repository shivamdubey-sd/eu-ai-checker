// Authoritative sources and versioning for the knowledge base.
// Every provision reference in the product resolves to one of these documents.

export const KB_VERSION = 'AI Act consolidated 2026-07-27 (Reg. 2024/1689 as amended by Reg. 2026/1744)';

export interface SourceDocument {
  id: string;
  title: string;
  shortTitle: string;
  status: 'binding' | 'non_binding_guidance' | 'draft' | 'documentation_only';
  statusNote: string;
  url: string;
  version: string;
  publisher: string;
}

export const SOURCES: Record<string, SourceDocument> = {
  ai_act_consolidated: {
    id: 'ai_act_consolidated',
    title: 'Regulation (EU) 2024/1689 (Artificial Intelligence Act), consolidated text incl. amendments by Regulation (EU) 2026/1744',
    shortTitle: 'AI Act (consolidated, 27 Jul 2026)',
    status: 'documentation_only',
    statusNote:
      'Consolidated text published by EUR-Lex as a documentation tool. The authentic, legally binding versions are those published in the Official Journal.',
    url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02024R1689-20260727',
    version: '02024R1689-20260727',
    publisher: 'Publications Office of the EU (EUR-Lex)',
  },
  ai_act_oj: {
    id: 'ai_act_oj',
    title: 'Regulation (EU) 2024/1689 of 13 June 2024 (Official Journal)',
    shortTitle: 'AI Act (OJ L, 12 Jul 2024)',
    status: 'binding',
    statusNote: 'Authentic Official Journal text as originally adopted. Recitals are taken from this version.',
    url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng',
    version: 'OJ L 2024/1689',
    publisher: 'Official Journal of the European Union',
  },
  omnibus_2026_1744: {
    id: 'omnibus_2026_1744',
    title: 'Regulation (EU) 2026/1744 (Digital Omnibus on AI) amending Regulation (EU) 2024/1689',
    shortTitle: 'Digital Omnibus on AI (Reg. 2026/1744)',
    status: 'binding',
    statusNote: 'Published in the Official Journal on 24 July 2026; in force since 27 July 2026.',
    url: 'https://eur-lex.europa.eu/eli/reg/2026/1744/oj/eng',
    version: 'OJ L 2026/1744',
    publisher: 'Official Journal of the European Union',
  },
};

const CONSOLIDATED = SOURCES.ai_act_consolidated.url;

/** Turn an internal provision id ("art_6.3", "anx_III.4.a") into a EUR-Lex deep link. */
export function provisionUrl(id: string): string {
  const anchor = id.split('.')[0];
  return `${CONSOLIDATED}#${anchor}`;
}

/** Human label for an internal provision id. */
export function provisionLabel(id: string): string {
  const [head, ...rest] = id.split('.');
  if (head.startsWith('art_')) {
    const n = head.slice(4);
    if (!rest.length) return `Article ${n}`;
    const [para, ...pts] = rest;
    let s = `Article ${n}(${para})`;
    if (pts.length) s += `, point ${pts.map((p) => `(${p})`).join('')}`;
    return s;
  }
  if (head.startsWith('anx_')) {
    const n = head.slice(4);
    if (!rest.length) return `Annex ${n}`;
    const [pt, sub] = rest;
    return `Annex ${n}, point ${pt}${sub ? `(${sub})` : ''}`;
  }
  return id;
}

export function ref(id: string) {
  return { id, label: provisionLabel(id) };
}
