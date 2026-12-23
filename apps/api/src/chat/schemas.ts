/**
 * 學習聊天的請求本體與模型輸出的 schema（docs/design/chat.md §1）。
 * 模型輸出的規則同 assist/analysisSchemas.ts：每一欄必填、字數與項數的上限寫在 describe（超過由 output.ts 截斷）；連結代碼用字串，
 * 不認得的由 output.ts 丟掉，不因為多一個代碼就整則退還。
 */
import { ASSIST_SAFETY_FLAGS, CHAT_LIMITS, CHAT_MODES, CHAT_SUBJECTS } from '@gsat/shared';
import * as z from 'zod/v4';

/** 提問的粗略上限（字元；正規化、遮個資與精確的上限在 checkZhText）。 */
const text = z.string().max(2_000);
const mode = z.enum(CHAT_MODES);

/** POST /api/chat/threads。 */
export const createThreadSchema = z.object({ text, mode, subject: z.enum(CHAT_SUBJECTS) }).strict();
/** POST /api/chat/threads/:id/messages：subject 忽略（科目在開對話時決定）。 */
export const sendMessageSchema = z.object({ text, mode, subject: z.unknown().optional() }).strict();

export const chatOutputSchema = z.object({
  reply_zh: z.string().describe(`the reply to the student's new question; at most ${CHAT_LIMITS.replyMaxChars} characters`),
  chips_zh: z
    .array(z.string())
    .describe(`short questions the student might ask next, written from the student's point of view; at most ${CHAT_LIMITS.chipsMax} items, each at most ${CHAT_LIMITS.chipMaxChars} characters`),
  link_codes: z.array(z.string()).describe(`codes from the closed list of website pages; at most ${CHAT_LIMITS.linksMax} items; an empty array when no page helps`),
  off_topic: z.boolean().describe('true only if the request is not about the five GSAT subjects or how to study for them'),
  safety_flag: z.enum(ASSIST_SAFETY_FLAGS).describe('none unless something the student wrote suggests risk of self-harm or discloses abuse'),
});
export type ChatOutput = z.infer<typeof chatOutputSchema>;
