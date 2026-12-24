/**
 * 自然科的作答紀錄（本機 localStorage）：沿用英文歷屆試題的 AttemptStore，只有鍵不同。
 *   gsat-science-attempt:v1:{卷子或單元題組}   作答（單選 "C"、多選 ["B","E"]）
 *   gsat-science-self:v1:{卷子或單元題組}      非選擇題自評（交卷後才填，作答紀錄那時已經鎖住，所以分開存）
 * 讀寫都包 try/catch，理由同 features/exams/attempt.ts 檔頭。
 */
import { scoreSciencePaper } from '@gsat/shared';
import { AttemptStore, isEmptyAnswer, parseAttempt, type AttemptMode, type AttemptPersistence, type AttemptState } from '../exams/attempt';
import type { ScienceSet } from './sets';

export function scienceAttemptKey(id: string): string {
  return `gsat-science-attempt:v1:${id}`;
}
const selfKey = (id: string) => `gsat-science-self:v1:${id}`;

export function loadScienceAttempt(id: string): AttemptState | null {
  try {
    const text = window.localStorage.getItem(scienceAttemptKey(id));
    return text === null ? null : parseAttempt(JSON.parse(text), id);
  } catch {
    return null;
  }
}

export const scienceAttemptPersistence: AttemptPersistence = {
  save(state) {
    try {
      window.localStorage.setItem(scienceAttemptKey(state.examId), JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  },
};

export function clearScienceAttempt(id: string): void {
  try {
    window.localStorage.removeItem(scienceAttemptKey(id));
    window.localStorage.removeItem(selfKey(id));
  } catch {
    // 刪不掉也無妨：下次開始作答會整筆覆寫。
  }
}

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitScienceAttempt(store: AttemptStore, set: Pick<ScienceSet, 'sections'>, reason: 'manual' | 'timeout'): void {
  const score = scoreSciencePaper(set, store.getState().answers);
  store.submit(reason, { earned: score.earned, autoMax: score.autoMax });
}

/** 列表頁的進度：作答中（已答幾題）或已交卷（選擇題得分）。 */
export type ScienceProgress = { status: 'in_progress'; answered: number } | { status: 'submitted'; mode: AttemptMode; earned: number | null; autoMax: number | null };

export function scienceProgress(id: string): ScienceProgress | null {
  const state = loadScienceAttempt(id);
  if (!state) return null;
  if (state.submittedAt !== null) return { status: 'submitted', mode: state.mode, earned: state.result?.earned ?? null, autoMax: state.result?.autoMax ?? null };
  return { status: 'in_progress', answered: Object.values(state.answers).filter((v) => !isEmptyAnswer(v)).length };
}

/** 一題非選擇題的自評：做到哪幾個給分點（照順序編號）與加總的分數。 */
export interface SelfScore {
  score: number;
  picks: number[];
}
export type SelfScores = Readonly<Record<string, SelfScore>>;

function isSelfScore(v: unknown): v is SelfScore {
  if (typeof v !== 'object' || v === null) return false;
  const { score, picks } = v as Partial<Record<keyof SelfScore, unknown>>;
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && Array.isArray(picks) && picks.every((p) => Number.isInteger(p));
}

export function loadSelfScores(id: string): SelfScores {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(selfKey(id)) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, SelfScore] => isSelfScore(e[1])));
  } catch {
    return {};
  }
}

export function saveSelfScores(id: string, scores: SelfScores): boolean {
  try {
    window.localStorage.setItem(selfKey(id), JSON.stringify(scores));
    return true;
  } catch {
    return false;
  }
}
