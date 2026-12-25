/** 依主題挑歷屆題（/math/units）的清單與篩選。條件都在網址：?unit=trigonometry&subject=a&year=115&level=basic&scope=in。 */
import { MATH_UNIT_THEMES, MATH_UNITS, isMathLevel, mathUnitItemKey, mathUnitsFor, type MathLevel, type MathSubject, type MathUnit, type MathUnitItem } from '@gsat/shared';
import { SUBJECT_TABS, subjectOfPaperId, yearOfPaperId, type SubjectTab } from './subjects';

/** 一頁先列幾題；同一卷的題目不拆成兩頁，所以會多出一兩題。 */
export const PAGE_SIZE = 15;

export interface UnitFilter {
  subject: SubjectTab | null;
  year: number | null;
  level: MathLevel | null;
  /** 只列現行考試範圍內的題目：主題超出（out）的不列；只有部分選項超出（partial）的照列，題號旁邊有註明。 */
  inScope: boolean;
}

/** 網址用英文代碼，分享出去的連結才不會是一串百分號。 */
export const LEVEL_CODES: Record<MathLevel, string> = { 穩定基礎: 'basic', 進階練習: 'advanced', 超越頂標: 'top' };

export function parseUnitFilter(params: URLSearchParams): UnitFilter {
  const year = params.get('year');
  return {
    subject: SUBJECT_TABS.find((t) => t.value === params.get('subject'))?.value ?? null,
    year: year !== null && /^\d{3}$/.test(year) ? Number(year) : null,
    level: Object.keys(LEVEL_CODES).filter(isMathLevel).find((l) => LEVEL_CODES[l] === params.get('level')) ?? null,
    inScope: params.get('scope') === 'in',
  };
}

export function parseUnit(value: string | null): MathUnit | null {
  return MATH_UNITS.find((u) => u === value) ?? null;
}

export function matchesUnitFilter(item: MathUnitItem, filter: UnitFilter): boolean {
  return (
    (filter.subject === null || subjectOfPaperId(item.paper) === filter.subject) &&
    (filter.year === null || yearOfPaperId(item.paper) === filter.year) &&
    (filter.level === null || item.level === filter.level) &&
    (!filter.inScope || item.scope !== 'out')
  );
}

export function itemKeyOf(item: MathUnitItem): string {
  return mathUnitItemKey(item.paper, item.label);
}

/** 一個主題的題目，年度新的在前面；同一年照考科順序（索引本來就依考科排）。 */
export function itemsOfUnit(items: readonly MathUnitItem[], unit: MathUnit): MathUnitItem[] {
  return items.filter((i) => i.units.includes(unit)).sort((a, b) => yearOfPaperId(b.paper) - yearOfPaperId(a.paper));
}

export interface PaperSlice {
  paper: string;
  items: MathUnitItem[];
}

/** 切成頁：連續的同一卷合成一段，每頁滿 PAGE_SIZE 題就換頁。 */
export function pagesOf(items: readonly MathUnitItem[], size = PAGE_SIZE): PaperSlice[][] {
  const slices: PaperSlice[] = [];
  for (const item of items) {
    const last = slices.at(-1);
    if (last?.paper === item.paper) last.items.push(item);
    else slices.push({ paper: item.paper, items: [item] });
  }
  const pages: PaperSlice[][] = [];
  let count = size;
  for (const slice of slices) {
    if (count >= size) {
      pages.push([]);
      count = 0;
    }
    pages.at(-1)?.push(slice);
    count += slice.items.length;
  }
  return pages;
}

/** 平均全國答對率（整數百分比）；都沒有公布時是 null。 */
export function averageRate(items: readonly MathUnitItem[]): number | null {
  const rates = items.flatMap((i) => (i.rate === null ? [] : [i.rate]));
  return rates.length === 0 ? null : Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 100);
}

const EXAM_SUBJECTS: Record<SubjectTab, MathSubject> = { a: 'math_a', b: 'math_b', old: 'math', 'ast-a': 'ast_math_a', 'ast-b': 'ast_math_b' };

export interface UnitRow {
  unit: MathUnit;
  items: MathUnitItem[];
}

/** 清單：依大類分組。考科範圍裡、還沒考過的主題也列；不在範圍、也沒有題目的不列。 */
export function unitThemes(items: readonly MathUnitItem[], subject: SubjectTab | null): { label: string; rows: UnitRow[] }[] {
  const mine = items.filter((i) => subject === null || subjectOfPaperId(i.paper) === subject);
  const inScope: readonly MathUnit[] = subject === null ? MATH_UNITS : mathUnitsFor(EXAM_SUBJECTS[subject]);
  return MATH_UNIT_THEMES.map((t) => ({
    label: t.label,
    rows: t.units.map((unit) => ({ unit, items: itemsOfUnit(mine, unit) })).filter((r) => r.items.length > 0 || inScope.includes(r.unit)),
  })).filter((t) => t.rows.length > 0);
}
