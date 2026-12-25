/**
 * 單元頁用的進度（docs/design/one-study.md §2）。單元、錯題、每一題的對錯都在 features/tutor/store.ts，這裡只換成單元頁好用的形狀，
 * 不自己讀寫那個鍵；要寫一律呼叫 features/tutor/actions.ts。
 *
 * 只有做到一半的練習（gsat-unit-practice:v1，不同步，最多 40 份；滿了先刪做完的，再刪最久沒動的）由這裡存。
 * 存不進去時留在記憶體，寫入函式回傳 false，頁面照實說「沒有存起來」。紀錄是別人的時候一樣只留在記憶體，也不讀他的。
 */
import { parseTutorUnitKey, reviewStage, taiwanDayOf, TUTOR_REVIEW_DONE, type ExamKey, type TutorRef, type TutorUnitNote, type TutorUnitRef } from '@gsat/shared';
import type { Tier } from '../../data/units';
import { effectiveDue, examOf } from '../study/examDate';
import { claimStudy, PRACTICE_KEY, studyLock, subscribeOwner } from '../study/owner';
import { acceptAnswer, acceptExam, finishQuick, finishTest, planUnit, recordAnswers, type AnswerResult } from '../tutor/actions';
import { practicePath, unitPath } from '../tutor/paths';
import { dueEntries, reviewEntries } from '../tutor/review';
import { getOf, listOf, prefsOf, recordsNow, removeRecord, useRecords } from '../tutor/store';
import type { Answer } from './grade';

export { useRecords };
type Records = ReturnType<typeof recordsNow>;
const SESSION_MAX = 40;
const unitOf = (ref: string): TutorUnitRef => {
  const unit = parseTutorUnitKey(ref);
  if (!unit) throw new Error(`不是單元：${ref}`);
  return unit;
};

// ───────────────────────── 日期（台灣） ─────────────────────────

export function today(now: number = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** 「12 月 25 日（明天）」。 */
export function dayLabel(day: string, from: string = today()): string {
  const [, m, d] = day.split('-').map(Number);
  const n = daysBetween(from, day);
  const rel = n === 0 ? '今天' : n === 1 ? '明天' : n > 1 ? `${n} 天後` : `過了 ${-n} 天`;
  return `${m} 月 ${d} 日（${rel}）`;
}

// ───────────────────────── 下次複習與答錯的題 ─────────────────────────

export interface UnitPlan {
  stage: number;
  /** 照考試日調整過的；現在不排是 null。 */
  due: string | null;
  /** 四次都走完了。沒走完但 due 是 null：離考試太近，不再排。 */
  done: boolean;
}
export function unitPlan(map: Records, ref: string, day: string = today()): UnitPlan | null {
  const check = getOf(map, 'unit', ref);
  if (!check) return null;
  const stage = reviewStage(check);
  return { stage, due: effectiveDue({ at: map.get(`unit ${ref}`)!.at, stage, due: check.due }, day, examOf(prefsOf(map), day)), done: stage >= TUTOR_REVIEW_DONE };
}
/** 沒排過就排明天；已經排了的不動。 */
export const planReview = (ref: string, day: string = today()): boolean => planUnit(unitOf(ref), day);
export const cancelReview = (ref: string): boolean => removeRecord('unit', ref);
/** 今天該複習的單元，最急的在前。 */
export const dueUnits = (map: Records, day: string = today()): { ref: string; due: string }[] => dueEntries(map, day).flatMap((e) => (e.kind === 'unit' && e.due !== null ? [{ ref: e.key, due: e.due }] : []));

export interface Miss {
  ref: string;
  stage: number;
  due: string | null;
}
/** 這個單元答錯過、還沒練到穩的題（單元題庫的代號就看得出單元；英文與其他來源看紀錄裡的單元）。 */
export const unitMisses = (map: Records, ref: string, day: string = today()): Miss[] =>
  reviewEntries(map, day).flatMap((e) => (e.kind === 'item' && `${e.unit.subject}/${e.unit.unit}` === ref && e.stage < TUTOR_REVIEW_DONE ? [{ ref: e.key, stage: e.stage, due: e.due }] : []));
/** 學生自己移除一題。 */
export const removeMiss = (item: string): boolean => removeRecord('item', item);
/** 這個單元寫錯的歷屆題，最近的在前。 */
export const unitExamMisses = (map: Records, ref: string): ExamKey[] =>
  (Object.entries(getOf(map, 'note', ref)?.exam ?? {}) as [ExamKey, [0 | 1, number]][]).filter(([, [ok]]) => ok === 0).sort((a, b) => b[1][1] - a[1][1]).map(([key]) => key);
export const clearExamMiss = (key: ExamKey): boolean => acceptExam(key);
/** 現在可以重做的：剛答錯的、和隔幾天再考一次的日子到了的。其他是「答對過，過幾天再確認」。 */
export const missReady = (m: Miss, day: string = today()): boolean => m.stage === 0 || m.due === null || m.due <= day;

export type ItemResult = Omit<AnswerResult, 'ref' | 'mistake'> & { ref: string };
/** 一次寫進整份的對錯：沒做對的進錯題，已經到期又做對的才前進一格；一次就對又沒有錯過的題不留在錯題裡。 */
export const recordResults = (ref: string, results: readonly ItemResult[], day: string = today()): boolean => recordAnswers(unitOf(ref), results as readonly AnswerResult[], day);
/** 短答改判成對：這一題不算錯過。 */
export const forgetMiss = (ref: string, item: string): boolean => acceptAnswer(unitOf(ref), item as TutorRef);

// ───────────────────────── 做過的題與小測 ─────────────────────────

export interface UnitNotes {
  /** 10 分鐘版的 4 題做完的日期。 */
  quick?: string;
  tests: Partial<Record<Tier, { right: number; total: number; at: string }>>;
  /** 做過的題上次對（1）或錯（0）。 */
  seen: Record<string, 0 | 1>;
}
const NO_NOTES: UnitNotes = { tests: {}, seen: {} };
type AllNotes = Record<string, UnitNotes>;
/** 同一筆 note 每次都給同一個物件，畫面才不會一直重畫。 */
const views = new WeakMap<TutorUnitNote, UnitNotes>();
function viewOf(note: TutorUnitNote | null): UnitNotes {
  if (!note) return NO_NOTES;
  let v = views.get(note);
  if (!v) {
    const tests = Object.fromEntries(Object.entries(note.tests).map(([tier, t]) => [tier, { ...t, at: taiwanDayOf(t.at) }]));
    v = { ...(note.quick ? { quick: note.quick } : {}), tests, seen: Object.fromEntries(Object.entries(note.seen).map(([ref, [ok]]) => [ref, ok])) };
    views.set(note, v);
  }
  return v;
}
const allViews = new WeakMap<Records, AllNotes>();
function allOf(map: Records): AllNotes {
  let v = allViews.get(map);
  if (!v) allViews.set(map, (v = Object.fromEntries(listOf(map, 'note').map((r) => [r.key, viewOf(r.data)]))));
  return v;
}
export const notesOf = (ref: string): UnitNotes => viewOf(getOf(recordsNow(), 'note', ref));
export const useUnitNotes = (ref: string): UnitNotes => viewOf(getOf(useRecords(), 'note', ref));
export const useAllNotes = (): AllNotes => allOf(useRecords());
/** 做完 10 分鐘版、分級小測：記下來，沒排過複習就排明天。 */
export const markQuickDone = (ref: string, day: string = today()): boolean => finishQuick(unitOf(ref), day);
export const saveTest = (ref: string, tier: Tier, right: number, total: number, day: string = today()): boolean => finishTest(unitOf(ref), tier, right, total, day);

// ───────────────────────── 做到一半的練習 ─────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
type Sessions = Record<string, SessionState>;
/** 上一次沒有存進去的那一份；鎖住時做的另外放，打開之後丟掉。 */
let unsaved: Sessions | null = null;
let locked: Sessions = {};
subscribeOwner((erased) => {
  if (erased) unsaved = null;
  if (erased || studyLock() === null) locked = {};
});
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    // 別的分頁清掉了：記憶體裡的也不要了。
    if (e.key === null || (e.key === PRACTICE_KEY && e.newValue === null)) unsaved = null;
  });
}
/** 測試用：清掉記憶體裡的狀態。 */
export function resetStoreForTests(): void {
  unsaved = null;
  locked = {};
}

export interface SessionState {
  refs: string[];
  /** 題目改版後舊的作答不能再用。 */
  revs: string[];
  /** each：做一題看一題；all：全部做完再看。 */
  mode: 'each' | 'all';
  label: string;
  answers: Record<string, Answer>;
  /** 看過幾層提示。 */
  hints: Record<string, number>;
  /** 已經對過答案的題（all 模式交卷後是全部）。 */
  checked: string[];
  /** 短答改判成對的題、非選自評勾到的項目。 */
  accepted: string[];
  self: Record<string, number[]>;
  /** 結果已經寫進紀錄的題，不重複寫。 */
  saved: string[];
  finished: boolean;
  at: number;
  /** 單元名稱：首頁不下載單元資料，做到一半的那一列要寫。 */
  name?: string;
}
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isMapOf = (v: unknown, ok: (x: unknown) => boolean) => isObject(v) && Object.values(v).every(ok);
const isSession = (v: unknown): v is SessionState =>
  isObject(v) && [v['refs'], v['revs'], v['checked'], v['accepted'], v['saved']].every(isTexts) && (v['mode'] === 'each' || v['mode'] === 'all') && typeof v['label'] === 'string' &&
  isMapOf(v['answers'], isTexts) && isMapOf(v['hints'], isCount) && isMapOf(v['self'], (x) => Array.isArray(x) && x.every(isCount)) && typeof v['finished'] === 'boolean' && typeof v['at'] === 'number' && (v['name'] === undefined || typeof v['name'] === 'string');
function readSessions(): Sessions {
  if (studyLock() !== null) return locked;
  if (unsaved) return unsaved;
  let body: unknown = null;
  try {
    body = JSON.parse(localStorage.getItem(PRACTICE_KEY) ?? 'null');
  } catch {
    // 存取被擋或壞掉：當成沒有做到一半的練習。對過答案的題早就寫進紀錄了。
  }
  return isObject(body) ? (Object.fromEntries(Object.entries(body).filter(([, v]) => isSession(v))) as Sessions) : {};
}
/** 填過又清空的不算。 */
const filled = (s: SessionState, ref: string): boolean => (s.answers[ref] ?? []).some((x) => x.trim() !== '');
const started = (s: SessionState): boolean => s.checked.length > 0 || s.refs.some((r) => filled(s, r));
export interface HalfDone {
  /** `ma/exp_log`。 */
  unitRef: string;
  name: string;
  /** 「穩定基礎練習還有 6 題」。 */
  detail: string;
  to: string;
  at: number;
}
/** 練習的鍵（ReviewPracticePage 的 keyOf、單元頁的 quickKey）→ 回到那一份的網址。 */
function pathOfSession(key: string): string | null {
  const [ref = '', kind, ...rest] = key.split(':');
  const [subject, unit] = ref.split('/');
  if (!subject || !unit) return null;
  const item = rest.join(':');
  if (kind === 'quick') return unitPath(subject, unit);
  if (kind === 'free') return practicePath(subject, unit, 'go=1');
  if (kind === 'write') return practicePath(subject, unit, 'write=1');
  if (kind === 'test' && item) return practicePath(subject, unit, `tier=${item}&test=1`);
  return kind === 'mistakes' ? practicePath(subject, unit, `mistakes=1${item && `&item=${encodeURIComponent(item)}`}`) : null;
}
/** 作答過、還沒做完的練習，最近的在前。一個單元只列最近的一份。 */
export function halfDone(only?: string): HalfDone[] {
  const seen = new Set<string>();
  return Object.entries(readSessions())
    .filter(([, s]) => !s.finished && started(s))
    .sort((a, b) => b[1].at - a[1].at)
    .flatMap(([key, s]) => {
      const unitRef = key.split(':')[0]!;
      const to = pathOfSession(key);
      if (to === null || seen.has(unitRef) || (only !== undefined && unitRef !== only)) return [];
      seen.add(unitRef);
      const left = s.refs.filter((r) => !s.checked.includes(r) && (s.mode === 'each' || !filled(s, r))).length;
      return [{ unitRef, name: s.name ?? '單元練習', detail: `${s.label}${key.split(':')[1] === 'free' ? '練習' : ''}${left > 0 ? `還有 ${left} 題` : '寫完了，還沒對答案'}`, to, at: s.at }];
    });
}
/** 做到一半、最近動過的那一份；match 看鍵（國文專區的「做幾題」不在 halfDone 裡）。 */
export function openSession(match: (key: string) => boolean): { key: string; state: SessionState } | null {
  const [hit] = Object.entries(readSessions()).filter(([key, s]) => match(key) && !s.finished && started(s)).sort((a, b) => b[1].at - a[1].at);
  return hit ? { key: hit[0], state: hit[1] } : null;
}
export const loadSession = (key: string): SessionState | null => readSessions()[key] ?? null;
export function saveSession(key: string, state: SessionState | null): boolean {
  const { [key]: _old, ...rest } = readSessions();
  // 滿了先刪做完的與還沒動筆的，做到一半的最後才刪。
  const spare = (s: SessionState) => (s.finished || Object.keys(s.answers).length + s.checked.length === 0 ? 1 : 0);
  const next = Object.entries(state ? { ...rest, [key]: state } : rest).sort((a, b) => Number(b[0] === key) - Number(a[0] === key) || spare(a[1]) - spare(b[1]) || b[1].at - a[1].at).slice(0, SESSION_MAX);
  const all = Object.fromEntries(next);
  if (studyLock() !== null) {
    locked = all;
    return false;
  }
  try {
    if (!claimStudy()) throw new Error('記不下這是誰的');
    localStorage.setItem(PRACTICE_KEY, JSON.stringify(all));
    unsaved = null;
    return true;
  } catch {
    unsaved = all;
    return false;
  }
}
