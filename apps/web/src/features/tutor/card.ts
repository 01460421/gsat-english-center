/** 題目卡用的純函式（docs/design/tutor.md §5）。 */
import { cleanTutorAnswer, missedOptions, statesNumber, tutorHintLeaks, type Tier, type TutorAnswer, type TutorAttempt, type TutorItem, type TutorMistake, type TutorResult } from '@gsat/shared';

/** 第一次錯時可以給的說明：選的那個選項的說明，裡面有正解的就不給（只寫「還不對」）。 */
export function safeNote(item: TutorItem, answer: TutorAnswer | null): string | null {
  if (typeof answer !== 'string' || item.mode !== 'single') return null;
  const note = item.option_notes[answer];
  if (!note || tutorHintLeaks(note, item).length > 0 || statesNumber(note, item)) return null;
  // 「應該是 (B)」「只有 (2) 才對」：點到正解的代號一律不給。
  return new RegExp(`[（(]\\s*${String(item.answer)}\\s*[)）]`).test(note) ? null : note;
}

export interface MultiLine {
  key: string;
  text: string;
}
/** 多選逐項說：「(2) 不該選」「(5) 漏選」。 */
export function multiMisses(item: TutorItem, answer: readonly string[]): MultiLine[] {
  const right = new Set(item.answer);
  return missedOptions(item, answer).map((key) => ({ key, text: right.has(key) ? `(${key}) 漏選` : `(${key}) 不該選` }));
}

/** 選項有站內標註時直接知道是哪一類錯；多選看第一個不該選的。 */
export function siteMistake(item: TutorItem, answer: TutorAnswer | null, result: TutorResult): TutorMistake | null {
  if (!item.option_mistakes || result === 'correct' || answer === null) return null;
  const wrong = item.mode === 'multi' && Array.isArray(answer) ? missedOptions(item, answer).filter((k) => answer.includes(k)) : [answer].flat();
  const kind = wrong.map((k) => item.option_mistakes![k]).find((k) => k !== undefined);
  return kind ? { kind, by: 'site' } : null;
}

/** 「(2) 指數相加」「(1)、(3)」「$\dfrac{9}{5}$」：答案那一行的文字；選填把格值代進算式。 */
export function answerText(item: TutorItem): string {
  if (item.mode === 'single') return `(${String(item.answer)}) ${item.options.find((o) => o.key === item.answer)?.text ?? ''}`.trim();
  if (item.mode === 'multi') return (item.answer as string[]).map((k) => `(${k})`).join('、');
  if (item.mode === 'cells') {
    let i = 0;
    return `$${(item.template ?? '').replace(/\\square/g, () => (item.answer as string[])[i++] ?? '')}$`;
  }
  return (item.answer as string[])[0] ?? '';
}
/** 存進紀錄的作答：學生打的字不存。 */
export const storedAnswer = (item: TutorItem, answer: TutorAnswer | null): TutorAnswer | null => (item.mode === 'short' || item.mode === 'self' ? null : cleanTutorAnswer(answer));

/** 答對但花太久：超過建議時間 1.5 倍（只在打開「記時間」時列）。 */
export const isSlow = (a: Pick<TutorAttempt, 'result' | 'secs'>, seconds: number): boolean => a.result === 'correct' && a.secs > seconds * 1.5;

const plain = (s: string): string => s.replace(/\$[^$]*\$/g, '').replace(/\*\*/g, '').replace(/[（(].*?[)）]/g, '').trim();
/** 這一題多難；和歷屆、題庫頁的「穩定基礎」不同字，這裡說的是題目。 */
export const TIER_BADGES: Readonly<Record<Tier, string>> = { basic: '基礎題', advanced: '進階題', top: '頂標題' };

/** 「公式什麼時候能用」：名詞出現在題目、講解或這題技能裡的那幾條，最多三條；沒有就不顯示這一段。 */
export function relatedEssentials<T extends { term: string; formula: string | null; condition: string | null }>(item: TutorItem, essentials: readonly T[], skillNames: readonly string[]): T[] {
  const text = `${item.stem} ${item.steps.join(' ')} ${skillNames.join(' ')}`;
  return essentials.filter((e) => (e.formula !== null || e.condition !== null) && plain(e.term).length >= 2 && text.includes(plain(e.term))).slice(0, 3);
}

const bare = (s: string): string => s.replace(/\[\[(?:FIG|TABLE):\d+\]\]/g, '').replace(/\[\[(\w+)\]\]/g, '($1)').replace(/<\/?[a-z]+>/gi, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
/** 選文的前幾個字；不切在公式中間。 */
function opening(passage: string, max: number): string {
  const text = bare(passage);
  if (text.length <= max) return text;
  let cut = text.slice(0, max);
  if ((cut.split('$').length - 1) % 2 === 1) cut = cut.slice(0, cut.lastIndexOf('$'));
  // 英文不切在單字中間。
  if (/[a-z]$/i.test(cut) && /^[a-z]/i.test(text.slice(cut.length))) cut = cut.replace(/\s\S*$/, '');
  return `${cut.trim()}…`;
}
/** 列在清單上：先寫這一題問什麼（同一組的好幾題才分得出來），再寫是哪一段選文的（不然好幾題都是「What is the passage mainly about?」）。 */
export function itemLines(item: Pick<TutorItem, 'passage' | 'stem'>): { ask: string; from: string | null } {
  return { ask: bare(item.stem), from: item.passage ? opening(item.passage, 40) : null };
}
/** 只有一行放得下時：選文開頭在前。 */
export function itemLabel(item: Pick<TutorItem, 'passage' | 'stem'>): string {
  const { ask, from } = itemLines(item);
  return from ? `「${from}」${ask}` : ask;
}

const MARKER = /[(（]([A-J1-9])[)）]/g;
/** 「(A) … (B) … (C) …」寫在同一行又很長時，一個選項一行；短的（「(A) 甲 (B) 乙」）與句子裡提到代號的不動。 */
export function splitOptions(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      // 公式裡的 f(1) 不是代號；「(1) ____」是選文的空格。
      const marks = [...line.matchAll(MARKER)].filter((m) => line.slice(0, m.index).split('$').length % 2 === 1);
      const first = marks[0];
      const inOrder = marks.every((m, i) => i === 0 || m[1]!.charCodeAt(0) === marks[i - 1]![1]!.charCodeAt(0) + 1);
      if (!first || marks.length < 3 || !inOrder || !['A', '1'].includes(first[1]!) || line.length - first.index < 40 || /[)）]\s*[_＿]{2}/.test(line)) return line;
      const parts = marks.map((m, i) => line.slice(m.index, marks[i + 1]?.index).trim());
      return [line.slice(0, first.index).trim(), ...parts].filter(Boolean).join('\n');
    })
    .join('\n');
}
