/**
 * 基礎能力的代號（docs/design/foundation.md §3.1、§6.3）。三種代號長得不一樣，也用不同的型別，不會混用：
 *   SkillId  f.math.linear-eq           能力（有進度）
 *   UnitRef  ma/poly_func               各科單元（units.ts；有複習頁）
 *   ItemRef  gen:… 或 fx:…              基礎能力的一題（和考題的 exam:…#n、bank:…#n 分開）
 */
export const FOUNDATION_SUBJECTS = ['en', 'zh', 'math', 'phy', 'chem', 'bio', 'earth', 'his', 'geo', 'civ', 'common'] as const;
/** 學科。同一個代號用在資料夾、網址與能力代號；不是考科（考科是 units.ts 的 ma、ph…）。英文固定排第一。 */
export type FoundationSubject = (typeof FOUNDATION_SUBJECTS)[number];
export const FOUNDATION_SUBJECT_LABELS: Record<FoundationSubject, string> = {
  en: '英文',
  zh: '國文',
  math: '數學',
  phy: '物理',
  chem: '化學',
  bio: '生物',
  earth: '地科',
  his: '歷史',
  geo: '地理',
  civ: '公民',
  common: '讀題與讀資料',
};
export function isFoundationSubject(v: unknown): v is FoundationSubject {
  return typeof v === 'string' && (FOUNDATION_SUBJECTS as readonly string[]).includes(v);
}

export type SkillId = string & { readonly __brand: 'SkillId' };
export type ItemRef = string & { readonly __brand: 'FoundationItemRef' };

export const SKILL_ID_MAX = 32;
const SKILL = /^f\.([a-z]+)\.([a-z][a-z0-9-]{1,23})$/;
export function isSkillId(v: unknown): v is SkillId {
  return typeof v === 'string' && v.length <= SKILL_ID_MAX && parseSkillId(v) !== null;
}
export function parseSkillId(v: string): { subject: FoundationSubject; slug: string } | null {
  const m = SKILL.exec(v);
  return m && isFoundationSubject(m[1]) ? { subject: m[1], slug: m[2]! } : null;
}

export const ITEM_LEVELS = [1, 2, 3] as const;
/** 1 一步、數字小；2 兩到三步；3 換情境或要先判斷用什麼，貼近考題。 */
export type ItemLevel = (typeof ITEM_LEVELS)[number];

export type ParsedItemRef =
  | { kind: 'gen'; skill: SkillId; family: string; version: number; table_rev: number | null; level: ItemLevel; seed: number }
  | { kind: 'fx'; skill: SkillId; version: number; no: number };

const GEN = /^gen:([a-z0-9.-]+)\/([a-z][a-z0-9-]{1,23})@([1-9]\d{0,2})(?:\.([1-9]\d{0,3}))?:([123]):([0-9a-f]{8})$/;
const FX = /^fx:([a-z0-9.-]+)@([1-9]\d{0,2})#([1-9]\d{0,2})$/;
export const ITEM_REF_MAX = 96;

/**
 * 產生器的題目：gen:{能力}/{家族}@{程式版本}[.{資料表版本}]:{級}:{8 位十六進位種子}。
 * 資料表的版本也在代號裡：同一個代號永遠是同一題；版本對不上時 makeGenerated 回 null，畫面換一題並說明。
 */
export function parseItemRef(v: unknown): ParsedItemRef | null {
  if (typeof v !== 'string' || v.length > ITEM_REF_MAX) return null;
  const g = GEN.exec(v);
  if (g && isSkillId(g[1])) {
    return { kind: 'gen', skill: g[1], family: g[2]!, version: Number(g[3]), table_rev: g[4] === undefined ? null : Number(g[4]), level: Number(g[5]) as ItemLevel, seed: parseInt(g[6]!, 16) };
  }
  const f = FX.exec(v);
  if (f && isSkillId(f[1])) return { kind: 'fx', skill: f[1], version: Number(f[2]), no: Number(f[3]) };
  return null;
}
export function genRef(r: { skill: SkillId; family: string; version: number; table_rev: number | null; level: ItemLevel; seed: number }): ItemRef {
  const rev = r.table_rev === null ? '' : `.${r.table_rev}`;
  return `gen:${r.skill}/${r.family}@${r.version}${rev}:${r.level}:${(r.seed >>> 0).toString(16).padStart(8, '0')}` as ItemRef;
}
export function fixedRef(skill: SkillId, version: number, no: number): ItemRef {
  return `fx:${skill}@${version}#${no}` as ItemRef;
}
