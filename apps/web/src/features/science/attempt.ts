/**
 * 自然科的作答紀錄（本機 localStorage）：沿用英文歷屆試題的 AttemptStore，只有鍵不同。
 *   gsat-science-attempt:v1:{卷子或主題題組}   作答（單選 "C"、多選 ["B","E"]）
 *   gsat-science-self:v1:{卷子或主題題組}      非選擇題自評（交卷後才填，作答紀錄那時已經鎖住，所以分開存）
 * 讀寫都包 try/catch，理由同 features/exams/attempt.ts 檔頭。
 */
import { scoreSciencePaper } from '@gsat/shared';
import { AttemptStore, clearStoredAttempt, isEmptyAnswer, localAttemptPersistence, type AttemptMode, type AttemptState } from '../exams/attempt';
import { redoStored, type RedoResult } from '../exams/redo/redo';
import type { Finished } from '../exams/redo/history';
import { selfScoreStorage } from '../exams/selfScoreStorage';
import type { ScienceSet } from './sets';

export function scienceAttemptKey(id: string): string {
  return `gsat-science-attempt:v1:${id}`;
}
export const scienceSelfScores = selfScoreStorage((id) => `gsat-science-self:v1:${id}`);

export const scienceAttemptPersistence = localAttemptPersistence(scienceAttemptKey);

export function loadScienceAttempt(id: string): AttemptState | null {
  return scienceAttemptPersistence.load(id);
}

/** shown：畫面上那一次；別的分頁已經重新開始時不刪，回傳 false（見 clearStoredAttempt）。 */
export function clearScienceAttempt(id: string, shown?: AttemptState): boolean {
  return clearStoredAttempt(scienceAttemptPersistence, id, shown, [scienceSelfScores.key(id)]);
}

/** 「再寫一次」：留下成績，清出空的作答（見 exams/redo/redo.ts）。 */
export function redoScienceAttempt(shown: AttemptState, finished: Finished): RedoResult {
  return redoStored(scienceAttemptPersistence, shown, finished, [scienceSelfScores.key(shown.examId)]);
}

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitScienceAttempt(store: AttemptStore, set: Pick<ScienceSet, 'sections'>, reason: 'manual' | 'timeout'): void {
  store.submit(reason, (answers) => {
    const score = scoreSciencePaper(set, answers);
    return { earned: score.earned, autoMax: score.autoMax };
  });
}

/** 列表頁的進度：作答中（已答幾題）或已交卷（選擇題得分）。 */
export type ScienceProgress = { status: 'in_progress'; answered: number } | { status: 'submitted'; mode: AttemptMode; earned: number | null; autoMax: number | null };

export function scienceProgress(id: string): ScienceProgress | null {
  const state = loadScienceAttempt(id);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, earned: state.result?.earned ?? null, autoMax: state.result?.autoMax ?? null };
  return { status: 'in_progress', answered: Object.values(state.answers).filter((v) => !isEmptyAnswer(v)).length };
}
