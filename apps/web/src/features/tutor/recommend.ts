/** 幫我挑（docs/design/tutor.md §4.1）：從 5 題或最近的紀錄推薦一個單元，附上看得懂的理由。純函式。 */
import { isFoundationSubject, type FoundationSubject } from '@gsat/shared/foundation';
import { parseTutorUnitKey, scoreAttempt, tutorUnitKey, type TutorAttempt, type TutorCatalog, type TutorItem, type TutorRecord, type TutorUnitRef } from '@gsat/shared';
import { beforeUnits, entryOfRef, statusIn, topUnits, type UnitEntry } from './catalog';
import { getOf, listOf, prefsOf } from './store';

export interface Recommendation {
  entry: UnitEntry;
  /** 一句理由；note 是那一題選項的說明（可能有公式）。 */
  reason: string;
  note: string | null;
}
export interface ProbeResult {
  entry: UnitEntry;
  item: TutorItem;
  attempt: TutorAttempt;
}

/** 5 題裡 3 題以上做錯或按「不會」：先補基本功比較快（docs/design/one-study.md §4.5）。回傳要找起點的那一科；沒有就是不需要。 */
export function basicsFirst(results: readonly ProbeResult[]): FoundationSubject | null {
  const missed = results.filter((r) => scoreAttempt(r.attempt) === 'fail');
  if (missed.length < 3) return null;
  const count = new Map<FoundationSubject, number>();
  for (const r of missed) {
    const s = basicsOf(r.entry.ref);
    if (s) count.set(s, (count.get(s) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
/** 單元 → 基礎能力的哪一科；自然與社會看單元代號的開頭。 */
function basicsOf({ subject, unit }: TutorUnitRef): FoundationSubject | null {
  const by: Partial<Record<TutorUnitRef['subject'], FoundationSubject>> = { en: 'en', zh: 'zh', zw: 'zh', ma: 'math', mb: 'math', mj: 'math', my: 'math', ph: 'phy', ch: 'chem', bi: 'bio' };
  const head = /^[a-z]+/.exec(unit)?.[0];
  return by[subject] ?? (isFoundationSubject(head) ? head : null);
}

const often = (e: UnitEntry): string => (e.unit.exam_count > 0 ? `近五年約考 ${e.unit.exam_count} 題` : '');

/** 先挑答錯的，同樣答錯時挑考得多的；全對就從考最多的開始。 */
export function recommendFromProbe(results: readonly ProbeResult[]): Recommendation | null {
  const rank = { fail: 0, half: 1, pass: 2 } as const;
  const best = [...results].sort((a, b) => rank[scoreAttempt(a.attempt)] - rank[scoreAttempt(b.attempt)] || b.entry.unit.exam_count - a.entry.unit.exam_count)[0];
  if (!best) return null;
  const { entry, item, attempt } = best;
  const tail = often(entry) ? `，${often(entry)}` : '';
  if (scoreAttempt(attempt) === 'pass') return { entry, reason: `${results.length} 題都自己做對了。從這個單元開始${tail}，可以直接選「只做難題」。`, note: null };
  if (attempt.answer === null) return { entry, reason: `這個單元的題你按了「不會」，先從這裡開始學${tail}。`, note: null };
  const picked = typeof attempt.answer === 'string' && item.mode === 'single' && attempt.answer !== item.answer ? attempt.answer : null;
  return { entry, reason: `這個單元的題${picked ? `你選了 (${picked})` : '還沒有自己做對'}${tail}。`, note: (picked && item.option_notes[picked]) || item.mistake };
}

/** 有紀錄時不必再做 5 題：上次還不熟的 → 錯題最多的 → 學到一半的。 */
export function recommendFromRecords(entries: readonly UnitEntry[], map: ReadonlyMap<string, TutorRecord>): Recommendation | null {
  const misses = new Map<string, number>();
  for (const r of listOf(map, 'item')) if (r.data.unit && r.data.due !== null) misses.set(tutorUnitKey(r.data.unit), (misses.get(tutorUnitKey(r.data.unit)) ?? 0) + 1);
  const ready = entries.filter((e) => e.unit.ready);
  const score = (e: UnitEntry): number => {
    const l = getOf(map, 'lesson', tutorUnitKey(e.ref));
    return (l?.outcome === 'again' ? 100 : 0) + (misses.get(tutorUnitKey(e.ref)) ?? 0) * 10 + (l && l.step !== 'done' ? 5 : 0);
  };
  const best = ready.filter((e) => score(e) > 0).sort((a, b) => score(b) - score(a) || b.unit.exam_count - a.unit.exam_count)[0];
  if (!best) return null;
  const n = misses.get(tutorUnitKey(best.ref)) ?? 0;
  const why = getOf(map, 'lesson', tutorUnitKey(best.ref))?.outcome === 'again' ? '上次還不熟' : n > 0 ? `有 ${n} 題還沒做對` : '上次學到一半';
  return { entry: best, reason: `依你最近的練習：這個單元${why}${often(best) ? `，${often(best)}` : ''}。`, note: null };
}

/** 最近一堂「還不熟」的課：先備單元還沒學會就先去那裡，都會了（或沒有）就回到這個單元。 */
export function repairUnit(c: TutorCatalog, map: ReadonlyMap<string, TutorRecord>): { failed: UnitEntry; go: UnitEntry } | null {
  const last = listOf(map, 'lesson').filter((r) => r.data.outcome === 'again').sort((a, b) => b.at - a.at)[0];
  const ref = last && parseTutorUnitKey(last.key);
  const failed = ref ? entryOfRef(c, ref, prefsOf(map).math_track) : null;
  if (!failed?.unit.ready) return null;
  // 先備單元自己也是「還不熟」的不再往前推，免得兩個單元互相指來指去。
  const first = beforeUnits(c, failed).find((e) => statusIn(map, e.ref) === 'new');
  return { failed, go: first ?? failed };
}

/** 先試的 5 個單元：考得多而且還沒記牢的。 */
export const probeUnits = (entries: readonly UnitEntry[], map: ReadonlyMap<string, TutorRecord>): UnitEntry[] => topUnits(entries.filter((e) => e.unit.bank[0] > 0 && statusIn(map, e.ref) !== 'kept'), 5);

/** 混合練習用的：學過的單元，最久沒碰的在前。 */
export function mixedUnits(c: TutorCatalog, map: ReadonlyMap<string, TutorRecord>): UnitEntry[] {
  return listOf(map, 'lesson')
    .sort((a, b) => a.at - b.at)
    .map((r) => {
      const [subject, unit] = r.key.split('/');
      return entryOfRef(c, { subject: subject as UnitEntry['subject'], unit: unit! }, prefsOf(map).math_track);
    })
    .filter((e): e is UnitEntry => e !== null && e.unit.ready && e.unit.bank.some((n) => n > 0) && statusIn(map, e.ref) !== 'new');
}
