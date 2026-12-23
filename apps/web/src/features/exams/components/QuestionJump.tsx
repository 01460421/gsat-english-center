/**
 * 作答工具列的題號（docs/design/highlighter-redesign.md §4）：每一題的狀態、目前在寫哪一題，以及跳到某一題。
 * 目前的大題看畫面捲到哪裡；目前一題是焦點所在的那一題，焦點不在這個大題時看捲到哪一題，都沒有就是第一題還沒答的。
 */
import { useEffect, useMemo, useState } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { iterateQuestions, type Exam, type Question } from '../../../data/exams';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { paperIndex } from '../../mock/paperIndex';
import { useAttemptSelector } from '../AttemptContext';
import { questionTitle } from '../richText';
import { isAnswered, scoreQuestion, type AnswerValue } from '../scoring';
import type { AttemptBarSection } from './AttemptBar';
import { sectionAnchorId } from './Paper';
import { questionAnchorId } from './Questions';

/**
 * 回到某一題（題號、交卷確認列）：題目區塊（#q-題號）裡第一個能作答的元件；沒有題目區塊的題（文意選填、篇章結構、摘要句的空格）
 * 找標了 data-question 的空格或輸入框。先捲（置中，避開 sticky 工具列）、後聚焦。
 */
export function goToQuestion(label: string): void {
  const card = document.getElementById(questionAnchorId(label));
  const target =
    card?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])') ??
    card?.querySelector<HTMLElement>('button:not([disabled])') ??
    Array.from(document.querySelectorAll<HTMLElement>('main [data-question]')).find((el) => el.dataset['question'] === label) ??
    card;
  if (!target) return;
  scrollIntoPane(card ?? target, { block: 'center' });
  target.focus({ preventScroll: true });
}

/** 焦點所在的題號（題目區塊、空格、輸入框都標了 data-question）。 */
export function useFocusedQuestion(): string | null {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-question]') : null;
      if (el?.dataset['question']) setLabel(el.dataset['question']);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  return label;
}

export function stateOf(q: Question, answer: AnswerValue | undefined, showResult: boolean): QuestionStripState {
  if (showResult) {
    const outcome = scoreQuestion(q, answer);
    if (outcome.kind === 'auto') {
      if (outcome.status === 'correct' || outcome.status === 'all_credit') return 'correct';
      if (!isAnswered(answer)) return 'unanswered';
      return outcome.earned > 0 ? 'partial' : 'wrong';
    }
  }
  return isAnswered(answer) ? 'answered' : 'empty';
}

const isNumber = (label: string) => /^\d+$/.test(label);

/** results：交卷後的對錯由外層給（題庫練習的填充、簡答會自動判分）；沒給時選擇題用 scoreQuestion。 */
export function useQuestionSections(
  exam: Exam,
  results?: Readonly<Record<string, QuestionStripState>>,
): { sections: AttemptBarSection[]; currentId: string | null; currentSectionId: string | null } {
  const answers = useAttemptSelector((s) => s.answers);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const practice = useAttemptSelector((s) => s.mode === 'practice');
  const revealed = useAttemptSelector((s) => s.revealed);
  const focused = useFocusedQuestion();
  const index = paperIndex(exam);
  const sectionIds = useMemo(() => index.sections.map((s) => s.id), [index]);
  const scrolledSection = useCurrentItem(sectionIds, sectionAnchorId);
  const currentSection = index.sections.find((s) => s.id === scrolledSection) ?? index.sections[0];
  const scrolledQuestion = useCurrentItem(currentSection?.labels ?? [], questionAnchorId);
  const sections = useMemo(() => {
    const questions = new Map<string, Question>();
    for (const { question } of iterateQuestions(exam)) questions.set(question.label, question);
    return index.sections.map((s) => ({
      id: s.id,
      label: s.label,
      items: s.labels.flatMap((label) => {
        const q = questions.get(label);
        if (!q) return [];
        const show = submitted || (practice && revealed.includes(label));
        const state = results?.[label] ?? stateOf(q, answers[label], show);
        return [{ id: label, number: label, state, name: isNumber(label) ? undefined : questionTitle(label) }];
      }),
    }));
  }, [exam, index, answers, submitted, practice, revealed, results]);
  const here = sections.find((s) => s.id === currentSection?.id);
  const has = (label: string | null) => label !== null && (here?.items.some((i) => i.id === label) ?? false);
  const firstEmpty = submitted ? null : (here?.items.find((i) => i.state === 'empty')?.id ?? null);
  const currentId = has(focused) ? focused : has(scrolledQuestion) ? scrolledQuestion : firstEmpty;
  return { sections, currentId, currentSectionId: currentSection?.id ?? null };
}
