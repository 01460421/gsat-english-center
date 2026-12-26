/** 自然與分科「只重寫錯的題」：沒做對的選擇題與它們的題文、圖表，用原本的題目畫面再練一次。 */
import { scoreSciencePaper, type ScienceSection } from '@gsat/shared';
import { useCallback, useMemo } from 'react';
import { useContentWidth } from '../../lib/contentWidth';
import { useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { countRight, pickItems } from '../exams/redo/pick';
import { RetrySession } from '../exams/redo/RetrySession';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { submitScienceAttempt } from './attempt';
import { PaperSections, ReferenceBlock, ReferenceButton, goToScienceItem, useScienceSections } from './components/PaperParts';
import type { ScienceSet } from './sets';
import { SolutionsProvider } from './solutions';

function Body({ set, sections, total }: { set: ScienceSet; sections: readonly ScienceSection[]; total: number }) {
  const store = useAttemptStore();
  const answered = useAttemptSelector((s) => Object.keys(s.answers).length);
  const bar = useScienceSections(sections);
  // 固定的函式：每次重繪都換一個的話，工具列的計時會一直重新開始。
  const onSubmit = useCallback((reason: 'manual' | 'timeout') => submitScienceAttempt(store, { sections: [...sections] }, reason), [store, sections]);
  return (
    <SolutionsProvider set={set}>
      <PaperToolbar
        answered={answered}
        total={total}
        itemsLabel="選擇題"
        sections={bar.sections}
        currentId={bar.currentId}
        onJump={goToScienceItem}
        onSubmit={onSubmit}
        extra={set.reference && <ReferenceButton reference={set.reference} />}
        sheetTop={set.reference && <ReferenceButton reference={set.reference} inSheet />}
      />
      <ReferenceBlock reference={set.reference} />
      <PaperSections set={set} sections={sections} />
    </SolutionsProvider>
  );
}

export function ScienceRetry({ set, labels, onExit }: { set: ScienceSet; labels: readonly string[]; onExit: () => void }) {
  useContentWidth('reading');
  const ids = labels.join('\n');
  const sections = useMemo(() => pickItems(set.sections, ids.split('\n')), [set, ids]);
  return (
    <RetrySession paper={set.id} total={labels.length} correct={(answers) => countRight(scoreSciencePaper({ sections }, answers).items)} onExit={onExit}>
      <Body set={set} sections={sections} total={labels.length} />
    </RetrySession>
  );
}
