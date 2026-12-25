/**
 * 間隔複習的日期（docs/design/foundation.md §7.4）。間隔、「剩下天數的一半」與考前最後一次，都和家教的 nextTutorReview 同一套規則；
 * 家教分支合併後，把 nextReview 改成直接呼叫那一支，schedule.test.ts 的表不用改。
 */
import { addDays, daysBetween, taiwanToday } from '../../assist-report';
import { FOUNDATION_LIMITS } from '../progress';

export { addDays, daysBetween, taiwanToday };

const DAYS = FOUNDATION_LIMITS.reviewDays;
export const REVIEW_DONE = DAYS.length;
/** 走完四格後，考前第幾天再看最後一次。 */
export const FINAL_REVIEW_DAYS = 4;

export type ReviewResult = 'ok' | 'same';
/** 第 stage 格做完之後：排到哪一格、隔幾天。in_days 是 null＝不用再排。 */
export function nextReview(stage: number, result: ReviewResult, daysLeft: number | null): { stage: number; in_days: number | null } {
  const at = Math.max(0, Math.min(stage, REVIEW_DONE));
  const next = result === 'ok' ? Math.min(at + 1, REVIEW_DONE) : at;
  if (next >= REVIEW_DONE) {
    // 考試在前面：早就走完的只再看最後一次；沒有考試日（或已過）改走保溫，由 status.ts 決定。
    const final = at < REVIEW_DONE && daysLeft !== null && daysLeft > FINAL_REVIEW_DAYS + 1;
    return { stage: REVIEW_DONE, in_days: final ? daysLeft - FINAL_REVIEW_DAYS : null };
  }
  const days = DAYS[next]!;
  if (daysLeft === null || daysLeft < 0) return { stage: next, in_days: days };
  if (daysLeft <= 1) return { stage: next, in_days: null };
  return { stage: next, in_days: Math.max(1, Math.min(days, Math.floor(daysLeft / 2))) };
}
/** 這一格的間隔（算「過期幾倍」用）。 */
export const stageInterval = (stage: number): number => DAYS[Math.min(stage, REVIEW_DONE - 1)] ?? 1;

/** 保溫：上一次隔 gap 天，下一次隔幾天。 */
export function nextKeepWarm(gap: number | null): number {
  const steps = FOUNDATION_LIMITS.keepWarmDays;
  if (gap === null) return steps[0];
  return steps.find((d) => d > gap) ?? steps[steps.length - 1]!;
}
/** 距離考試日幾天；沒有考試日是 null。 */
export const daysLeft = (examDate: string | null, today: string): number | null => (examDate === null ? null : daysBetween(today, examDate));
