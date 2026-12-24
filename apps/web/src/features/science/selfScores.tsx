/** 非選擇題自評：給分點勾選的狀態（存在這台裝置），題目卡與成績共用。 */
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { loadSelfScores, saveSelfScores, type SelfScore, type SelfScores } from './attempt';

interface SelfScoreApi {
  scores: SelfScores;
  /** null 是還沒評。 */
  set: (label: string, score: SelfScore | null) => void;
}

const SelfScoreContext = createContext<SelfScoreApi>({ scores: {}, set: () => undefined });

export function SelfScoreProvider({ setId, children }: { setId: string; children: ReactNode }) {
  const [scores, setScores] = useState<SelfScores>(() => loadSelfScores(setId));
  const set = useCallback(
    (label: string, score: SelfScore | null) => {
      setScores((prev) => {
        const next: Record<string, SelfScore> = { ...prev };
        if (score === null) delete next[label];
        else next[label] = score;
        saveSelfScores(setId, next);
        return next;
      });
    },
    [setId],
  );
  const value = useMemo(() => ({ scores, set }), [scores, set]);
  return <SelfScoreContext value={value}>{children}</SelfScoreContext>;
}

export function useSelfScores(): SelfScoreApi {
  return use(SelfScoreContext);
}
