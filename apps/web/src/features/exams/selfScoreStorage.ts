/** 非選擇題自評的本機儲存（自然、國文共用，只有鍵不同）。作答紀錄在交卷或看答案後已經鎖住，所以分開存。 */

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

export interface SelfScoreStorage {
  key(id: string): string;
  load(id: string): SelfScores;
  /** 存不進去（無痕模式、空間滿）回傳 false。 */
  save(id: string, scores: SelfScores): boolean;
}

export function selfScoreStorage(key: (id: string) => string): SelfScoreStorage {
  return {
    key,
    load(id) {
      try {
        const raw: unknown = JSON.parse(window.localStorage.getItem(key(id)) ?? '{}');
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
        return Object.fromEntries(Object.entries(raw).filter((e): e is [string, SelfScore] => isSelfScore(e[1])));
      } catch {
        return {};
      }
    },
    save(id, scores) {
      try {
        window.localStorage.setItem(key(id), JSON.stringify(scores));
        return true;
      } catch {
        return false;
      }
    },
  };
}
