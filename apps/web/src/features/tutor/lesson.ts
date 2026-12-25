/**
 * 單元課的流程（docs/design/tutor.md §4）。純函式：給目前的課、題庫與複習檔，算出下一個狀態；畫面只負責顯示與寫進 store。
 *
 *   current 是正在做的題。作答完先記進 attempts、current 不動（重新整理後看得到剛才的結果），學生按「下一題」才呼叫 advance()。
 */
import {
  firstPracticeTier,
  lessonOutcome,
  nextCheckTier,
  nextPracticeTier,
  practiceDone,
  scoreAttempt,
  TUTOR_LIMITS,
  tutorItemSeconds,
  tutorLevelOf,
  type Tier,
  type TutorAttempt,
  type TutorItem,
  type TutorLesson,
  type TutorLessonMode,
  type TutorRef,
  type TutorUnitCheck,
  type TutorUnitReview,
} from '@gsat/shared';
import { addDays } from './day';
import { autoItems, findItem, pickItem, readingLength } from './pick';

/** 自動批改的基礎題不到 3 題：上短版課（看重點、看例題、快速自測）。 */
export const isShortUnit = (items: readonly TutorItem[]): boolean => autoItems(items).filter((i) => i.tier === 'basic').length < TUTOR_LIMITS.fullLessonBasic;

const attemptsOf = (l: TutorLesson, step: 'check' | 'practice'): TutorAttempt[] => l.attempts.filter((a) => a.step === step);
/** 這堂課出過的：作答過的、當例題的、開著提示做的。都已經看過答案，不能再拿來練習。 */
export const usedOf = (l: TutorLesson): Set<TutorRef> => new Set([...l.attempts.map((a) => a.ref), ...(l.shown ?? []), ...(l.example ? [l.example] : [])]);
const withShown = (l: TutorLesson, refs: readonly TutorRef[]): TutorLesson => (refs.length === 0 ? l : { ...l, shown: [...new Set([...(l.shown ?? []), ...refs])].slice(-TUTOR_LIMITS.lessonShown) });

function checksOf(l: TutorLesson, items: readonly TutorItem[]) {
  return attemptsOf(l, 'check').map((a) => ({ tier: findItem(items, a.ref)?.tier ?? ('basic' as Tier), score: scoreAttempt(a) }));
}
/** 練習的下一題要哪一級：從起點開始，每一題照「實際出的那一級」升降。 */
export function practiceTier(l: TutorLesson, items: readonly TutorItem[]): Tier {
  let tier = firstPracticeTier(l.level, l.mode);
  for (const a of attemptsOf(l, 'practice')) tier = nextPracticeTier(findItem(items, a.ref)?.tier ?? tier, scoreAttempt(a), l.mode);
  return tier;
}

/** seen：以前出過的題（上一堂課、單元確認、錯題複習），新題優先。 */
export interface LessonContext {
  items: readonly TutorItem[];
  seen: ReadonlySet<TutorRef>;
  /** 複習檔的例題：挑例題時用；沒給就不另外找題目當例題。 */
  examples?: TutorUnitReview['examples'];
}

function nextCheck(l: TutorLesson, c: LessonContext): TutorLesson {
  const tier = nextCheckTier(checksOf(l, c.items));
  const last = l.attempts.at(-1);
  const item = tier && pickItem(c.items, { tier, used: usedOf(l), seen: c.seen, avoid: findItem(c.items, last?.ref ?? null)?.skills ?? [], noHarder: true, brief: true });
  if (item) return { ...l, current: item.ref };
  return { ...l, step: 'explain', level: tutorLevelOf(checksOf(l, c.items)), current: null };
}

function nextPractice(l: TutorLesson, c: LessonContext): TutorLesson {
  const last = l.attempts.at(-1);
  const lastItem = findItem(c.items, last?.ref ?? null);
  const tier = practiceTier(l, c.items);
  // 看過答案的那一題，馬上換一題同技能的；同一個技能連錯兩題就先換別的，不要整堂都是同一種題。
  const failed = (a: TutorAttempt | undefined): string | null => (a && scoreAttempt(a) === 'fail' ? (findItem(c.items, a.ref)?.skills[0] ?? null) : null);
  const again = failed(last) !== null && failed(last) !== failed(l.attempts.at(-2)) ? failed(last) : null;
  const wish = { tier, used: usedOf(l), seen: c.seen, avoid: lastItem?.skills ?? [], noHarder: l.level === 'start' && tier === 'basic', brief: l.level === 'start' };
  const pool = l.mode === 'hard' ? c.items.filter((i) => i.tier === 'top') : c.items;
  const item = pickItem(pool, { ...wish, skill: again });
  return item ? { ...l, step: 'practice', current: item.ref } : { ...l, step: 'recall', current: null };
}

/** 開一堂新課。level 給 'start' 是「從基礎題再練」。 */
export function startLesson(mode: TutorLessonMode, c: LessonContext, o: { forgot?: number[]; level?: 'start' } = {}): TutorLesson {
  const l: TutorLesson = { mode, step: 'check', level: o.level ?? null, attempts: [], current: null, forgot: o.forgot ?? [], outcome: null };
  if (isShortUnit(c.items)) return { ...l, mode: 'full', step: 'explain' };
  return mode === 'full' ? nextCheck(l, c) : nextPractice({ ...l, step: 'practice' }, c);
}

/** 記下一題的結果；超過上限時丟最舊的，但代號與題數留著（不會又出一次，也照樣每 5 題停一次）。 */
export function recordAttempt(l: TutorLesson, a: TutorAttempt): TutorLesson {
  const all = [...l.attempts, a];
  const cut = all.slice(0, Math.max(0, all.length - TUTOR_LIMITS.lessonItems));
  const dropped = (l.dropped ?? 0) + cut.filter((x) => x.step === 'practice').length;
  return { ...withShown(l, cut.map((x) => x.ref)), attempts: all.slice(cut.length), ...(dropped > 0 ? { dropped } : {}) };
}
/** 目前這一題已經作答過（重新整理回來）。 */
export function answeredCurrent(l: TutorLesson): TutorAttempt | null {
  const last = l.attempts.at(-1);
  return last !== undefined && last.ref === l.current ? last : null;
}

/** 學生按「下一題」。 */
export function advance(l: TutorLesson, c: LessonContext): TutorLesson {
  if (l.step === 'check') return nextCheck(l, c);
  if (l.step !== 'practice') return l;
  const done = attemptsOf(l, 'practice').map((a) => ({ score: scoreAttempt(a), skills: findItem(c.items, a.ref)?.skills ?? [] }));
  // 做對 3 題就可以整理；已經整理過又回來多練的（前一題就達標了），改成做滿 5 題的倍數才停。
  const earlier = l.dropped ?? 0;
  const more = done.length + earlier < TUTOR_LIMITS.practiceMax && practiceDone(done.slice(0, -1), l.mode);
  return practiceDone(done, l.mode, earlier) && !more ? { ...l, step: 'recall', current: null } : nextPractice(l, c);
}

type Example = TutorUnitReview['examples'][number];
/** 例題開頭標了這些字的是整組或較難的題，起步時不先給。 */
const HARD_EXAMPLE = /^【[^】]*(?:挑戰|較難|頂標|完整|整篇|整組)[^】]*】/;
/** 例題超過這麼多字（多半是整篇文章），有短的題目可以代替就不用它。 */
const LONG_EXAMPLE = 900;
/** 要看的例題：教這個技能的優先，其中先給不難的、短的；沒有這個技能的例題回 null。skill 是 null（都對了）時從全部裡挑。 */
export function pickExample(examples: readonly Example[], skill: string | null): Example | null {
  const pool = skill === null ? examples : examples.filter((e) => e.skill === skill);
  const cost = (e: Example): number => (HARD_EXAMPLE.test(e.stem) ? 100_000 : 0) + e.stem.length;
  // 長度差不多時照寫手排的順序。
  return [...pool].sort((a, b) => Math.floor(cost(a) / 300) - Math.floor(cost(b) / 300))[0] ?? null;
}
/** 複習檔沒有這個技能的例題（或只有很難、很長的）時，拿一題同技能、有兩步以上講解的基礎題示範；真的沒有回 null。 */
function workedItem(l: TutorLesson, c: LessonContext, skill: string): TutorItem | null {
  const ex = pickExample(c.examples ?? [], skill);
  if (ex && !HARD_EXAMPLE.test(ex.stem) && ex.stem.length <= LONG_EXAMPLE) return null;
  const pool = c.items.filter((i) => i.skills.includes(skill) && i.steps.length >= 2 && i.tier !== 'top' && (!ex || readingLength(i) < ex.stem.length));
  // 要留一題同技能的給學生自己做。
  if (autoItems(c.items).filter((i) => i.skills.includes(skill) && !usedOf(l).has(i.ref)).length < 2) return null;
  return pickItem(pool, { tier: 'basic', used: usedOf(l), seen: c.seen, brief: true });
}

/** 看完重點：都會的直接練；其他先看例題，再做一題開著提示的基礎題。 */
export function afterExplain(l: TutorLesson, c: LessonContext, o: { skipExample?: boolean } = {}): TutorLesson {
  if (isShortUnit(c.items)) return { ...l, step: 'example', current: null };
  if (o.skipExample || l.level === 'strong') return nextPractice(l, c);
  const weak = weakSkill(l, c.items);
  const worked = c.examples && weak !== null ? workedItem(l, c, weak) : null;
  const next: TutorLesson = worked ? { ...l, example: worked.ref } : l;
  const guided = pickItem(c.items, { tier: 'basic', used: usedOf(next), seen: c.seen, skill: weak, noHarder: true, brief: true });
  return { ...next, step: 'example', current: guided?.ref ?? null };
}
/** 例題（與那一題有提示的）做完了；那一題不算分，但答案看過了，這堂課不再出。 */
export function afterExample(l: TutorLesson, c: LessonContext): TutorLesson {
  if (isShortUnit(c.items)) return { ...l, step: 'recall', current: null };
  return nextPractice({ ...withShown(l, l.current ? [l.current] : []), current: null }, c);
}
/** 「再練幾題」。 */
export const morePractice = (l: TutorLesson, c: LessonContext): TutorLesson => nextPractice({ ...l, step: 'practice', outcome: null }, c);
/** 還有沒有題可以再練。 */
export const hasMore = (l: TutorLesson, c: LessonContext): boolean => nextPractice(l, c).step === 'practice';

export function finishLesson(l: TutorLesson, forgot: number[]): TutorLesson {
  return { ...l, step: 'done', current: null, forgot: forgot.slice(0, TUTOR_LIMITS.recall), outcome: lessonOutcome(attemptsOf(l, 'practice').map(scoreAttempt)) };
}

/** 先試時最需要講的技能：第一個沒做對的那一題；都對時是 null。 */
export function weakSkill(l: TutorLesson, items: readonly TutorItem[]): string | null {
  const miss = attemptsOf(l, 'check').find((a) => scoreAttempt(a) !== 'pass');
  return findItem(items, miss?.ref ?? null)?.skills[0] ?? null;
}

/** 快速自測出哪三題：上次說不記得的先，再來是這堂沒做對的技能，其餘照順序。 */
export function recallQuestions(l: TutorLesson, items: readonly TutorItem[], review: TutorUnitReview): number[] {
  const missed = new Set(l.attempts.filter((a) => scoreAttempt(a) !== 'pass').flatMap((a) => findItem(items, a.ref)?.skills ?? []));
  const all = review.self_check.map((q, i) => ({ i, weight: l.forgot.includes(i) ? 0 : q.skill !== null && missed.has(q.skill) ? 1 : 2 }));
  return all.sort((a, b) => a.weight - b.weight || a.i - b.i).slice(0, TUTOR_LIMITS.recall).map((x) => x.i);
}

/** 上完課：隔天用兩題新的確認。已經在走的格子留著，但「還不熟」要從頭來。 */
export function checkAfterLesson(old: TutorUnitCheck | null, l: TutorLesson, today: string, left: number | null): TutorUnitCheck {
  const stage = l.outcome === 'again' ? 0 : Math.min(old?.stage ?? 0, 3);
  const seen = [...new Set([...(old?.seen ?? []), ...usedOf(l)])].slice(-12);
  // 沒有自動批改題的單元另外記間隔走到哪、回想輪到哪：上完課不可以弄丟。
  const self = old?.self_stage === undefined ? {} : { self_stage: l.outcome === 'again' ? 0 : Math.min(old.self_stage, 3) };
  return { stage, due: left !== null && left <= 1 ? null : addDays(today, 1), seen, ...self, ...(old?.recall ? { recall: old.recall } : {}) };
}

/** 三種開始方式大約幾分鐘（tutorItemSeconds 加總，取整到 5 分鐘）。 */
export function lessonMinutes(mode: TutorLessonMode, items: readonly TutorItem[], review: TutorUnitReview | null): number {
  const auto = autoItems(items);
  const read = review ? review.key_points.length * 40 + 240 : 420;
  if (isShortUnit(items)) return Math.max(5, Math.round(read / 60 / 5) * 5);
  const mean = (list: readonly TutorItem[]) => (list.length === 0 ? 0 : list.reduce((n, i) => n + tutorItemSeconds(i), 0) / list.length);
  const one = mode === 'hard' ? mean(auto.filter((i) => i.tier === 'top')) * 1.3 : mean(auto);
  // 全部：先試 2 題、有提示的 1 題、練習 4 題，加上看重點與例題。
  const secs = mode === 'full' ? one * 7 + read : one * 5 + 60;
  return Math.max(5, Math.round(secs / 60 / 5) * 5);
}
