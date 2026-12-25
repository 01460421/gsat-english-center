/** 選題：程式出的與固定題混用，換家族、不重出。選好就固定成代號，重新打開還是同一題。 */
import { generate, Rand, type GeneratorSpec } from '../generator';
import { fixedRef, genRef, parseItemRef, type ItemLevel, type SkillId } from '../ids';
import type { ProgressRow } from '../progress';
import type { FixedItem, FoundationItem, ItemUse, LessonFile, TableFile } from '../types';
import { isFirstSeen } from './status';

/** 一個能力可以出題的全部材料：網站從 s/{代號}.json、資料表與產生器湊成。 */
export interface SkillPack {
  id: SkillId;
  lesson: LessonFile;
  specs: readonly GeneratorSpec[];
  tables: Readonly<Record<string, TableFile>>;
}
const familyVersion = (pack: SkillPack, family: string): GeneratorSpec | undefined => pack.specs.find((s) => s.skill === pack.id && s.family === family && pack.lesson.families.includes(family));

const asItem = (pack: SkillPack, it: FixedItem): FoundationItem => {
  const { no, use: _use, ...body } = it;
  return { ...body, ref: fixedRef(pack.id, pack.lesson.version, no), skill: pack.id, origin: 'fixed' } as FoundationItem;
};
/** 代號 → 題目；版本對不上或題目拿掉了回 null（畫面換一題並說明）。 */
export function resolveItem(pack: SkillPack, ref: string): FoundationItem | null {
  const p = parseItemRef(ref);
  if (!p || p.skill !== pack.id) return null;
  if (p.kind === 'fx') {
    const it = p.version === pack.lesson.version ? pack.lesson.items.find((x) => x.no === p.no) : undefined;
    return it ? asItem(pack, it) : null;
  }
  const spec = familyVersion(pack, p.family);
  const table = spec?.table === undefined ? undefined : pack.tables[spec.table];
  if (!spec || spec.version !== p.version || (spec.table !== undefined && !table) || (table?.rev ?? null) !== p.table_rev) return null;
  return generate(spec, p.level, p.seed, table).item;
}

export interface PickOptions {
  level: ItemLevel;
  use: ItemUse;
  seed: number;
  today: string;
  row?: ProgressRow | undefined;
  /** 這一次已經出過的代號。 */
  used?: readonly string[];
  /** 上一題（或這一站第 1 題）的家族：盡量換一種。 */
  avoidFamily?: string | null;
  /** 先出這幾種題型；前面一組沒有才看後面一組。 */
  want?: readonly (readonly string[])[];
  /** 找起點：能填數字、填字的不用選擇題。每天一輪的 5 分鐘：反過來，先挑不用打字的。 */
  prefer?: 'input' | 'tap';
}
export interface Picked {
  item: FoundationItem;
  /** false＝看過的題：可以練，但不推進狀態。 */
  first: boolean;
}
/** 題幹去掉算式與數字之後，相鄰兩個字的集合：拿來比兩題像不像。 */
function pairs(stem: string): Set<string> {
  const s = stem.replace(/\$[^$]*\$/g, ' ').replace(/[\d\s.,，。、？?：:；;（）()「」*]+/g, '');
  return new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
}
function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / Math.min(a.size, b.size);
}
const TAP = new Set(['single', 'multi', 'order']);

/**
 * 找不到完全符合的題時依序放寬：同級換家族 → 同級同家族 → 別的級 → 別的用途 → 看過的舊題。
 * 只有整個能力沒有題目時才回 null。
 */
export function pickItem(pack: SkillPack, o: PickOptions): Picked | null {
  const r = new Rand(o.seed);
  const used = new Set(o.used ?? []);
  const specs = pack.lesson.families.map((f) => familyVersion(pack, f)).filter((s): s is GeneratorSpec => s !== undefined && (s.table === undefined || pack.tables[s.table] !== undefined));
  const levels = [o.level, ...([2, 1, 3] as const).filter((l) => l !== o.level)];
  const forReview = o.use === 'review';
  let stems: Set<string>[] | null = null;
  const recent = (): Set<string>[] =>
    (stems ??= [...new Set([...used, ...(o.row?.ev ?? []).map((e) => e.ref)])]
      .flatMap((ref) => (ref === null ? [] : (resolveItem(pack, ref) ?? [])))
      .map((x) => pairs(x.stem))
      .filter((x) => x.size > 0));

  const fixedPool = (level: ItemLevel, uses: readonly ItemUse[], fresh: boolean): FixedItem[] =>
    pack.lesson.items.filter((it) => {
      if (it.level !== level || !uses.includes(it.use)) return false;
      const ref = fixedRef(pack.id, pack.lesson.version, it.no);
      return !used.has(ref) && (!fresh || isFirstSeen(o.row, ref, o.today, forReview));
    });
  const make = (spec: GeneratorSpec, level: ItemLevel): FoundationItem | null => {
    const table = spec.table === undefined ? undefined : pack.tables[spec.table];
    // 只換數字的同一段話看起來就是同一題：多抽幾題，挑和最近做過的最不像的。
    let best: { item: FoundationItem; like: number } | null = null;
    for (let i = 0; i < 12; i++) {
      const seed = Math.floor(r.next() * 0x100000000) >>> 0;
      const ref = genRef({ skill: pack.id, family: spec.family, version: spec.version, table_rev: table?.rev ?? null, level, seed });
      if (used.has(ref) || !isFirstSeen(o.row, ref, o.today, forReview)) continue;
      const item = generate(spec, level, seed, table).item;
      const words = pairs(item.stem);
      const like = words.size === 0 ? 0 : Math.max(0, ...recent().map((x) => overlap(words, x)));
      if (!best || like < best.like) best = { item, like };
      if (like < 0.5) break;
    }
    return best?.item ?? null;
  };
  // 每種用途可以動用哪些固定題：檢查題只給檢查；練習不先用掉留給複習的題。
  const uses: ItemUse[][] = o.use === 'check' ? [['check'], ['practice']] : o.use === 'review' ? [['review'], ['practice']] : [['practice']];
  type Cand = { family: string; get: () => FoundationItem | null; tap: boolean | null; weight: number };
  const choose = (cands: Cand[]): FoundationItem | null => {
    let list = cands;
    const other = list.filter((c) => c.family !== o.avoidFamily);
    if (other.length > 0) list = other;
    if (o.prefer) {
      const want = list.filter((c) => c.tap === null || c.tap === (o.prefer === 'tap'));
      if (want.length > 0) list = want;
    }
    for (const group of o.want ?? []) {
      const hit = list.filter((c) => group.includes(c.family));
      if (hit.length > 0) {
        list = hit;
        break;
      }
    }
    // 先抽家族、再抽題，題目多的家族才不會一直出現。
    while (list.length > 0) {
      const families = [...new Set(list.map((c) => c.family))];
      const family = r.pick(families);
      const c = r.pick(list.filter((x) => x.family === family).flatMap((x) => Array.from({ length: x.weight }, () => x)));
      const item = c.get();
      if (item) return item;
      list = list.filter((x) => x !== c);
    }
    return null;
  };
  // 能換家族就換：同一級沒有別的家族時，寧可先看別的用途，再看別的級。
  const wide: Array<{ level: ItemLevel; uses: ItemUse[] }> = [];
  for (const level of levels) for (const u of uses) wide.push({ level, uses: u });
  const cands = (level: ItemLevel, u: ItemUse[], fresh: boolean): Cand[] => {
    const fixed = fixedPool(level, u, fresh).map((it): Cand => ({ family: it.family, tap: TAP.has(it.kind), weight: 1, get: () => asItem(pack, it) }));
    const gen = specs.map((s): Cand => ({ family: s.family, tap: null, weight: 4, get: () => make(s, level) }));
    // 有產生器時檢查題也用它換種子，固定的練習題不拿來檢查。
    return o.use === 'check' && specs.length > 0 && u[0] === 'practice' ? gen : [...fixed, ...gen];
  };
  for (const level of levels) {
    const all = uses.flatMap((u, i) => (i === 0 || specs.length === 0 ? cands(level, u, true) : []));
    const item = choose(all);
    if (item) return { item, first: true };
  }
  for (const { level, uses: u } of wide) {
    const item = choose(cands(level, u, true));
    if (item) return { item, first: true };
  }
  // 沒看過的全部用完了：先用休息滿 21 天的舊題，這時算第一次看到——不然只有固定題的能力，忘過一次就再也練不穩。
  const old = (level: ItemLevel, rested: boolean): Cand[] =>
    fixedPool(level, uses.flat(), false)
      .filter((it) => !rested || isFirstSeen(o.row, fixedRef(pack.id, pack.lesson.version, it.no), o.today, true))
      .map((it) => ({ family: it.family, tap: TAP.has(it.kind), weight: 1, get: () => asItem(pack, it) }));
  for (const rested of [true, false])
    for (const level of levels) {
      const item = choose(old(level, rested));
      if (item) return { item, first: rested };
    }
  return null;
}
