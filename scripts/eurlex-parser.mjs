// Parses EUR-Lex HTML of the AI Act into citation-ready chunks.
// Consolidated text: articles (div.eli-subdivision#art_N) and annexes (div#anx_X).
// OJ text: recitals (#rct_N). Amendment markers (p.modref ▼M1 / ▼B) set the `amended` flag.

import { parse } from 'node-html-parser';

const MAX = 1500;
const clean = (s) =>
  s
    .replace(/ /g, ' ')
    .replace(/[▼►◄]\s?[A-Z]\d*/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

function blockText(el) {
  // Render list items "(a) text" on one line.
  return clean(el.structuredText ?? el.text).replace(/(^|\n)(\(\w{1,4}\)|\d+\.)\s*\n/g, '$1$2 ');
}

function splitBySize(text) {
  if (text.length <= MAX) return [text];
  const lines = text.split(/\n|(?<=[.;:])\s+(?=[A-Z(‘])/);
  const parts = [];
  let cur = '';
  for (const l of lines) {
    if ((cur + ' ' + l).length > MAX && cur) {
      parts.push(cur.trim());
      cur = l;
    } else cur = cur ? `${cur}\n${l}` : l;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function pushChunks(out, base, text, amended) {
  const parts = splitBySize(text);
  parts.forEach((t, i) => {
    out.push({ ...base, chunk_id: parts.length > 1 ? `${base.chunk_id}-${i + 1}` : base.chunk_id, paragraph: base.paragraph ? (parts.length > 1 ? `${base.paragraph}-${i + 1}` : base.paragraph) : parts.length > 1 ? String(i + 1) : null, text: t, amended: amended ? 1 : 0 });
  });
}

export function parseConsolidated(html, { sourceUrl, version }) {
  const root = parse(html);
  const out = [];
  let ord = 0;

  for (const art of root.querySelectorAll('div.eli-subdivision')) {
    const id = art.id;
    if (!/^art_\d+[a-z]*$/.test(id)) continue;
    const number = id.slice(4);
    const title = clean(art.querySelector('p.stitle-article-norm')?.text ?? '');
    let amended = false;
    let current = null; // { paragraph, texts: [], amended }
    const flush = () => {
      if (current && current.texts.join('').trim()) {
        pushChunks(out, { chunk_id: current.paragraph ? `${id}#${current.paragraph}` : `${id}#0`, provision_id: id, kind: 'article', number, title, paragraph: current.paragraph, source_url: sourceUrl, version, binding: 'operative', ord: ord++ }, current.texts.join('\n'), current.amended);
      }
    };
    for (const child of art.childNodes) {
      if (child.nodeType !== 1) continue;
      const cls = child.classList?.value?.join(' ') ?? child.getAttribute?.('class') ?? '';
      if (cls.includes('title-article-norm') || cls.includes('eli-title')) continue;
      if (cls.includes('modref')) {
        const t = child.text;
        if (/▼M\d+/.test(t)) amended = true;
        else if (/▼B/.test(t)) amended = false;
        continue;
      }
      const no = child.querySelector(':scope > span.no-parag');
      if (no) {
        flush();
        const para = clean(no.text).replace(/\.$/, '');
        current = { paragraph: para, texts: [], amended };
        const body = child.querySelector(':scope > div.inline-element') ?? child;
        current.texts.push(blockText(body).replace(/^\d+[a-z]?\.\s*/, ''));
      } else {
        if (!current) current = { paragraph: null, texts: [], amended };
        current.texts.push(blockText(child));
        if (amended) current.amended = true;
      }
    }
    flush();
  }

  for (const anx of root.querySelectorAll('div')) {
    const id = anx.id;
    if (!/^anx_[IVXL]+$/.test(id)) continue;
    const number = id.slice(4);
    const title = clean(anx.querySelector('p.title-annex-2')?.text ?? `Annex ${number}`);
    let amended = false;
    let current = { paragraph: null, texts: [], amended: false };
    const flush = () => {
      if (current.texts.join('').trim()) pushChunks(out, { chunk_id: current.paragraph ? `${id}#${current.paragraph}` : `${id}#0`, provision_id: id, kind: 'annex', number, title, paragraph: current.paragraph, source_url: sourceUrl, version, binding: 'operative', ord: ord++ }, current.texts.join('\n'), current.amended);
    };
    for (const child of anx.childNodes) {
      if (child.nodeType !== 1) continue;
      const cls = child.getAttribute?.('class') ?? '';
      if (/title-annex|separator/.test(cls) || !child.text.trim()) continue;
      if (cls.includes('modref')) {
        amended = /▼M\d+/.test(child.text);
        continue;
      }
      const lead = child.querySelector(':scope > .grid-list-column-1 span')?.text?.replace(/ /g, ' ').trim() ?? '';
      const m = lead.match(/^(\d+)\.$/);
      if (cls.includes('grid-container') && m) {
        flush();
        current = { paragraph: m[1], texts: [blockText(child).replace(/^\d+\.\s*/, '')], amended };
      } else {
        current.texts.push(blockText(child));
        if (amended) current.amended = true;
      }
    }
    flush();
  }
  return labelAnnexSections(out);
}

/** Some annexes (Annex VIII) restart point numbering in Sections A, B and C. Without the section
 *  letter their chunk ids collide. Where numbering restarts, prefix points with the section letter:
 *  anx_VIII#1 -> anx_VIII#A1, labelled "Annex VIII, Section A, point 1". */
export function labelAnnexSections(chunks) {
  const byAnnex = new Map();
  for (const c of chunks) if (c.kind === 'annex') (byAnnex.get(c.provision_id) ?? byAnnex.set(c.provision_id, []).get(c.provision_id)).push(c);
  for (const list of byAnnex.values()) {
    list.sort((a, b) => a.ord - b.ord);
    const nums = list.map((c) => parseInt(c.paragraph ?? '', 10));
    let restarts = false;
    for (let i = 1, prev = nums[0]; i < nums.length; i++) {
      if (!Number.isNaN(nums[i]) && !Number.isNaN(prev) && nums[i] < prev) restarts = true;
      if (!Number.isNaN(nums[i])) prev = nums[i];
    }
    if (!restarts) continue;
    let section = 0;
    let prev = 0;
    for (const c of list) {
      const n = parseInt(c.paragraph ?? '', 10);
      if (Number.isNaN(n) || /^[A-Z]/.test(c.paragraph)) continue;
      if (n < prev) section++;
      prev = n;
      const letter = String.fromCharCode(65 + section);
      c.paragraph = `${letter}${c.paragraph}`;
      c.chunk_id = `${c.provision_id}#${c.paragraph}`;
    }
  }
  return chunks;
}

export function parseRecitals(html, { sourceUrl, version }) {
  const root = parse(html);
  const out = [];
  let ord = 100000;
  for (const el of root.querySelectorAll('[id]')) {
    if (!/^rct_\d+$/.test(el.id)) continue;
    const number = el.id.slice(4);
    const text = clean(el.text).replace(/^\(\d+\)\s*/, '');
    pushChunks(out, { chunk_id: el.id, provision_id: el.id, kind: 'recital', number, title: `Recital ${number}`, paragraph: null, source_url: sourceUrl, version, binding: 'recital', ord: ord++ }, text, false);
  }
  return out;
}

const esc = (s) => (s === null || s === undefined ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);

export function toSql(chunks, meta) {
  const lines = ['DELETE FROM provisions;', 'DELETE FROM provisions_fts;'];
  for (const c of chunks) {
    lines.push(
      `INSERT INTO provisions(chunk_id, provision_id, kind, number, title, paragraph, text, source_id, source_url, version, binding, amended, ord) VALUES (${[c.chunk_id, c.provision_id, c.kind, c.number, c.title, c.paragraph, c.text, c.kind === 'recital' ? 'ai_act_oj' : 'ai_act_consolidated', c.source_url, c.version, c.binding].map(esc).join(', ')}, ${c.amended}, ${c.ord});`,
    );
    lines.push(`INSERT INTO provisions_fts(chunk_id, title, text) VALUES (${esc(c.chunk_id)}, ${esc(c.title)}, ${esc(c.text)});`);
  }
  for (const [k, v] of Object.entries(meta)) lines.push(`INSERT OR REPLACE INTO kb_meta(key, value) VALUES (${esc(k)}, ${esc(v)});`);
  return lines.join('\n');
}
