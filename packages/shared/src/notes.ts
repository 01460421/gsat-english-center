/**
 * 單元的作答紀錄 `note` 的檢查與合併（docs/design/one-study.md §2.2）。網站與 Worker 用同一支。
 *
 * 每一題有自己的時間：兩個分頁或兩台裝置各做不同的題都要留下，同一題以較晚的那次作答為準。
 * 交換順序、換結合順序、重複合併，內容都一樣，所以不需要版本號。
 */
import { TIERS, type Tier } from './tiers';
import { isTutorRef, type TutorRef } from './tutor-items';

/** 歷屆題：`{卷子}#{題號標籤}`。標籤可能是「A」「一(1)」「二、3」，所以不用 TutorRef。 */
export type ExamKey = `${string}#${string}`;
/** [上次對不對, 那一次作答的毫秒]；從舊資料搬來、不知道何時的是 0。 */
export type NoteMark = [0 | 1, number];
export interface NoteTest {
  right: number;
  total: number;
  at: number;
}
export interface TutorUnitNote {
  /** 10 分鐘版最近一次做完的台灣日期。 */
  quick: string | null;
  /** 三級小測最近一次的成績。 */
  tests: Partial<Record<Tier, NoteTest>>;
  /** 練習題。 */
  seen: Record<TutorRef, NoteMark>;
  /** 歷屆題。 */
  exam: Record<ExamKey, NoteMark>;
}
/** 一個單元最多記幾題；超過時丟時間最舊的，同時間丟代號順序在後的。 */
export const TUTOR_NOTE_LIMITS = { seen: 200, exam: 120, testItems: 200 } as const;
export const emptyNote = (): TutorUnitNote => ({ quick: null, tests: {}, seen: {}, exam: {} });

const EXAM_KEY = /^[a-z0-9-]{3,40}#[^\s#]{1,12}$/;
export const isExamKey = (v: unknown): v is ExamKey => typeof v === 'string' && EXAM_KEY.test(v);

const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
type Marks = Record<string, NoteMark>;
/** 照代號排好；超過上限的丟掉。內容相同時寫出來的文字也相同。 */
function capped(marks: Iterable<[string, NoteMark]>, max: number): Marks {
  let list = [...marks];
  if (list.length > max) list = list.sort((a, b) => b[1][1] - a[1][1] || byCode(a[0], b[0])).slice(0, max);
  return Object.fromEntries(list.sort((a, b) => byCode(a[0], b[0])));
}

// ───────────────────────── 檢查 ─────────────────────────

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {});
const int = (v: unknown, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null);
function marksOf(v: unknown, ok: (key: string) => boolean, max: number): Marks {
  const out: [string, NoteMark][] = [];
  for (const [key, m] of Object.entries(obj(v))) {
    if (!ok(key) || !Array.isArray(m) || m.length !== 2 || (m[0] !== 0 && m[0] !== 1)) continue;
    const at = int(m[1], Number.MAX_SAFE_INTEGER);
    if (at !== null) out.push([key, [m[0], at]]);
  }
  return capped(out, max);
}
/** 壞掉的那一題丟掉，其他照留；所以一定回得出一筆。day 是日期的檢查（tutor.ts 給）。 */
export function cleanNote(o: Record<string, unknown>, day: (v: unknown) => string | null): TutorUnitNote {
  const tests: TutorUnitNote['tests'] = {};
  for (const tier of TIERS) {
    const t = obj(obj(o['tests'])[tier]);
    const total = int(t['total'], TUTOR_NOTE_LIMITS.testItems);
    const right = total === null ? null : int(t['right'], total);
    const at = int(t['at'], Number.MAX_SAFE_INTEGER);
    if (total !== null && right !== null && at !== null) tests[tier] = { right, total, at };
  }
  return { quick: day(o['quick']), tests, seen: marksOf(o['seen'], isTutorRef, TUTOR_NOTE_LIMITS.seen), exam: marksOf(o['exam'], isExamKey, TUTOR_NOTE_LIMITS.exam) };
}

// ───────────────────────── 合併 ─────────────────────────

function sameMarks(a: Marks, b: Marks): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => b[k] !== undefined && a[k]![0] === b[k][0] && a[k]![1] === b[k][1]);
}
const sameTest = (a: NoteTest | undefined, b: NoteTest | undefined): boolean => a === b || (a !== undefined && b !== undefined && a.at === b.at && a.right === b.right && a.total === b.total);
/** 內容有沒有不同（不看整筆的 at）：要不要送給伺服器看這個。 */
export function sameNote(a: TutorUnitNote, b: TutorUnitNote): boolean {
  return a === b || (a.quick === b.quick && TIERS.every((t) => sameTest(a.tests[t], b.tests[t])) && sameMarks(a.seen, b.seen) && sameMarks(a.exam, b.exam));
}

/** 較晚的；時間相同時錯的贏。 */
const laterMark = (a: NoteMark, b: NoteMark): NoteMark => (a[1] !== b[1] ? (a[1] > b[1] ? a : b) : a[0] <= b[0] ? a : b);
function mergeMarks(a: Marks, b: Marks, max: number): Marks {
  if (sameMarks(a, b)) return a;
  const out = new Map(Object.entries(a));
  for (const [k, m] of Object.entries(b)) {
    const old = out.get(k);
    out.set(k, old ? laterMark(old, m) : m);
  }
  return capped(out, max);
}
const rateOf = (t: NoteTest): number => (t.total === 0 ? 0 : t.right / t.total);
/** 較晚的；時間相同時取對的比例低的，再相同取題數多的。 */
function laterTest(a: NoteTest, b: NoteTest): NoteTest {
  const d = a.at - b.at || rateOf(b) - rateOf(a) || a.total - b.total;
  return d >= 0 ? a : b;
}
export function mergeNotes(a: TutorUnitNote, b: TutorUnitNote): TutorUnitNote {
  if (sameNote(a, b)) return a;
  const tests: TutorUnitNote['tests'] = {};
  for (const t of TIERS) {
    const [x, y] = [a.tests[t], b.tests[t]];
    const kept = x && y ? laterTest(x, y) : (x ?? y);
    if (kept) tests[t] = kept;
  }
  return {
    quick: a.quick === null || (b.quick !== null && b.quick > a.quick) ? b.quick : a.quick,
    tests,
    seen: mergeMarks(a.seen, b.seen, TUTOR_NOTE_LIMITS.seen),
    exam: mergeMarks(a.exam, b.exam, TUTOR_NOTE_LIMITS.exam),
  };
}

/** 收到刪除或 reset：丟掉時間不晚於它的那幾題，其餘留著；一題都不剩是 null。day 是那個時間的台灣日期。 */
export function dropNoteUntil(note: TutorUnitNote, at: number, day: string): TutorUnitNote | null {
  const after = (m: Marks): Marks => {
    const kept = Object.entries(m).filter(([, v]) => v[1] > at);
    return kept.length === Object.keys(m).length ? m : Object.fromEntries(kept);
  };
  const next: TutorUnitNote = {
    quick: note.quick !== null && note.quick > day ? note.quick : null,
    tests: Object.fromEntries(Object.entries(note.tests).filter(([, t]) => t.at > at)),
    seen: after(note.seen),
    exam: after(note.exam),
  };
  if (sameNote(next, note)) return note;
  return sameNote(next, emptyNote()) ? null : next;
}

/** 做過 10 分鐘版、小測或練習。只有歷屆題的不算，不然做完一份考卷全科都變成「學習中」。 */
export const noteStarted = (n: TutorUnitNote | null): boolean => n !== null && (n.quick !== null || Object.keys(n.tests).length > 0 || Object.keys(n.seen).length > 0);
/** 「小測通過」：進階或頂標小測全對，而且至少 4 題。不是「熟了」；計畫不再排整堂課，單元頁改推難題。 */
export const testPassed = (n: TutorUnitNote | null): boolean => n !== null && (['advanced', 'top'] as const).some((t) => (n.tests[t]?.total ?? 0) >= 4 && n.tests[t]!.right === n.tests[t]!.total);
