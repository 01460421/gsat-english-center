/**
 * 考試日與「看起來哪一天到期」（docs/design/one-study.md §2.7）：全站只有這一支。純函式，不寫任何紀錄。
 *
 * 到期日在讀的時候才照考試調整。改寫紀錄的話，很久沒用的裝置一打開就會用舊的進度蓋掉別台剛做好的。
 */
import { GSAT_116_FIRST_DATE, GSAT_116_LAST_DATE, TUTOR_FINAL_REVIEW_DAYS, TUTOR_REVIEW_DAYS, TUTOR_REVIEW_DONE, taiwanDayOf, type TutorPrefs } from '@gsat/shared';
import { addDays, daysBetween } from '../tutor/day';

/** 考試第一天與最後一天（台灣日期）。 */
export interface ExamDates {
  first: string;
  last: string;
}
/** 學測考三天；分科當作兩天（設計值）。 */
const EXAM_DAYS = { gsat: 3, ast: 2 } as const;

/** 學生準備的那一場，還沒考完才有。117、118、沒填日期的分科、先不選都是 null：沒選就不猜，間隔也不縮短。 */
export function examOf(prefs: Pick<TutorPrefs, 'exam' | 'exam_year' | 'exam_date'>, today: string): ExamDates | null {
  if (prefs.exam_date) {
    const last = addDays(prefs.exam_date, EXAM_DAYS[prefs.exam ?? 'gsat'] - 1);
    if (last >= today) return { first: prefs.exam_date, last };
  }
  return prefs.exam === 'gsat' && prefs.exam_year === 116 && GSAT_116_LAST_DATE >= today ? { first: GSAT_116_FIRST_DATE, last: GSAT_116_LAST_DATE } : null;
}
/** 到考試第一天還有幾天，排下一次複習用；沒有考試日、已經開始考是 null。 */
export const daysToExam = (exam: ExamDates | null, today: string): number | null => (exam && exam.first >= today ? daysBetween(today, exam.first) : null);
/** 今天在考試期間：不排複習。 */
export const inExam = (exam: ExamDates | null, today: string): boolean => exam !== null && exam.first <= today && today <= exam.last;

/** 一筆複習紀錄；stage 用決定間隔的那一格（單元用 reviewStage）。 */
export interface DueRecord {
  at: number;
  stage: number;
  due: string | null;
}
/** 這一筆今天看起來哪一天到期；null＝現在不排。 */
export function effectiveDue(r: DueRecord, today: string, exam: ExamDates | null): string | null {
  if (inExam(exam, today)) return null;
  let due = r.due;
  const done = taiwanDayOf(r.at);
  if (due === null) {
    // 走完四格的不再排；其他沒有日期的是當時離考試太近，用做完那天加上那一格的間隔。
    if (r.stage >= TUTOR_REVIEW_DONE) return null;
    due = addDays(done, TUTOR_REVIEW_DAYS[r.stage]!);
  }
  if (exam === null || today > exam.last || due < exam.first) return due;
  const early = addDays(exam.first, -TUTOR_FINAL_REVIEW_DAYS);
  if (today <= early) return early;
  // 考前一天做完的那一筆沒有日期：同一天不再叫學生做一次。
  return r.due === null ? null : addDays(exam.first, -1);
}
