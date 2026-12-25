/** 建置輸出 /data/foundation/ 的形狀（docs/design/foundation.md §15）。 */
import type { FoundationSubject, SkillId } from '../ids';
import type { CheckRoute, LessonFile, Verification } from '../types';
import type { UnitRef } from '../units';
import type { PlanSkill } from './plan';

export interface IndexSkill extends Omit<PlanSkill, 'subject'> {
  name: string;
  goal: string;
  /** 對應到的單元，最多 4 個。 */
  units: UnitRef[];
}
export interface IndexSubject {
  subject: FoundationSubject;
  name: string;
  groups: Array<{ name: string; skills: IndexSkill[] }>;
  routes: CheckRoute[];
}
export interface FoundationIndex {
  schema: 'gsat-foundation-index/v1';
  /** true＝含還沒通過第二人檢查的內容，只在開發與測試建置出現。 */
  draft: boolean;
  /** 只有已經有內容的學科，照固定順序。 */
  subjects: IndexSubject[];
  /** 單元 → 先學這幾個；沒發布的能力已經拿掉。 */
  unit_links: Record<UnitRef, SkillId[]>;
}
/** s/{代號}.json：沒有 verification 與內部出處。 */
export type SkillFile = Omit<LessonFile, 'verification' | 'sources'> & { name: string; subject: FoundationSubject; table_ids: string[]; credits: Array<{ title: string; url?: string }> };
/** 給 pickItem 用的 LessonFile：把拿掉的欄位補成空的。 */
export const asLesson = (f: SkillFile): LessonFile => ({ ...f, sources: [], verification: { author: '', solver: null, solved_at: null, open: [] } satisfies Verification });

/** 一題考題的連結；沒有題目內容。rate：全國答對率 0–1，沒有就是 null。 */
export interface BridgeItem {
  ref: string;
  /** 「115 數A 第 3 題」。 */
  label: string;
  href: string;
  rate: number | null;
}
export interface BridgeFile {
  schema: 'gsat-foundation-bridge/v1';
  /** 能力 → 最多 12 題考題。 */
  skills: Record<SkillId, BridgeItem[]>;
  /** 考題 → 可能用到的能力，最多 3 個，由最直接的開始。 */
  items: Record<string, SkillId[]>;
}
/** 依情況挑 3 題：剛學會的只給六成以上的人答對的，沒有就不給；確認過會的給一題 60% 左右、兩題 40% 左右。 */
export function pickBridge(list: readonly BridgeItem[], sure: boolean): BridgeItem[] {
  const near = (target: number, from: readonly BridgeItem[]): BridgeItem[] => [...from].sort((a, b) => Math.abs((a.rate ?? 0.5) - target) - Math.abs((b.rate ?? 0.5) - target));
  if (!sure) return list.filter((x) => x.rate !== null && x.rate >= 0.6).sort((a, b) => b.rate! - a.rate!).slice(0, 3);
  const first = near(0.6, list).slice(0, 1);
  return [...first, ...near(0.4, list.filter((x) => !first.includes(x)))].slice(0, 3);
}
