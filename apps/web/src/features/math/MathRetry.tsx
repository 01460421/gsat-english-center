/** 數學「只重寫錯的題」：沒做對的選擇（填）題與它們的題組說明，用原本的題目畫面再練一次。 */
import { scoreMathPaper } from '@gsat/shared';
import { useMemo } from 'react';
import type { MathPaper } from '../../data/math';
import { useContentWidth } from '../../lib/contentWidth';
import { countRight, pickItems } from '../exams/redo/pick';
import { RetrySession } from '../exams/redo/RetrySession';
import { MathToolbar } from './components/MathToolbar';
import { PaperSections, ReferenceFormulas } from './components/PaperParts';
import { SolutionsProvider } from './solutions';

const NOOP = () => undefined;

export function MathRetry({ paper, labels, onExit }: { paper: MathPaper; labels: readonly string[]; onExit: () => void }) {
  useContentWidth('reading');
  const ids = labels.join('\n');
  const picked = useMemo(() => ({ ...paper, sections: pickItems(paper.sections, ids.split('\n')) }), [paper, ids]);
  return (
    <RetrySession paper={paper.id} total={labels.length} correct={(answers) => countRight(scoreMathPaper(picked, answers).items)} onExit={onExit}>
      <MathToolbar paper={picked} onSubmitted={NOOP} />
      <ReferenceFormulas paper={paper} />
      <SolutionsProvider paperId={paper.id}>
        <PaperSections paper={picked} />
      </SolutionsProvider>
    </RetrySession>
  );
}
