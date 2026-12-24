/** 自然頁面的純函式：替代文字、分數放大、篩選、單元題組、自評的讀寫。 */
import { scoreSciencePaper } from '@gsat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { altText, texToPlain } from './altText';
import { clearScienceAttempt, loadSelfScores, saveSelfScores } from './attempt';
import { fullSizeFractions } from './components/ScienceText';
import { NO_FILTER, filterParams, filterSections, groupUnits, parseFilter } from './filter';
import { itemOrigin, setItems, unitSet } from './sets';
import { MINI_114, MINI_115 } from './testFixtures';

describe('替代文字', () => {
  it.each([
    ['\\mathrm{CO_2}', 'CO2'],
    ['\\mathrm{kg/m^2}', 'kg/m^2'],
    ['10^{-3}', '10^-3'],
    ['\\frac{P_\\mathrm{e}}{E_\\mathrm{N}}', 'Pe/EN'],
    ['3\\times10^8\\ \\mathrm{m/s}', '3×10^8 m/s'],
    ['\\mathrm{Ca^{2+}}', 'Ca2+'],
    ['v\\rightarrow 0', 'v→0'],
  ])('%s → %s', (tex, plain) => expect(texToPlain(tex)).toBe(plain));
  it('只換 $…$ 裡面，標籤去掉', () => expect(altText('縱軸是$I_1$，標示<i>Dmrt1</i>')).toBe('縱軸是I1，標示Dmrt1'));
});

it('獨立成行的分數放大，上下標裡的不動', () => {
  expect(fullSizeFractions('R=\\frac{1}{2}')).toBe('R=\\dfrac{1}{2}');
  expect(fullSizeFractions('x^{\\frac12}+\\fracture')).toBe('x^{\\frac12}+\\fracture');
});

describe('篩選', () => {
  const labels = (f: Partial<typeof NO_FILTER>, answers = {}) => setItems({ sections: filterSections(MINI_115.sections, { ...NO_FILTER, ...f }, answers) }).map((i) => i.label);
  it('領域、單元、難度可以疊加；空的大題拿掉', () => {
    expect(labels({})).toEqual(['1', '2', '3', '4', '5']);
    expect(labels({ field: 'biology' })).toEqual(['4', '5']);
    expect(labels({ unit: 'phy_energy' })).toEqual(['2']);
    expect(labels({ unit: 'phy_newton', level: '穩定基礎' })).toEqual(['1']);
    expect(filterSections(MINI_115.sections, { ...NO_FILTER, field: 'physics' }).map((s) => s.id)).toEqual(['s1']);
  });
  it('沒拿滿分：答錯、部分得分、未作答；非選擇題不算', () => {
    expect(labels({ miss: true }, { '1': 'B', '2': ['A'], '3': 'A' })).toEqual(['2', '3', '4']);
  });
  it('網址來回一致，亂寫的值不理', () => {
    const f = { field: 'chemistry', unit: 'chem_redox', level: '超越頂標', miss: true } as const;
    const params = filterParams(new URLSearchParams('keep=1'), f);
    expect(params.get('keep')).toBe('1');
    expect(parseFilter(params)).toEqual(f);
    expect(filterParams(params, NO_FILTER).toString()).toBe('keep=1');
    expect(parseFilter(new URLSearchParams('field=x&unit=constructor&level=9&miss=2'))).toEqual(NO_FILTER);
  });
  it('單元依領域分組、照清單順序，跨領域的放最後', () => {
    expect(groupUnits({ sci_inquiry: 1, chem_redox: 2, phy_energy: 1, phy_newton: 3 }).map((g) => [g.field, g.units.map((u) => u.unit)])).toEqual([
      ['physics', ['phy_newton', 'phy_energy']],
      ['chemistry', ['chem_redox']],
      ['common', ['sci_inquiry']],
    ]);
  });
});

describe('單元題組', () => {
  const set = unitSet('science', 'phy_newton', [MINI_115, MINI_114]);
  it('每年一段；題號從 1 重編，鍵帶年度；記得題組原本幾題', () => {
    expect(set.sections.map((s) => [s.title, s.points_total])).toEqual([['115 學年度', 4], ['114 學年度', 4]]);
    expect(setItems(set).map((i) => [i.no, i.label])).toEqual([[1, '115-1'], [2, '115-2'], [3, '114-1'], [4, '114-2']]);
    expect(itemOrigin({ label: '114-2' })).toBe('114 學年度第 2 題');
    expect(itemOrigin({ label: '2' })).toBeNull();
    expect(set.groupTotals.get('115-s1g2')).toBe(2);
  });
  it('計分用帶年度的鍵', () => {
    expect(scoreSciencePaper(set, { '115-1': 'B', '114-2': ['A', 'B', 'C'] })).toMatchObject({ earned: 3.2, autoMax: 8, correctCount: 1, answeredCount: 2 });
  });
});

describe('自評', () => {
  beforeEach(() => localStorage.clear());
  it('存得回來；壞掉的資料不理；清除作答時一起清掉', () => {
    saveSelfScores('x', { '5': { score: 3, picks: [0, 2] } });
    expect(loadSelfScores('x')).toEqual({ '5': { score: 3, picks: [0, 2] } });
    localStorage.setItem('gsat-science-self:v1:y', JSON.stringify({ '5': { score: -1, picks: [] }, '6': 3, '7': { score: 0, picks: [] } }));
    expect(loadSelfScores('y')).toEqual({ '7': { score: 0, picks: [] } });
    clearScienceAttempt('x');
    expect(loadSelfScores('x')).toEqual({});
  });
});
