/** 自然科全部公式：改寫成能折行的寫法後，KaTeX 排得出來，而且排出來的字和原本完全一樣。 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import { expect, it } from 'vitest';
import { breakableMathrm, isLongTex, keepScientific, splitTail } from '../../src/features/science/tex';

const EXAMS = path.resolve(import.meta.dirname, '../../../../data/exams');
const tex = new Set<string>();
const collect = (v: unknown): void => {
  if (typeof v === 'string') for (const m of v.matchAll(/\$([^$]+)\$/g)) tex.add(m[1] as string);
  else if (typeof v === 'object' && v !== null) Object.values(v).forEach(collect);
};
for (const dir of ['parsed-science', 'science-solutions']) for (const f of readdirSync(path.join(EXAMS, dir))) collect(JSON.parse(readFileSync(path.join(EXAMS, dir, f), 'utf8')));
const glyphs = (t: string) => katex.renderToString(t, { output: 'html', strict: 'ignore', throwOnError: true }).replace(/<[^>]*>/g, '').replace(/[\s\u200b\u00a0]/g, '');

it('改寫前後的字相同', { timeout: 60_000 }, () => {
  const long = [...tex].filter(isLongTex);
  expect(long.length).toBeGreaterThan(500);
  for (const t of long) {
    const out = keepScientific(breakableMathrm(t));
    expect(glyphs(out), t).toBe(glyphs(t));
    const split = splitTail(out);
    if (split) expect(glyphs(split[0]) + glyphs(split[1]), t).toBe(glyphs(t));
  }
});
