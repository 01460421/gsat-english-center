/** 本站例句併進前端資料（vocab-site-examples.mjs）：標記、編號、排序、級別判斷。 */
import { describe, expect, it } from 'vitest';
import { isWithinLevel, vocabForms, withSiteExamples } from './vocab-site-examples.mjs';

const forms = vocabForms([
  { word: 'the', level: 1 },
  { word: 'airline', level: 3, forms: { plural: 'airlines' } },
  { word: 'lose', level: 2, forms: { past: 'lost' } },
  { word: 'my', level: 1 },
  { word: 'suitcase', level: 5 },
]);

describe('withSiteExamples', () => {
  const tatoeba = { tatoeba_id: 5, en: 'x', zh: 'y', author: 'CK' };
  const entry = { id: 'airline|n.|3', word: 'airline', level: 3, forms: { plural: 'airlines' }, variants: [], examples: [tatoeba] };
  const out = withSiteExamples(entry, [{ id: 7, en: 'The airline lost my bag.', zh: '航空公司弄丟了我的包包。' }], forms);

  it('排在 Tatoeba 例句前面，帶 site 標記，沒有作者、授權與連結', () => {
    expect(out.examples).toHaveLength(2);
    expect(out.examples[0]).toMatchObject({ tatoeba_id: -7, zh_id: -7, site: true, author: null, license: null, url: null, zh_author: null, zh_license: null });
    expect(out.examples[1]).toBe(tatoeba);
  });

  it('重跑不會重複', () => {
    const again = withSiteExamples(out, [{ id: 7, en: 'The airline lost my bag.', zh: '航空公司弄丟了我的包包。' }], forms);
    expect(again).toEqual(out);
  });
});

describe('isWithinLevel', () => {
  it('其他字不超過級別＋1 才算；大寫的人名不算；查不到的小寫字當成超過', () => {
    expect(isWithinLevel('The airline lost my suitcase.', ['airline'], 4, forms)).toBe(true);
    expect(isWithinLevel('The airline lost my suitcase.', ['airline'], 3, forms)).toBe(false);
    expect(isWithinLevel("Mary's airline lost my xyzzy.", ['airline'], 6, forms)).toBe(false);
    expect(isWithinLevel("The airline lost Mary's.", ['airline'], 3, forms)).toBe(true);
  });
});
