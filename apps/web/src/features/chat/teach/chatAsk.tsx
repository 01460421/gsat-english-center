/**
 * 檢討畫面的「用聊天問這題」（docs/design/chat-teaching.md §3 第 4 點）：接在題目回饋下方（QuestionExtras 的 renderAfterFeedback，
 * 看得到答案之後才會畫）。只帶題目代號與選項到 /chat，按了不會送出任何東西給 AI。
 * 聊天不能作答的題、對不回原題的題、授權不含 AI 的出版社題：about 是 null，不顯示按鈕。
 */
import type { ChatAbout, TeachRef } from '@gsat/shared';
import { MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import type { Exam, Question } from '../../../data/exams';
import type { QuestionExtras } from '../../exams/QuestionExtras';
import type { AnswerValue } from '../../exams/scoring';
import { useChatOpen } from '../lib/access';
import { teachRefOfExam } from './teachRefs';

export function ChatAskLink({ about, label }: { about: ChatAbout | null; label: string }) {
  const open = useChatOpen();
  if (!open || about === null) return null;
  return (
    <div className="mt-3">
      <Link to="/chat" state={{ chatAbout: about }} aria-label={`用聊天問這題：第 ${label} 題`} className={btn('secondary', 'sm')}>
        <MessageCircle aria-hidden="true" className="size-4" />
        用聊天問這題
      </Link>
    </div>
  );
}

/** 題目代號＋學生的答案 → 帶去聊天的內容；沒作答是 null。 */
export function aboutOf(ref: TeachRef | null, answer: AnswerValue | undefined): ChatAbout | null {
  return ref === null ? null : { ref, choice: typeof answer === 'string' && answer !== '' ? answer : null };
}

/** 歷屆試題的每一題 → 代號。用題目物件當鍵：舊卷不同大題的題號會重複。 */
export function examTeachRefs(exam: Exam): ReadonlyMap<Question, TeachRef> {
  const out = new Map<Question, TeachRef>();
  for (const section of exam.sections) {
    for (const group of section.groups) {
      for (const q of group.questions) {
        const ref = teachRefOfExam(exam.id, section, group, q);
        if (ref) out.set(q, ref);
      }
    }
  }
  return out;
}

/** 在原本的擴充點後面接上按鈕（原本的內容照舊）。 */
export function withChatAsk<T extends QuestionExtras>(extras: T, refs: ReadonlyMap<Question, TeachRef>): T {
  return {
    ...extras,
    renderAfterFeedback: (q, answer) => (
      <>
        {extras.renderAfterFeedback?.(q, answer)}
        <ChatAskLink about={aboutOf(refs.get(q) ?? null, answer)} label={q.label} />
      </>
    ),
  };
}
