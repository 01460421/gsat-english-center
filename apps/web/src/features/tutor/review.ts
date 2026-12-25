/**
 * 到期的錯題與單元確認（docs/design/tutor.md §7.1、docs/design/one-study.md §2.6）：哪些到期、出哪幾題、做完怎麼排。純函式。
 * 一輪做哪些在 features/study/today.ts。
 *
 * 題目讀不到時回 null，畫面就這次不列；這裡沒有任何會刪紀錄的函式。
 */
import {
  dueReviews,
  nextTutorReview,
  parseTutorRef,
  parseTutorUnitKey,
  reviewStage,
  taiwanDayOf,
  TUTOR_LIMITS,
  TUTOR_PASSAGE_SECONDS,
  TUTOR_REVIEW_DONE,
  TUTOR_SUBJECTS,
  tutorItemSeconds,
  tutorUnitKey,
  type TutorItem,
  type TutorItemReview,
  type TutorMistake,
  type TutorRecord,
  type TutorRef,
  type TutorScore,
  type TutorUnitCheck,
  type TutorUnitRef,
} from '@gsat/shared';
import { practiceSeen } from '../practice/history';
import { effectiveDue, examOf } from '../study/examDate';
import { addDays, daysBetween } from './day';
import { autoItems, findItem, pickItem } from './pick';
import { getOf, listOf, prefsOf } from './store';

export type DueEntry = { kind: 'item'; key: string; unit: TutorUnitRef; data: TutorItemReview; stage: number; due: string | null } | { kind: 'unit'; key: string; unit: TutorUnitRef; data: TutorUnitCheck; stage: number; due: string | null };

/** 全部排著的，還沒到期的也在；due 是照考試日調整過的（effectiveDue），現在不排的是 null。 */
export function reviewEntries(map: ReadonlyMap<string, TutorRecord>, today: string): DueEntry[] {
  const list: DueEntry[] = [];
  const exam = examOf(prefsOf(map), today);
  for (const r of listOf(map, 'item')) {
    const p = parseTutorRef(r.key);
    const unit = r.data.unit ?? (p?.unit ? { subject: p.subject, unit: p.unit } : null);
    const stage = r.data.stage;
    if (unit) list.push({ kind: 'item', key: r.key, unit, data: r.data, stage, due: effectiveDue({ at: r.at, stage, due: r.data.due }, today, exam) });
  }
  for (const r of listOf(map, 'unit')) {
    const unit = parseTutorUnitKey(r.key);
    const stage = reviewStage(r.data);
    if (unit) list.push({ kind: 'unit', key: r.key, unit, data: r.data, stage, due: effectiveDue({ at: r.at, stage, due: r.data.due }, today, exam) });
  }
  return list;
}
/** 到期的全部，最急的在前。考試那幾天是空的。 */
export const dueEntries = (map: ReadonlyMap<string, TutorRecord>, today: string): DueEntry[] => dueReviews(reviewEntries(map, today), today);

/** 這一筆現在還到期嗎：別的分頁做過、學生移除了、考試期間都不是。 */
export function isDueNow(map: ReadonlyMap<string, TutorRecord>, kind: DueEntry['kind'], key: string, today: string): boolean {
  const r = map.get(`${kind} ${key}`);
  if (!r?.data || (r.kind !== 'item' && r.kind !== 'unit')) return false;
  const due = effectiveDue({ at: r.at, stage: r.kind === 'unit' ? reviewStage(r.data) : r.data.stage, due: r.data.due }, today, examOf(prefsOf(map), today));
  return due !== null && due <= today;
}

// ───────────────────────── 每一題上次什麼時候出現 ─────────────────────────

/** 題目代號 → 上次出現的毫秒。 */
export type SeenAt = ReadonlyMap<TutorRef, number>;
/**
 * 這個單元每一題上次什麼時候出現。note 記著每一題的時間，以它為準；只有「出過」、沒有每題時間的紀錄
 * （單元確認、課、錯題，以及搬來的 0）用那一筆最後更新的時間：只會太晚，不會把看過的當成新題。
 * 英文的題庫和題型練習（/cloze 等）是同一批題，在那邊做過的也算。
 */
export function seenAtOf(map: ReadonlyMap<string, TutorRecord>, unit: TutorUnitRef): Map<TutorRef, number> {
  const key = tutorUnitKey(unit);
  const out = new Map<TutorRef, number>();
  const add = (refs: Iterable<TutorRef>, at: number): void => {
    for (const ref of refs) out.set(ref, Math.max(at, out.get(ref) ?? 0));
  };
  for (const r of listOf(map, 'unit')) if (r.key === key) add(r.data.seen, r.at);
  for (const r of listOf(map, 'lesson')) if (r.key === key) add([...r.data.attempts.map((a) => a.ref), ...(r.data.shown ?? []), ...(r.data.example ? [r.data.example] : [])], r.at);
  for (const r of listOf(map, 'item')) {
    const p = parseTutorRef(r.key);
    if (r.data.unit ? tutorUnitKey(r.data.unit) === key : p?.unit === unit.unit && p.subject === unit.subject) add([r.key as TutorRef, ...r.data.seen], r.at);
  }
  const noteAt = map.get(`note ${key}`)?.at ?? 0;
  for (const [ref, [, at]] of Object.entries(getOf(map, 'note', key)?.seen ?? {}) as [TutorRef, [0 | 1, number]][]) {
    if (at > 0) out.set(ref, at);
    else add([ref], noteAt);
  }
  if (unit.subject === 'en') for (const [ref, at] of practiceSeen()) out.set(ref, Math.max(at, out.get(ref) ?? 0));
  return out;
}
/** 上次出現超過這麼多天，才又算新題（設計值）。 */
export const FRESH_AFTER_DAYS = 21;
/** 新題：從沒出過，或上次出現超過 21 天。 */
export function isFresh(ref: TutorRef, seenAt: SeenAt, today: string): boolean {
  const at = seenAt.get(ref);
  return at === undefined || daysBetween(taiwanDayOf(at), today) > FRESH_AFTER_DAYS;
}
/** 挑好的題裡有幾題是新題；要在作答寫進紀錄之前算。 */
export const freshCount = (shown: readonly TutorItem[], seenAt: SeenAt, today: string): number => shown.filter((i) => isFresh(i.ref, seenAt, today)).length;
/** 單元確認要兩題新題才能升格。 */
export const UNIT_CHECK_ITEMS = 2;

/** 還沒載入題目，用科目估一筆幾秒。 */
export function entrySeconds(e: DueEntry): number {
  const family = TUTOR_SUBJECTS[e.unit.subject].family;
  const one = family === 'math' ? 200 : family === 'science' ? 140 : 80;
  return e.kind === 'unit' ? one * 2 : one;
}

/** 一筆複習要多久、要讀幾段選文。 */
export interface EntryCost {
  secs: number;
  passages: number;
}
/** 沒有自動批改題的單元，回想 3 題大約幾秒。 */
export const RECALL_SECONDS = 180;
/** 沒有可以自動批改的題（國寫、翻譯、作文）：單元確認改成回想 3 題。看資料，不寫死名單。 */
export const isSelfUnit = (items: readonly TutorItem[]): boolean => autoItems(items).length === 0;

/** 題目已經載入時照實際會出的那幾題算（有選文的加上讀的時間）；沒載入就用科目估。 */
export function entryCost(e: DueEntry, items: readonly TutorItem[] | null, seenAt: SeenAt, today: string): EntryCost {
  if (e.kind === 'unit' && items !== null && isSelfUnit(items)) return { secs: RECALL_SECONDS, passages: 0 };
  const shown = items === null ? [] : itemsForEntry(e, items, seenAt, today);
  if (shown.length === 0) return { secs: entrySeconds(e), passages: 0 };
  const passages = new Set(shown.filter((i) => i.passage !== null).map((i) => i.group ?? i.ref)).size;
  return { secs: shown.reduce((n, i) => n + tutorItemSeconds(i), 0) + passages * TUTOR_PASSAGE_SECONDS, passages };
}
/** 第一次用原題；之後換同技能沒做過的（recent：這個單元最近出過的，盡量不出），真的沒有才用原題。原題不在了就換題。 */
export function itemForReview(e: Extract<DueEntry, { kind: 'item' }>, items: readonly TutorItem[], recent: ReadonlySet<TutorRef> = new Set()): TutorItem | null {
  const original = findItem(items, e.key as TutorItem['ref']);
  if (original && original.mode !== 'self' && e.data.seen.length <= 1) return original;
  const seen = new Set([...e.data.seen, e.key as TutorItem['ref']]);
  const same = e.data.skill ? items.filter((i) => i.skills.includes(e.data.skill!)) : [];
  return pickItem(same, { tier: original?.tier ?? 'basic', used: seen, seen: recent, avoid: [] }) ?? (original && original.mode !== 'self' ? original : null) ?? pickItem(items, { tier: 'basic', used: seen, seen: recent });
}

/**
 * 單元確認的兩題：先拿新題（技能不同，至少一題進階以上）；不足兩題時用做過的補，最久沒出現的先。
 * 整個單元只有一題時就是一題；沒有自動批改題的單元是空的（改用回想 3 題）。
 */
export function itemsForUnitCheck(data: TutorUnitCheck, items: readonly TutorItem[], seenAt: SeenAt, today: string): TutorItem[] {
  const shownBefore = new Set(data.seen);
  const known = (i: TutorItem): boolean => !isFresh(i.ref, seenAt, today) || (shownBefore.has(i.ref) && !seenAt.has(i.ref));
  const fresh = autoItems(items).filter((i) => !known(i));
  const first = pickItem(fresh, { tier: 'advanced', used: new Set() });
  const second = first && pickItem(fresh, { tier: first.tier === 'basic' ? 'advanced' : 'basic', used: new Set([first.ref]), avoid: first.skills });
  const out = [second, first].filter((i) => i !== null);
  const old = autoItems(items).filter(known).sort((a, b) => (seenAt.get(a.ref) ?? Infinity) - (seenAt.get(b.ref) ?? Infinity));
  return [...old.slice(0, Math.max(0, UNIT_CHECK_ITEMS - out.length)), ...out];
}

/** 這一筆會出哪幾題。 */
export const itemsForEntry = (e: DueEntry, items: readonly TutorItem[], seenAt: SeenAt, today: string): TutorItem[] =>
  e.kind === 'unit' ? itemsForUnitCheck(e.data, items, seenAt, today) : [itemForReview(e, items, new Set(items.filter((i) => !isFresh(i.ref, seenAt, today)).map((i) => i.ref)))].filter((i) => i !== null);

const step = (stage: number, s: TutorScore, partial: boolean, today: string, left: number | null) => {
  const next = nextTutorReview(stage, { correct: s === 'pass' || (s === 'half' && !partial), hints: s === 'half' ? 1 : 0, partial, days_left: left });
  return { stage: next.stage, due: next.in_days === null ? null : addDays(today, next.in_days) };
};
export function afterItemReview(old: TutorItemReview, shown: TutorItem, o: { score: TutorScore; partial: boolean; mistake: TutorMistake | null }, today: string, left: number | null): TutorItemReview {
  // 原題第二次出現也要算「出過兩次」，之後才會換題，所以不去重；最多留 8 個。
  return { ...old, ...step(old.stage, o.score, o.partial, today, left), seen: [...old.seen, shown.ref].slice(-8), mistake: o.mistake ?? old.mistake };
}
/** 排進複習（按「排進複習」、做完 10 分鐘版或小測）：沒排過就排明天，已經排了的不動；不會變成「熟了」。 */
export function scheduleUnit(old: TutorUnitCheck | null, today: string, left: number | null): TutorUnitCheck {
  return old ?? { stage: 0, due: left !== null && left <= 1 ? null : addDays(today, 1), seen: [] };
}
/**
 * 做完單元確認：兩題新題都自己做對前進一格；有一題對（或靠提示做對）留原格；都錯回第一格。
 * fresh 是挑題那時候算的新題數（freshCount）。新題不足兩題時最多留在原格，照同一個間隔再排一次。
 */
export function afterUnitCheck(old: TutorUnitCheck, shown: readonly TutorItem[], scores: readonly TutorScore[], fresh: number, today: string, left: number | null): TutorUnitCheck {
  const all = scores.length > 0 && scores.every((x) => x === 'pass');
  const s: TutorScore = all && scores.length >= UNIT_CHECK_ITEMS && fresh >= UNIT_CHECK_ITEMS ? 'pass' : scores.some((x) => x !== 'fail') ? 'half' : 'fail';
  return { ...step(old.stage, s, false, today, left), seen: [...old.seen, ...shown.map((i) => i.ref)].slice(-12) };
}

// ───────────────────────── 沒有自動批改題的單元：回想 3 題 ─────────────────────────

/**
 * 這一次回想複習檔 self_check 的第幾題：上次不記得的先出，其餘輪流。total 是那個單元有幾題；
 * lessonForgot 是上課時標「不記得」的，第一次回想用。
 */
export function recallForCheck(check: TutorUnitCheck, total: number, lessonForgot: readonly number[] = []): number[] {
  const first = [...new Set(check.recall?.forgot ?? lessonForgot)].filter((i) => i < total);
  const rest = Array.from({ length: total }, (_, k) => ((check.recall?.next ?? 0) + k) % total).filter((i) => !first.includes(i));
  return [...first, ...rest].slice(0, TUTOR_LIMITS.recall);
}
/** 回想完：都記得間隔加一格，有一題不記得回第一格。stage 留在 0，所以狀態一直是「學習中」。 */
export function afterSelfCheck(old: TutorUnitCheck, shown: readonly number[], remembered: readonly boolean[], total: number, today: string, left: number | null): TutorUnitCheck {
  const forgot = shown.filter((_, i) => !remembered[i]);
  const next = step(Math.min(old.self_stage ?? 0, TUTOR_REVIEW_DONE), shown.length > 0 && forgot.length === 0 ? 'pass' : 'fail', false, today, left);
  // 輪到哪裡：從上次的位置往後，第一題這次沒有出的。
  const from = old.recall?.next ?? 0;
  const turn = Array.from({ length: total }, (_, k) => (from + k) % total).find((i) => !shown.includes(i));
  return { stage: 0, self_stage: next.stage, due: next.due, seen: old.seen, recall: { forgot, next: turn ?? 0 } };
}
