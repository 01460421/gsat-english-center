/** 依主題挑歷屆題的清單、篩選與分頁。 */
import type { MathUnitItem } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { SUBJECT_TABS, subjectOfPaperId, yearOfPaperId } from './subjects';
import { averageRate, itemKeyOf, itemsOfUnit, matchesUnitFilter, pagesOf, parseUnit, parseUnitFilter, unitThemes } from './units';

function item(paper: string, no: number, over: Partial<MathUnitItem> = {}): MathUnitItem {
  return { paper, no, label: String(no), type: 'single', units: ['trigonometry'], rate: 0.5, level: '進階練習', scope: null, ...over };
}

describe('卷子 id', () => {
  it('對到考科與年度', () => {
    const ids = ['gsat-matha-115', 'gsat-mathb-111', 'gsat-math-100', 'ast-matha-112', 'ast-mathb-114'];
    expect(ids.map(subjectOfPaperId)).toEqual(SUBJECT_TABS.map((t) => t.value));
    expect(ids.map(yearOfPaperId)).toEqual([115, 111, 100, 112, 114]);
  });
});

describe('網址的條件', () => {
  it('讀得懂的照用，其他當作沒選', () => {
    expect(parseUnitFilter(new URLSearchParams('subject=ast-a&year=113&level=top'))).toEqual({ subject: 'ast-a', year: 113, level: '超越頂標', inScope: false });
    expect(parseUnitFilter(new URLSearchParams('subject=x&year=9&level=constructor'))).toEqual({ subject: null, year: null, level: null, inScope: false });
    expect(parseUnitFilter(new URLSearchParams('scope=in')).inScope).toBe(true);
    expect(parseUnit('circle')).toBe('circle');
    expect(parseUnit('constructor')).toBeNull();
  });
  it('三個條件都要符合', () => {
    const i = item('gsat-matha-115', 3);
    expect(matchesUnitFilter(i, { subject: 'a', year: 115, level: '進階練習', inScope: false })).toBe(true);
    expect(matchesUnitFilter(i, { subject: 'b', year: null, level: null, inScope: false })).toBe(false);
    expect(matchesUnitFilter(i, { subject: null, year: 114, level: null, inScope: false })).toBe(false);
    expect(matchesUnitFilter(i, { subject: null, year: null, level: '穩定基礎', inScope: false })).toBe(false);
  });
  it('只列現行範圍：主題超出的不列，部分超出的照列', () => {
    const inScope = { subject: null, year: null, level: null, inScope: true };
    expect(matchesUnitFilter(item('ast-matha-105', 1), inScope)).toBe(true);
    expect(matchesUnitFilter(item('ast-matha-105', 1, { scope: 'partial' }), inScope)).toBe(true);
    expect(matchesUnitFilter(item('ast-matha-105', 1, { scope: 'out' }), inScope)).toBe(false);
    expect(matchesUnitFilter(item('ast-matha-105', 1, { scope: 'out' }), { ...inScope, inScope: false })).toBe(true);
  });
});

describe('一個主題的題目', () => {
  it('年度新的在前面，同一年照考科順序', () => {
    const items = [item('gsat-matha-114', 1), item('gsat-mathb-115', 1), item('ast-matha-115', 1), item('gsat-math-110', 1, { units: ['circle'] })];
    expect(itemsOfUnit(items, 'trigonometry').map(itemKeyOf)).toEqual(['gsat-mathb-115:1', 'ast-matha-115:1', 'gsat-matha-114:1']);
  });
  it('分頁不拆開同一卷', () => {
    const items = [item('gsat-matha-115', 1), item('gsat-matha-115', 2), item('gsat-matha-115', 3), item('gsat-mathb-115', 1), item('gsat-matha-114', 1)];
    const pages = pagesOf(items, 2);
    expect(pages.map((p) => p.map((s) => `${s.paper}×${s.items.length}`))).toEqual([['gsat-matha-115×3'], ['gsat-mathb-115×1', 'gsat-matha-114×1']]);
    expect(pagesOf([])).toEqual([]);
  });
  it('平均答對率不算沒有公布的題目', () => {
    expect(averageRate([item('x-1', 1, { rate: 0.4 }), item('x-1', 2, { rate: 0.61 }), item('x-1', 3, { rate: null })])).toBe(51);
    expect(averageRate([item('x-1', 1, { rate: null })])).toBeNull();
  });
});

describe('主題清單', () => {
  it('考科範圍裡沒考過的也列；不在範圍又沒有題目的不列', () => {
    const items = [item('ast-mathb-115', 1, { units: ['linear_programming'] })];
    const units = (subject: Parameters<typeof unitThemes>[1]) => unitThemes(items, subject).flatMap((t) => t.rows.map((r) => r.unit));
    expect(units('ast-b')).toEqual(expect.arrayContaining(['linear_programming', 'binomial', 'trigonometry']));
    expect(units('ast-b')).not.toContain('conics');
    expect(units('a')).not.toContain('linear_programming');
    expect(units(null)).toHaveLength(33);
  });
});
