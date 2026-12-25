/** 到期的單字數：導覽、今天的複習用同一支。側邊欄每頁都有，所以不帶單元那邊的程式。 */
/** 單字「每日學習」的鍵（features/vocab/lib/srs.ts 的 SRS_STORAGE_KEY）。沒有這個鍵就不必下載那一包程式。 */
const SRS_KEY = 'gsat-vocab-srs';

export interface WordCounts {
  /** 現在到期的單字。 */
  due: number;
  /** 今天複習過幾次；到期的都做完、而且今天做過，就打勾。 */
  reviewed: number;
}
export const NO_WORDS: WordCounts = { due: 0, reviewed: 0 };

/** 讀不到、壞掉都是 0。 */
export async function readWordCounts(now: number = Date.now()): Promise<WordCounts> {
  try {
    const raw = localStorage.getItem(SRS_KEY);
    if (raw === null) return NO_WORDS;
    const srs = await import('../vocab/lib/srs');
    const s = srs.studySummary(srs.parseSrsState(raw, now).state, [], now);
    return { due: s.dueNow, reviewed: s.reviewsDone };
  } catch {
    return NO_WORDS;
  }
}
