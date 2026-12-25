/** 非選擇題自評：給分點勾選的狀態（存在這台裝置），題目卡與成績共用。自然、國文都用這一個，只有儲存的鍵不同。 */
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SelfScore, SelfScores, SelfScoreStorage } from './selfScoreStorage';

interface SelfScoreApi {
  scores: SelfScores;
  /** null 是還沒評。 */
  set: (label: string, score: SelfScore | null) => void;
}

const SelfScoreContext = createContext<SelfScoreApi>({ scores: {}, set: () => undefined });

export function SelfScoreProvider({ storage, setId, children }: { storage: SelfScoreStorage; setId: string; children: ReactNode }) {
  const [scores, setScores] = useState<SelfScores>(() => storage.load(setId));
  const set = useCallback(
    (label: string, score: SelfScore | null) => {
      const patch = (from: SelfScores) => {
        const next: Record<string, SelfScore> = { ...from };
        if (score === null) delete next[label];
        else next[label] = score;
        return next;
      };
      // 從儲存裡最新的改：同一份卷子開在別的分頁時，那邊剛評的另一題不會被蓋掉。存不進去時只留在畫面上。
      const next = patch(storage.load(setId));
      if (storage.save(setId, next)) setScores(next);
      else setScores(patch);
    },
    [storage, setId],
  );
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === storage.key(setId) && e.newValue !== null) setScores(storage.load(setId));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storage, setId]);
  const value = useMemo(() => ({ scores, set }), [scores, set]);
  return <SelfScoreContext value={value}>{children}</SelfScoreContext>;
}

export function useSelfScores(): SelfScoreApi {
  return use(SelfScoreContext);
}
