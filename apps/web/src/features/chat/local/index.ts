/**
 * 第一層（docs/design/chat.md §0）：在瀏覽器裡用本站資料回答，不呼叫 AI、不用登入。
 * planLocal 是同步的，按鈕在送出之前就能寫明是不是查單字；字表只有真的要查單字時才下載。
 */
import type { ChatSubject } from '@gsat/shared';
import type { VocabIndexEntry } from '../../../data/vocab';
import { asksLastMinute, findFeature, findStudyPage } from './feature';
import type { LocalLinkCode } from './links';
import { loadTutorUnit } from '../../../data/units';
import { seenRefs } from '../../tutor/actions';
import { pickItem } from '../../tutor/pick';
import { LAST_PATH } from '../../tutor/paths';
import { recordsNow } from '../../tutor/store';
import { planTutor, type LastItem, type TutorPlan, type TutorPlanContext } from './tutor';
import { lookupWord, parseWordQuery, type WordHit } from './word';

export type LocalPlan = { kind: 'word'; word: string } | { kind: 'links'; links: LocalLinkCode[] } | TutorPlan;
export type LocalAnswer = { kind: 'word'; word: string; hits: WordHit[] } | { kind: 'links'; links: LocalLinkCode[] } | Exclude<TutorPlan, { kind: 'item' }> | ({ kind: 'item' } & LastItem) | { kind: 'no_item' };

/** 這一句由第一層處理嗎（查單字還不知道字表有沒有）；null＝第一層不處理。 */
export function planLocal(text: string, subject: ChatSubject = 'english', inThread = false, tutor: TutorPlanContext | null = null): LocalPlan | null {
  const word = parseWordQuery(text, inThread);
  if (word !== null) return { kind: 'word', word };
  const page = findStudyPage(text);
  if (page) return { kind: 'links', links: [page] };
  if (asksLastMinute(text)) return { kind: 'choose', text: '每個單元五個重點，先看有錯題的。', buttons: [{ label: '看考前重點', to: LAST_PATH }] };
  const links = findFeature(text, subject);
  if (links) return { kind: 'links', links };
  return tutor && planTutor(text, subject, tutor);
}

/** 第一層的回答；字表沒有這個字、或不屬於第一層時回 null。字表或單元檔下載失敗會丟出 DataLoadError。 */
export async function answerLocally(plan: LocalPlan | null, loadEntries: () => Promise<readonly VocabIndexEntry[]>): Promise<LocalAnswer | null> {
  if (plan?.kind === 'item') {
    const { items } = await loadTutorUnit(plan.unit);
    const item = pickItem(items, { tier: plan.tier, used: new Set(plan.not ? [plan.not] : []), seen: seenRefs(recordsNow(), plan.unit) });
    return item ? { kind: 'item', unit: plan.unit, subject: plan.subject, tier: item.tier, ref: item.ref } : { kind: 'no_item' };
  }
  if (plan === null || plan.kind !== 'word') return plan;
  const hits = lookupWord(plan.word, await loadEntries());
  return hits.length > 0 ? { kind: 'word', word: plan.word, hits } : null;
}
