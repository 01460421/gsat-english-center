/** 數學卷子的工具列：已答題數與交卷計分；畫面與計時在 PaperToolbar。 */
import { isMathAnswered, mathItems, scoreMathPaper } from '@gsat/shared';
import { useCallback } from 'react';
import type { MathPaper } from '../../../data/math';
import { useAttemptSelector, useAttemptStore } from '../../exams/AttemptContext';
import type { AttemptStore } from '../../exams/attempt';
import { goToMathItem, useMathSections } from './PaperParts';
import { PaperToolbar } from './PaperToolbar';

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitMathAttempt(store: AttemptStore, paper: MathPaper, reason: 'manual' | 'timeout'): void {
  store.submit(reason, (answers) => {
    const score = scoreMathPaper(paper, answers);
    return { earned: score.earned, autoMax: score.autoMax };
  });
}

export function MathToolbar({ paper, onSubmitted }: { paper: MathPaper; onSubmitted: () => void }) {
  const store = useAttemptStore();
  const answers = useAttemptSelector((s) => s.answers);
  const { sections, currentId } = useMathSections(paper);
  const items = mathItems(paper).filter((i) => i.type !== 'constructed');
  const answered = items.filter((i) => isMathAnswered(i, answers[i.label])).length;
  const onSubmit = useCallback(
    (reason: 'manual' | 'timeout') => {
      submitMathAttempt(store, paper, reason);
      onSubmitted();
    },
    [store, paper, onSubmitted],
  );
  return <PaperToolbar answered={answered} total={items.length} itemsLabel="選擇（填）題" sections={sections} currentId={currentId} onJump={goToMathItem} onSubmit={onSubmit} />;
}
