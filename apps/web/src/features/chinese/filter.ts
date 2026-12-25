/**
 * 篩選題目：題型、主題、難度，交卷後多一個「沒拿滿分」。條件放在網址（?type=multi&unit=poetry_classical&level=2&miss=1），
 * 重新整理、分享連結都還在。難度是本站詳解標的三級，非選擇題也有。
 */
import {
  CHINESE_DIFFICULTY_LEVELS,
  CHINESE_ITEM_TYPES,
  CHINESE_UNITS,
  gradeChineseItem,
  isChineseUnit,
  type ChineseAnswer,
  type ChineseDifficultyLevel,
  type ChineseItem,
  type ChineseItemType,
  type ChineseSection,
  type ChineseUnit,
} from '@gsat/shared';

export interface ChineseFilter {
  type: ChineseItemType | null;
  unit: ChineseUnit | null;
  level: ChineseDifficultyLevel | null;
  /** 只看沒拿滿分的選擇題（交卷後）。 */
  miss: boolean;
}

export const NO_FILTER: ChineseFilter = { type: null, unit: null, level: null, miss: false };

export function parseFilter(params: URLSearchParams): ChineseFilter {
  const unit = params.get('unit');
  const level = params.get('level') ?? '';
  return {
    type: CHINESE_ITEM_TYPES.find((t) => t === params.get('type')) ?? null,
    unit: isChineseUnit(unit) ? unit : null,
    level: /^[123]$/.test(level) ? (CHINESE_DIFFICULTY_LEVELS[Number(level) - 1] ?? null) : null,
    miss: params.get('miss') === '1',
  };
}

/** 把條件寫回網址參數（其他參數不動）。 */
export function filterParams(base: URLSearchParams, f: ChineseFilter): URLSearchParams {
  const p = new URLSearchParams(base);
  const values = { type: f.type, unit: f.unit, level: f.level === null ? null : String(CHINESE_DIFFICULTY_LEVELS.indexOf(f.level) + 1), miss: f.miss ? '1' : null };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) p.delete(key);
    else p.set(key, value);
  }
  return p;
}

type Answers = Readonly<Record<string, ChineseAnswer>>;

/** 選擇題沒拿滿分（答錯、部分得分、未作答）。非選擇題不算。 */
export function isMissed(item: ChineseItem, answers: Answers): boolean {
  const outcome = gradeChineseItem(item, answers[item.label]);
  return outcome.kind === 'auto' && outcome.status !== 'correct';
}

function matches(item: ChineseItem, f: ChineseFilter, answers: Answers): boolean {
  return (
    (f.type === null || item.type === f.type) &&
    (f.unit === null || item.tags.units.includes(f.unit)) &&
    (f.level === null || item.level === f.level) &&
    (!f.miss || isMissed(item, answers))
  );
}

/** 只留符合條件的小題；沒有小題的題組、大題整個拿掉。題組的選文一律保留。 */
export function filterSections(sections: readonly ChineseSection[], f: ChineseFilter, answers: Answers = {}): ChineseSection[] {
  if (f.type === null && f.unit === null && f.level === null && !f.miss) return [...sections];
  return sections.flatMap((s) => {
    const groups = s.groups.flatMap((g) => {
      const items = g.items.filter((i) => matches(i, f, answers));
      return items.length > 0 ? [{ ...g, items }] : [];
    });
    return groups.length > 0 ? [{ ...s, groups }] : [];
  });
}

export interface UnitCount {
  unit: ChineseUnit;
  name: string;
  count: number;
}

/** 主題 → 題數，照主題清單的順序；沒有題目的不列。 */
export function listUnits(counts: Readonly<Record<string, number>>): UnitCount[] {
  return Object.entries(CHINESE_UNITS).flatMap(([unit, name]) => (counts[unit] ? [{ unit: unit as ChineseUnit, name, count: counts[unit] }] : []));
}

export function unitCounts(items: readonly ChineseItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) for (const u of i.tags.units) out[u] = (out[u] ?? 0) + 1;
  return out;
}
