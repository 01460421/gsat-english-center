/**
 * 從考卷或題庫的檢討畫面帶進聊天的題目（docs/design/chat-teaching.md §3）：navigation state 的 chatAbout，只有題目代號與學生選的選項。
 * 還沒送出之前和輸入框的草稿存在一起（同一個前綴）：重新整理、登入回來都還在，登出時一起清。
 */
import { isTeachRef, parseTutorRef, TUTOR_SUBJECTS, type ChatAbout, type ChatSubject } from '@gsat/shared';
import { loadAssistDraft, saveAssistDraft } from '../../assistant/lib/drafts';

const ATTACHMENT_KEY = 'chat:new:about';

/** 單元題庫的題（`unit:`，docs/design/tutor.md §9）：用家教的題目卡，不是英文的作答卡。 */
export const isUnitAbout = (about: Pick<ChatAbout, 'ref'>): boolean => about.ref.startsWith('unit:');

/** 帶著題目開的對話是哪一科；英文以外的題只有單元題庫有。 */
export function subjectOfAbout(about: Pick<ChatAbout, 'ref'>): ChatSubject {
  const p = isUnitAbout(about) ? parseTutorRef(about.ref) : null;
  return p ? TUTOR_SUBJECTS[p.subject].chat : 'english';
}

const CODE = /^(?:[A-O]|[1-9]\d?)$/;
/** 形狀不對就當成沒有；選項不是代號時當成沒作答。多選（answer）只有單元題有。 */
export function parseAbout(raw: unknown): ChatAbout | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { ref, choice, answer, rev } = raw as { ref?: unknown; choice?: unknown; answer?: unknown; rev?: unknown };
  if (typeof ref === 'string' && ref.startsWith('unit:')) {
    if (parseTutorRef(ref) === null) return null;
    const list = Array.isArray(answer) ? [...new Set(answer.filter((x): x is string => typeof x === 'string' && CODE.test(x)))].slice(0, 15) : [];
    const seen = typeof rev === 'string' && /^[0-9a-f]{8}$/.test(rev) ? { rev } : {};
    return list.length > 0 ? { ref, choice: null, answer: list, ...seen } : { ref, choice: typeof choice === 'string' && CODE.test(choice) ? choice : null, ...seen };
  }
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
