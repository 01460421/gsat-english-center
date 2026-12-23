/**
 * 學習聊天的輸出後處理（docs/design/chat.md §1）：過濾（不當內容、HTML、網址、個資、截斷）→ D8（英文與國文的指紋、評分原則句型、
 * 短答）→ 機構名稱換成「官方」；連結代碼只留清單裡的；item_ref 只認這一輪給模型看的
 * 候選，而且回覆不能先說出那一題的答案。沒有用學習助手的 Cleaner：它每欄英文 ≤ 40 個單詞，不適合聊天裡的例句。
 */
import { CHAT_LIMITS, isChatLinkCode, type AssistSafetyFlag, type ChatLinkCode, type ChatReplyView, type TeachRef } from '@gsat/shared';
import { d8Hit, type D8Fingerprints } from '../ai/d8';
import { FILTERED_PLACEHOLDER, replaceExamBoard, type OutputFilter } from '../ai/filter';
import { D8_HIDDEN_TEXT } from '../assist/output';
import { zhD8Hit, zhOfficialStyleHit, zhShortAnswerHit, type ZhFingerprints } from '../assist/subjects/chinese/d8';
import type { ChatOutput } from './schemas';
import { resolveItemRef, type TeachCandidate } from './teach';

/** 離題時的固定回覆。 */
export const CHAT_OFF_TOPIC_TEXT = '這裡只回答學測五科與讀書方法的問題，換一個和課業有關的問題試試看。';

/**
 * 過濾器會剝掉像 HTML 的片段：$a<b$ 與後面的 > 之間會整段不見。公式裡的 <，以及後面不像標籤的 <，補一個空白就不會被剝掉。
 */
export function protectLessThan(text: string): string {
  return text
    .replace(/\$[^$\n]+\$/g, (math) => math.replace(/<(?=[a-zA-Z/])/g, '< '))
    .replace(/<(?=[a-zA-Z])(?![a-zA-Z][a-zA-Z0-9-]*(?:\s*\/?>|\s+[a-zA-Z-]+\s*=))/g, '< ');
}

/** 任一份指紋或句型命中；另外比對一次拿掉 **、$ 的副本（標記插在中間時窗口會斷開）。 */
function d8(text: string, fp: D8Fingerprints, zh: ZhFingerprints): boolean {
  return [text, text.replace(/\*\*|\$/g, '')].some((t) => d8Hit(t, fp) || zhD8Hit(t, zh) || zhOfficialStyleHit(t) || zhShortAnswerHit(t, zh));
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 文字裡有沒有直接說出附上那一題的答案（正確選項的字母，或選項的整段文字）。模型不知道答案（區塊裡沒有），但可能自己推出來；說出來的話
 * 那一題就不用練了，所以不附。只認「答案是 B」「正解：B」「要選 B」「(B) 才對」這類明確的說法；寧可少附一題，不改回覆的文字。
 */
export function statesAnswer(text: string, item: Pick<TeachCandidate, 'answer' | 'options'>): boolean {
  const t = text.normalize('NFKC').replace(/[*$「」『』"'“”‘’]/g, '').replace(/\s+/g, ' ');
  const letter = `\\(? ?${escapeRe(item.answer)} ?\\)?(?![A-Za-z])`;
  const content = escapeRe((item.options[item.answer] ?? '').normalize('NFKC').replace(/[*$「」『』"'“”‘’]/g, '').replace(/\s+/g, ' ').trim());
  const target = content === '' ? letter : `(?:${letter}|(?:\\(? ?[A-Z] ?\\) ?)?${content}(?![A-Za-z]))`;
  const lead = '(?:(?:正確)?答案|正解|正確(?:的)?選項|\\b(?:correct )?(?:answer|option))(?:就|應該|應|會)?(?: ?(?:是|為|選|:|is|=))+ ?';
  const choose = '(?:應該|應|要|該|就|可以|直接|故|所以|因此)選(?:擇)? ?:? ?';
  const right = `\\( ?${escapeRe(item.answer)} ?\\) ?(?:才|就)?(?:是|為)?(?:對的?|正確|正解|答案|最適合|最符合)`;
  return new RegExp(`(?:${lead}|${choose})${target}|${right}`, 'i').test(t);
}

export interface ChatPostprocessed {
  view: ChatReplyView;
  safety: AssistSafetyFlag;
  /** 整則回覆都被換成固定文案（D8 或不當內容），學生沒有得到回答。 */
  hidden: boolean;
  meta: { filtered: number; d8_hidden: number; chips_dropped: number; links_dropped: number; items_dropped: number; exam_board_replaced: number };
}

/** candidates 是這一次請求給模型看的候選題。回 null：回覆是空的（當成格式不符，重試或退還）。 */
export function postprocessChat(data: ChatOutput, filter: OutputFilter, fp: D8Fingerprints, zh: ZhFingerprints, candidates: readonly TeachCandidate[] = []): ChatPostprocessed | null {
  const meta: ChatPostprocessed['meta'] = { filtered: 0, d8_hidden: 0, chips_dropped: 0, links_dropped: 0, items_dropped: 0, exam_board_replaced: 0 };
  const safety = data.safety_flag;
  const flag = safety === 'none' ? {} : { safety_flag: safety };
  // 有身心安全疑慮時不用離題的固定回覆蓋掉模型的關心。
  const offTopic = data.off_topic && safety === 'none';
  if (offTopic) return { view: { reply: CHAT_OFF_TOPIC_TEXT, chips: [], links: [], off_topic: true }, safety, hidden: false, meta };

  const only = (reply: string): ChatPostprocessed => ({ view: { reply, chips: [], links: [], off_topic: false, ...flag }, safety, hidden: true, meta });
  const filtered = filter.text(protectLessThan(data.reply_zh), CHAT_LIMITS.replyMaxChars);
  if (filtered === '') return null;
  if (filtered === FILTERED_PLACEHOLDER) {
    meta.filtered += 1;
    return only(filtered);
  }
  if (d8(filtered, fp, zh)) {
    meta.d8_hidden += 1;
    return only(D8_HIDDEN_TEXT);
  }
  const board = replaceExamBoard(filtered);
  meta.exam_board_replaced += board.replaced;

  const chips: string[] = [];
  for (const raw of data.chips_zh) {
    const chip = replaceExamBoard(filter.text(protectLessThan(raw).replace(/\s+/g, ' '), CHAT_LIMITS.chipMaxChars)).text;
    if (chip === '' || chip === FILTERED_PLACEHOLDER || chips.includes(chip) || chips.length >= CHAT_LIMITS.chipsMax || d8(chip, fp, zh)) meta.chips_dropped += 1;
    else chips.push(chip);
  }
  const links: ChatLinkCode[] = [];
  for (const code of data.link_codes) {
    if (!isChatLinkCode(code) || links.includes(code) || links.length >= CHAT_LIMITS.linksMax) meta.links_dropped += 1;
    else links.push(code);
  }
  // 不在候選裡的代號、會先說出答案的題目：不附，文字照常顯示。有身心安全疑慮時不附題目。
  const ref: TeachRef | null = resolveItemRef(data.item_ref, candidates);
  const item = candidates.find((c) => c.ref === ref);
  const shown = item !== undefined && safety === 'none' && !statesAnswer([board.text, ...chips].join('\n'), item);
  if (data.item_ref.trim() !== '' && !shown) meta.items_dropped += 1;
  return { view: { reply: board.text, chips, links, ...(shown ? { item_ref: item.ref } : {}), off_topic: false, ...flag }, safety, hidden: false, meta };
}
