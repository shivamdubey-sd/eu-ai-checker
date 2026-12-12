import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
// @ts-expect-error plain JS module
import { parseConsolidated, toSql } from '../scripts/eurlex-parser.mjs';

const html = fs.readFileSync('tests/fixtures/eurlex-sample.html', 'utf8');
const chunks = parseConsolidated(html, { sourceUrl: 'https://example/eurlex', version: 'test' });
const by = (id: string) => chunks.find((c: { chunk_id: string }) => c.chunk_id === id);

describe('EUR-Lex parser (real markup fixture)', () => {
  it('splits numbered article paragraphs', () => {
    expect(by('art_4#1').text).toMatch(/^Providers and deployers of AI systems shall take measures/);
    expect(by('art_4#1').title).toBe('AI literacy');
    expect(by('art_4#2')).toBeTruthy();
  });
  it('flags text amended by Regulation 2026/1744 and strips markers', () => {
    const c = by('art_113#0');
    expect(c.amended).toBe(1);
    expect(c.text).not.toMatch(/▼/);
    expect(c.text).toMatch(/\(a\) Chapters I and II shall apply from 2 February 2025/);
  });
  it('chunks annexes by top-level point', () => {
    expect(by('anx_III#1').text).toMatch(/remote biometric identification/);
    expect(by('anx_III#2').text).toMatch(/^Critical infrastructure/);
  });
  it('emits loadable SQL with escaping', () => {
    const sql = toSql(chunks, { consolidated_version: 'test' });
    expect(sql).toContain("INSERT INTO provisions_fts");
    expect(sql.split('\n').filter((l: string) => l.startsWith('INSERT INTO provisions(')).length).toBe(chunks.length);
  });
});
