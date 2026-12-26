/**
 * 英文「只重寫錯的題」：沒做對的選擇題與它們的選文，用原本的題目畫面再練一次。
 * 綜合測驗、文意選填、篇章結構的選文照原樣，不用重寫的空格只留題號。
 */
import { useMemo } from 'react';
import type { Exam } from '../../data/exams';
import { useContentWidth } from '../../lib/contentWidth';
import { ExamToolbar } from './components/ExamToolbar';
import { ExamPaper } from './components/Paper';
import { ExamContext } from './ExamContext';
import { countRight } from './redo/pick';
import { RetrySession } from './redo/RetrySession';
import { scoreExam } from './scoring';

export function pickQuestions(exam: Exam, labels: readonly string[]): Exam {
  const keep = new Set(labels);
  const sections = exam.sections.flatMap((s) => {
    const groups = s.groups.flatMap((g) => {
      const questions = g.questions.filter((q) => keep.has(q.label));
      return questions.length > 0 ? [{ ...g, questions }] : [];
    });
    return groups.length > 0 ? [{ ...s, groups }] : [];
  });
  return { ...exam, sections };
}

export function ExamRetry({ exam, labels, onExit }: { exam: Exam; labels: readonly string[]; onExit: () => void }) {
  useContentWidth('wide');
  const ids = labels.join('\n');
  const picked = useMemo(() => pickQuestions(exam, ids.split('\n')), [exam, ids]);
  return (
    <ExamContext value={picked}>
      <RetrySession paper={exam.id} total={labels.length} correct={(answers) => countRight(scoreExam(picked, answers).outcomes)} onExit={onExit}>
        <ExamToolbar exam={picked} />
        <ExamPaper />
      </RetrySession>
    </ExamContext>
  );
}
