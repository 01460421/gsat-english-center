/**
 * 產生器的共同骨架（docs/design/foundation.md §6.3）。
 *
 * 寫一個家族只要提供四樣東西：
 *   draw   抽參數（不合適就回 null，骨架會重抽）
 *   build  參數 → 題目、步驟、提示、錯法
 *   judge  用「另一種方法」判斷任何一個候選答案對不對；不可以呼叫 build 或它用的解題函式
 *   fallback  重抽 50 次都不行時用的固定參數
 * 同一個代號永遠產生同一題：不可以讀時間、Math.random、語系或網路。
 */
import { genRef, parseItemRef, type ItemLevel, type SkillId } from './ids';
import { normalizeText } from './grade';
import { parseNumber, q, qText, type Q } from './rational';
import type { FoundationItem, ItemBody, MistakeKind, TableFile, TableRow } from './types';

/** mulberry32，和單字測驗（apps/web/src/features/vocab/lib/random.ts）同一種演算法。 */
export class Rand {
  #a: number;
  constructor(seed: number) {
    this.#a = seed >>> 0;
  }
  next(): number {
    this.#a = (this.#a + 0x6d2b79f5) >>> 0;
    let t = this.#a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** lo 到 hi 的整數（含兩端）。 */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  /** 不是 0、也不在 except 裡的整數。 */
  nonzero(lo: number, hi: number, except: readonly number[] = []): number {
    const all = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((x) => x !== 0 && !except.includes(x));
    return this.pick(all);
  }
  q(lo: number, hi: number): Q {
    return q(this.int(lo, hi));
  }
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('沒有東西可以抽');
    return items[Math.floor(this.next() * items.length)]!;
  }
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }
}

/** build 交出的選項：還沒有代號。wrong 給 4 個以上時，骨架依序取前 3 個不重複的。 */
export interface DraftOption {
  text: string;
  note: string;
  mistake: MistakeKind;
  skill?: SkillId;
}
type Body<K> = Omit<Extract<ItemBody, { kind: K }>, 'level' | 'family'>;
export type ItemDraft =
  | Body<'number'>
  | Body<'text'>
  | (Omit<Body<'single'>, 'options' | 'answer'> & { correct: { text: string; note: string }; wrong: DraftOption[] })
  /** entries 照正確順序給，骨架會打亂。 */
  | (Omit<Body<'order'>, 'entries' | 'answer'> & { entries: string[] });

export interface GeneratorSpec<P = unknown, R extends TableRow = TableRow> {
  skill: SkillId;
  family: string;
  /** 輸出會變就加 1，並更新 gen/lock.json。 */
  version: number;
  source: 'calc' | 'table';
  /** 用到的資料表檔名（同學科）。 */
  table?: string;
  draw(r: Rand, level: ItemLevel, rows: readonly R[]): P | null;
  fallback(level: ItemLevel, rows: readonly R[]): P;
  build(p: P, level: ItemLevel): ItemDraft;
  /** 候選答案：number 是數值字串、single 是選項文字、text 是輸入的字、order 是用「|」接起來的文字。 */
  judge(p: P, candidate: string, level: ItemLevel): boolean;
}
export type GeneratorId = string;
export const generatorId = (g: Pick<GeneratorSpec, 'skill' | 'family'>): GeneratorId => `${g.skill}/${g.family}`;
/** 讓每個檔案各自保有參數型別，登記時收成同一種。 */
export function defineGenerator<P, R extends TableRow = TableRow>(spec: GeneratorSpec<P, R>): GeneratorSpec {
  return spec as unknown as GeneratorSpec;
}

/** 兩個選項看起來或算起來一樣（1/2 和 0.5、只差空白或大小寫）。 */
export function sameChoice(a: string, b: string): boolean {
  if (normalizeText(a) === normalizeText(b)) return true;
  const bare = (s: string): string =>
    s
      .replace(/\$/g, '')
      .replace(/^[a-z]\s*=/i, '')
      .replace(/^(-?)\\d?frac\{(\d+)\}\{(\d+)\}$/, '$1$2/$3')
      .trim();
  const x = parseNumber(bare(a));
  const y = parseNumber(bare(b));
  return x !== null && y !== null && qText(x.value) === qText(y.value);
}

export interface Generated {
  item: FoundationItem;
  /** 給 judge 用的參數；只有檢查程式需要。 */
  params: unknown;
}
export function generate(spec: GeneratorSpec, level: ItemLevel, seed: number, table?: TableFile): Generated {
  if ((spec.table ?? null) !== (table?.id ?? null)) throw new Error(`${generatorId(spec)} 要用資料表 ${spec.table ?? '（無）'}`);
  const rows = (table?.rows ?? []).filter((r) => !r.retired);
  const r = new Rand(seed);
  let params: unknown = null;
  for (let i = 0; i < 50 && params === null; i++) params = spec.draw(r, level, rows);
  params ??= spec.fallback(level, rows);
  const draft = spec.build(params, level);
  const common = {
    ref: genRef({ skill: spec.skill, family: spec.family, version: spec.version, table_rev: table?.rev ?? null, level, seed }),
    skill: spec.skill,
    origin: 'generated' as const,
    level,
    family: spec.family,
  };
  if (draft.kind === 'single') {
    const { correct, wrong, ...rest } = draft;
    const picked: DraftOption[] = [];
    for (const w of wrong) if (picked.length < 3 && !sameChoice(w.text, correct.text) && !picked.some((p) => sameChoice(p.text, w.text))) picked.push(w);
    const options = r.shuffle([{ ...correct, mistake: null }, ...picked]).map((o, i) => ({ key: 'ABCDE'[i]!, ...o }));
    return { params, item: { ...common, ...rest, options, answer: options.find((o) => o.mistake === null)!.key } };
  }
  if (draft.kind === 'order') {
    const { entries, ...rest } = draft;
    let order = r.shuffle(entries.map((_, i) => i));
    // 一開始就排好的題目沒有意義：轉一格。
    if (order.every((x, i) => x === i)) order = [...order.slice(1), order[0]!];
    const list = order.map((from, i) => ({ key: 'ABCDEF'[i]!, text: entries[from]!, from }));
    return { params, item: { ...common, ...rest, entries: list.map(({ key, text }) => ({ key, text })), answer: entries.map((_, i) => list.find((e) => e.from === i)!.key) } };
  }
  return { params, item: { ...common, ...draft } };
}

/** 代號 → 題目。不認得、程式版本或資料表版本對不上時回 null（畫面換一題並說明）。 */
export function makeGenerated(ref: string, specs: readonly GeneratorSpec[], tables: Readonly<Record<string, TableFile>>): FoundationItem | null {
  const p = parseItemRef(ref);
  if (p?.kind !== 'gen') return null;
  const spec = specs.find((s) => s.skill === p.skill && s.family === p.family);
  const table = spec?.table === undefined ? undefined : tables[spec.table];
  if (!spec || spec.version !== p.version || (spec.table !== undefined && !table) || (table?.rev ?? null) !== p.table_rev) return null;
  return generate(spec, p.level, p.seed, table).item;
}
