/**
 * 從考卷或題庫的檢討畫面帶進聊天的題目（docs/design/chat-teaching.md §3）：navigation state 的 chatAbout，只有題目代號與學生選的選項。
 * 還沒送出之前和輸入框的草稿存在一起（同一個前綴）：重新整理、登入回來都還在，登出時一起清。
 */
import { isTeachRef, type ChatAbout } from '@gsat/shared';
import { loadAssistDraft, saveAssistDraft } from '../../assistant/lib/drafts';

const ATTACHMENT_KEY = 'chat:new:about';

/** 形狀不對就當成沒有；選項不是字母時當成沒作答。 */
export function parseAbout(raw: unknown): ChatAbout | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { ref, choice } = raw as { ref?: unknown; choice?: unknown };
  if (!isTeachRef(ref)) return null;
  return { ref, choice: typeof choice === 'string' && /^[A-O]$/.test(choice) ? choice : null };
}

export function aboutFromState(state: unknown): ChatAbout | null {
  return typeof state === 'object' && state !== null ? parseAbout((state as { chatAbout?: unknown }).chatAbout) : null;
}

export function loadAttachment(): ChatAbout | null {
  try {
    return parseAbout(JSON.parse(loadAssistDraft(ATTACHMENT_KEY) || 'null'));
  } catch {
    return null;
  }
}

export const saveAttachment = (about: ChatAbout | null): void => saveAssistDraft(ATTACHMENT_KEY, about === null ? '' : JSON.stringify(about));
