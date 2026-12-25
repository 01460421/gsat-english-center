/**
 * 這個分頁裡的聊天狀態（docs/design/chat.md §3：第一層的回答不存進伺服器）。放在模組層而不是元件裡：開新對話時網址從 /chat 變成
 * /chat/:id，頁面會重新掛載，畫面上的第一層回答與剛送出的問題要跟著過去。換了登入的人就整份丟掉。
 */
import { CHAT_MODES, CHAT_SUBJECTS, type ChatMessage, type ChatMode, type ChatSubject, type TutorAttempt } from '@gsat/shared';
import { loadAssistDraft, saveAssistDraft } from '../../assistant/lib/drafts';
import type { LocalAnswer } from '../local';
import { reloadTeachAnswers } from '../teach/useTeachAnswers';
import { saveAttachment } from './attachment';

export interface LocalTurn {
  id: number;
  text: string;
  /** missing：字表沒有這個字；error：字表下載失敗。 */
  answer: LocalAnswer | { kind: 'missing'; word: string } | { kind: 'error'; message: string };
  /** 本機出的題作答後的結果：換頁回來、開新對話後還看得到。 */
  attempt?: TutorAttempt;
  /** 排在第幾則訊息（seq 的順位）之後。 */
  after: number;
}

export interface ChatView {
  local: LocalTurn[];
  /** 已經收到 202、但輪詢還沒帶回來的提問。 */
  sent: ChatMessage | null;
}

export const EMPTY_VIEW: ChatView = { local: [], sent: null };

let owner: string | null = null;
let lastUser: string | null = null;
let nextId = 1;
const views = new Map<string, ChatView>();

export interface ChatPrefs {
  mode: ChatMode;
  subject: ChatSubject;
}
/** 科目與回答方式和輸入框的草稿存在一起（同一個前綴，登出時一起清）：重新整理或登入回來，題目不會變成別科。 */
const PREFS_KEY = 'chat:prefs';

/**
 * 登入的人變了就清掉對話內容。left：登出或登入過期（輸入框的字留著，重新登入還在；自己按登出時草稿另外會清）；
 * switched：換成另一個人，字也要清。沒登入時問的東西，登入後保留。
 */
export function claimSession(userId: string | null): 'same' | 'left' | 'switched' {
  if (userId === owner) return 'same';
  const result = userId === null ? 'left' : lastUser !== null && lastUser !== userId ? 'switched' : 'same';
  owner = userId;
  if (userId !== null) lastUser = userId;
  if (result !== 'same') {
    views.clear();
    reloadTeachAnswers(result === 'switched');
  }
  if (result === 'switched') {
    saveAssistDraft(PREFS_KEY, '');
    saveAttachment(null);
  }
  return result;
}

export function resetChatSession(): void {
  views.clear();
  saveAssistDraft(PREFS_KEY, '');
  saveAttachment(null);
  reloadTeachAnswers(true);
}

/** key：對話 id；還沒開對話是 'new'。 */
export const loadView = (key: string): ChatView => views.get(key) ?? EMPTY_VIEW;
export const saveView = (key: string, view: ChatView): void => void views.set(key, view);
export const dropView = (key: string): void => void views.delete(key);
export const newLocalId = (): number => nextId++;
export const savePrefs = (next: ChatPrefs): void => saveAssistDraft(PREFS_KEY, JSON.stringify(next));
export function loadPrefs(): ChatPrefs {
  let stored: Partial<ChatPrefs> | null = null;
  try {
    stored = JSON.parse(loadAssistDraft(PREFS_KEY) || 'null') as Partial<ChatPrefs> | null;
  } catch {
    // 內容壞掉就用預設值
  }
  return {
    mode: CHAT_MODES.find((m) => m === stored?.mode) ?? 'guide',
    subject: CHAT_SUBJECTS.find((s) => s === stored?.subject) ?? 'english',
  };
}
