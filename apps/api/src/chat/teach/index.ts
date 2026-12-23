/**
 * 聊天教學（docs/design/chat-teaching.md）：聊天 API 呼叫 prepareTeach 拿到「放進提示的區塊」與「AI 可以選的代號」，
 * 回覆回來後用 resolveItemRef 檢查。站內資料讀不到時區塊是空字串，聊天照第一版回答，不丟錯、不擋學生。
 */
import { TEACH_SECTIONS, type ChatAbout, type ChatSubject, type ChatWeakSpot, type TeachSection } from '@gsat/shared';
import { loadSourceRegistry } from '../../assist/publisher';
import type { SiteData } from '../../assist/siteData';
import { taiwanDay } from '../../time';
import { teachBlock, type TeachAbout } from './block';
import { EMPTY_INTENT, isEmptyIntent, parseTeachIntent, type TeachHistory, type TeachIntent } from './intent';
import { loadCandidate, type TeachCandidate } from './load';
import { pickCandidates } from './pick';
import { loadVocabEntries } from './words';

export * from './block';
export * from './intent';
export * from './load';
export { pickCandidates, resolveItemRef, effectiveTier, type PickOptions } from './pick';
export { findVocabEntries, loadVocabEntries, TEACH_VOCAB_MAX } from './words';

export interface PrepareTeachInput {
  text: string;
  /** 這段對話先前的提問，舊到新。 */
  history: TeachHistory;
  subject: ChatSubject;
  about?: ChatAbout | null;
  /** 這段對話出過的題目。 */
  seenRefs?: Iterable<string>;
  seed: string | number;
  /** 學生附的各大題作答與答錯次數；沒有指定主題時用來決定出哪一個大題。 */
  weak?: readonly ChatWeakSpot[];
  nowMs?: number;
}

export interface PreparedTeach {
  /** 放進 user 訊息的資料區塊；沒有資料時是空字串。 */
  block: string;
  /** 這一輪 AI 可以選的題目。 */
  candidates: TeachCandidate[];
  /**
   * 學生正在問的那一題，或打字點名要講解的那一題（named）；沒有帶題目或讀不到時是 null。送出時有帶 about、這裡卻是 null，表示 AI 看不到那一題：
   * 呼叫端要在扣點之前拒絕。
   */
  about: TeachAbout | null;
  intent: TeachIntent;
}

/** 提到自殺、自傷的題目不主動拿給學生（學生自己問的那一題不受影響）。 */
const SENSITIVE = /\bsuicid|\bself-harm|\b(?:kill|hurt|harm)(?:s|ed|ing)?\s+(?:myself|himself|herself|themselves|yourself)\b/i;
const isSensitive = (c: TeachCandidate): boolean => SENSITIVE.test([c.stem, c.passage ?? '', ...Object.values(c.options)].join('\n'));

/** 點名一題時，沒說「為什麼」但問的是答案。 */
const ASKS_ITEM = /答案|選\s*[（(]?[A-Ea-e](?![A-Za-z])|選(?:什麼|哪|錯)|對嗎|錯在/;

/** 「113 學測第 7 題為什麼選 B」：不是要練習，是要講解這一題，所以連答案一起給，不當成候選。 */
async function namedItem(siteData: SiteData, intent: TeachIntent, input: PrepareTeachInput, nowMs: number): Promise<TeachAbout | null> {
  if (input.about || intent.no === null || intent.want === 'question' || !(intent.want === 'explain' || ASKS_ITEM.test(input.text.normalize('NFKC')))) return null;
  try {
    const [entry] = pickCandidates(await siteData.teachIndex(), { ...intent, no_items: false }, { seenRefs: [], today: taiwanDay(nowMs), registry: null, seed: input.seed });
    const item = entry ? await loadCandidate(siteData, entry.r, { nowMs }) : null;
    return item && { item, choice: null, named: true };
  } catch {
    return null;
  }
}

/** 答錯率最高的大題（作答滿 WEAK_MIN 題的優先，免得一兩題就決定）。 */
const WEAK_MIN = 5;
export function weakestSection(weak: readonly ChatWeakSpot[]): TeachSection | null {
  const spots = weak.filter((w) => w.wrong > 0 && w.total > 0 && (TEACH_SECTIONS as readonly string[]).includes(w.section));
  const enough = spots.filter((w) => w.total >= WEAK_MIN);
  const top = [...(enough.length > 0 ? enough : spots)].sort((a, b) => b.wrong / b.total - a.wrong / a.total || b.wrong - a.wrong)[0];
  return top ? (top.section as TeachSection) : null;
}

/** 要一題、但沒說要哪一種：附了錯題次數就出最弱的大題。 */
function withWeakest(intent: TeachIntent, weak: readonly ChatWeakSpot[]): TeachIntent {
  const open = intent.want === 'question' && intent.section === null && intent.skills.length === 0 && intent.words.length === 0 && intent.no === null;
  return open ? { ...intent, section: weakestSection(weak) } : intent;
}

async function candidatesFor(siteData: SiteData, intent: TeachIntent, input: PrepareTeachInput, nowMs: number): Promise<TeachCandidate[]> {
  if (isEmptyIntent(intent)) return [];
  try {
    const [index, registry] = await Promise.all([siteData.teachIndex(), loadSourceRegistry(siteData, false).catch(() => null)]);
    const seenRefs = [...(input.seenRefs ?? []), ...(input.about ? [input.about.ref] : [])];
    const picked = pickCandidates(index, intent, { seenRefs, today: taiwanDay(nowMs), registry, seed: input.seed }).filter((e) => e.r !== input.about?.ref);
    const loaded = await Promise.all(picked.map((e) => loadCandidate(siteData, e.r, { nowMs })));
    // 參考試卷沿用歷屆題：索引看不出閱讀題重複，載入後用題幹與選項比對，只留一份。
    const texts = new Set<string>();
    return loaded.filter((c) => {
      if (c === null || isSensitive(c)) return false;
      const key = JSON.stringify([c.section === 'cloze' ? '' : c.stem, c.options]);
      return !texts.has(key) && texts.add(key) !== undefined;
    }) as TeachCandidate[];
  } catch {
    return [];
  }
}

/** 看懂學生的話 → 找題目與單字 → 組出區塊。不丟錯。 */
export async function prepareTeach(siteData: SiteData, input: PrepareTeachInput): Promise<PreparedTeach> {
  try {
    const nowMs = input.nowMs ?? Date.now();
    const weak = input.weak ?? [];
    const intent = withWeakest(parseTeachIntent(input.text, input.history, input.subject, weak.length > 0), weak);
    const named = await namedItem(siteData, intent, input, nowMs);
    const [item, vocab, loaded] = await Promise.all([
      input.about ? loadCandidate(siteData, input.about.ref, { nowMs }) : null,
      loadVocabEntries(siteData, intent.words),
      named ? [] : candidatesFor(siteData, intent, input, nowMs),
    ]);
    const about = item && input.about ? { item, choice: input.about.choice } : named;
    const block = teachBlock(loaded, vocab, about);
    return { block: block.text, candidates: block.candidates, about, intent };
  } catch {
    return { block: '', candidates: [], about: null, intent: { ...EMPTY_INTENT, skills: [], words: [], years: [] } };
  }
}
