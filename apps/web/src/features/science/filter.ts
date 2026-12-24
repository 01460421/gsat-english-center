/**
 * 篩選題目：領域、單元、難度，交卷後多一個「沒拿滿分」。條件放在網址（?field=physics&unit=phy_newton&level=2&miss=1），
 * 重新整理、分享連結都還在。難度是本站詳解標的三級，非選擇題與沒有全國統計的分科測驗也有。
 */
import {
  SCIENCE_DIFFICULTY_LEVELS,
  SCIENCE_FIELDS,
  SCIENCE_UNIT_LABELS,
  gradeScienceItem,
  scienceUnitField,
  type ScienceAnswer,
  type ScienceDifficultyLevel,
  type ScienceField,
  type ScienceItem,
  type ScienceSection,
} from '@gsat/shared';

export interface ScienceFilter {
  field: ScienceField | null;
  unit: string | null;
  level: ScienceDifficultyLevel | null;
  /** 只看沒拿滿分的選擇題（交卷後）。 */
  miss: boolean;
}

export const NO_FILTER: ScienceFilter = { field: null, unit: null, level: null, miss: false };

export function parseFilter(params: URLSearchParams): ScienceFilter {
  const unit = params.get('unit');
  const level = /^[123]$/.test(params.get('level') ?? '') ? (SCIENCE_DIFFICULTY_LEVELS[Number(params.get('level')) - 1] ?? null) : null;
  return {
    field: SCIENCE_FIELDS.find((f) => f === params.get('field')) ?? null,
    unit: unit !== null && Object.hasOwn(SCIENCE_UNIT_LABELS, unit) ? unit : null,
    level,
    miss: params.get('miss') === '1',
  };
}

/** 把條件寫回網址參數（其他參數不動）。 */
export function filterParams(base: URLSearchParams, f: ScienceFilter): URLSearchParams {
  const p = new URLSearchParams(base);
  const values = { field: f.field, unit: f.unit, level: f.level === null ? null : String(SCIENCE_DIFFICULTY_LEVELS.indexOf(f.level) + 1), miss: f.miss ? '1' : null };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) p.delete(key);
    else p.set(key, value);
  }
  return p;
}

/** 選擇題沒拿滿分（答錯、部分得分、未作答）。非選擇題不算。 */
export function isMissed(item: ScienceItem, answers: Readonly<Record<string, ScienceAnswer>>): boolean {
  const outcome = gradeScienceItem(item, answers[item.label]);
  return outcome.kind === 'auto' && outcome.status !== 'correct';
}

function matches(item: ScienceItem, f: ScienceFilter, answers: Readonly<Record<string, ScienceAnswer>>): boolean {
  return (
    (f.field === null || item.field === f.field) &&
    (f.unit === null || item.tags.units.includes(f.unit)) &&
    (f.level === null || item.level === f.level) &&
    (!f.miss || isMissed(item, answers))
  );
}

/** 只留符合條件的小題；沒有小題的題組、大題整個拿掉。題組的共用題文一律保留。 */
export function filterSections(sections: readonly ScienceSection[], f: ScienceFilter, answers: Readonly<Record<string, ScienceAnswer>> = {}): ScienceSection[] {
  if (f.field === null && f.unit === null && f.level === null && !f.miss) return [...sections];
  return sections.flatMap((s) => {
    const groups = s.groups.flatMap((g) => {
      const items = g.items.filter((i) => matches(i, f, answers));
      return items.length > 0 ? [{ ...g, items }] : [];
    });
    return groups.length > 0 ? [{ ...s, groups }] : [];
  });
}

export interface UnitGroup {
  field: ScienceField | 'common';
  units: { unit: string; name: string; count: number }[];
}

/** 單元 → 題數，依領域分組、照單元清單的順序；沒有題目的不列。 */
export function groupUnits(counts: Readonly<Record<string, number>>): UnitGroup[] {
  const out = new Map<ScienceField | 'common', UnitGroup['units']>();
  for (const [unit, name] of Object.entries(SCIENCE_UNIT_LABELS)) {
    const count = counts[unit] ?? 0;
    const field = scienceUnitField(unit);
    if (count === 0 || field === null) continue;
    const list = out.get(field) ?? [];
    list.push({ unit, name, count });
    out.set(field, list);
  }
  return [...out].map(([field, units]) => ({ field, units }));
}

export function unitCounts(items: readonly ScienceItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) for (const u of i.tags.units) out[u] = (out[u] ?? 0) + 1;
  return out;
}
