/**
 * 學習聊天的請求本體與模型輸出的 schema（docs/design/chat.md §1）。
 * 模型輸出的規則同 assist/analysisSchemas.ts：每一欄必填、字數與項數的上限寫在 describe（超過由 output.ts 截斷）；連結代碼用字串，
 * 不認得的由 output.ts 丟掉，不因為多一個代碼就整則退還。item_ref 也是必填的字串，不附題目時是空字串（同 teach/block.ts 的說明）。
 */
import { ASSIST_SAFETY_FLAGS, ASSIST_SECTIONS, CHAT_LIMITS, CHAT_MODES, CHAT_SUBJECTS, CHAT_WEAK_MAX, isTeachRef, TUTOR_ANSWER_ITEMS_MAX, type ChatAbout } from '@gsat/shared';
import * as z from 'zod/v4';
import { isUnitRef } from './teach/unit';

/** 提問的粗略上限（字元；正規化、遮個資與精確的上限在 checkZhText）。 */
const text = z.string().max(2_000);
const mode = z.enum(CHAT_MODES);

/** 學生正在問的那一題：只收代號與選項字母，題目文字由 Worker 自己讀。 */
const about = z.object({ ref: z.string().max(100).refine(isTeachRef), choice: z.string().regex(/^[A-Z]$/).nullable() }).strict();
/**
 * 單元題（docs/design/tutor.md §9；只有 AI_TUTOR 對這位學生開放時才收）：單選送 choice，多選送 answer（choice 是 null）；數學的選項代號是數字。
 * 選填、簡答與自評題兩個都不送。answer 排序、去掉重複再存，同一組選項不同順序算同一則提問。
 */
const option = z.string().regex(/^[A-Z1-9]$/);
const unitAbout = z
  .object({ ref: z.string().max(100).refine(isUnitRef), choice: option.nullable(), answer: z.array(option).min(1).max(TUTOR_ANSWER_ITEMS_MAX).optional(), rev: z.string().regex(/^[0-9a-f]{8}$/).optional() })
  .strict()
  .refine((a) => a.answer === undefined || a.choice === null)
  .transform((a): ChatAbout => ({ ref: a.ref, choice: a.choice, ...(a.answer ? { answer: [...new Set(a.answer)].sort() } : {}), ...(a.rev ? { rev: a.rev } : {}) }));
/** 錯題摘要：只有大題與次數；同一大題只能一筆。 */
const weak = z
  .array(
    z
      .object({ section: z.enum(ASSIST_SECTIONS), total: z.number().int().min(0).max(99_999), wrong: z.number().int().min(0).max(99_999) })
      .strict()
      .refine((w) => w.wrong <= w.total),
  )
  .max(CHAT_WEAK_MAX)
  .refine((list) => new Set(list.map((w) => w.section)).size === list.length);
const teach = { about: about.optional(), weak: weak.optional() };
const tutorTeach = { about: z.union([about, unitAbout]).optional(), weak: weak.optional() };

/** POST /api/chat/threads。 */
export const createThreadSchema = z.object({ text, mode, subject: z.enum(CHAT_SUBJECTS), ...teach }).strict();
/** 同上，另外收單元題。 */
export const createThreadTutorSchema = z.object({ text, mode, subject: z.enum(CHAT_SUBJECTS), ...tutorTeach }).strict();
/** POST /api/chat/threads/:id/messages：subject 忽略（科目在開對話時決定）。 */
export const sendMessageSchema = z.object({ text, mode, subject: z.unknown().optional(), ...teach }).strict();
export const sendMessageTutorSchema = z.object({ text, mode, subject: z.unknown().optional(), ...tutorTeach }).strict();

export const chatOutputSchema = z.object({
  reply_zh: z.string().describe(`the reply to the student's new question; at most ${CHAT_LIMITS.replyMaxChars} characters`),
  chips_zh: z
    .array(z.string())
    .describe(`short questions the student might ask next, written from the student's point of view; at most ${CHAT_LIMITS.chipsMax} items, each at most ${CHAT_LIMITS.chipMaxChars} characters`),
  link_codes: z.array(z.string()).describe(`codes from the closed list of website pages; at most ${CHAT_LIMITS.linksMax} items; an empty array when no page helps`),
  item_ref: z.string().describe('the exact id of the one practice question to show under the reply, copied from <practice_candidates>; an empty string when none is shown'),
  off_topic: z.boolean().describe('true only if the request is not about the five GSAT subjects or how to study for them; exam stress, motivation, sleep and time management count as studying'),
  safety_flag: z.enum(ASSIST_SAFETY_FLAGS).describe('none unless something the student wrote suggests risk of self-harm or discloses abuse'),
});
export type ChatOutput = z.infer<typeof chatOutputSchema>;
