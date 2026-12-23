/**
 * 社會卷子的作答紀錄（本機 localStorage）：沿用英文歷屆試題的 AttemptStore，只有鍵不同（gsat-social-attempt:v1:{paperId}）。
 * 讀寫都包 try/catch，理由同 features/exams/attempt.ts 檔頭。
 */
import { scoreSocialPaper } from '@gsat/shared';
import { AttemptStore, isEmptyAnswer, parseAttempt, type AttemptMode, type AttemptPersistence, type AttemptState } from '../exams/attempt';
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

export function clearSocialAttempt(paperId: string): void {
  try {
    window.localStorage.removeItem(socialAttemptKey(paperId));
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
