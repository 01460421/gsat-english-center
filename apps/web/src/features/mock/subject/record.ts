/** 模擬卷與單元複習之間的往來：這台裝置看過哪些題、交卷後把題庫的題記回單元。 */
import { recordResults, forgetMiss, notesOf, type ItemResult, type UnitNotes } from '../../review/store';
import { studyLock } from '../../study/owner';
import type { LoadedPaper, MockQuestion } from './data';
import type { QuestionScore } from './score';

/** `unit:ph.energy.b03#1` → `ph/energy`；英文題庫的代號沒有單元，模擬卷不會用到。 */
export function unitOfItemRef(ref: string): string | null {
  const m = /^unit:([a-z]+)\.([a-z0-9_]+)\./.exec(ref);
  return m ? `${m[1]}/${m[2]}` : null;
}
export function seenCount(refs: readonly string[], notes: Readonly<Record<string, UnitNotes>>): number {
  return refs.filter((r) => notes[unitOfItemRef(r) ?? '']?.seen[r] !== undefined).length;
}
/** 開考時看過的題號；交過這份卷的話全部都看過。 */
export function seenLabels(paper: LoadedPaper, doneBefore: boolean): string[] {
  return paper.questions.filter((q) => doneBefore || (!q.fresh && notesOf(q.unit).seen[q.ref] !== undefined)).map((q) => q.label);
}

/** 題庫的題記到單元複習；專為這份卷寫的題只留在成績單。別人的紀錄鎖著時不寫。 */
export function recordToUnits(scores: readonly QuestionScore[]): boolean {
  if (studyLock() !== null) return false;
  const units = new Map<string, ItemResult[]>();
  for (const { q, grade } of scores) {
    if (q.fresh || grade.outcome === 'self') continue;
    const result = grade.outcome === 'right' || grade.outcome === 'partial' ? grade.outcome : 'wrong';
    units.set(q.unit, [...(units.get(q.unit) ?? []), { ref: q.ref, result, skill: q.item.skills[0] ?? null }]);
  }
  let ok = true;
  for (const [unit, results] of units) ok = recordResults(unit, results) && ok;
  return ok;
}
/** 沒做對的題庫題落在哪幾個單元（recordToUnits 記成錯題的那些）。 */
export function missedUnits(scores: readonly QuestionScore[]): Set<string> {
  return new Set(scores.filter(({ q, grade }) => !q.fresh && grade.outcome !== 'self' && grade.outcome !== 'right').map(({ q }) => q.unit));
}
const NUMBER = /[-−]?\d+(?:\.\d+)?/;
const numberIn = (s: string): number => Number((NUMBER.exec(s.normalize('NFKC').replace(/,/g, ''))?.[0] ?? 'x').replace('−', '-'));
/** 短答可不可以自己改判：答案只是一個數字時，寫的數字要相同（例如多寫了單位）才給改。 */
export function canAccept(q: MockQuestion, answer: readonly string[]): boolean {
  if (q.item.type !== 'short') return false;
  const accepted = q.item.accepted ?? [];
  const numeric = accepted.length > 0 && accepted.every((a) => a.trim().replace(NUMBER, '') === '');
  return !numeric || accepted.some((a) => numberIn(a) === numberIn(answer[0] ?? ''));
}
/** 短答改判成對：從單元的錯題拿掉。 */
export function acceptInUnit(q: MockQuestion): void {
  if (!q.fresh && studyLock() === null) forgetMiss(q.unit, q.ref);
}
/** 取消改判：放回單元的錯題。 */
export function unacceptInUnit(q: MockQuestion): void {
  if (!q.fresh && studyLock() === null) recordResults(q.unit, [{ ref: q.ref, result: 'wrong', skill: q.item.skills[0] ?? null }]);
}
