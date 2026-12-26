/**
 * 交卷之後的兩條路，五科共用：
 *   再寫一次        留下成績，回到開始畫面（onRedo 由各科的頁面做）
 *   只重寫錯的題    開在同一頁（?retry=1）：重新整理還在，手機的上一頁會回到成績
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { autoAnswers } from '../../study/pastPaper';
import { useAttemptSelector } from '../AttemptContext';
import type { AttemptState } from '../attempt';
import { switchView } from '../startView';
import type { Finished } from './history';
import { finishedOf } from './pick';
import { hasOwnWork, openRetry } from './redo';
import type { Redo } from './RedoParts';

export const RETRY_PARAM = 'retry';
type Outcomes = Parameters<typeof autoAnswers>[0];
export type Grade = (answers: AttemptState['answers']) => { earned: number; autoMax: number } & ({ items: Outcomes } | { outcomes: Outcomes });

/** 這次的成績、沒做對的題與每題的結果；還沒交卷是 null。source 是卷子，換了才重算。 */
function useFinished(source: object, grade: Grade): { finished: Finished; outcomes: Outcomes; state: AttemptState } | null {
  // 交卷之後狀態不再變，作答中每秒的計時也不會讓這裡重繪。
  const state = useAttemptSelector((s) => (s.submittedAt === null ? null : s));
  return useMemo(() => {
    if (!state) return null;
    const score = grade(state.answers);
    const outcomes = 'items' in score ? score.items : score.outcomes;
    return { finished: finishedOf(score, outcomes, state), outcomes, state };
  }, [source, state]);
}

export function useRedo({ paper, source, grade, selfKey, onRedo }: { paper: string; source: object; grade: Grade; /** 自評存在哪個鍵。 */ selfKey?: string; onRedo: (finished: Finished) => boolean }): {
  /** 交卷了才有。 */
  redo: Redo | null;
  /** 正在「只重寫錯的題」：要列哪幾題、怎麼回去。 */
  retry: { labels: readonly string[]; onExit: () => void } | null;
} {
  const done = useFinished(source, grade);
  const [params, setParams] = useSearchParams();
  // 還在作答時網址就有 ?retry=1（留下來的舊網址）：交卷後要先看到成績，不理它。
  const [ignored, setIgnored] = useState(done === null);
  const edit = (change: (p: URLSearchParams) => void) => (p: URLSearchParams) => {
    const next = new URLSearchParams(p);
    change(next);
    return next;
  };
  if (!done) return { redo: null, retry: null };
  const { finished, outcomes, state } = done;
  const start = state.startedAt;
  return {
    redo: {
      paper,
      start,
      finished,
      hasOwnWork: () => hasOwnWork(state.answers, outcomes, selfKey),
      onRedo: () => onRedo(finished),
      onRetry: () => {
        openRetry(paper, start);
        setIgnored(false);
        setParams(edit((p) => p.set(RETRY_PARAM, '1')));
      },
    },
    retry:
      !ignored && params.get(RETRY_PARAM) === '1' && finished.wrong.length > 0
        ? { labels: finished.wrong, onExit: () => switchView(() => setParams(edit((p) => p.delete(RETRY_PARAM)), { replace: true, flushSync: true })) }
        : null,
  };
}
