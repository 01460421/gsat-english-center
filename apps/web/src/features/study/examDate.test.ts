/** 考試日與到期日（docs/design/one-study.md §2.7、§7.2 第 6 項）。 */
import type { TutorPrefs, TutorRecord } from '@gsat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { afterUnitCheck, dueEntries, reviewEntries } from '../tutor/review';
import { mergeIn, recordsNow, reloadTutorStore } from '../tutor/store';
import { daysToExam, effectiveDue, examOf, inExam } from './examDate';

type P = Pick<TutorPrefs, 'exam' | 'exam_year' | 'exam_date'>;
const p = (over: Partial<P> = {}): P => ({ exam: 'gsat', exam_year: null, exam_date: null, ...over });
const G116 = { first: '2027-01-22', last: '2027-01-24' };
const T = '2026-12-24';
const at = (day: string) => Date.parse(`${day}T12:00:00+08:00`);

describe('準備的是哪一場', () => {
  it('116 學測；117、118、沒選年度、先不選、沒填日期的分科都不猜', () => {
    expect(examOf(p({ exam_year: 116 }), T)).toEqual(G116);
    for (const x of [p({ exam_year: 117 }), p({ exam_year: 118 }), p(), p({ exam: null }), p({ exam: null, exam_year: 116 }), p({ exam: 'ast', exam_year: 116 })]) expect(examOf(x, T)).toBeNull();
  });
  it('填了日期的優先；分科兩天、學測三天；考完就是 null', () => {
    expect(examOf(p({ exam: 'ast', exam_year: 116, exam_date: '2027-07-11' }), T)).toEqual({ first: '2027-07-11', last: '2027-07-12' });
    expect(examOf(p({ exam_year: 117, exam_date: '2028-01-21' }), T)).toEqual({ first: '2028-01-21', last: '2028-01-23' });
    expect([examOf(p({ exam_year: 116 }), '2027-01-24'), examOf(p({ exam_year: 116 }), '2027-01-25')]).toEqual([G116, null]);
    expect(examOf(p({ exam: 'ast', exam_date: '2027-07-11' }), '2027-07-13')).toBeNull();
    // 填的那場已經過了、116 還沒考：回到 116。
    expect(examOf(p({ exam_year: 116, exam_date: '2026-12-01' }), T)).toEqual(G116);
  });
  it('剩幾天、是不是考試期間', () => {
    expect([daysToExam(G116, T), daysToExam(G116, '2027-01-22'), daysToExam(G116, '2027-01-23'), daysToExam(null, T)]).toEqual([29, 0, null, null]);
    expect(['2027-01-21', '2027-01-22', '2027-01-24', '2027-01-25'].map((d) => inExam(G116, d))).toEqual([false, true, true, false]);
  });
});

describe('到期日在讀的時候算', () => {
  const r = (due: string | null, stage = 1, done = T) => ({ at: at(done), stage, due });
  it('考試那三天沒有到期的，考完隔天照常', () => {
    const late = r('2027-01-20');
    expect(['2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25'].map((d) => effectiveDue(late, d, examOf(p({ exam_year: 116 }), d)))).toEqual(['2027-01-20', null, null, null, '2027-01-20']);
  });
  it('落在考試之後的提前到考前第 4 天；過了那天就看考前一天', () => {
    expect(effectiveDue(r('2027-01-25'), T, G116)).toBe('2027-01-18');
    expect(effectiveDue(r('2027-01-22'), '2027-01-18', G116)).toBe('2027-01-18');
    expect(effectiveDue(r('2027-01-25'), '2027-01-19', G116)).toBe('2027-01-21');
    expect(effectiveDue(r('2027-01-21'), T, G116)).toBe('2027-01-21');
  });
  it('當時太近沒有排的：照做完那天加間隔；考前一天做完的，當天不再出現，考完才接著', () => {
    expect(effectiveDue(r(null, 1, '2026-12-24'), '2026-12-25', null)).toBe('2026-12-27');
    expect(effectiveDue(r(null, 0, '2027-01-21'), '2027-01-21', G116)).toBeNull();
    expect(effectiveDue(r(null, 0, '2027-01-21'), '2027-01-25', null)).toBe('2027-01-22');
    expect(effectiveDue(r(null, 4), T, null)).toBeNull();
    // 走完四格、考前最後一次還沒做的照樣出現。
    expect(effectiveDue(r('2027-01-18', 4), '2027-01-18', G116)).toBe('2027-01-18');
  });
  it('117、118、沒選：不縮短，也不會排到 2027-01-22', () => {
    for (const x of [p({ exam_year: 117 }), p({ exam_year: 118 }), p({ exam: null })]) {
      const today = '2027-01-15';
      const exam = examOf(x, today);
      const next = afterUnitCheck({ stage: 2, due: today, seen: [] }, [], ['pass', 'pass'], 2, today, daysToExam(exam, today));
      expect(next).toMatchObject({ stage: 3, due: '2027-01-29' });
      expect(effectiveDue(r(next.due, next.stage, today), '2027-01-22', exam)).toBe('2027-01-29');
    }
  });
});

describe('讀清單不寫紀錄', () => {
  beforeEach(() => {
    localStorage.clear();
    reloadTutorStore();
  });
  it('整段時間每天打開一次，localStorage 一個字都沒變，舊裝置也不會變成較新', () => {
    const now = Date.now();
    mergeIn([
      { kind: 'prefs', key: 'me', at: now, data: { exam: 'gsat', exam_year: 116, exam_asked: true, exam_date: null, target: null, math_track: null, daily: 10, timer: false, start: {} } },
      { kind: 'unit', key: 'ma/exp_log', at: now, data: { stage: 0, due: '2027-01-25', seen: [] } },
      { kind: 'unit', key: 'zw/analytic', at: now, data: { stage: 0, due: '2027-01-10', seen: [], self_stage: 2 } },
    ] satisfies TutorRecord[]);
    const text = localStorage.getItem('gsat-tutor:v1');
    const counts = ['2027-01-09', '2027-01-10', '2027-01-18', '2027-01-22', '2027-01-24', '2027-01-25'].map((d) => dueEntries(recordsNow(), d).length);
    expect(counts).toEqual([0, 1, 2, 0, 0, 2]);
    expect(reviewEntries(recordsNow(), '2027-01-10').map((e) => [e.key, e.stage, e.due])).toEqual([['ma/exp_log', 0, '2027-01-18'], ['zw/analytic', 2, '2027-01-10']]);
    expect(localStorage.getItem('gsat-tutor:v1')).toBe(text);
  });
});
