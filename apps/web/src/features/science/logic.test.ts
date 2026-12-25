/** 自然頁面的純函式：替代文字、分數放大、篩選、主題題組、自評的讀寫。 */
import { scoreSciencePaper } from '@gsat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { altText, texToPlain } from './altText';
import { clearScienceAttempt, scienceSelfScores } from './attempt';
import { fullSizeFractions } from './components/ScienceText';
import { elementPosition, narrowPosition, parseElements } from './elements';
import { NO_FILTER, filterParams, filterSections, groupUnits, parseFilter } from './filter';
import { itemOrigin, setItems, unitSet } from './sets';
import { neededSiblings } from './siblings';
import { breakableMathrm, isStructure, keepScientific, splitTail } from './tex';
import { MINI_114, MINI_115, MINI_CHEM } from './testFixtures';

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

describe('長公式折行', () => {
  it.each([
    ['\\mathrm{Cu+4HNO_3\\rightarrow Cu(NO_3)_2+2NO_2}', '\\mathrm{Cu}+\\mathrm{4HNO_3}\\rightarrow\\mathrm{ Cu(NO_3)_2}+\\mathrm{2NO_2}'],
    ['\\mathrm{Ca^{2+}}', '\\mathrm{Ca^{2+}}'],
    ['x_\\mathrm{a+b}', 'x_\\mathrm{a+b}'],
    ['\\frac{\\mathrm{a+b}}{2}', '\\frac{\\mathrm{a+b}}{2}'],
    ['\\mathrm{a+b}^2', '\\mathrm{a+b}^2'],
  ])('%s → %s', (tex, out) => expect(breakableMathrm(tex)).toBe(out));
  it('最後一段切出來和標點綁在一起；括號、分數裡面不切', () => {
    expect(splitTail('v=\\frac{a=b}{c}=0.10\\ \\mathrm{m/s}')).toEqual(['v=\\frac{a=b}{c}', '{}=0.10\\ \\mathrm{m/s}']);
    expect(splitTail('\\Delta H_f(\\mathrm{MCO_3})-\\Delta H_f(\\mathrm{MO})-\\Delta H_f(\\mathrm{CO_2})')?.[1]).toBe('{}-\\Delta H_f(\\mathrm{CO_2})');
    expect(splitTail('-abcd')).toBeNull();
    expect(splitTail('\\frac{a=b}{c}')).toBeNull();
    expect(splitTail('\\begin{array}{c}a=b\\end{array}')).toBeNull();
  });
  it('科學記號包成一組，不從乘號折開', () => {
    const tex = keepScientific('k=\\frac{0.043}{5.001}\\approx8.6\\times10^{-3}\\ \\mathrm{min^{-1}}');
    expect(tex).toContain('\\approx{8.6\\times10^{-3}}');
    expect(splitTail(tex)?.[1]).toBe('{}\\approx{8.6\\times10^{-3}}\\ \\mathrm{min^{-1}}');
  });
  it('中間有 π 的科學記號也不折開', () => {
    expect(keepScientific('8.0\\pi\\times10^{-5}\\ \\mathrm{m^2/s}')).toBe('{8.0\\pi\\times10^{-5}}\\ \\mathrm{m^2/s}');
  });
  it('七欄以上的陣列是結構式', () => {
    expect(isStructure('\\begin{array}{ccccccc}a\\end{array}')).toBe(true);
    expect(isStructure('\\begin{array}{cc}a\\end{array}')).toBe(false);
  });
});

describe('週期表', () => {
  it('位置照週期與族', () => {
    expect([1, 2, 3, 5, 10, 11, 13, 18, 19, 36].map(elementPosition)).toEqual([[1, 1], [1, 18], [2, 1], [2, 13], [2, 18], [3, 1], [3, 13], [3, 18], [4, 1], [4, 18]]);
  });
  it('讀不齊、不是週期表、已下架：回傳 null，照樣顯示原圖', () => {
    const fig = MINI_CHEM.reference?.figures[0];
    if (!fig) throw new Error('缺測試資料');
    expect(parseElements(fig)).toHaveLength(36);
    expect(parseElements({ ...fig, alt: fig.alt.replace('7 N 14.0', '') })).toBeNull();
    expect(parseElements({ ...fig, removed: true })).toBeNull();
    expect(parseElements({ ...fig, kind: 'chart' })).toBeNull();
  });
});

describe('篩選', () => {
  const labels = (f: Partial<typeof NO_FILTER>, answers = {}) => setItems({ sections: filterSections(MINI_115.sections, { ...NO_FILTER, ...f }, answers) }).map((i) => i.label);
  it('領域、主題、難度可以疊加；空的大題拿掉', () => {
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
  it('主題依領域分組、照清單順序，跨領域的放最後', () => {
    expect(groupUnits({ sci_inquiry: 1, chem_redox: 2, phy_energy: 1, phy_newton: 3 }).map((g) => [g.field, g.units.map((u) => u.unit)])).toEqual([
      ['physics', ['phy_newton', 'phy_energy']],
      ['chemistry', ['chem_redox']],
      ['common', ['sci_inquiry']],
    ]);
  });
});

describe('主題題組', () => {
  const set = unitSet('science', 'phy_newton', [MINI_115, MINI_114]);
  it('每年一段；題號從 1 重編，鍵帶年度；記得題組原本幾題', () => {
    expect(set.sections.map((s) => [s.title, s.points_total])).toEqual([['115 學年度', 4], ['114 學年度', 4]]);
    expect(setItems(set).map((i) => [i.no, i.label])).toEqual([[1, '115-1'], [2, '115-2'], [3, '114-1'], [4, '114-2']]);
    expect(itemOrigin({ label: '114-2' })).toBe('114 學年度第 2 題');
    expect(itemOrigin({ label: '2' })).toBeNull();
    expect(set.groupItems.get('115-s1g2')?.map((i) => i.label)).toEqual(['115-2', '115-3']);
  });
  it('計分用帶年度的鍵', () => {
    expect(scoreSciencePaper(set, { '115-1': 'B', '114-2': ['A', 'B', 'C'] })).toMatchObject({ earned: 3.2, autoMax: 8, correctCount: 1, answeredCount: 2 });
  });
});

describe('自評', () => {
  beforeEach(() => localStorage.clear());
  it('存得回來；壞掉的資料不理；清除作答時一起清掉', () => {
    scienceSelfScores.save('x', { '5': { score: 3, picks: [0, 2] } });
    expect(scienceSelfScores.load('x')).toEqual({ '5': { score: 3, picks: [0, 2] } });
    localStorage.setItem('gsat-science-self:v1:y', JSON.stringify({ '5': { score: -1, picks: [] }, '6': 3, '7': { score: 0, picks: [] } }));
    expect(scienceSelfScores.load('y')).toEqual({ '7': { score: 0, picks: [] } });
    clearScienceAttempt('x');
    expect(scienceSelfScores.load('x')).toEqual({});
  });
});

describe('題組只列出一部分時，需要的別題', () => {
  const base = MINI_115.sections[0]?.groups[1];
  if (!base) throw new Error('缺測試資料');
  const [first] = base.items;
  if (!first) throw new Error('缺測試資料');
  const q = (no: number, stem: string, extra: Partial<typeof first> = {}) => ({ ...first, no, label: `113-${no}`, stem, options: { A: '甲', B: '乙' }, figures: [], ...extra });
  const group = { stem: '見圖1。', figures: base.figures, tables: [] };
  const need = (stem: string, before: ReturnType<typeof q>[], extra = {}) => {
    const item = q(9, stem, extra);
    return neededSiblings([item], [...before, item, q(10, '最後一題')], group).map((i) => i.no);
  };
  const figure = (label: string) => ({ figures: [{ ...(base.figures[0] as (typeof base.figures)[number]), label }] });

  it('點名的題號、上一題、別題的圖與算式；一路往前帶', () => {
    expect(need('承第7題，求張力。', [q(7, '甲'), q(8, '乙')])).toEqual([7]);
    expect(need('承$7$題，求張力。', [q(7, '甲'), q(8, '乙')])).toEqual([7]);
    expect(need('將上題結果中的 r 改為 −r。', [q(7, '甲'), q(8, '承第7題')])).toEqual([7, 8]);
    expect(need('如圖11所示。', [q(7, '甲'), q(8, '乙', figure('圖11'))])).toEqual([8]);
    expect(need('畫出式3的產物。', [q(7, '反應如式（3）'), q(8, '乙')])).toEqual([7]);
    expect(need('依選項作答。', [q(8, '乙', figure('圖11'))], { options: { A: '圖11 的甲', B: '乙' } })).toEqual([8]);
  });
  it('不該帶的：共用題文的圖、自己的小題、「以上題目」、相近的圖號', () => {
    expect(need('如圖1所示。（b）承（a），承（1）題意，以上題目皆須作答。', [q(7, '甲'), q(8, '乙', figure('圖11'))])).toEqual([]);
    expect(need('如圖11所示。', [q(8, '乙', figure('圖1'))], figure('圖11'))).toEqual([]);
  });
});

it('窄螢幕的週期表：同一族在同一欄，三十六個位置不重複', () => {
  const at = Array.from({ length: 36 }, (_, i) => narrowPosition(i + 1));
  expect(new Set(at.map(String)).size).toBe(36);
  expect([1, 3, 11, 19].map((n) => narrowPosition(n)[1])).toEqual([1, 1, 1, 1]);
  expect([2, 10, 18, 36].map((n) => narrowPosition(n)[1])).toEqual([8, 8, 8, 8]);
  expect([9, 17, 35].map((n) => narrowPosition(n)[1])).toEqual([7, 7, 7]);
  expect([21, 25, 26, 30].map(narrowPosition)).toEqual([[5, 1], [5, 5], [6, 1], [6, 5]]);
});
