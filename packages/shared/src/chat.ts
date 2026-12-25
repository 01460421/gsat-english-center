/**
 * 學習聊天（docs/design/chat.md）：網站與 Worker 共用的上限、連結代碼與 API 型別。
 *
 * 一段對話＝assist_cases 的一列（source 與 kind 都是 'chat'），一則提問＋回覆＝assist_turns 的一列（kind 'followup'、
 * meta_json.task＝'chat'）。沿用既有的表，不做結構遷移（12/18–1/23 凍結期）；匯出、刪除帳號、到期清理一併沿用。
 */
import type { ChatAbout, TeachRef } from './chat-teach';
import type { AssistSection } from './assist';
import type { AiRefundReason } from './writing';

/** assist_cases 的 source 與 kind、assist_turns 的 meta_json.task（不放進 ASSIST_SOURCES：學習助手的頁面不認得這種案例）。 */
export const CHAT_SOURCE = 'chat';
export const CHAT_TURN_TASK = 'chat';

export const CHAT_LIMITS = {
  /** 一則提問的字元上限（assist_turns.input_text 的 CHECK 是 500）。 */
  messageMaxChars: 500,
  /** 一段對話最多幾輪成功的回覆；滿了請學生開新對話。 */
  roundsPerThread: 20,
  /** 送給 AI 的先前對話最多幾個字元（從最新往回取完整的輪）。 */
  contextChars: 4_000,
  titleMaxChars: 40,
  /** 模型輸出的上限（Worker 截斷用同一份）。 */
  replyMaxChars: 1_200,
  chipsMax: 3,
  chipMaxChars: 30,
  linksMax: 2,
  pageSize: 20,
} as const;

export const CHAT_SUBJECTS = ['english', 'chinese', 'math', 'social', 'science', 'study'] as const;
export type ChatSubject = (typeof CHAT_SUBJECTS)[number];
export const CHAT_SUBJECT_LABELS: Record<ChatSubject, string> = {
  english: '英文',
  chinese: '國文',
  math: '數學',
  social: '社會',
  science: '自然',
  study: '讀書方法',
};

/** 回答方式：引導（先給提示、反問，不直接說答案）／直接講解。 */
export const CHAT_MODES = ['guide', 'explain'] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

/**
 * 回覆可以附的站內連結：模型只選代碼，路徑與文字由程式決定，所以不會出現編造的網址。
 */
export const CHAT_LINKS = {
  words: { path: '/words', label: '查單字' },
  words_daily: { path: '/words?tab=study', label: '每日單字' },
  vocabulary: { path: '/vocabulary', label: '練詞彙題' },
  cloze: { path: '/cloze', label: '練綜合測驗' },
  word_bank: { path: '/word-bank', label: '練文意選填' },
  structure: { path: '/structure', label: '練篇章結構' },
  reading: { path: '/reading', label: '練閱讀測驗' },
  mixed: { path: '/mixed', label: '練混合題' },
  translation: { path: '/writing/translation', label: '寫中譯英' },
  essay: { path: '/writing/essay', label: '寫英文作文' },
  exams: { path: '/exams', label: '做歷屆試題' },
  mock: { path: '/mock', label: '做模擬考' },
  math: { path: '/math', label: '做數學歷屆試題' },
  math_units: { path: '/math/units', label: '依單元練數學' },
  chinese: { path: '/chinese', label: '做國文歷屆試題' },
  social: { path: '/social', label: '做社會歷屆試題' },
  science: { path: '/science', label: '做自然歷屆試題' },
  physics: { path: '/science?subject=physics', label: '做分科物理歷屆試題' },
  chemistry: { path: '/science?subject=chemistry', label: '做分科化學歷屆試題' },
  biology: { path: '/science?subject=biology', label: '做分科生物歷屆試題' },
  assistant_new: { path: '/assistant/new', label: '貼上整題問解析' },
} as const satisfies Record<string, { path: string; label: string }>;
export type ChatLinkCode = keyof typeof CHAT_LINKS;
export const CHAT_LINK_CODES = Object.keys(CHAT_LINKS) as [ChatLinkCode, ...ChatLinkCode[]];
export function isChatLinkCode(v: unknown): v is ChatLinkCode {
  return typeof v === 'string' && Object.hasOwn(CHAT_LINKS, v);
}

/** 一則 AI 回覆的顯示內容（過濾後；存在 assist_turns.output_json）。 */
export interface ChatReplyView {
  /** 純文字加少量標記：空行分段、「- 」條列、**粗體**、$…$ 行內公式。前端只認這幾種，其他原樣顯示，不解析 HTML。 */
  reply: string;
  /** 建議接著問的問題（按了填進輸入框，不直接送出）。 */
  chips: string[];
  links: ChatLinkCode[];
  /** 這一輪附的站內題目（只會是當次候選之一，由程式驗證；題目與答案由網站自己讀）。 */
  item_ref?: TeachRef;
  off_topic: boolean;
  /** 只在需要顯示求助資源時出現。 */
  safety_flag?: string;
}

export type ChatMessageStatus = 'queued' | 'running' | 'done' | 'failed';

/** 一輪：學生的提問與 AI 的回覆。 */
export interface ChatMessage {
  id: string;
  seq: number;
  text: string;
  mode: ChatMode;
  /** 這一則問的是哪一題（沒有這個欄位＝一般提問）。 */
  about?: ChatAbout;
  status: ChatMessageStatus;
  reply: ChatReplyView | null;
  failure: AiRefundReason | null;
  created_at: number;
}

export interface ChatThreadSummary {
  id: string;
  title: string;
  subject: ChatSubject;
  rounds: number;
  updated_at: number;
}

export interface ChatThreadDetail extends ChatThreadSummary {
  messages: ChatMessage[];
  /** 進行中的那一輪的 id（沒有是 null）。 */
  pending: string | null;
}

export interface ChatThreadListResponse {
  threads: ChatThreadSummary[];
  next_cursor: string | null;
}

/** POST /api/chat/threads（開新對話並送出第一則）與 POST /api/chat/threads/:id/messages 共用；後者忽略 subject。 */
export interface SendChatMessageBody {
  text: string;
  mode: ChatMode;
  subject: ChatSubject;
  about?: ChatAbout;
  /** 學生打開「參考我的錯題」時才送：各大題最近的作答與答錯題數（這台裝置的紀錄），最多 CHAT_WEAK_MAX 筆。不含題目、分數與姓名。 */
  weak?: ChatWeakSpot[];
}

export interface ChatWeakSpot {
  section: AssistSection;
  total: number;
  wrong: number;
}
export const CHAT_WEAK_MAX = 6;

/** 202：已排入處理，前端輪詢 GET /api/chat/threads/:id。 */
export interface ChatAccepted {
  thread_id: string;
  message_id: string;
  op_id: string;
  points: number;
}
