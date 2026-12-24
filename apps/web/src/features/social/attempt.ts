/**
 * 社會卷子的作答紀錄（本機 localStorage）：沿用英文歷屆試題的 AttemptStore，只有鍵不同（gsat-social-attempt:v1:{paperId}）。
 * 讀寫都包 try/catch，理由同 features/exams/attempt.ts 檔頭。
 */
import { scoreSocialPaper } from '@gsat/shared';
import { AttemptStore, createAttempt, isEmptyAnswer, parseAttempt, type AttemptMode, type AttemptPersistence, type AttemptState } from '../exams/attempt';
import type { SocialPaper } from './data';

export function socialAttemptKey(paperId: string): string {
  return `gsat-social-attempt:v1:${paperId}`;
}

export function loadSocialAttempt(paperId: string): AttemptState | null {
  try {
    const text = window.localStorage.getItem(socialAttemptKey(paperId));
    return text === null ? null : parseAttempt(JSON.parse(text), paperId);
  } catch {
    return null;
  }
}

export const socialAttemptPersistence: AttemptPersistence = {
  save(state) {
    try {
      window.localStorage.setItem(socialAttemptKey(state.examId), JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  },
};

/** 非選擇題自我檢查勾了哪幾點：題目的鍵 → 勾選的序號。和作答分開存，不影響計分。 */
export type SelfChecks = Readonly<Record<string, readonly number[]>>;

const selfCheckKey = (attemptId: string) => `gsat-social-selfcheck:v1:${attemptId}`;

export function loadSelfChecks(attemptId: string): SelfChecks {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(selfCheckKey(attemptId)) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, number[]] => Array.isArray(e[1]) && e[1].every((n) => Number.isInteger(n))));
  } catch {
    return {};
  }
}

function writeSelfChecks(attemptId: string, checks: SelfChecks): void {
  try {
    window.localStorage.setItem(selfCheckKey(attemptId), JSON.stringify(checks));
  } catch {
    // 存不進去：這次還看得到勾選，重新整理後要再勾一次。
  }
}

export function saveSelfCheck(attemptId: string, itemKey: string, checked: readonly number[]): void {
  writeSelfChecks(attemptId, { ...loadSelfChecks(attemptId), [itemKey]: checked });
}

/** 依單元練習：所有單元共用一筆紀錄（一題可以屬於兩個單元），題目的鍵是「115-8」。 */
export const UNIT_ATTEMPT_ID = 'social-units';

export function openUnitAttempt(): AttemptStore {
  const saved = loadSocialAttempt(UNIT_ATTEMPT_ID);
  return new AttemptStore(saved ?? createAttempt(UNIT_ATTEMPT_ID, 'practice', null), true, socialAttemptPersistence);
}

/** 重做一個單元：只清這些題目的作答與自我檢查，其他單元不動。 */
export function resetUnitItems(store: AttemptStore, keys: readonly string[]): AttemptStore {
  const drop = new Set(keys);
  const keep = <T>(record: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(record).filter(([k]) => !drop.has(k)));
  const s = store.getState();
  const next = { ...s, answers: keep(s.answers), revealed: s.revealed.filter((k) => !drop.has(k)), updatedAt: new Date().toISOString() };
  writeSelfChecks(UNIT_ATTEMPT_ID, keep(loadSelfChecks(UNIT_ATTEMPT_ID)));
  return new AttemptStore(next, socialAttemptPersistence.save(next), socialAttemptPersistence);
}

export function clearSocialAttempt(paperId: string): void {
  try {
    window.localStorage.removeItem(socialAttemptKey(paperId));
    window.localStorage.removeItem(selfCheckKey(paperId));
  } catch {
    // 刪不掉也無妨：下次開始作答會整筆覆寫。
  }
}

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitSocialAttempt(store: AttemptStore, paper: SocialPaper, reason: 'manual' | 'timeout'): void {
  const score = scoreSocialPaper(paper, store.getState().answers);
  store.submit(reason, { earned: score.earned, autoMax: score.autoMax });
}

/** 列表頁的進度：作答中（已答幾題）或已交卷（單選得分）。 */
export type SocialProgress = { status: 'in_progress'; answered: number } | { status: 'submitted'; mode: AttemptMode; earned: number | null; autoMax: number | null };

export function socialProgress(paperId: string): SocialProgress | null {
  const state = loadSocialAttempt(paperId);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, earned: state.result?.earned ?? null, autoMax: state.result?.autoMax ?? null };
  return { status: 'in_progress', answered: Object.values(state.answers).filter((v) => !isEmptyAnswer(v)).length };
}
