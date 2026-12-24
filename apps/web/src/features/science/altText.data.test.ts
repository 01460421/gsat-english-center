/** 真實圖檔的替代文字：公式全部換得成純文字，沒有留下 LaTeX 指令。 */
import { expect, it } from 'vitest';
import { altText } from './altText';

const FILES = import.meta.glob<unknown>('../../../../../data/exams/parsed-science/*.json', { import: 'default', eager: true });

function alts(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => alts(x, out));
  else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) if (k === 'alt' && typeof x === 'string') out.push(x); else alts(x, out);
  return out;
}

it('沒有留下 $、反斜線、大括號、標籤或沒對照到的指令名稱', () => {
  const all = Object.values(FILES).flatMap((f) => alts(f));
  expect(all.length).toBeGreaterThan(100);
  const bad = all.filter((a) => /[$\\{}]|<\/?[ubi]>|mathrm|frac|text\b/.test(altText(a)));
  expect(bad.map(altText)).toEqual([]);
});
