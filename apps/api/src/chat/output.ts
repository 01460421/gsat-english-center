/**
 * 學習聊天的輸出後處理（docs/design/chat.md §1）：過濾（不當內容、HTML、網址、個資、截斷）→ D8（英文與國文的指紋、評分原則句型、
 * 短答）→ 機構名稱換成「官方」；連結代碼只留清單裡的。沒有用學習助手的 Cleaner：它每欄英文 ≤ 40 個單詞，不適合聊天裡的例句。
 */
import { CHAT_LIMITS, isChatLinkCode, type AssistSafetyFlag, type ChatLinkCode, type ChatReplyView } from '@gsat/shared';
import { d8Hit, type D8Fingerprints } from '../ai/d8';
import { FILTERED_PLACEHOLDER, replaceExamBoard, type OutputFilter } from '../ai/filter';
import { D8_HIDDEN_TEXT } from '../assist/output';
import { zhD8Hit, zhOfficialStyleHit, zhShortAnswerHit, type ZhFingerprints } from '../assist/subjects/chinese/d8';
import type { ChatOutput } from './schemas';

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

export interface ChatPostprocessed {
  view: ChatReplyView;
  safety: AssistSafetyFlag;
  /** 整則回覆都被換成固定文案（D8 或不當內容），學生沒有得到回答。 */
  hidden: boolean;
  meta: { filtered: number; d8_hidden: number; chips_dropped: number; links_dropped: number; exam_board_replaced: number };
}

/** 回 null：回覆是空的（當成格式不符，重試或退還）。 */
export function postprocessChat(data: ChatOutput, filter: OutputFilter, fp: D8Fingerprints, zh: ZhFingerprints): ChatPostprocessed | null {
  const meta: ChatPostprocessed['meta'] = { filtered: 0, d8_hidden: 0, chips_dropped: 0, links_dropped: 0, exam_board_replaced: 0 };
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
  return { view: { reply: board.text, chips, links, off_topic: false, ...flag }, safety, hidden: false, meta };
}
