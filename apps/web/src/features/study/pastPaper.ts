/**
 * 歷屆題與英文題型練習寫錯，回到單元（docs/design/one-study.md §2.10）。
 *
 *   歷屆題    每一題的對錯寫進對應單元的 note.exam；有寫錯的單元排單元確認（一天最多 3 個單元）
 *   題型練習  沒做對、單元題庫收了的題，走 recordAnswers 變成錯題
 *
 * 題號 → 單元的對照要下載。交卷的那一刻先把對錯留在這個分頁（sessionStorage），寫進紀錄之後才拿掉：
 * 對照還沒載到、斷線、重新整理都不會不見，畫面寫「還沒記到單元複習」與「再試一次」。
 * 每一題的時間是作答那一刻，所以重試幾次結果都一樣。
 */
import { emptyNote, isExamKey, reviewStage, taiwanDayOf, TUTOR_REVIEW_DONE, type NoteMark, type TutorRecord, type TutorRef, type TutorUnitNote } from '@gsat/shared';
import { useSyncExternalStore } from 'react';
import { forgetFailedLoads } from '../../data/client';
import { loadBankUnits, loadPaperUnits, loadUnitIndex, refOf, type PaperUnits } from '../../data/units';
import { getSessionNow } from '../../lib/api';
import { recordAnswers, type AnswerResult } from '../tutor/actions';
import { addDays } from '../tutor/day';
import { getOf, listOf, prefsOf, recordOf, recordsNow, updateRecords, type Stamp } from '../tutor/store';
import { isEmptyAnswer, type AttemptState } from '../exams/attempt';
import { subjectOfPaperId } from '../math/subjects';
import { daysToExam, effectiveDue, examOf } from './examDate';
import { studyLock, studyPerson, subscribeOwner, WAITING_KEY } from './owner';

type RecordMap = ReadonlyMap<string, TutorRecord>;
/** 寫錯的單元一天最多排幾個（設計值）：一份考卷錯十幾題時，不會明天全部到期。 */
export const PAST_UNITS_PER_DAY = 3;

// ───────────────────────── 寫進紀錄（純函式） ─────────────────────────

const hasMiss = (n: TutorUnitNote | null | undefined): boolean => n != null && Object.values(n.exam).some(([ok]) => ok === 0);

/**
 * 一份卷子的對錯 → 要寫的紀錄。marks：題號 → [對不對, 作答的時間]；units：題號 → 單元，第一個最主要。
 * 時間沒有比紀錄裡的晚就不算新的作答，也不再排，所以重試不會重複。
 */
export function pastRecords(map: RecordMap, stamp: Stamp, paper: string, marks: Readonly<Record<string, NoteMark>>, units: PaperUnits['units']): TutorRecord[] {
  const notes = new Map<string, TutorUnitNote>();
  const changed = new Set<string>();
  /** 單元 → 這次寫錯幾題。一題屬於兩個單元時，兩邊都列，只排第一個。 */
  const missed = new Map<string, number>();
  for (const [label, mark] of Object.entries(marks)) {
    const key = `${paper}#${label}`;
    if (!isExamKey(key)) continue;
    for (const [i, unit] of (units[label] ?? []).entries()) {
      const note = notes.get(unit) ?? getOf(map, 'note', unit) ?? emptyNote();
      notes.set(unit, note);
      if (mark[1] <= (note.exam[key]?.[1] ?? -1)) continue;
      notes.set(unit, { ...note, exam: { ...note.exam, [key]: mark } });
      changed.add(unit);
      if (i === 0 && mark[0] === 0) missed.set(unit, (missed.get(unit) ?? 0) + 1);
    }
  }
  // 沒有變的原樣交回去：上一次沒存進 localStorage 時，「再試一次」才會真的再寫一次。
  const out = [...notes].map(([unit, note]) => (changed.has(unit) ? recordOf('note', unit, stamp('note', unit), note) : (map.get(`note ${unit}`) ?? null))).filter((r) => r !== null);

  const today = taiwanDayOf(Math.max(0, ...Object.values(marks).map((m) => m[1])));
  const exam = examOf(prefsOf(map), today);
  const left = daysToExam(exam, today);
  /** 那一天已經有幾個單元是因為寫錯歷屆題排的。 */
  const load = new Map<string, number>();
  const add = (day: string | null, n: number): void => {
    if (day !== null) load.set(day, (load.get(day) ?? 0) + n);
  };
  for (const r of listOf(map, 'unit')) if (hasMiss(notes.get(r.key) ?? getOf(map, 'note', r.key))) add(r.data.due, 1);
  for (const [unit] of [...missed].sort((a, b) => b[1] - a[1])) {
    const old = map.get(`unit ${unit}`);
    // 學生取消過提醒：列在單元頁，但不自動排。
    if (old && old.data === null) continue;
    let slot = addDays(today, 1);
    while ((load.get(slot) ?? 0) >= PAST_UNITS_PER_DAY) slot = addDays(slot, 1);
    const check = getOf(map, 'unit', unit);
    if (check && old) {
      const stage = reviewStage(check);
      const due = effectiveDue({ at: old.at, stage, due: check.due }, today, exam);
      // 更早的不動。看起來沒有日期、又不是走完四格的，是考試太近才不排的，也不動。
      if (due !== null ? due <= slot : stage < TUTOR_REVIEW_DONE) continue;
      add(check.due, -1);
    }
    const due = !check && left !== null && left <= 1 ? null : slot;
    add(due, 1);
    out.push(recordOf('unit', unit, stamp('unit', unit), check ? { ...check, due } : { stage: 0, due, seen: [] }));
  }
  return out;
}

// ───────────────────────── 還沒寫進去的 ─────────────────────────

/** 一題；partial：多選部分對（只有題型練習用得到）。 */
type Mark = [...NoteMark, partial?: true];
interface Waiting {
  owner: string;
  marks: Record<string, Mark>;
}
/** 卷子代號，或題型練習的 `uid@版本` → 還沒寫進去的。 */
type WaitingMap = Readonly<Record<string, Waiting>>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isMark = (v: unknown): v is Mark => Array.isArray(v) && (v[0] === 0 || v[0] === 1) && Number.isSafeInteger(v[1]) && v[1] >= 0;
function readWaiting(): WaitingMap {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(WAITING_KEY) ?? '{}');
    if (!isObj(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, Waiting] => isObj(e[1]) && typeof e[1]['owner'] === 'string' && isObj(e[1]['marks']) && Object.values(e[1]['marks']).every(isMark)));
  } catch {
    return {};
  }
}

export interface PastState {
  waiting: WaitingMap;
  /** 試過沒有成功的，與重新整理之前留下來的。 */
  failed: ReadonlySet<string>;
  busy: ReadonlySet<string>;
  /** 這台的學習紀錄是別人的，沒有記。 */
  skipped: ReadonlySet<string>;
}
const fresh = (): PastState => {
  const waiting = readWaiting();
  return { waiting, failed: new Set(Object.keys(waiting)), busy: new Set(), skipped: new Set() };
};
let state: PastState | null = null;
const now = (): PastState => (state ??= fresh());
const listeners = new Set<() => void>();
function set(patch: Partial<PastState>): void {
  state = { ...now(), ...patch };
  if (patch.waiting) {
    try {
      if (Object.keys(patch.waiting).length === 0) sessionStorage.removeItem(WAITING_KEY);
      else sessionStorage.setItem(WAITING_KEY, JSON.stringify(patch.waiting));
    } catch {
      // 留在記憶體，重新整理之後不能再試。
    }
  }
  for (const f of [...listeners]) f();
}
const subscribe = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const usePastState = (): PastState => useSyncExternalStore(subscribe, now, now);
const without = <T,>(s: ReadonlySet<T>, v: T): Set<T> => new Set([...s].filter((x) => x !== v));
const withOne = <T,>(s: ReadonlySet<T>, v: T): Set<T> => new Set([...s, v]);
function drop(id: string): void {
  const { [id]: _, ...waiting } = now().waiting;
  set({ waiting, failed: without(now().failed, id), busy: without(now().busy, id) });
}
/** 訪客做的，之後登入了就是他的；其他情況換了人就不可以寫進去。 */
const stillMine = (w: Waiting): boolean => w.owner === 'guest' || w.owner === studyPerson();
/** 還不知道是誰時交的卷：知道了再記。 */
const paused = new Set<string>();
subscribeOwner((erased) => {
  const { waiting } = now();
  const { session } = getSessionNow();
  // 清掉了，或確定換了人（登出、別人登入）：上一位還沒記到的不留著。
  const gone = Object.keys(waiting).filter((id) => erased || ((session === 'in' || session === 'out') && !stillMine(waiting[id]!)));
  if (gone.length > 0) set({ waiting: Object.fromEntries(Object.entries(waiting).filter(([id]) => !gone.includes(id))), failed: new Set([...now().failed].filter((id) => !gone.includes(id))) });
  if (paused.size > 0 && studyLock() !== 'loading') {
    const ids = [...paused];
    paused.clear();
    for (const id of ids) void savePast(id);
  }
});
/** 測試用：當成重新整理。 */
export function reloadPastState(): void {
  state = null;
  paused.clear();
}

// ───────────────────────── 對照 ─────────────────────────

/** 開始作答時先載好的那一次可能失敗了，而且失敗會被記住：忘掉再載一次。 */
const loadTwice = <T,>(load: () => Promise<T>): Promise<T> =>
  load().catch(() => {
    forgetFailedLoads();
    return load();
  });
export async function unitsOfPaper(paper: string): Promise<PaperUnits['units']> {
  const { units } = await loadTwice(() => loadPaperUnits(paper));
  // 舊課綱數學看不出是數學A 還是數學B，兩科的單元都在：留學生在準備的那一科，沒選過就是數學A。
  if (!/^gsat-math-\d/.test(paper)) return units;
  let keep = (unit: string): boolean => unit.startsWith('ma/');
  if (prefsOf(recordsNow()).math_track === 'mb') {
    const mine = new Set((await loadTwice(loadUnitIndex)).subjects.find((s) => s.code === 'mb')?.units.map((u) => refOf('mb', u)));
    keep = (unit) => mine.has(unit);
  }
  return Object.fromEntries(Object.entries(units).map(([label, list]) => [label, list.filter(keep)]));
}
const isBank = (id: string): boolean => id.includes('@');

function writeBank(group: string, marks: Waiting['marks'], codes: Readonly<Record<string, string[]>>): boolean {
  const byUnit = new Map<string, AnswerResult[]>();
  for (const [label, [ok, , partial]] of Object.entries(marks)) {
    // 觀念與解題都收了這一題時，錯題放在第一個單元。
    const unit = codes[label]?.[0];
    if (unit && ok === 0) byUnit.set(unit, [...(byUnit.get(unit) ?? []), { ref: `bank:${group}#${label}` as TutorRef, skill: null, result: partial ? 'partial' : 'wrong' }]);
  }
  return [...byUnit].map(([unit, results]) => recordAnswers({ subject: 'en', unit }, results)).every(Boolean);
}
/** 把還沒寫進去的寫進紀錄。成功才拿掉；同時叫兩次也只寫一次。 */
export async function savePast(id: string): Promise<void> {
  if (!now().waiting[id]) return;
  set({ busy: withOne(now().busy, id) });
  let write: (marks: Waiting['marks']) => boolean;
  try {
    if (isBank(id)) {
      const codes = (await loadTwice(loadBankUnits)).groups[id] ?? {};
      write = (marks) => writeBank(id, marks, codes);
    } else {
      const units = await unitsOfPaper(id);
      write = (marks) => updateRecords((map, stamp) => pastRecords(map, stamp, id, marks as Record<string, NoteMark>, units));
    }
  } catch {
    if (now().waiting[id]) set({ failed: withOne(now().failed, id), busy: without(now().busy, id) });
    return;
  }
  const w = now().waiting[id];
  if (!w) return;
  if (studyLock() !== null || !stillMine(w)) {
    drop(id);
    set({ skipped: withOne(now().skipped, id) });
  } else if (write(w.marks)) drop(id);
  else set({ failed: withOne(now().failed, id), busy: without(now().busy, id) });
}
function wait(id: string, marks: Waiting['marks']): Promise<void> {
  if (Object.keys(marks).length === 0) return Promise.resolve();
  const lock = studyLock();
  if (lock !== null && lock !== 'loading') {
    set({ skipped: withOne(now().skipped, id) });
    return Promise.resolve();
  }
  const old = now().waiting[id];
  set({ waiting: { ...now().waiting, [id]: { owner: studyPerson(), marks: { ...(old && stillMine(old) ? old.marks : {}), ...marks } } }, skipped: without(now().skipped, id) });
  if (lock === 'loading') {
    paused.add(id);
    return Promise.resolve();
  }
  return savePast(id);
}

export interface PastAnswer {
  /** 題本上的題號：「3」「A」「一(1)」。 */
  label: string;
  /** 拿滿分才算對；沒作答的算錯。 */
  ok: boolean;
}
/** 一份卷子交卷，或看了幾題的答案。只給自動批改的題；at 是作答那一刻。 */
export const notePastPaper = (paper: string, answers: readonly PastAnswer[], at: number = Date.now()): Promise<void> =>
  wait(paper, Object.fromEntries(answers.map((a) => [a.label, [a.ok ? 1 : 0, at] satisfies Mark])));

type Outcomes = Readonly<Record<string, { status: string }>>;
const isRight = (status: string): boolean => status === 'correct' || status === 'all_credit';
/** 題型練習交卷：只記沒做對的；做過的題組另外當成看過（review.ts 的 seenAtOf）。group 是 `uid@版本`。 */
export const notePractice = (group: string, outcomes: Outcomes, at: number = Date.now()): Promise<void> =>
  wait(group, Object.fromEntries(Object.entries(outcomes).flatMap(([label, o]): [string, Mark][] => (isRight(o.status) ? [] : [[label, o.status === 'partial' ? [0, at, true] : [0, at]]]))));

/** 計分結果裡自動批改的題。 */
export const autoAnswers = (outcomes: Readonly<Record<string, { kind: string; status?: string }>>): { key: string; ok: boolean }[] =>
  Object.entries(outcomes).flatMap(([key, o]) => (o.kind === 'auto' ? [{ key, ok: isRight(o.status ?? '') }] : []));

/** 沒做對的題號。練習模式沒寫也沒看答案的不算錯。 */
export const autoWrong = (outcomes: Parameters<typeof autoAnswers>[0], s: Pick<AttemptState, 'mode' | 'answers' | 'revealed'>): string[] =>
  autoAnswers(outcomes).flatMap(({ key, ok }) => (ok || (s.mode === 'practice' && !s.revealed.includes(key) && isEmptyAnswer(s.answers[key] ?? '')) ? [] : [key]));

// ───────────────────────── 給畫面用 ─────────────────────────

/** 這份卷子有沒有記過（全部寫對、全部標了「已經會了」也算記過）。 */
export const isNoted = (map: RecordMap, paper: string): boolean => listOf(map, 'note').some((r) => Object.keys(r.data.exam).some((k) => k.startsWith(`${paper}#`)));

export interface UnitMissCount {
  /** 幾題；一題屬於兩個單元只算一題。 */
  count: number;
  units: { unit: string; n: number }[];
  /** 哪些題（題號，或題庫的題目代號）。 */
  refs: string[];
}
function countMisses(pairs: readonly (readonly [unit: string, ref: string])[]): UnitMissCount {
  const refs = [...new Set(pairs.map(([, ref]) => ref))];
  const units = new Map<string, number>();
  for (const [unit] of pairs) units.set(unit, (units.get(unit) ?? 0) + 1);
  return { count: refs.length, units: [...units].map(([unit, n]) => ({ unit, n })).sort((a, b) => b.n - a.n), refs };
}
/** 這份卷子（或這組題型練習）現在記在各單元的錯題，多的在前。 */
export function missesIn(map: RecordMap, id: string): UnitMissCount {
  const pairs: [unit: string, ref: string][] = [];
  const add = (unit: string, ref: string): void => void pairs.push([unit, ref]);
  if (isBank(id)) {
    for (const r of listOf(map, 'item')) if (r.key.startsWith(`bank:${id}#`) && r.data.unit) add(`${r.data.unit.subject}/${r.data.unit.unit}`, r.key);
  } else {
    for (const r of listOf(map, 'note')) for (const [key, [ok]] of Object.entries(r.data.exam)) if (ok === 0 && key.startsWith(`${id}#`)) add(r.key, key.slice(id.length + 1));
  }
  return countMisses(pairs);
}
/** 沒有記錄可以看時（這個功能之前交的卷、學習紀錄是別人的）：直接從寫錯的題號算。 */
export const missesOf = (wrong: readonly string[], units: PaperUnits['units']): UnitMissCount => countMisses(wrong.flatMap((label) => (units[label] ?? []).map((u) => [u, label] as const)));

/** 歷屆題的主題頁。英文沒有主題頁。 */
export function topicPath(paper: string, topic: string): string | null {
  if (/^(?:gsat|ast)-math/.test(paper)) {
    const tab = subjectOfPaperId(paper);
    return `/math/units?unit=${topic}${tab === 'old' ? '' : `&subject=${tab}`}`;
  }
  if (paper.startsWith('gsat-social-')) return `/social/units?unit=${topic}`;
  if (paper.startsWith('gsat-chinese-')) return `/chinese/units/${topic}`;
  const science = ([['gsat-nat-', 'science'], ['ast-phy-', 'physics'], ['ast-chem-', 'chemistry'], ['ast-bio-', 'biology']] as const).find(([head]) => paper.startsWith(head));
  return science ? `/science/units/${science[1]}/${topic}` : null;
}
/** 這個單元寫錯的題，最多是從哪個主題來的。 */
export function topicOfUnit(file: PaperUnits, wrong: readonly string[], unit: string): string | null {
  const n = new Map<string, number>();
  for (const label of wrong) {
    const topic = file.topics?.[label]?.[file.units[label]?.indexOf(unit) ?? -1];
    if (topic) n.set(topic, (n.get(topic) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
