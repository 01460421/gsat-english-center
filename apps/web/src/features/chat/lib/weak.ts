/**
 * 「參考我的錯題」（docs/design/chat-teaching.md §3 第 5 點）：預設關閉。打開後每次提問附上各大題的作答數與答錯數，
 * 由這台裝置的作答紀錄（assistant/outcomes.ts）算出來；不含題目、選了什麼、分數與姓名。
 */
import { ASSIST_SECTION_LABELS, CHAT_WEAK_MAX, type ChatSubject, type ChatWeakSpot } from '@gsat/shared';
import { loadAssistDraft, saveAssistDraft } from '../../assistant/lib/drafts';
import { questionIdentity, type OutcomeEntry } from '../../assistant/outcomes';

export const WEAK_DAYS = 90;
/** 和草稿同一個前綴：登出時一起清。存的是使用者代號，換了人就當成沒打開。 */
const WEAK_KEY = 'chat:weak';

export const loadWeakOn = (userId: string | null): boolean => userId !== null && loadAssistDraft(WEAK_KEY) === userId;
export const saveWeakOn = (userId: string, on: boolean): void => saveAssistDraft(WEAK_KEY, on ? userId : '');

/** 紀錄都是英文題：只有英文與讀書方法用得到。 */
export const weakFits = (subject: ChatSubject): boolean => subject === 'english' || subject === 'study';

/** 最近的作答依大題加總：同一題只算最新一次，沒作答與先看答案的不算；只列有答錯的大題，答錯多的在前面。 */
export function weakSpotsOf(items: readonly OutcomeEntry[], now: number): ChatWeakSpot[] {
  const since = now - WEAK_DAYS * 86_400_000;
  const seen = new Set<string>();
  const bySection = new Map<ChatWeakSpot['section'], ChatWeakSpot>();
  for (const e of [...items].sort((a, b) => b.at - a.at)) {
    if (e.at < since) break;
    const id = questionIdentity(e);
    if (e.a === null || e.rv === 1 || seen.has(id)) continue;
    seen.add(id);
    const spot = bySection.get(e.sec) ?? { section: e.sec, total: 0, wrong: 0 };
    spot.total += 1;
    if (e.ok === 0) spot.wrong += 1;
    bySection.set(e.sec, spot);
  }
  return [...bySection.values()]
    .filter((s) => s.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || a.total - b.total)
    .slice(0, CHAT_WEAK_MAX);
}

export const weakText = (spots: readonly ChatWeakSpot[]): string => spots.map((s) => `${ASSIST_SECTION_LABELS[s.section]}作答 ${s.total} 題、答錯 ${s.wrong} 題`).join('；');
