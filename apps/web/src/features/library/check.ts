/** 給學生看的寫法（純函式）：查證紀錄、卡片正面遮住答案。 */
import type { LibraryCheck, WordForm } from './data';

const day = (d: string): string => d.replaceAll('-', '/');

/** 查證紀錄寫成的句子：只寫資料裡真的有的紀錄（測試逐項比對）。 */
export function checkLines(check: LibraryCheck, questions: number): string[] {
  const out: string[] = [];
  if (check.text)
    out.push(
      check.text.method === 'corpus' ? `原文和本站收錄的公版全文逐字相同（${day(check.text.date)} 比對）`
      : check.text.method === 'two_sources' ? `原文和兩個來源對照過（${day(check.text.date)}）`
      : '文章是本站自己寫的，沒有原文可以比對',
    );
  if (check.readings) out.push(`讀音查過${check.readings.refs.join('、')}（${day(check.readings.date)}）`);
  if (check.facts > 0) out.push(`${check.facts} 項說法記了出處`);
  if (questions > 0) {
    if (check.solves > 0) out.push(`題目有 ${check.solves} 次不看答案的作答紀錄（由 AI 作答，不是老師）${check.edited ? '；其中有題目在作答前後改過文字' : ''}`);
    else out.push('題目還沒有不看答案的作答紀錄');
    if (check.solves > 0 && check.partial) out.push('其中一部分題目，另外有人不看答案再做過一次（也是 AI 作答）');
    if (check.solves > 0 && check.more_solving) out.push('題目還需要另一次獨立作答');
  }
  if (check.self_solves > 0) out.push(`快速卡的問題有 ${check.self_solves} 次不看答案的作答紀錄（由 AI 作答，不是老師）`);
  out.push(check.teacher ? `${check.teacher.role}看過（${day(check.teacher.date)}）` : '還沒有老師審查');
  return out;
}

/** 卡片正面的解釋不能出現答案：這一組的每一個字都換成○（「只用在『○○』」）。 */
export function maskMembers(c: Pick<WordForm, 'members'>, meaning: string): string {
  const chars = new Set(c.members.flatMap((m) => [...m.char]));
  return [...meaning].map((x) => (chars.has(x) ? '○' : x)).join('');
}
