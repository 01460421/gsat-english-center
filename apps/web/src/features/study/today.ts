/**
 * 今天這一輪做哪些（docs/design/one-study.md §3.1、§3.3、§3.6）：挑題是純函式，進度存在 gsat-study-today:v1。
 *
 * 每一種來源（錯題、單元確認、基礎能力、之後的字詞卡）都換成同一個形狀再一起比，不另外開第二份清單。
 */
import { cleanTutorAttempt, TUTOR_DAILY_MINUTES, type TutorAttempt, type TutorDailyMinutes, type TutorPlan } from '@gsat/shared';
import { claimStudy, studyLock, TODAY_KEY } from './owner';

// ───────────────────────── 挑這一輪 ─────────────────────────

export type RoundSource = 'item' | 'unit' | 'skill';
/** 到期的一筆。urgency 越大越急（reviewUrgency）；secs 是大約幾秒；passages 是要讀幾段選文。 */
export interface RoundCandidate {
  source: RoundSource;
  key: string;
  urgency: number;
  secs: number;
  passages: number;
  /** 不是學生選的那一場考試的科目：一樣急的時候排後面。 */
  later?: boolean;
  /** 同一組的不相鄰（單元的題用單元）。 */
  group?: string;
}
/** 到期的都放完、還有時間才做的：新的短課、隔天確認、保溫。照給的順序看。 */
export interface FreshCandidate {
  kind: 'lesson' | 'confirm' | 'warm';
  key: string;
  secs: number;
}
export interface TodayRound<T, F> {
  /** 單元的題。 */
  reviews: T[];
  /** 基礎能力到期的。 */
  skills: T[];
  /** 新的短課、確認、保溫。 */
  lesson: F[];
  /** 還有幾筆到期的放不下：只用來決定要不要給「再 N 分鐘」，畫面不寫出來。 */
  left: number;
}
/** 上限可以超過這麼多，不然常常只差半題。 */
const SLACK = 1.15;
/** 一輪最多讀幾段選文。 */
export const ROUND_PASSAGES = 2;
/** 新的短課最多幾段；5 分鐘那一檔不排。 */
const LESSONS_MAX = 2;
const LESSON_MINUTES = 10;

export const roundSeconds = (minutes: number): number => minutes * 60 * SLACK;
const isSkill = (c: RoundCandidate): boolean => c.source === 'skill';
const total = (list: readonly { secs: number }[]): number => list.reduce((n, c) => n + c.secs, 0);

export function todayRound<T extends RoundCandidate, F extends FreshCandidate = FreshCandidate>({ minutes, due, fresh = [], instead = null }: { minutes: number; due: readonly T[]; fresh?: readonly F[] | ((taken: readonly T[]) => readonly F[]); instead?: F | null }): TodayRound<T, F> {
  const limit = roundSeconds(minutes);
  const sorted = [...due].sort((a, b) => b.urgency - a.urgency || Number(isSkill(a)) - Number(isSkill(b)) || Number(a.later ?? false) - Number(b.later ?? false) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  // 放不下的跳過、看後面短的；第一筆不管多長都放，不然長文永遠輪不到。
  const fits = (list: readonly T[], c: T): boolean => total(list) + c.secs <= limit && list.reduce((n, x) => n + x.passages, c.passages) <= ROUND_PASSAGES;
  let take: T[] = [];
  for (const c of sorted) if (take.length === 0 || fits(take, c)) take.push(c);

  // 兩邊都有到期時各保證一筆：從最不急的開始拿掉，換成那一邊最急而且放得下的。只剩一筆就不換。
  for (const skill of [false, true]) {
    const side = sorted.filter((c) => isSkill(c) === skill);
    if (side.length === 0 || take.some((c) => isSkill(c) === skill)) continue;
    for (let keep = take.length - 1; keep >= 1; keep -= 1) {
      const rest = take.slice(0, keep);
      const swap = side.find((c) => fits(rest, c));
      if (swap) {
        take = [...rest, swap];
        break;
      }
    }
  }

  const lesson: F[] = [];
  // 連兩天只有複習、又放不下：拿掉最不急的一筆，換一段短的新課，不然永遠學不到新的。那一邊只剩這一筆的不拿。
  if (instead && minutes >= LESSON_MINUTES && take.length < sorted.length && take.length > 1) {
    const drop = take.findLastIndex((c) => take.filter((x) => isSkill(x) === isSkill(c)).length > 1);
    const rest = take.filter((_, i) => i !== drop);
    if (drop >= 0 && total(rest) + instead.secs <= limit) {
      take = rest;
      lesson.push(instead);
    }
  }
  const left = sorted.length - take.length;
  if (left === 0) {
    let lessons = 0;
    for (const f of typeof fresh === 'function' ? fresh(take) : fresh) {
      if (f.kind === 'lesson' && (minutes < LESSON_MINUTES || lessons >= LESSONS_MAX)) continue;
      if (total(take) + total(lesson) + f.secs > limit) continue;
      lesson.push(f);
      if (f.kind === 'lesson') lessons += 1;
    }
  }
  return { reviews: spread(take.filter((c) => !isSkill(c))), skills: take.filter(isSkill), lesson, left };
}
/** 同一組盡量不相鄰，其餘照原本的順序。 */
function spread<T extends RoundCandidate>(list: readonly T[]): T[] {
  const rest = [...list];
  const out: T[] = [];
  while (rest.length > 0) {
    const last = out.at(-1)?.group;
    const i = rest.findIndex((c) => last === undefined || c.group !== last);
    out.push(...rest.splice(Math.max(0, i), 1));
  }
  return out;
}

/** 按鈕上寫幾分鐘：只有一兩題時照實寫，不寫成整整 10 分鐘。 */
export function aboutMinutes(secs: number, minutes: number): number {
  const real = Math.max(1, Math.round(secs / 60));
  return secs <= roundSeconds(minutes) ? Math.min(real, minutes) : real;
}

/** 預設幾分鐘：今天的計畫有「複習」「基礎能力」時用兩者相加（不超過的最大選項），不然用設定的。 */
export function defaultMinutes(daily: TutorDailyMinutes, plan: Pick<TutorPlan, 'days'> | null, today: string): TutorDailyMinutes {
  const tasks = plan?.days.find((d) => d.date === today)?.tasks.filter((t) => t.kind === 'review' || t.kind === 'foundation') ?? [];
  if (tasks.length === 0) return daily;
  const sum = tasks.reduce((n, t) => n + t.minutes, 0);
  return TUTOR_DAILY_MINUTES.findLast((m) => m <= sum) ?? TUTOR_DAILY_MINUTES[0];
}

// ───────────────────────── 做到哪裡 ─────────────────────────

export interface TodayEntry {
  source: RoundSource;
  key: string;
}
/** 只有今天用：換日就丟掉重排。 */
export interface TodayState {
  v: 1;
  day: string;
  /** 今天選的分鐘數；沒改過是 null。 */
  minutes: TutorDailyMinutes | null;
  /** 這一輪的每一筆；沒有在做是空的。 */
  entries: TodayEntry[];
  /** 基礎能力的段落，在單元的題做完之後做；讀回來時由 foundation/day.ts 的 knownBlocks 檢查。 */
  skillBlocks: unknown[];
  /** 做到 entries 的第幾筆。 */
  at: number;
  /** 這一輪到現在做了幾題、自己做對幾題、回想幾題記得幾題。 */
  tally: Tally;
  /** 做到一半的單元確認：停下來或重新整理之後，今天再做時接著下一題。 */
  part: UnitPart | null;
}
export interface UnitPart {
  /** ma/exp_log。 */
  key: string;
  /** 這一次出的題。 */
  refs: string[];
  /** 出題當時有幾題是沒做過的：作答一寫進紀錄就算不出來了。 */
  fresh: number;
  attempts: TutorAttempt[];
}
export interface Tally {
  done: number;
  alone: number;
  recalled: number;
  remembered: number;
}
export const NO_TALLY: Tally = { done: 0, alone: 0, recalled: 0, remembered: 0 };
export const emptyToday = (day: string): TodayState => ({ v: 1, day, minutes: null, entries: [], skillBlocks: [], at: 0, tally: NO_TALLY, part: null });
/** 看不懂就從頭做；題目換了、不見了由出題的那一段檢查。 */
function cleanPart(v: unknown): UnitPart | null {
  if (!isObject(v) || typeof v['key'] !== 'string' || !Array.isArray(v['refs']) || !v['refs'].every((r) => typeof r === 'string') || !Array.isArray(v['attempts'])) return null;
  const attempts = v['attempts'].map(cleanTutorAttempt).filter((a) => a !== null);
  const refs = v['refs'] as string[];
  return attempts.length === v['attempts'].length && attempts.length > 0 && attempts.length < refs.length ? { key: v['key'], refs, fresh: count(v['fresh']), attempts } : null;
}

/** 一輪再長也不會超過這麼多筆。 */
const ENTRIES_MAX = 60;
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1000 ? v : 0);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** 讀不懂、不是今天的都當成沒有。 */
export function parseToday(raw: string | null, day: string): TodayState {
  const none = emptyToday(day);
  if (raw === null) return none;
  try {
    const o: unknown = JSON.parse(raw);
    if (!isObject(o) || o['v'] !== 1 || o['day'] !== day) return none;
    const entries = (Array.isArray(o['entries']) ? o['entries'] : []).slice(0, ENTRIES_MAX).flatMap((e): TodayEntry[] => (isObject(e) && (e['source'] === 'item' || e['source'] === 'unit' || e['source'] === 'skill') && typeof e['key'] === 'string' ? [{ source: e['source'], key: e['key'] }] : []));
    const t = isObject(o['tally']) ? o['tally'] : {};
    return {
      ...none,
      minutes: TUTOR_DAILY_MINUTES.find((m) => m === o['minutes']) ?? null,
      entries,
      skillBlocks: Array.isArray(o['skillBlocks']) ? o['skillBlocks'] : [],
      at: Math.min(count(o['at']), entries.length),
      tally: { done: count(t['done']), alone: count(t['alone']), recalled: count(t['recalled']), remembered: count(t['remembered']) },
      part: cleanPart(o['part']),
    };
  } catch {
    return none;
  }
}
/** 鎖住（別人的）時不讀也不寫。 */
export function readToday(day: string): TodayState {
  if (studyLock() !== null) return emptyToday(day);
  try {
    return parseToday(localStorage.getItem(TODAY_KEY), day);
  } catch {
    return emptyToday(day);
  }
}
/** 存不進去也照樣做，只是重新整理後要重排。 */
export function writeToday(state: TodayState): void {
  if (studyLock() !== null) return;
  try {
    if (claimStudy()) localStorage.setItem(TODAY_KEY, JSON.stringify(state));
  } catch {
    // 空間滿了或不能存：學習紀錄自己會提醒。
  }
}
