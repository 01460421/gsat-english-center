/**
 * 學生的動作 → 紀錄（docs/design/one-study.md §2.2、§2.6）。規則在 lesson.ts、review.ts、plan.ts；這裡只負責讀出來、算、寫回去。
 *
 * 每一支都在 updateRecords 裡看著剛讀出來的紀錄算，一次寫完：另一個分頁剛做過的不會被舊的蓋掉。
 * 回傳有沒有存起來。能讓單元變「熟了」的只有 closeReview 裡的單元確認。
 */
import { emptyNote, nextTutorReview, parseTutorUnitKey, scoreAttempt, tutorUnitKey, type ExamKey, type Tier, type TutorAttempt, type TutorItem, type TutorItemReview, type TutorLesson, type TutorMistake, type TutorPlanTaskKind, type TutorRecord, type TutorRef, type TutorUnitNote, type TutorUnitRef } from '@gsat/shared';
import { daysToExam, effectiveDue, examOf } from '../study/examDate';
import { addDays, taiwanDay } from './day';
import { checkAfterLesson } from './lesson';
import { markDone } from './plan';
import { afterItemReview, afterSelfCheck, afterUnitCheck, freshCount, isDueNow, scheduleUnit, seenAtOf, type DueEntry } from './review';
import { allRecords, getOf, listOf, prefsOf, recordOf, recordsNow, updateRecords, writeRecord, type Stamp } from './store';

type RecordMap = ReadonlyMap<string, TutorRecord>;
const leftIn = (map: RecordMap, today: string): number | null => daysToExam(examOf(prefsOf(map), today), today);

/** 這個單元以前出過的題：新題優先時用。 */
export const seenRefs = (map: RecordMap, unit: TutorUnitRef): Set<TutorRef> => new Set(seenAtOf(map, unit).keys());

// ───────────────────────── 作答 ─────────────────────────

export interface AnswerResult {
  ref: TutorRef;
  skill: string | null;
  /** right 第一次就自己做對；helped 靠提示、第二次才對或用猜的；partial 多選部分對；wrong。 */
  result: 'right' | 'helped' | 'partial' | 'wrong';
  mistake?: TutorMistake | null;
}
export function resultOf(item: Pick<TutorItem, 'ref' | 'skills'>, a: TutorAttempt): AnswerResult {
  const score = scoreAttempt(a);
  return { ref: item.ref, skill: item.skills[0] ?? null, result: score === 'pass' ? 'right' : score === 'fail' ? 'wrong' : a.result === 'partial' ? 'partial' : 'helped', mistake: a.mistake };
}

/** 做過的題記上次對不對與時間。時間一定往前走，時鐘調回去時新的作答仍然算數。 */
function markSeen(note: TutorUnitNote, marks: readonly (readonly [TutorRef, 0 | 1])[]): TutorUnitNote {
  const seen = { ...note.seen };
  for (const [ref, ok] of marks) seen[ref] = [ok, Math.max(Date.now(), (seen[ref]?.[1] ?? 0) + 1)];
  return { ...note, seen };
}
const noteRecord = (map: RecordMap, stamp: Stamp, unit: TutorUnitRef, f: (n: TutorUnitNote) => TutorUnitNote): TutorRecord => {
  const key = tutorUnitKey(unit);
  return recordOf('note', key, stamp('note', key), f(getOf(map, 'note', key) ?? emptyNote()));
};

/**
 * 錯題的變動：沒有自己做對的進錯題；已經在錯題裡的，做錯退回，做對要「已經到期」才前進一格。
 * 前進之後下次就在明天以後，所以同一天、兩個分頁都最多一格。沒有變是 null。
 */
function itemAfter(map: RecordMap, unit: TutorUnitRef, r: AnswerResult, today: string): TutorItemReview | null {
  const at = map.get(`item ${r.ref}`)?.at ?? 0;
  const old = getOf(map, 'item', r.ref);
  const correct = r.result === 'right' || r.result === 'helped';
  if (old === null && r.result === 'right') return null;
  if (old !== null && correct) {
    const due = effectiveDue({ at, stage: old.stage, due: old.due }, today, examOf(prefsOf(map), today));
    if (due === null || due > today) return null;
  }
  const next = nextTutorReview(old?.stage ?? 0, { correct, hints: r.result === 'right' ? 0 : 1, partial: r.result === 'partial', days_left: leftIn(map, today) });
  // 做對的再記一次（出過兩次之後改出同類的題）；沒做對的下次還是先出原題。
  const seen = [...(old?.seen ?? []).filter((x) => correct || x !== r.ref), r.ref].slice(-8);
  return { unit: old?.unit ?? unit, skill: r.skill ?? old?.skill ?? null, stage: next.stage, due: next.in_days === null ? null : addDays(today, next.in_days), seen, mistake: r.mistake ?? old?.mistake ?? null };
}
/** 做題之後唯一的寫入點：練習、小測、上課、混合練習、今天的複習都走這裡，對錯與錯題一次寫完。 */
export function recordAnswers(unit: TutorUnitRef, results: readonly AnswerResult[], today: string = taiwanDay()): boolean {
  return updateRecords((map, stamp) => answerRecords(map, stamp, unit, results, today));
}
function answerRecords(map: RecordMap, stamp: Stamp, unit: TutorUnitRef, results: readonly AnswerResult[], today: string): TutorRecord[] {
  if (results.length === 0) return [];
  // 同一批裡同一題只算最後一次。
  const items = [...new Map(results.map((r) => [r.ref, r])).values()].flatMap((r) => {
    const next = itemAfter(map, unit, r, today);
    return next ? [recordOf('item', r.ref, stamp('item', r.ref), next)] : [];
  });
  return [noteRecord(map, stamp, unit, (n) => markSeen(n, results.map((r) => [r.ref, r.result === 'right' ? 1 : 0] as const))), ...items];
}
/** 短答「我寫的也算對」：這一題不算錯過。 */
export function acceptAnswer(unit: TutorUnitRef, ref: TutorRef): boolean {
  return updateRecords((map, stamp) => [noteRecord(map, stamp, unit, (n) => markSeen(n, [[ref, 1]])), ...(getOf(map, 'item', ref) ? [recordOf('item', ref, stamp('item', ref), null)] : [])]);
}
/** 歷屆題「已經會了」：從每一個記著這一題的單元拿掉（改記成答對）。 */
export function acceptExam(key: ExamKey): boolean {
  return updateRecords((map, stamp) =>
    listOf(map, 'note').flatMap((r) => {
      const unit = parseTutorUnitKey(r.key);
      const old = r.data.exam[key];
      return unit && old?.[0] === 0 ? [noteRecord(map, stamp, unit, (n) => ({ ...n, exam: { ...n.exam, [key]: [1, Math.max(Date.now(), old[1] + 1)] } }))] : [];
    }),
  );
}
/** 學生說這題錯在哪一類；永遠蓋過站內標註。 */
export function labelMistake(ref: TutorRef, mistake: TutorMistake): void {
  updateRecords((map, stamp) => {
    const old = getOf(map, 'item', ref);
    return old ? [recordOf('item', ref, stamp('item', ref), { ...old, mistake })] : [];
  });
}
/**
 * 有提示的那一題（不算分）與開新課時的舊題：記著出過了。寫進 note，不建立沒有日期的 unit 紀錄。
 * 這一次沒有自己做對的證據：沒有舊成績的記 0，有舊成績的只改時間。
 */
export function rememberSeen(unit: TutorUnitRef, refs: readonly TutorRef[]): void {
  if (refs.length === 0) return;
  updateRecords((map, stamp) => [noteRecord(map, stamp, unit, (n) => markSeen(n, refs.map((r) => [r, n.seen[r]?.[0] ?? 0] as const)))]);
}

// ───────────────────────── 單元 ─────────────────────────

/** 沒排過就排明天；已經排了的不動。auto：做完 10 分鐘版、小測自動排的，學生 30 天內取消過就不排。 */
function scheduleRecords(map: RecordMap, stamp: Stamp, key: string, today: string, auto: boolean): TutorRecord[] {
  const old = map.get(`unit ${key}`);
  if (old && (old.data !== null || auto)) return [];
  return [recordOf('unit', key, stamp('unit', key), scheduleUnit(null, today, leftIn(map, today)))];
}
/** 學生按「排進複習」。 */
export const planUnit = (unit: TutorUnitRef, today: string = taiwanDay()): boolean => updateRecords((map, stamp) => scheduleRecords(map, stamp, tutorUnitKey(unit), today, false));
/** 做完 10 分鐘版。 */
export function finishQuick(unit: TutorUnitRef, today: string = taiwanDay()): boolean {
  return updateRecords((map, stamp) => [noteRecord(map, stamp, unit, (n) => ({ ...n, quick: today })), ...scheduleRecords(map, stamp, tutorUnitKey(unit), today, true)]);
}
/** 做完一份分級小測。 */
export function finishTest(unit: TutorUnitRef, tier: Tier, right: number, total: number, today: string = taiwanDay()): boolean {
  return updateRecords((map, stamp) => [
    noteRecord(map, stamp, unit, (n) => ({ ...n, tests: { ...n.tests, [tier]: { right, total, at: Math.max(Date.now(), (n.tests[tier]?.at ?? 0) + 1) } } })),
    ...scheduleRecords(map, stamp, tutorUnitKey(unit), today, true),
  ]);
}

// ───────────────────────── 課、計畫、複習 ─────────────────────────

export function saveLesson(unit: TutorUnitRef, l: TutorLesson): void {
  writeRecord('lesson', tutorUnitKey(unit), l);
}
function doneRecords(map: RecordMap, stamp: Stamp, today: string, done: readonly (readonly [TutorPlanTaskKind, TutorUnitRef | null])[]): TutorRecord[] {
  const old = getOf(map, 'plan', 'me');
  if (!old) return [];
  const next = done.reduce((plan, [kind, unit]) => markDone(plan, today, kind, unit) ?? plan, old);
  return next === old ? [] : [recordOf('plan', 'me', stamp('plan', 'me'), next)];
}
export function doneTask(kind: TutorPlanTaskKind, unit: TutorUnitRef | null = null, today: string = taiwanDay()): void {
  updateRecords((map, stamp) => doneRecords(map, stamp, today, [[kind, unit]]));
}
/** 上完課：存課、排隔天的單元確認、計畫打勾。 */
export function closeLesson(unit: TutorUnitRef, l: TutorLesson, today: string = taiwanDay()): void {
  const key = tutorUnitKey(unit);
  updateRecords((map, stamp) => [
    recordOf('lesson', key, stamp('lesson', key), l),
    recordOf('unit', key, stamp('unit', key), checkAfterLesson(getOf(map, 'unit', key), l, today, leftIn(map, today))),
    ...doneRecords(map, stamp, today, [['learn', unit], ...(l.attempts.some((a) => a.step === 'practice') ? [['practice', unit] as const] : [])]),
  ]);
}
/**
 * 做完一筆複習。fresh：挑題時有幾題新題；沒給就用現在的紀錄算（要在寫入之前）。
 * 另一個分頁已經做過這一筆（不再到期，或學生移除了）：只記做過的題，不再升一格。
 */
export function closeReview(e: DueEntry, shown: readonly TutorItem[], attempts: readonly TutorAttempt[], today: string = taiwanDay(), fresh: number = freshCount(shown, seenAtOf(recordsNow(), e.unit), today), saved = 0): void {
  const pairs = shown.flatMap((item, i) => (attempts[i] ? [{ item, a: attempts[i] }] : []));
  updateRecords((map, stamp) => {
    const due = isDueNow(map, e.kind, e.key, today);
    // 前 saved 題作答當下就記過了：不再記一次，只拿來算單元升不升級。
    const results = pairs.slice(saved).map(({ item, a }) => resultOf(item, a));
    if (e.kind === 'unit') {
      const old = getOf(map, 'unit', e.key);
      const next = old && due ? [recordOf('unit', e.key, stamp('unit', e.key), afterUnitCheck(old, shown, attempts.map(scoreAttempt), fresh, today, leftIn(map, today)))] : [];
      return [...answerRecords(map, stamp, e.unit, results, today), ...next];
    }
    const old = getOf(map, 'item', e.key);
    const [first] = pairs;
    const next = old && first && due ? [recordOf('item', e.key, stamp('item', e.key), afterItemReview(old, first.item, { score: scoreAttempt(first.a), partial: first.a.result === 'partial', mistake: first.a.mistake }, today, leftIn(map, today)))] : [];
    return [noteRecord(map, stamp, e.unit, (n) => markSeen(n, results.map((r) => [r.ref, r.result === 'right' ? 1 : 0] as const))), ...next];
  });
}
/** 沒有自動批改題的單元：回想完複習檔的那幾題，排下一次。還沒到期的只是練習，不寫。 */
export function closeRecall(unit: TutorUnitRef, shown: readonly number[], remembered: readonly boolean[], total: number, today: string = taiwanDay()): void {
  const key = tutorUnitKey(unit);
  updateRecords((map, stamp) => {
    const old = getOf(map, 'unit', key);
    return old && isDueNow(map, 'unit', key, today) ? [recordOf('unit', key, stamp('unit', key), afterSelfCheck(old, shown, remembered, total, today, leftIn(map, today)))] : [];
  });
}
/** 這台裝置有沒有家教紀錄（偏好不算）。 */
export const hasProgress = (): boolean => allRecords().some((r) => r.data !== null && r.kind !== 'prefs' && r.kind !== 'reset');
