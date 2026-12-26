/** 國綜「只重寫錯的題」：沒做對的選擇題與它們的選文，用原本的題目畫面再練一次。 */
import { scoreChinesePaper, type ChineseSection } from '@gsat/shared';
import { useCallback, useMemo } from 'react';
import { useContentWidth } from '../../lib/contentWidth';
import { useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { countRight, pickItems } from '../exams/redo/pick';
import { RetrySession } from '../exams/redo/RetrySession';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { answeredChoices, submitChineseAttempt } from './attempt';
import { PaperSections, goToChineseItem, useChineseSections } from './components/PaperParts';
import type { ChineseSet } from './sets';
import { SolutionsProvider } from './solutions';

function Body({ set, sections, total }: { set: ChineseSet; sections: readonly ChineseSection[]; total: number }) {
  const store = useAttemptStore();
  const answered = useAttemptSelector((s) => answeredChoices(s.answers));
  const bar = useChineseSections(sections);
  // 固定的函式：每次重繪都換一個的話，工具列的計時會一直重新開始。
  const onSubmit = useCallback((reason: 'manual' | 'timeout') => submitChineseAttempt(store, { sections: [...sections] }, reason), [store, sections]);
  return (
    <SolutionsProvider set={set}>
      <PaperToolbar
        answered={answered}
        total={total}
        itemsLabel="選擇題"
        sections={bar.sections}
        currentId={bar.currentId}
        onJump={goToChineseItem}
        onSubmit={onSubmit}
      />
      <PaperSections set={set} sections={sections} />
    </SolutionsProvider>
  );
}

export function ChineseRetry({ set, labels, onExit }: { set: ChineseSet; labels: readonly string[]; onExit: () => void }) {
  useContentWidth('wide');
  const ids = labels.join('\n');
  const sections = useMemo(() => pickItems(set.sections, ids.split('\n')), [set, ids]);
  return (
    <RetrySession paper={set.id} total={labels.length} correct={(answers) => countRight(scoreChinesePaper({ sections }, answers).items)} onExit={onExit}>
      <Body set={set} sections={sections} total={labels.length} />
    </RetrySession>
  );
}
