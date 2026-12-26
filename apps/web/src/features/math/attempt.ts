/**
 * 數學卷子的作答紀錄（本機 localStorage），沿用英文歷屆試題的 AttemptStore（features/exams/attempt.ts）：
 * 同一套鎖定規則（交卷後全部鎖、練習模式看過答案的題目鎖）、每秒寫回用時、續作。只有儲存的鍵不同：
 *   gsat-math-attempt:v1:{paperId}   作答（單選 "3"、多選 ["2","4"]、選填 ["1","","-"]，見 @gsat/shared math-exam.ts）
 *                                    依主題挑歷屆題的 paperId 是 math-units，全部主題共用一筆，題目的鍵是「gsat-matha-115:3」
 *   gsat-math-self:v1:{paperId}      非選擇題的自評分數（交卷後才填，所以不放在作答紀錄裡：交卷後作答紀錄是鎖住的）
 *
 * localStorage 在無痕模式、被封鎖的網站資料裡會丟例外，讀寫一律包 try/catch（理由同 features/exams/attempt.ts 檔頭）。
 */
import { AttemptStore, clearStoredAttempt, createAttempt, isEmptyAnswer, localAttemptPersistence, type AttemptMode, type AttemptState } from '../exams/attempt';
import type { Finished } from '../exams/redo/history';
import { redoStored, type RedoResult } from '../exams/redo/redo';

const ATTEMPT_PREFIX = 'gsat-math-attempt:v1:';
const SELF_PREFIX = 'gsat-math-self:v1:';
export const mathSelfKey = (paperId: string): string => `${SELF_PREFIX}${paperId}`;

export function mathAttemptKey(paperId: string): string {
  return `${ATTEMPT_PREFIX}${paperId}`;
}

export function loadMathAttempt(paperId: string): AttemptState | null {
  return mathAttemptPersistence.load(paperId);
}

export const mathAttemptPersistence = localAttemptPersistence(mathAttemptKey);

/** shown：畫面上那一次；別的分頁已經重新開始時不刪，回傳 false（見 clearStoredAttempt）。 */
export function clearMathAttempt(paperId: string, shown?: AttemptState): boolean {
  return clearStoredAttempt(mathAttemptPersistence, paperId, shown, [`${SELF_PREFIX}${paperId}`]);
}

/** 「再寫一次」：留下成績，清出空的作答（見 exams/redo/redo.ts）。 */
export function redoMathAttempt(shown: AttemptState, finished: Finished): RedoResult {
  return redoStored(mathAttemptPersistence, shown, finished, [`${SELF_PREFIX}${shown.examId}`]);
}

export function startMathAttempt(paperId: string, mode: AttemptMode, timeLimitSec: number | null): AttemptStore {
  return AttemptStore.start(paperId, mode, timeLimitSec, mathAttemptPersistence);
}

export function resumeMathAttempt(state: AttemptState): AttemptStore {
  return new AttemptStore(state, true, mathAttemptPersistence);
}

/** 列表頁的進度：作答中（已答幾題）或已交卷（自動批改得分）。 */
export type MathProgress =
  | { status: 'in_progress'; mode: AttemptMode; answered: number }
  | { status: 'submitted'; mode: AttemptMode; earned: number | null; autoMax: number | null };

export function mathProgress(paperId: string): MathProgress | null {
  const state = loadMathAttempt(paperId);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, earned: state.result?.earned ?? null, autoMax: state.result?.autoMax ?? null };
  return { status: 'in_progress', mode: state.mode, answered: Object.values(state.answers).filter((v) => !isEmptyAnswer(v)).length };
}

/** 非選擇題自評：題號 → 分數（0～配分的整數）。 */
export type SelfScores = Readonly<Record<string, number>>;

export function loadSelfScores(paperId: string): SelfScores {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(`${SELF_PREFIX}${paperId}`) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isInteger(e[1]) && e[1] >= 0));
  } catch {
    return {};
  }
}

export function saveSelfScores(paperId: string, scores: SelfScores): boolean {
  try {
    window.localStorage.setItem(`${SELF_PREFIX}${paperId}`, JSON.stringify(scores));
    return true;
  } catch {
    return false;
  }
}

/**
 * 改一題的自評（undefined 是取消），回傳畫面要顯示的整份。從儲存裡最新的改：別的分頁剛評的不會被蓋掉，
 * 在別的分頁清除的也不會寫回去。存不進去時從畫面上的 shown 改，只留在畫面上。
 */
export function saveSelfScore(id: string, key: string, score: number | undefined, shown: SelfScores): SelfScores {
  const patch = (from: SelfScores): SelfScores => {
    const next = { ...from };
    if (score === undefined) delete next[key];
    else next[key] = score;
    return next;
  };
  const next = patch(loadSelfScores(id));
  return saveSelfScores(id, next) ? next : patch(shown);
}

/** 依主題挑歷屆題：所有主題共用一筆紀錄（一題可以屬於兩三個主題），和整份卷子的作答分開。 */
export const UNIT_ATTEMPT_ID = 'math-units';

export function openUnitAttempt(): AttemptStore {
  return resumeMathAttempt(loadMathAttempt(UNIT_ATTEMPT_ID) ?? createAttempt(UNIT_ATTEMPT_ID, 'practice', null));
}

/** 看過答案的題目。 */
export function seenUnitItems(): ReadonlySet<string> {
  return new Set(loadMathAttempt(UNIT_ATTEMPT_ID)?.revealed ?? []);
}

/** 重做一個主題：只清這些題目的作答與自評，其他主題不動。從儲存裡最新的改，另一個分頁剛寫的不會被蓋掉。 */
export function resetUnitItems(store: AttemptStore, keys: readonly string[]): void {
  const drop = new Set(keys);
  saveSelfScores(UNIT_ATTEMPT_ID, Object.fromEntries(Object.entries(loadSelfScores(UNIT_ATTEMPT_ID)).filter(([k]) => !drop.has(k))));
  store.reset(keys);
}
