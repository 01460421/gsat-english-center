/** 社會「只重寫錯的題」：沒做對的單選題與它們的題文、圖表，用原本的題目畫面再練一次。 */
import { scoreSocialPaper } from '@gsat/shared';
import { useCallback, useMemo } from 'react';
import { useContentWidth } from '../../lib/contentWidth';
import { useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { countRight, pickItems } from '../exams/redo/pick';
import { RetrySession } from '../exams/redo/RetrySession';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { submitSocialAttempt } from './attempt';
import { PaperSections, goToSocialItem, useSocialSections } from './components/PaperParts';
import type { SocialPaper } from './data';

/** paper 的題組看得到原本有幾題；picked 是挑過的。 */
function Body({ paper, picked, total }: { paper: SocialPaper; picked: SocialPaper; total: number }) {
  const store = useAttemptStore();
  const answered = useAttemptSelector((s) => Object.keys(s.answers).length);
  const bar = useSocialSections(picked.sections);
  // 固定的函式：每次重繪都換一個的話，工具列的計時會一直重新開始。
  const onSubmit = useCallback((reason: 'manual' | 'timeout') => submitSocialAttempt(store, picked, reason), [store, picked]);
  return (
    <>
      <PaperToolbar
        answered={answered}
        total={total}
        itemsLabel="選擇題"
        sections={bar.sections}
        currentId={bar.currentId}
        onJump={goToSocialItem}
        onSubmit={onSubmit}
      />
      <PaperSections paper={paper} sections={picked.sections} />
    </>
  );
}

export function SocialRetry({ paper, labels, onExit }: { paper: SocialPaper; labels: readonly string[]; onExit: () => void }) {
  useContentWidth('reading');
  const ids = labels.join('\n');
  const picked = useMemo(() => ({ ...paper, sections: pickItems(paper.sections, ids.split('\n')) }), [paper, ids]);
  return (
    <RetrySession paper={paper.id} total={labels.length} correct={(answers) => countRight(scoreSocialPaper(picked, answers).items)} onExit={onExit}>
      <Body paper={paper} picked={picked} total={labels.length} />
    </RetrySession>
  );
}
