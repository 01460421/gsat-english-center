/** 國文專區的題目接到共用的作答元件（features/review/Quiz.tsx）：代號、共用原文、難度排序。 */
import { TIERS, type UnitGroup } from '../../data/units';
import type { Lead, Picked } from '../review/pick';
import { markersIn } from '../review/text';
import type { LibraryQuestion } from './data';

export const libraryRef = (id: string, key: string, no: number): string => `lib:${id}.${key}#${no}`;
/** 題目代號 → 哪一筆內容。 */
export const recordOfRef = (ref: string): string => /^lib:([^.]+)\./.exec(ref)?.[1] ?? '';

/** 一題要讀到第幾段才能作答；null：要看全文。 */
export interface Ask {
  ref: string;
  para: number | null;
}
/**
 * 剛讀完要做的幾題：讀過的段落裡沒做過的，再來是上次答錯的；湊不滿就少出幾題，不拿還沒讀的段落來補。
 * 都做對了，才出還沒讀到的（ahead，近的先；頁面要寫明）；全部做過一輪，從最久沒做的開始。
 * read：讀到第幾段，讀完是 Infinity；0 是還沒開始讀，整篇的題目都是「還沒讀的」，照段落的順序出。
 */
export function shortRun(asks: readonly Ask[], seen: Readonly<Record<string, 0 | 1>>, read: number, count: number): { refs: string[]; ahead: boolean } {
  const order = new Map(Object.keys(seen).map((r, i) => [r, i]));
  const oldest = (a: Ask, b: Ask) => order.get(a.ref)! - order.get(b.ref)!;
  const near = (a: Ask, b: Ask) => (a.para ?? 1e6) - (b.para ?? 1e6);
  const fresh = asks.filter((a) => seen[a.ref] === undefined);
  const wrong = asks.filter((a) => seen[a.ref] === 0).sort(oldest);
  const within = (a: Ask) => (a.para ?? Infinity) <= read;
  const now = read > 0 ? [...fresh.filter(within), ...wrong] : [];
  const later = read > 0 ? fresh.filter((a) => !within(a)).sort(near) : [...fresh.sort(near), ...wrong];
  const list = now.length > 0 ? now : later.length > 0 ? later : asks.filter((a) => seen[a.ref] === 1).sort(oldest);
  return { refs: list.slice(0, count).map((a) => a.ref), ahead: now.length === 0 && later.length > 0 };
}
/** 每一題要讀到第幾段。 */
export const parasOf = (id: string, questions: readonly LibraryQuestion[]): Map<string, number | null> => new Map(questions.flatMap((q) => q.items.map((i) => [libraryRef(id, q.key, i.no), q.para] as const)));
/** 選好之後照原本的順序排（由易到難）。非選擇題要自己對照，不放進來。 */
export function pickShort(all: readonly Picked[], paras: ReadonlyMap<string, number | null>, seen: Readonly<Record<string, 0 | 1>>, read: number, count: number): { picked: Picked[]; ahead: boolean } {
  const asks = all.filter((p) => p.item.type !== 'constructed').map((p) => ({ ref: p.ref, para: paras.get(p.ref) ?? null }));
  const { refs, ahead } = shortRun(asks, seen, read, count);
  return { picked: all.filter((p) => refs.includes(p.ref)), ahead };
}

/**
 * 同一段原文的題目排在一起，原文和它的圖表只出現一次；組與組、組內都由易到難。
 * 圖表有兩種：原文裡標了位置的（[[FIG:1]]）是原文的，跟著原文共用；其他是那一題自己的，和它自己的題文一起放在 lead，緊接在題目前面。
 */
export function toPicked(id: string, questions: readonly LibraryQuestion[]): Picked[] {
  const order = (q: LibraryQuestion) => TIERS.indexOf(q.tier);
  const groups = new Map<string, { group: UnitGroup; list: { q: LibraryQuestion; lead: Lead | null }[] }>();
  for (const q of [...questions].sort((a, b) => order(a) - order(b))) {
    const shared = q.passage === null || markersIn([q.passage]).size > 0;
    const media = { figures: q.figures, tables: q.tables };
    const none = { figures: [], tables: [] };
    const hasOwn = !shared && q.figures.length + q.tables.length > 0;
    const lead = q.passage !== null && (q.stem !== null || hasOwn) ? { stem: q.stem, ...(hasOwn ? media : none) } : null;
    const key = q.passage === null ? `key ${q.key}` : `text ${q.passage}`;
    const old = groups.get(key);
    if (old) {
      old.list.push({ q, lead });
      old.group.items.push(...q.items);
    } else {
      groups.set(key, { list: [{ q, lead }], group: { key: q.key, tier: q.tier, stem: q.passage ?? q.stem, ...(shared ? media : none), origin: 'lib', items: [...q.items] } });
    }
  }
  return [...groups.values()].flatMap(({ group, list }) => list.flatMap(({ q, lead }) => q.items.map((item) => ({ ref: libraryRef(id, q.key, item.no), group, item, tier: q.tier, ...(lead ? { lead } : {}) }))));
}

/** 原文這麼長（字、行）或附了圖表，就算只有一題也左右對照、手機可以隨時打開來看。 */
const LONG_CHARS = 150;
const LONG_LINES = 8;
export function besideQuestions(group: UnitGroup, count: number): boolean {
  if (!group.stem) return false;
  return count >= 3 || group.figures.length + group.tables.length > 0 || group.stem.length >= LONG_CHARS || group.stem.split('\n').filter((l) => l.trim() !== '').length >= LONG_LINES;
}
