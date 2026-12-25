/** Worker 讀的共用規則：批改用的是和網站同一張測試表；收得下新的紀錄種類與設定（docs/design/one-study.md §7.2 第 12 項、§6.8）。 */
import { gradeTutorItem } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { GRADE_CASES } from '../../../packages/shared/src/answer.cases';
import { acceptRecords } from '../src/tutor/routes';

describe('批改測試表（Worker）', () => {
  it.each(GRADE_CASES.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(gradeTutorItem(c.item, c.given)).toBe(c.result);
  });
});

describe('新的紀錄', () => {
  it('note、新的設定、加強科目與考前重點都收', () => {
    const at = 1_800_000_000_000;
    const list = [
      { kind: 'note', key: 'ma/exp_log', at, data: { quick: null, tests: {}, seen: { 'unit:ma.exp_log.b01#1': [1, at] }, exam: { 'gsat-matha-115#3': [0, at] } } },
      { kind: 'prefs', key: 'me', at, data: { exam: 'gsat', exam_year: 117, exam_asked: true, exam_date: null, target: null, math_track: null, daily: 20, timer: false, start: {} } },
      { kind: 'plan', key: 'me', at, data: { input: { minutes: 30, exam_date: '2027-01-22', rest_days: [], paper_day: null, subjects: ['ma'], units: [], focus: ['ma'] }, days: [{ date: '2027-01-18', tasks: [{ id: '2027-01-18.1', kind: 'last_minute', subject: null, unit: null, minutes: 10, done: false }] }], left_out: [] } },
    ];
    expect(acceptRecords(list, at)).toEqual(list);
  });
});
