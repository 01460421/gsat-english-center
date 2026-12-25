/**
 * 基礎能力今天到期幾個（docs/design/one-study.md §2.7、§3.3）。到期日在讀的時候才照考試調整，和單元用同一支 effectiveDue；
 * 改考試年不改寫紀錄。首頁也用這個檔，所以不碰能力表與題目。
 */
import type { ProgressRow, SkillId } from '@gsat/shared/foundation';
import { addDays, dueSkills, isKeepWarm, nextKeepWarm, REVIEW_DONE, taiwanToday } from '@gsat/shared/foundation/engine';
import { effectiveDue, inExam, type ExamDates } from '../study/examDate';

/** 這一列今天看起來哪一天到期；其他欄位不變。只給挑題與數數用，不可以存回去。 */
export function dueView(row: ProgressRow, today: string, exam: ExamDates | null): ProgressRow {
  const { phase, stage, due, at } = row.core;
  if (phase !== 'solid' && phase !== 'today') return row;
  let next = effectiveDue({ at, stage, due }, today, exam);
  // 四格走完、當時離考試太近而沒有日期的：考完改走保溫。
  if (due === null && stage >= REVIEW_DONE && exam === null) next = addDays(taiwanToday(at), nextKeepWarm(null));
  // 因為考試提早到今天、而今天已經練過的：不再叫他做一次。
  if (next !== due && next !== null && next <= today && row.ev.some((e) => e.day === today && e.source !== 'check')) next = null;
  return next === due ? row : { ...row, core: { ...row.core, due: next } };
}
export const dueRows = (rows: ReadonlyMap<SkillId, ProgressRow>, today: string, exam: ExamDates | null): ReadonlyMap<SkillId, ProgressRow> => new Map([...rows].map(([id, r]) => [id, dueView(r, today, exam)]));

/** 今天該複習的，最急的在前；保溫的（記牢之後抽 1 題）不算到期，有空位才做。考試那幾天是空的。view 是 dueRows 的結果。 */
export const dueNow = (view: ReadonlyMap<SkillId, ProgressRow>, today: string, has: (id: SkillId) => boolean = () => true): SkillId[] => dueSkills(view, today, has).filter((id) => !isKeepWarm(view.get(id)!, today));

/** 還沒到的裡面最近的一天。 */
export function nextSkillDay(rows: ReadonlyMap<SkillId, ProgressRow>, today: string, exam: ExamDates | null): string | null {
  if (inExam(exam, today)) return null;
  const days = [...dueRows(rows, today, exam).values()].flatMap((r) => ((r.core.phase === 'solid' || r.core.phase === 'today') && r.core.due !== null && r.core.due > today ? [r.core.due] : []));
  return days.sort()[0] ?? null;
}
