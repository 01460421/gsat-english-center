/**
 * 學習聊天的請求（docs/design/chat.md §1、§2）：每一輪都是單一 user 訊息，先前對話當成資料放進 <conversation>，不放進 assistant 角色。
 * 只送科目、回答方式、先前對話與這一則提問；沒有帳號、成績或對話 id。
 */
import { CHAT_LIMITS, CHAT_SUBJECT_LABELS, type ChatMode, type ChatSubject } from '@gsat/shared';
import type { ClaudeCallInput } from '../ai/client';
import { FILTERED_PLACEHOLDER, neutralizeTags } from '../ai/filter';
import { studentTextBlock, taskBlock } from '../ai/prompts/common';
import type { TaskConfig } from '../ai/tasks';
import { D8_HIDDEN_TEXT } from '../assist/output';
import { CHAT_TEMPLATE_VERSION, chatSystemText } from './prompt';
import { chatOutputSchema } from './schemas';

export interface ChatRound {
  question: string;
  reply: string;
}

/** 先前對話：從最新往回取完整的輪，總長 ≤ limit 字元（超過就停，不切半輪），輸出舊到新。 */
export function chatConversationText(rounds: readonly ChatRound[], limit: number = CHAT_LIMITS.contextChars): string {
  const parts: string[] = [];
  let total = 0;
  for (const r of [...rounds].reverse()) {
    const hidden = r.reply === '' || r.reply === D8_HIDDEN_TEXT || r.reply === FILTERED_PLACEHOLDER;
    const part = `Student asked: ${r.question}\nTutor answered: ${hidden ? '(not shown to the student)' : r.reply}`;
    const size = part.length + (parts.length > 0 ? 2 : 0);
    if (total + size > limit) break;
    parts.unshift(part);
    total += size;
  }
  return parts.length > 0 ? parts.join('\n\n') : '(no earlier messages)';
}

export function chatCallInput(tc: TaskConfig, r: { subject: ChatSubject; mode: ChatMode; rounds: readonly ChatRound[]; question: string }): ClaudeCallInput {
  const spec = tc.calls[0]!;
  return {
    task: tc.task,
    spec,
    timeoutMs: tc.timeoutMs,
    maxRetries: tc.maxRetries,
    system: chatSystemText(),
    schema: chatOutputSchema,
    content: [
      taskBlock([`Subject: ${r.subject} (${CHAT_SUBJECT_LABELS[r.subject]}).`, `Mode: ${r.mode}.`]),
      `<conversation>\n${neutralizeTags(chatConversationText(r.rounds))}\n</conversation>`,
      studentTextBlock(r.question, { role: 'question' }),
    ].join('\n'),
    templateVersion: CHAT_TEMPLATE_VERSION,
  };
}
