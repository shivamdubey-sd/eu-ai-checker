// Pure retrieval utilities shared by the Cloudflare Worker, the Vercel API and tests.

export interface Chunk {
  chunk_id: string;
  provision_id: string;
  kind: 'article' | 'annex' | 'recital';
  number: string;
  title: string;
  paragraph: string | null;
  text: string;
  source_url: string;
  version: string;
  binding: 'operative' | 'recital';
  amended: number;
}

/** "art_6.3" -> "art_6#3", "anx_III.4.a" -> "anx_III#4", "art_50" -> "art_50" */
export function provisionToChunkPrefix(id: string): string {
  const [head, para] = id.split('.');
  return para ? `${head}#${para}` : head;
}

export function label(c: Pick<Chunk, 'kind' | 'number' | 'paragraph'>): string {
  if (c.kind === 'recital') return `Recital ${c.number}`;
  if (c.kind === 'annex') {
    const point = c.paragraph?.split('-')[0];
    const sec = point?.match(/^([A-Z])(\d+)$/);
    return `Annex ${c.number}${sec ? `, Section ${sec[1]}, point ${sec[2]}` : point ? `, point ${point}` : ''}`;
  }
  return `Article ${c.number}${c.paragraph ? `(${c.paragraph.split('-')[0]})` : ''}`;
}

// Vocabulary bridges between everyday wording and the Act's drafting.
const SYNONYMS: [RegExp, string][] = [
  [/\bdeepfakes?\b/i, 'deep fake'],
  [/\b(start|begin|deadline|dates?|when)\b/i, 'application apply'],
  [/\b(fines?|sanctions?)\b/i, 'penalties'],
  [/\b(chatbots?|assistant)\b/i, 'interact directly natural persons'],
  [/\b(watermark\w*|label\w*)\b/i, 'marked machine-readable artificially generated'],
  [/\b(ban|banned|forbidden)\b/i, 'prohibited'],
];
export function expandQuery(q: string) {
  return SYNONYMS.reduce((acc, [re, add]) => (re.test(q) ? `${acc} ${add}` : acc), q);
}


const STOP = new Set('the and for are what which with that this does how when who our can will from have has should must under about into any its their there they you your would could need apply applies shall such may also other than been being where were each only more these those then them same both'.split(' '));
const stem = (t: string) => t.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '');
const tokenize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map(stem);

export class Bm25 {
  private docs: { c: Chunk; tf: Map<string, number>; len: number }[];
  private df = new Map<string, number>();
  private avg: number;
  constructor(public chunks: Chunk[]) {
    this.docs = chunks.map((c) => {
      const toks = tokenize(`${c.title} ${c.title} ${c.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { c, tf, len: toks.length };
    });
    this.avg = this.docs.reduce((a, d) => a + d.len, 0) / Math.max(1, this.docs.length);
  }
  /** `expand` (legal synonyms) and `diversify` (max 2 passages per provision) are on by default;
   *  turning both off reproduces the original baseline used in the evaluation. */
  search(q: string, k: number, opts: { expand?: boolean; diversify?: boolean } = {}): Chunk[] {
    const { expand = true, diversify = true } = opts;
    const terms = [...new Set(tokenize(expand ? expandQuery(q) : q))];
    const N = this.docs.length;
    const scored = this.docs.map((d) => {
      let s = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - (this.df.get(t) ?? 0) + 0.5) / ((this.df.get(t) ?? 0) + 0.5));
        s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / this.avg)));
      }
      // Recitals interpret, articles bind: prefer operative text on ties.
      return { c: d.c, s: d.c.binding === 'recital' ? s * 0.85 : s };
    });
    // Diversify: at most two passages per provision so one long article cannot fill the list.
    const per = new Map<string, number>();
    const out: Chunk[] = [];
    for (const x of scored.filter((y) => y.s > 0).sort((a, b) => b.s - a.s)) {
      const n = per.get(x.c.provision_id) ?? 0;
      if (diversify && n >= 2) continue;
      per.set(x.c.provision_id, n + 1);
      out.push(x.c);
      if (out.length >= k) break;
    }
    return out;
  }
}

