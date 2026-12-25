/**
 * 學習聊天的請求（docs/design/chat.md §1、§2）：每一輪都是單一 user 訊息，先前對話當成資料放進 <conversation>，不放進 assistant 角色。
 * 只送科目、回答方式、站內資料（teach/block.ts 組好的區塊）、先前對話與這一則提問；沒有帳號、成績或對話 id。
 * 學生打開「參考我的錯題」時多一個 <student_patterns>，只有各大題的作答與答錯次數。
 */
import { ASSIST_SECTION_LABELS, CHAT_LIMITS, CHAT_SUBJECT_LABELS, type AssistSection, type ChatAbout, type ChatLinkCode, type ChatMode, type ChatSubject, type ChatWeakSpot, type TeachRef } from '@gsat/shared';
import { outgoingJsonSchema, type ClaudeCallInput } from '../ai/client';
import { FILTERED_PLACEHOLDER, neutralizeTags } from '../ai/filter';
import { studentTextBlock, taskBlock } from '../ai/prompts/common';
import type { TaskConfig } from '../ai/tasks';
import { D8_HIDDEN_TEXT } from '../assist/output';
import { CHAT_TEMPLATE_VERSION, chatSystemText, type ChatPromptVersion } from './prompt';
import { chatOutputSchema } from './schemas';
import { estimateTokens, isUnitRef, type PreparedTeach, type TeachIntent } from './teach';

export interface ChatRound {
  question: string;
  reply: string;
  /** 那一輪學生問的題目。 */
  about?: ChatAbout | null;
  /** 那一輪附的練習題。 */
  item?: TeachRef | null;
}

/** 先前輪數附過的題目只寫代號：題目文字不存，模型也就看不到（系統提示有說明）。 */
function askedAbout(a: ChatAbout | null | undefined): string {
  if (!a) return '';
  const chosen = a.choice ?? a.answer?.join(', ');
  return ` (about website question ${a.ref}, ${chosen ? `student chose ${chosen}` : isUnitRef(a.ref) ? 'answer not recorded' : 'not answered yet'})`;
}

/** 先前對話：從最新往回取完整的輪，總長 ≤ limit 字元（超過就停，不切半輪），輸出舊到新。 */
export function chatConversationText(rounds: readonly ChatRound[], limit: number = CHAT_LIMITS.contextChars): string {
  const parts: string[] = [];
  let total = 0;
  for (const r of [...rounds].reverse()) {
    const hidden = r.reply === '' || r.reply === D8_HIDDEN_TEXT || r.reply === FILTERED_PLACEHOLDER;
    const part = `Student asked${askedAbout(r.about)}: ${r.question}\nTutor answered: ${hidden ? '(not shown to the student)' : r.reply}${r.item ? `\n(The website showed practice question ${r.item} under this reply.)` : ''}`;
    const size = part.length + (parts.length > 0 ? 2 : 0);
    if (total + size > limit) break;
    parts.unshift(part);
    total += size;
  }
  return parts.length > 0 ? parts.join('\n\n') : '(no earlier messages)';
}

/** 不能在對話裡作答、但網站有練習頁的大題。 */
const SECTION_PAGES: Partial<Record<AssistSection, ChatLinkCode>> = { word_bank: 'word_bank', structure: 'structure', mixed: 'mixed', translation: 'translation', composition: 'essay' };
/** 要人幫忙寫或改作文，不是要作文題目。 */
const WRITING_HELP = /(?:幫|替|教)[^，。！？,!?\n]{0,4}(?:寫|改|修)|怎麼(?:寫|改|開頭|結尾|收尾)|大綱|開頭|結尾|題目是/;

/**
 * 學生要題目（或點名一題）卻沒有候選時，請模型照實說，並指到有的那一頁。讀不到站內資料時也是這一句，所以只說「現在沒有」。
 * 只是提到年度（「113 學測的詞彙題難嗎」）沒有查題目，不能說網站沒有：改成提醒不要憑記憶說那一年的事。
 */
export function missedLine(intent: TeachIntent, question = ''): string | null {
  if (intent.no_items) return null;
  if (intent.want !== 'question' && intent.no === null) {
    return intent.years.length > 0
      ? 'Website lookup: the website did not look up exam data for this message. Do not state facts about a specific exam year from memory; if the student needs the papers, link code exams has the ones on this website.'
      : null;
  }
  const page = intent.section ? SECTION_PAGES[intent.section] : undefined;
  if (intent.section && page !== undefined && intent.no === null) {
    if (intent.section === 'composition' && WRITING_HELP.test(question)) return null;
    return `Website lookup: this chat cannot show ${ASSIST_SECTION_LABELS[intent.section]} questions, but the website has a practice page for them. Say so in one sentence and add link code ${page}, then help in another way.`;
  }
  const asked = [
    ...(intent.years.length > 0 ? [`exam year ${intent.years.join(', ')}`] : []),
    ...(intent.section ? [`section ${ASSIST_SECTION_LABELS[intent.section]}`] : []),
    ...(intent.no !== null ? [`question number ${intent.no}`] : []),
  ].join('; ');
  if (intent.no !== null) {
    return `Website lookup: the student named a question (${asked}), but this chat cannot open it right now. Do not guess what it says. Say so plainly in one sentence, add link code exams (the past papers on this website), and invite the student to paste the part they are unsure about.`;
  }
  return `Website lookup: the student wants a specific or new question${asked === '' ? '' : ` (${asked})`}, but the website has no matching question it can show in this chat right now. Say so plainly in one sentence${intent.years.length > 0 ? ', add link code exams (the past papers on this website)' : ''}, then help in another way.`;
}

/** 這一則有沒有站內資料可以用。 */
function dataLine(teach: Pick<PreparedTeach, 'block' | 'candidates'>, hasWeak: boolean): string {
  if (teach.block === '') return hasWeak ? 'Website data: only the counts in student_patterns. There is no practice question to choose from, so item_ref must be empty.' : 'Website data: none for this question.';
  return teach.candidates.length > 0 ? 'Website data: see the blocks below.' : 'Website data: see the blocks below. There is no practice question to choose from, so item_ref must be empty.';
}

/** 錯題次數：只有大題與數字。 */
function weakBlock(weak: readonly ChatWeakSpot[]): string | null {
  const lines = weak.filter((w) => w.total > 0).map((w) => `- ${w.section} (${ASSIST_SECTION_LABELS[w.section]}): ${w.wrong} wrong out of ${w.total} answered`);
  return lines.length > 0 ? `<student_patterns>\n${lines.join('\n')}\n</student_patterns>` : null;
}

export interface ChatRequest {
  subject: ChatSubject;
  mode: ChatMode;
  rounds: readonly ChatRound[];
  question: string;
  teach?: Pick<PreparedTeach, 'block' | 'candidates' | 'about' | 'intent' | 'unit'> | null;
  weak?: readonly ChatWeakSpot[];
  /** 送出時的提示版本（repo.ts 的 promptOf）；沒給是線上那一版。 */
  prompt?: ChatPromptVersion;
}

export function chatCallInput(tc: TaskConfig, r: ChatRequest): ClaudeCallInput {
  const spec = tc.calls[0]!;
  const version = r.prompt ?? CHAT_TEMPLATE_VERSION;
  const teach = r.teach ?? null;
  const missed = teach && teach.candidates.length === 0 && !teach.about && !teach.unit ? missedLine(teach.intent, r.question) : null;
  const weak = weakBlock(r.weak ?? []);
  return {
    task: tc.task,
    spec,
    timeoutMs: tc.timeoutMs,
    maxRetries: tc.maxRetries,
    system: chatSystemText(version),
    schema: chatOutputSchema,
    content: [
      taskBlock([`Subject: ${r.subject} (${CHAT_SUBJECT_LABELS[r.subject]}).`, `Mode: ${r.mode}.`, dataLine(teach ?? { block: '', candidates: [] }, weak !== null), missed]),
      ...(teach && teach.block !== '' ? [teach.block] : []),
      ...(weak !== null ? [weak] : []),
      `<conversation>\n${neutralizeTags(chatConversationText(r.rounds))}\n</conversation>`,
      studentTextBlock(r.question, { role: 'question' }),
    ].join('\n'),
    templateVersion: version,
  };
}

let schemaTokens: number | null = null;

/**
 * 這個請求的輸入大約幾個 tokens（系統提示＋輸出格式＋user 訊息；estimateTokens 是保守估計）。預扣的金額用 tasks.ts 的 inputTokensEstimate 算，
 * 超過就表示預扣不夠，不能送。
 */
export function chatInputTokens(input: ClaudeCallInput): number {
  schemaTokens ??= estimateTokens(JSON.stringify(outgoingJsonSchema(chatOutputSchema, { inlineRefs: true })));
  return estimateTokens(input.system) + schemaTokens + estimateTokens(typeof input.content === 'string' ? input.content : JSON.stringify(input.content));
}
