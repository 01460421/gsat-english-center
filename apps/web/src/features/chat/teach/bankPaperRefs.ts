/**
 * 自組模擬考、加強卷的一題 → 題庫原本的那一題。卷面題號重新編過，閱讀還可能對調過某一題的兩個選項（mock/bank/letters.ts），
 * 所以題號與學生選的字母都要換回題組檔的；對不回去、題目已經遮住時不收，畫面就沒有按鈕。
 */
import type { ChatAbout } from '@gsat/shared';
import type { AnswerValue } from '../../exams/scoring';
import { bankSlotMappings } from '../../assistant/outcomeBuilders';
import type { BankPaper } from '../../mock/bank/buildExam';
import { aboutOf } from './chatAsk';
import { teachRefOfBank } from './teachRefs';

/** 卷面題號 → 依學生在卷面上的答案產生帶去聊天的內容。 */
export function bankPaperAbouts(
  paper: Pick<BankPaper, 'groups' | 'source' | 'letterSwaps' | 'tier' | 'layout'>,
): ReadonlyMap<string, (answer: AnswerValue | undefined) => ChatAbout | null> {
  const out = new Map<string, (answer: AnswerValue | undefined) => ChatAbout | null>();
  for (const slot of bankSlotMappings(paper)) {
    const file = paper.source.files[slot.key];
    if (!file || !('group' in file)) continue;
    const answerOfLabel = (label: string): string | null => {
      const q = file.group.questions.find((x) => x.label === label);
      return q?.mode === 'single_choice' ? q.answer : null;
    };
    for (const { label, display } of slot.questions) {
      const q = file.group.questions.find((x) => x.label === label);
      const ref = q ? teachRefOfBank(file, q) : null;
      if (ref === null) continue;
      // 對調的是第一題的兩個選項：自己的正解與另一題的正解。
      const pair = slot.swap?.[0] === label ? ([answerOfLabel(slot.swap[0]), answerOfLabel(slot.swap[1])] as const) : null;
      const original = (letter: string) => (pair === null ? letter : letter === pair[0] ? (pair[1] ?? letter) : letter === pair[1] ? (pair[0] ?? letter) : letter);
      out.set(display, (answer) => aboutOf(ref, typeof answer === 'string' && answer !== '' ? original(answer) : undefined));
    }
  }
  return out;
}
