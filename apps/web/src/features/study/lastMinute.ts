/** 考前重點（docs/design/one-study.md §1.7）：什麼時候放入口、先看哪些單元。純函式。 */
import { parseTutorRef, parseTutorUnitKey, TUTOR_REVIEW_DONE, tutorUnitKey, type TutorPrefs, type TutorRecord } from '@gsat/shared';
import { refOf, type UnitEntry, type UnitIndex, type UnitSubject } from '../../data/units';
import { statusIn } from '../tutor/catalog';
import { addDays } from '../tutor/day';
import { listOf } from '../tutor/store';
import { examOf } from './examDate';

/** 離考試幾天內在單元複習與首頁多放一列。 */
export const LAST_DAYS = 14;
/** 一次最多幾個單元。 */
export const LAST_BATCH = 12;
/** 每個單元看幾點；單元頁的 10 分鐘版也是先放這幾點。 */
export const LAST_POINTS = 5;
/** 沒有紀錄時每一科放幾個。 */
const PER_SUBJECT = 3;

/** 離考試 14 天內，一直到考完那天。沒有考試日的人是 false。 */
export function nearExam(prefs: Pick<TutorPrefs, 'exam' | 'exam_year' | 'exam_date'>, today: string): boolean {
  const exam = examOf(prefs, today);
  return exam !== null && today >= addDays(exam.first, -LAST_DAYS);
}

/** 每個單元還有幾題錯的：練習題加上寫錯的歷屆題。 */
export function missCounts(map: ReadonlyMap<string, TutorRecord>): Map<string, number> {
  const out = new Map<string, number>();
  const add = (key: string, n: number) => n > 0 && out.set(key, (out.get(key) ?? 0) + n);
  for (const r of listOf(map, 'item')) {
    const p = parseTutorRef(r.key);
    const unit = r.data.unit ?? (p?.unit ? { subject: p.subject, unit: p.unit } : null);
    if (unit && r.data.stage < TUTOR_REVIEW_DONE) add(tutorUnitKey(unit), 1);
  }
  for (const r of listOf(map, 'note')) add(r.key, Object.values(r.data.exam).filter((e) => e![0] === 0).length);
  return out;
}

/** 選了分科，分科的科目在前；沒選或學測，學測在前。 */
export const examOrder = (prefs: Pick<TutorPrefs, 'exam'>): readonly ['gsat' | 'ast', 'gsat' | 'ast'] => (prefs.exam === 'ast' ? ['ast', 'gsat'] : ['gsat', 'ast']);
export const orderedSubjects = (index: UnitIndex, prefs: Pick<TutorPrefs, 'exam'>): UnitSubject[] => examOrder(prefs).flatMap((e) => index.subjects.filter((s) => s.exam === e));

export interface LastUnit {
  subject: UnitSubject;
  unit: UnitEntry;
  ref: string;
  /** 還有幾題錯的。 */
  misses: number;
}
export interface LastList {
  units: LastUnit[];
  /** 沒有紀錄可以參考，照近五年考題的多寡挑的。 */
  byExams: boolean;
}
/**
 * 先放有錯題的（多的在前），再放學習中的；都沒有就每一科放近五年約考最多的 3 個。
 * 只看一科（only）時後面接上那一科其餘的單元，考得多的在前，整科都看得到、印得到。
 * 數A 與數B 共用的單元只出現一次：選過數學考哪一份的放那一科，沒選過的放數學A。
 */
export function lastUnits(index: UnitIndex, map: ReadonlyMap<string, TutorRecord>, prefs: Pick<TutorPrefs, 'exam' | 'math_track'>, only: string | null = null): LastList {
  const misses = missCounts(map);
  const skip = prefs.math_track === 'ma' ? 'mb' : prefs.math_track === 'mb' ? 'ma' : null;
  const seen = new Set<string>();
  const subjects = orderedSubjects(index, prefs).filter((s) => (only ? s.code === only : true));
  // 另一份數學排到最後：共用的單元先算在學生考的那一科，自己練過的另一科單元還是看得到。
  const all = [...subjects.filter((s) => s.code !== skip), ...subjects.filter((s) => s.code === skip)].flatMap((subject) =>
    subject.units.flatMap((unit): LastUnit[] => {
      const ref = refOf(subject.code, unit);
      if (unit.state === 'none' || seen.has(ref)) return [];
      seen.add(ref);
      return [{ subject, unit, ref, misses: misses.get(ref) ?? 0 }];
    }),
  );
  const wrong = all.filter((u) => u.misses > 0).sort((a, b) => b.misses - a.misses || b.unit.exam_count - a.unit.exam_count);
  const learning = all.filter((u) => u.misses === 0 && statusIn(map, parseTutorUnitKey(u.ref)!) === 'learning').sort((a, b) => b.unit.exam_count - a.unit.exam_count);
  const mine = [...wrong, ...learning];
  const often = (list: readonly LastUnit[]) => [...list].sort((a, b) => b.unit.exam_count - a.unit.exam_count);
  if (only) return { units: [...mine, ...often(all.filter((u) => !mine.includes(u)))], byExams: mine.length === 0 };
  if (mine.length > 0) return { units: mine, byExams: false };
  return { units: subjects.filter((s) => s.code !== skip).flatMap((s) => often(all.filter((u) => u.subject === s)).slice(0, PER_SUBJECT)), byExams: true };
}
/** 照科目分組，科目照第一次出現的順序。 */
export function bySubject(units: readonly LastUnit[]): { subject: UnitSubject; units: LastUnit[] }[] {
  const out = new Map<string, { subject: UnitSubject; units: LastUnit[] }>();
  for (const u of units) {
    const g = out.get(u.subject.code);
    if (g) g.units.push(u);
    else out.set(u.subject.code, { subject: u.subject, units: [u] });
  }
  return [...out.values()];
}
