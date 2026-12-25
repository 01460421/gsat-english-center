/** 一次練習的升降與「該停下來」的時機（docs/design/foundation.md §6.2、§6.3、§7.3）。 */
import { FOUNDATION_LIMITS, OPENS_NEXT, type ProgressRow } from '../progress';
import type { ItemLevel, SkillId } from '../ids';
import type { FoundationAnswer, FoundationResult } from '../grade';
import type { FoundationItem } from '../types';
import { statusOf } from './status';

export interface PracticeTurn {
  level: ItemLevel;
  correct: boolean;
  hints: number;
  /** 這次的錯法標的先備。 */
  skill: SkillId | null;
}
export type PracticeNext =
  | { kind: 'item'; level: ItemLevel }
  /** 回例題看一次再接著做。 */
  | { kind: 'example'; level: ItemLevel }
  /** 建議先補的先備（一次只往回一層）；skill 是 null＝找不到更前面的，回例題。 */
  | { kind: 'prereq'; level: ItemLevel; skill: SkillId | null; sure: boolean }
  | { kind: 'done'; reason: 'today' | 'max' };

const clamp = (n: number): ItemLevel => Math.max(1, Math.min(3, n)) as ItemLevel;

/**
 * turns 是這一次練習已經做的題（舊到新）；goalMet＝今天會了。
 * 連對 2 題升、連錯 2 題降；第 1 級又連錯 2 題 → 回例題；再連錯 → 先備。連續 3 題用到第三層提示也回例題。
 */
export function practiceNext(turns: readonly PracticeTurn[], o: { start?: ItemLevel; goalMet: boolean; max?: number; prereq?: SkillId | null }): PracticeNext {
  const max = o.max ?? FOUNDATION_LIMITS.practiceMax;
  let level: ItemLevel = o.start ?? 1;
  let right = 0;
  let wrong = 0;
  let deep = 0;
  /** 在第 1 級連錯過幾次。 */
  let floor = 0;
  let out: PracticeNext = { kind: 'item', level };
  for (const [i, t] of turns.entries()) {
    deep = t.hints >= 3 ? deep + 1 : 0;
    if (t.correct) {
      right++;
      wrong = 0;
      if (right === 2) {
        level = clamp(level + 1);
        right = 0;
      }
      out = { kind: 'item', level };
    } else {
      wrong++;
      right = 0;
      out = { kind: 'item', level };
      if (wrong === 2) {
        wrong = 0;
        if (level === 1) {
          floor++;
          out = floor === 1 ? { kind: 'example', level } : { kind: 'prereq', level, ...suggestPrereq(turns.slice(0, i + 1), o.prereq ?? null) };
        } else level = clamp(level - 1);
        if (out.kind === 'item') out = { kind: 'item', level };
      }
    }
    if (deep >= 3) {
      deep = 0;
      out = { kind: 'example', level };
    }
  }
  if (o.goalMet) return { kind: 'done', reason: 'today' };
  if (turns.length >= max) return { kind: 'done', reason: 'max' };
  return out;
}
/** 最近兩次錯法標的能力；沒有標才用最近的先備。sure＝兩次都指到同一個，畫面才能說「都卡在這裡」。 */
export function suggestPrereq(turns: readonly PracticeTurn[], nearest: SkillId | null): { skill: SkillId | null; sure: boolean } {
  const wrong = turns.filter((t) => !t.correct).slice(-2);
  const skill = [...wrong].reverse().find((t) => t.skill !== null)?.skill ?? nearest;
  return { skill, sure: skill !== null && wrong.length === 2 && wrong.every((t) => t.skill === skill) };
}
/** 離這裡最近、還沒確認的先備：先看 needs，全部都確認過才是 null。 */
export function nearestNeed(needs: readonly SkillId[], rows: ReadonlyMap<SkillId, ProgressRow>, has: (id: SkillId) => boolean): SkillId | null {
  const sure = new Set(['confirmed', 'today', 'solid', 'kept', 'precram', 'ready']);
  return [...needs].reverse().find((id) => has(id) && !sure.has(statusOf(rows.get(id)))) ?? null;
}
export const isOpen = (row: ProgressRow | undefined): boolean => OPENS_NEXT.includes(statusOf(row));

/** 這次的錯指到哪個先備：錯法 → 選錯的那一項 → 沒有。 */
export function wrongSkill(item: FoundationItem, answer: FoundationAnswer, result: FoundationResult): SkillId | null {
  if (result.ok) return null;
  if (result.trap?.skill) return result.trap.skill;
  if (item.kind === 'single' && answer.kind === 'single') return item.options.find((x) => x.key === answer.key)?.skill ?? null;
  if (item.kind === 'multi' && answer.kind === 'multi') return item.options.find((x) => x.skill && answer.keys.includes(x.key) !== item.answer.includes(x.key))?.skill ?? null;
  return null;
}
