/**
 * 國綜的作答紀錄（本機 localStorage）：沿用英文歷屆試題的 AttemptStore，只有鍵不同。
 *   gsat-chinese-attempt:v1:{卷子或主題題組}   作答：題號 → 單選 "C"、多選 ["B","E"]；非選擇題打的字存在 w-{題號}，一格一個字串
 *   gsat-chinese-self:v1:{卷子或主題題組}      非選擇題自評（看答案後才填，作答紀錄那時已經鎖住，所以分開存）
 * 讀寫都包 try/catch，理由同 features/exams/attempt.ts 檔頭。
 */
import { scoreChinesePaper } from '@gsat/shared';
import { AttemptStore, clearStoredAttempt, isEmptyAnswer, localAttemptPersistence, type AttemptMode, type AttemptState } from '../exams/attempt';
import { redoStored, type RedoResult } from '../exams/redo/redo';
import type { Finished } from '../exams/redo/history';
import { selfScoreStorage } from '../exams/selfScoreStorage';
import type { ChineseSet } from './sets';

export function chineseAttemptKey(id: string): string {
  return `gsat-chinese-attempt:v1:${id}`;
}
export const chineseSelfScores = selfScoreStorage((id) => `gsat-chinese-self:v1:${id}`);

const WRITTEN = 'w-';
/** 非選擇題的作答存在另一個鍵：不算進選擇題的已答題數與計分。 */
export const writtenKey = (label: string): string => `${WRITTEN}${label}`;

/** 已答的選擇題數。 */
export function answeredChoices(answers: AttemptState['answers']): number {
  return Object.entries(answers).filter(([key, v]) => !key.startsWith(WRITTEN) && !isEmptyAnswer(v)).length;
}

export function loadChineseAttempt(id: string): AttemptState | null {
  return chineseAttemptPersistence.load(id);
}

export const chineseAttemptPersistence = localAttemptPersistence(chineseAttemptKey);

/** shown：畫面上那一次；別的分頁已經重新開始時不刪，回傳 false（見 clearStoredAttempt）。 */
export function clearChineseAttempt(id: string, shown?: AttemptState): boolean {
  return clearStoredAttempt(chineseAttemptPersistence, id, shown, [chineseSelfScores.key(id)]);
}

/** 「再寫一次」：留下成績，清出空的作答（見 exams/redo/redo.ts）。 */
export function redoChineseAttempt(shown: AttemptState, finished: Finished): RedoResult {
  return redoStored(chineseAttemptPersistence, shown, finished, [chineseSelfScores.key(shown.examId)]);
}

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitChineseAttempt(store: AttemptStore, set: Pick<ChineseSet, 'sections'>, reason: 'manual' | 'timeout'): void {
  store.submit(reason, (answers) => {
    const score = scoreChinesePaper(set, answers);
    return { earned: score.earned, autoMax: score.autoMax };
  });
}

/** 列表頁的進度：作答中（已答幾題選擇題）或已交卷（選擇題得分）。 */
export type ChineseProgress =
  | { status: 'in_progress'; answered: number; updatedAt: string }
  | { status: 'submitted'; mode: AttemptMode; earned: number | null; autoMax: number | null };

export function chineseProgress(id: string): ChineseProgress | null {
  const state = loadChineseAttempt(id);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, earned: state.result?.earned ?? null, autoMax: state.result?.autoMax ?? null };
  return { status: 'in_progress', answered: answeredChoices(state.answers), updatedAt: state.updatedAt };
}
