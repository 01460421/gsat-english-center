/** 間隔複習的一次（docs/design/foundation.md §7.4 的表）：2 題，不同家族，第 2、3 級各一；保溫只出 1 題。 */
import type { ProgressRow } from '../progress';
import type { SkillId } from '../ids';
import { REVIEW_DONE } from './schedule';
import { applyEvent, LINKED_FAMILY, type Clock } from './status';

export type ReviewStep = 'more' | 'rescue' | 'ok' | 'half' | 'half_tomorrow' | 'miss';
/** self：第一次看到、沒看提示、做對；correct：對了就好（看過提示、最近做過的舊題也算對，但只留在原格）。 */
export interface ReviewTurn {
  self: boolean;
  correct: boolean;
}
/**
 * 到目前為止的作答 → 下一步。rescue＝兩題都錯：先給一句重點與例題第一步，再出 1 題第 2 級。
 * keepWarm：只有 1 題；答錯就排明天做完整的 2 題，不直接退回學習中。
 */
export function reviewStep(turns: readonly ReviewTurn[], keepWarm = false): ReviewStep {
  const [a, b, c] = turns;
  if (keepWarm) return !a ? 'more' : a.self ? 'ok' : 'half_tomorrow';
  if (!a || !b) return 'more';
  if (a.self && b.self) return 'ok';
  if (a.correct || b.correct) return 'half';
  if (!c) return 'rescue';
  return c.correct ? 'half_tomorrow' : 'miss';
}
export function finishReview(row: ProgressRow, step: ReviewStep, clock: Clock): ProgressRow {
  switch (step) {
    case 'ok':
      return applyEvent(row, 'review_ok', clock);
    case 'half':
      return applyEvent(row, 'review_half', clock);
    case 'half_tomorrow':
      return applyEvent(row, 'review_half', clock, { tomorrow: true });
    case 'miss':
      return applyEvent(row, 'review_miss', clock);
    default:
      return row;
  }
}

/** 保溫中、沒有被提前的能力：這次只要 1 題。 */
export function isKeepWarm(row: ProgressRow, today: string): boolean {
  const c = row.core;
  if (c.phase !== 'solid' || c.stage < REVIEW_DONE || c.due === null || c.due > today) return false;
  const last = [...row.ev].sort((a, b) => b.at - a.at)[0];
  // 上一次保溫答錯：這次做完整的 2 題。
  return !(last && last.source === 'review' && !last.correct);
}

/**
 * 先備一起到期：後面的能力兩題都自己做對時，今天也到期的同學科先備前進一格，記成「連帶確認」。
 * 最多連帶一次：上一次複習就是連帶的，這次一定要直接做到它的題。
 */
export function linkedConfirm(row: ProgressRow, clock: Clock, eid: string): ProgressRow {
  const c = row.core;
  if (c.phase !== 'solid' || c.due === null || c.due > clock.today) return row;
  const last = row.ev.filter((e) => e.source === 'review').sort((a, b) => b.at - a.at)[0];
  if (last?.family === LINKED_FAMILY || (last && !last.correct)) return row;
  const ev = [{ eid, at: clock.now, day: clock.today, ref: null, family: LINKED_FAMILY, level: 2 as const, correct: true, hints: 0, first: false, source: 'review' as const }, ...row.ev].slice(0, 16);
  return applyEvent({ ...row, ev }, 'review_ok', clock);
}
export const dueNeeds = (needs: readonly SkillId[], rows: ReadonlyMap<SkillId, ProgressRow>, today: string): SkillId[] =>
  needs.filter((id) => {
    const c = rows.get(id)?.core;
    return c?.phase === 'solid' && c.due !== null && c.due <= today;
  });
