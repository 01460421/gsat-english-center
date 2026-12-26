/**
 * 「再寫一次」：把交過的那一次搬進歷次成績（history.ts），再清出空的作答紀錄。
 * 只重寫錯的題用另一個鍵，和卷子的作答、成績分開：
 *   gsat-attempt-retry:v1:{卷子}   作答紀錄，加上 of：是從哪一次交卷（startedAt）挑出來的錯題
 */
import { isEmptyAnswer, parseAttempt, type AttemptPersistence, type AttemptState } from '../attempt';
import { entryOf, recordAttempt, type Finished } from './history';

export const retryKey = (id: string): string => `gsat-attempt-retry:v1:${id}`;

/** of：卷子那一次的 startedAt。不是同一次的（別的分頁留下的舊練習）錯的題不一樣，當成沒有。 */
export const retryPersistence = (of: string): Required<AttemptPersistence> => ({
  key: retryKey,
  load(id) {
    try {
      const raw = JSON.parse(window.localStorage.getItem(retryKey(id)) ?? 'null') as { of?: unknown } | null;
      return raw?.of === of ? parseAttempt(raw, id) : null;
    } catch {
      return null;
    }
  },
  save(state) {
    try {
      window.localStorage.setItem(retryKey(state.examId), JSON.stringify({ ...state, of }));
      return true;
    } catch {
      return false;
    }
  },
});
export function clearRetry(id: string): void {
  try {
    window.localStorage.removeItem(retryKey(id));
  } catch {
    // 不能存資料的瀏覽器：本來就沒有。
  }
}
/** 從成績按「只重寫錯的題」：上次做完的拿掉、重新練；做到一半的接著做。 */
export function openRetry(id: string, of: string): void {
  if (retryPersistence(of).load(id)?.submittedAt) clearRetry(id);
}

/** 有沒有按「再寫一次」就會不見、選擇題以外的東西：打的字，或 selfKey 裡的自評。 */
export function hasOwnWork(answers: AttemptState['answers'], outcomes: Readonly<Record<string, { kind: string }>>, selfKey?: string): boolean {
  if (Object.entries(answers).some(([key, v]) => outcomes[key]?.kind !== 'auto' && !isEmptyAnswer(v))) return true;
  if (selfKey === undefined) return false;
  try {
    const self = JSON.parse(window.localStorage.getItem(selfKey) ?? '{}') as Record<string, unknown> | null;
    return Object.values(self ?? {}).some((v) => !(Array.isArray(v) && v.length === 0));
  } catch {
    return false;
  }
}

/**
 * cleared：搬好了，可以重新開始。
 * other：別的分頁已經重新開始，接到那一次（這裡的成績一樣留著）。
 * full：成績存不進去，什麼都沒動。
 */
export type RedoResult = 'cleared' | 'other' | 'full';

/** shown：畫面上交過卷的那一次；extra：跟著作答一起清的鍵（自評）。 */
export function redoStored(persistence: Required<AttemptPersistence>, shown: AttemptState, finished: Finished, extra: readonly string[] = []): RedoResult {
  const id = shown.examId;
  const entry = entryOf(shown, finished);
  if (!entry) return 'full';
  const stored = persistence.load(id);
  const other = stored !== null && stored.startedAt !== shown.startedAt;
  const key = persistence.key(id);
  if (!recordAttempt(id, entry)) {
    // 空間滿了：這次的作答比成績大得多，先拿掉再存一次；還是不行就放回去。
    if (other) return 'full';
    try {
      const text = window.localStorage.getItem(key);
      window.localStorage.removeItem(key);
      if (!recordAttempt(id, entry)) {
        if (text !== null) window.localStorage.setItem(key, text);
        return 'full';
      }
    } catch {
      return 'full';
    }
  }
  if (other) return 'other';
  try {
    for (const k of [key, retryKey(id), ...extra]) window.localStorage.removeItem(k);
  } catch {
    // 刪不掉也無妨：下次開始作答會整筆覆寫。
  }
  return 'cleared';
}
