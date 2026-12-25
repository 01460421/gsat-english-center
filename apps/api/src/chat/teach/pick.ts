/**
 * 從候選索引挑最多 TEACH_CANDIDATES_MAX 題（docs/design/chat-teaching.md §3、§4）。純函式：同樣的輸入與 seed 得到同樣的結果。
 *
 *   - 單字、技能是硬條件：對不上就不給（拿不相關的題目當例子比沒有例子更糟）；大題、難度依情況放寬。
 *   - 學生指定年度時是硬條件；連題號都說了就直接給那一題。
 *   - 分數相近時輪流取歷屆、本站題庫、出版社；同一篇選文只取一題。
 *   - 出版社題每次都查來源登記：有效、沒到期、授權包含 ai_assist；登記檔讀不到就全部不用（和 assist/publisher.ts 同一支 sourceStatus）。
 */
import {
  TEACH_CANDIDATES_MAX,
  TEACH_SECTIONS,
  TIERS,
  sourceStatus,
  tutorTierOf,
  type SourceRegistry,
  type TeachIndexEntry,
  type TeachIndexFile,
  type TeachRef,
  type TeachSection,
  type Tier,
} from '@gsat/shared';
import type { TeachIntent } from './intent';
import { isFunctionWord, lemmaCandidates } from './words';

export interface PickOptions {
  /** 這段對話出過的題目（含學生正在問的那一題）。 */
  seenRefs: Iterable<string>;
  /** 台灣的今天（YYYY-MM-DD）。 */
  today: string;
  /** 來源登記；null＝讀不到，出版社題一律不用。 */
  registry: SourceRegistry | null;
  /** 決定同分時的順序，例如 `${thread_id}:${seq}`。 */
  seed: string | number;
}

/** FNV-1a（32 位元）加一次混合：只用來排同分的題目。 */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

type SourceKind = 'exam' | 'bank' | 'publisher';
function kindOf(e: TeachIndexEntry): SourceKind {
  return e.r.startsWith('exam:') ? 'exam' : e.r.startsWith('bank:pb.') || e.src !== undefined ? 'publisher' : 'bank';
}

/** 同一篇選文：題庫是同一個檔，歷屆是同一份考卷裡相鄰的題號（索引沒有題組代號）。 */
function samePassage(a: TeachIndexEntry, b: TeachIndexEntry): boolean {
  const [ga, na] = a.r.split('#');
  const [gb, nb] = b.r.split('#');
  return ga === gb && a.s === b.s && (kindOf(a) !== 'exam' || a.s === 'vocabulary' || Math.abs(Number(na) - Number(nb)) < 5);
}

/** 同一題收在兩份考卷時（參考試卷沿用歷屆題），四個選項的字會完全相同。 */
function signature(e: TeachIndexEntry): string | null {
  return e.s !== 'reading' && e.w.length >= 4 ? [...e.w].sort().join('|') : null;
}

/** 題庫看難度；歷屆用全國答對率換算（門檻全站同一組，見 shared 的 tutorTierOf），沒有答對率是 null。 */
export function effectiveTier(e: Pick<TeachIndexEntry, 't' | 'p'>): Tier | null {
  if (e.t !== null) return e.t;
  if (e.p === null) return null;
  return tutorTierOf(e.p / 100);
}

/**
 * 一個指定的字和這一題的關係：3 是正確答案、2 是其他選項、1.5／1 是正確答案／其他選項的片語裡有這個字、0 無關。
 * 學生要的是片語（「look 開頭的片語」）時，以那個字開頭的片語最優先。
 */
function wordMatch(e: TeachIndexEntry, candidates: readonly string[], phrases: boolean): number {
  let best = 0;
  for (const c of candidates) {
    const part = !c.includes(' ') && !isFunctionWord(c);
    e.w.forEach((w, i) => {
      if (w === c) best = Math.max(best, i === 0 ? 3 : 2);
      else if (part && w.includes(' ') && w.split(' ').includes(c)) best = Math.max(best, (i === 0 ? 1.5 : 1) + (phrases && w.startsWith(`${c} `) ? 2 : 0));
    });
  }
  return best;
}

function isTeachSection(s: string): s is TeachSection {
  return (TEACH_SECTIONS as readonly string[]).includes(s);
}

/** 和主題的符合程度（不含來源輪替）。 */
function relevance(e: TeachIndexEntry, intent: TeachIntent, words: ReadonlyArray<readonly string[]>): number {
  let score = 0;
  const phrases = intent.skills.includes('tp:phrase');
  for (const w of words) score += 4 * wordMatch(e, w, phrases);
  if (intent.skills.length > 0) score += 3 * intent.skills.filter((s) => e.k.includes(s)).length;
  const tier = effectiveTier(e);
  if (intent.tier !== null) {
    if (tier !== null) score += [4, 0, -4][Math.abs(TIERS.indexOf(tier) - TIERS.indexOf(intent.tier))] ?? 0;
  } else if (e.p !== null ? e.p >= 35 && e.p <= 85 : e.t !== 'top') score += 0.5;
  // 說「115 年」多半指正式的考卷，不是參考試卷。
  if (intent.years.length > 0 && e.r.startsWith('exam:ref-')) score -= 3;
  // 新課綱之後的考卷格式和現在最接近。
  if (e.y !== null) score += e.y >= 111 ? 0.75 : e.y >= 100 ? 0.25 : -0.5;
  return score;
}

/** 考卷是不是學生指定的年度與種類；沒有指定年度時都算。 */
function inPaper(e: TeachIndexEntry, intent: TeachIntent): boolean {
  return intent.years.length === 0 || (e.y !== null && intent.years.includes(e.y) && (intent.exam === null || e.r.startsWith(`exam:${intent.exam}-`)));
}

/** 同一年同一個題號有好幾份考卷時：學測、指考、補考、參考試卷。 */
const paperRank = (e: TeachIndexEntry): number => (e.r.startsWith('exam:ref-') ? 4 : 0) + (e.r.includes('-makeup') ? 2 : 0) + (e.r.startsWith('exam:ast-') ? 1 : 0);

/** 文法點比例字重要（「good 的比較級」要的是比較級）；介系詞、片語、搭配詞是跟著字走的。 */
const skillLeads = (s: string): boolean => s.startsWith('gp:') && s !== 'gp:preposition';

/**
 * 挑候選。沒有主題又沒有說要題目、學生說不要題目、指定的大題不能在對話裡作答時，回空陣列。
 */
export function pickCandidates(index: TeachIndexFile, intent: TeachIntent, options: PickOptions): TeachIndexEntry[] {
  const { registry, today, seed } = options;
  if (intent.no_items) return [];
  if (intent.no !== null) {
    // 「115 學測第 1 題」：學生點名的題目，出過也再給一次。
    const named = index.entries.filter((e) => inPaper(e, intent) && e.r.endsWith(`#${intent.no}`));
    return named.sort((a, b) => paperRank(a) - paperRank(b) || (a.r < b.r ? -1 : 1)).slice(0, 1);
  }
  const topical = intent.skills.length > 0 || intent.words.length > 0;
  if (!topical && intent.want !== 'question') return [];
  // 問「however 在作文裡怎麼用」可以拿選擇題當例子；要的是一題作文就不行。
  if (intent.section !== null && !isTeachSection(intent.section) && (intent.want === 'question' || !topical)) return [];
  const section = intent.section !== null && isTeachSection(intent.section) ? intent.section : null;

  const seen = new Set(options.seenRefs);
  const seenEntries = index.entries.filter((e) => seen.has(e.r));
  const seenSignatures = new Set(seenEntries.map(signature).filter((s) => s !== null));
  const allowed = new Map<string, boolean>();
  const usable = (e: TeachIndexEntry): boolean => {
    if (kindOf(e) !== 'publisher') return true;
    if (e.src === undefined) return false;
    let ok = allowed.get(e.src);
    if (ok === undefined) allowed.set(e.src, (ok = sourceStatus(registry, e.src, today, ['ai_assist']) === 'ok'));
    return ok;
  };
  const words = intent.words.map(lemmaCandidates);
  const open = index.entries.filter((e) => inPaper(e, intent) && !seen.has(e.r) && !seenSignatures.has(signature(e) ?? '') && usable(e));

  const filter = (o: { section: boolean; skills: boolean; words: boolean }) =>
    open.filter(
      (e) =>
        (!o.section || section === null || e.s === section) &&
        (!o.skills || intent.skills.length === 0 || intent.skills.some((s) => e.k.includes(s))) &&
        (!o.words || words.length === 0 || words.some((w) => wordMatch(e, w, false) > 0)),
    );
  // 由嚴到寬；放寬時仍然留住最重要的條件。
  let pool = filter({ section: true, skills: true, words: true });
  if (pool.length === 0 && words.length > 0 && intent.skills.some(skillLeads)) {
    pool = filter({ section: true, skills: true, words: false });
    if (pool.length === 0) pool = filter({ section: false, skills: true, words: false });
  }
  if (pool.length === 0 && words.length > 0) pool = filter({ section: true, skills: false, words: true });
  if (pool.length === 0 && topical) pool = filter({ section: false, skills: words.length === 0, words: true });
  // 「再來一題」：指定的字已經出完了，換同一個大題或觀念的題目，不要停在這裡。
  if (pool.length === 0 && intent.follow_up && intent.want === 'question') {
    pool = filter({ section: true, skills: true, words: false });
    if (section === null && intent.skills.length === 0) pool = pool.filter((e) => e.s === 'vocabulary');
  }
  if (pool.length === 0) return [];

  const ranked = pool
    .map((e) => ({ e, score: relevance(e, intent, words), order: hash(`${seed}|${e.r}`) }))
    .sort((a, b) => b.score - a.score || a.order - b.order || (a.e.r < b.e.r ? -1 : 1));
  const chosen: TeachIndexEntry[] = [];
  // 指定了年度時，同一份考卷的詞彙題（各自獨立）可以一起給。
  const apart = (e: TeachIndexEntry): boolean => intent.years.length > 0 && e.s === 'vocabulary';
  while (chosen.length < TEACH_CANDIDATES_MAX) {
    let best: { e: TeachIndexEntry; score: number } | null = null;
    for (const { e, score } of ranked) {
      // 後面的分數只會更低（扣分最多是 0），不必看完。
      if (best !== null && score <= best.score) break;
      if (chosen.some((c) => c.r === e.r || (samePassage(c, e) && !apart(e)) || (signature(e) !== null && signature(c) === signature(e)))) continue;
      const penalty =
        1.5 * chosen.filter((c) => kindOf(c) === kindOf(e)).length +
        // 沒有指定大題也沒有主題時，三題盡量是不同大題，讓老師有得挑。
        (section === null && !topical ? 1.5 * chosen.filter((c) => c.s === e.s).length : 0) +
        (e.s !== 'vocabulary' && seenEntries.some((x) => samePassage(x, e)) ? 0.5 : 0);
      if (best === null || score - penalty > best.score) best = { e, score: score - penalty };
    }
    if (best === null) break;
    chosen.push(best.e);
  }
  return chosen;
}

/** AI 回傳的代號：只認這一次的候選，其他一律當成沒有選。 */
export function resolveItemRef(ref: unknown, candidates: ReadonlyArray<{ ref: TeachRef }>): TeachRef | null {
  if (typeof ref !== 'string') return null;
  const wanted = ref.trim();
  return candidates.find((c) => c.ref === wanted)?.ref ?? null;
}
