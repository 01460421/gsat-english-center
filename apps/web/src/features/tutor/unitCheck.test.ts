/** 單元確認的規則：什麼算新題、一定兩題、題庫用完、沒有自動批改題的單元（docs/design/one-study.md §2.6、§7.2 第 5 項）；網站跑共用的批改測試表。 */
import { emptyNote, tutorUnitStatus, type TutorRecord, type TutorUnitCheck, type TutorUnitNote } from '@gsat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { GRADE_CASES } from '../../../../../packages/shared/src/answer.cases';
import type { UnitItem } from '../../data/units';
import { gradeItem } from '../review/grade';
import { closeReview, rememberSeen, seenRefs } from './actions';
import { storedAnswer } from './card';
import { addDays } from './day';
import { checkAfterLesson, finishLesson, startLesson } from './lesson';
import { afterSelfCheck, afterUnitCheck, dueEntries, entryCost, freshCount, isFresh, isSelfUnit, itemsForUnitCheck, recallForCheck, scheduleUnit, seenAtOf } from './review';
import { mergeIn, readRecord, recordsNow, reloadTutorStore, writeRecord } from './store';
import { ITEMS, makeItem } from './testFixtures';

const UNIT = { subject: 'ma', unit: 'exp_log' } as const;
const KEY = 'ma/exp_log';
const T = '2026-12-25';
const at = (day: string) => Date.parse(`${day}T12:00:00+08:00`);
const CHECK: TutorUnitCheck = { stage: 0, due: T, seen: [] };
const seenOn = (day: string, items = ITEMS) => new Map(items.map((i) => [i.ref, at(day)] as const));
const attempt = (ref: (typeof ITEMS)[number]['ref'], right = true) => ({ ref, rev: 'b1000000', step: 'practice' as const, answer: '2', result: right ? ('correct' as const) : ('wrong' as const), tries: 1, hints: 0, guess: false, secs: 9, mistake: null });

beforeEach(() => {
  localStorage.clear();
  reloadTutorStore();
});

describe('批改測試表（網站：題卡存的作答、整份作答）', () => {
  const TYPES = { single: 'single', multi: 'multi', cells: 'fill', short: 'short', self: 'constructed' } as const;
  const OUTCOME = { correct: 'right', partial: 'partial', wrong: 'wrong', unanswered: 'blank' } as const;
  it.each(GRADE_CASES.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const key = [c.item.answer].flat();
    const item: UnitItem = {
      no: 1, type: TYPES[c.item.mode], stem: c.item.stem, skills: [], steps: [], hints: [], rev: 'r',
      ...(c.item.mode === 'cells' ? { fill: { template: '', cells: key } } : c.item.mode === 'short' ? { accepted: key } : { options: c.item.options, answer: key }),
    };
    expect(gradeItem(item, c.given === null ? undefined : [c.given].flat()).outcome).toBe(c.item.mode === 'self' ? 'self' : OUTCOME[c.result]);
  });
  it('題卡存下來的作答，減號統一成「-」；學生打的字不存', () => {
    expect(storedAnswer(makeItem(1, 'basic', { mode: 'cells' }), ['−', '4'])).toEqual(['-', '4']);
    expect(storedAnswer(makeItem(1, 'basic', { mode: 'short' }), '-3')).toBeNull();
  });
});

describe('什麼算新題', () => {
  it('從沒出過，或上次出現超過 21 天', () => {
    const ref = ITEMS[0]!.ref;
    const on = (day: string) => isFresh(ref, new Map([[ref, at(day)]]), T);
    expect([on(T), on('2026-12-24'), on(addDays(T, -21)), on(addDays(T, -22)), isFresh(ref, new Map(), T)]).toEqual([false, false, false, true, true]);
  });
  it('昨天做過、只記在 note 裡的題不再出；note 有時間的以它為準，搬來的 0 用整筆的時間', () => {
    const note: TutorUnitNote = { ...emptyNote(), seen: Object.fromEntries([...ITEMS.slice(0, 15).map((i) => [i.ref, [1, at('2026-12-24')]]), [ITEMS[15]!.ref, [1, 0]], [ITEMS[16]!.ref, [1, at('2026-11-01')]]]) };
    mergeIn([{ kind: 'note', key: KEY, at: at('2026-12-24'), data: note }, { kind: 'unit', key: KEY, at: at('2026-12-24'), data: { ...CHECK, seen: [ITEMS[16]!.ref] } }] as TutorRecord[]);
    const seenAt = seenAtOf(recordsNow(), UNIT);
    const two = itemsForUnitCheck(CHECK, ITEMS, seenAt, T);
    expect(freshCount(two, seenAt, T)).toBe(2);
    expect(two.every((i) => ITEMS.indexOf(i) >= 16)).toBe(true);
    expect(isFresh(ITEMS[15]!.ref, seenAt, T)).toBe(false);
    expect(isFresh(ITEMS[16]!.ref, seenAt, T)).toBe(true);
    expect(seenRefs(recordsNow(), UNIT).size).toBe(17);
  });
  it('只寫在 unit.seen、沒有時間的也當成看過', () => {
    const data = { ...CHECK, seen: ITEMS.slice(0, 12).map((i) => i.ref) };
    expect(itemsForUnitCheck(data, ITEMS, new Map(), T).some((i) => data.seen.includes(i.ref))).toBe(false);
  });
  it('有提示的那一題記進 note，不建立 unit 紀錄；舊的成績不改', () => {
    writeRecord('note', KEY, { ...emptyNote(), seen: { [ITEMS[0]!.ref]: [1, 5] } });
    rememberSeen(UNIT, [ITEMS[0]!.ref, ITEMS[1]!.ref]);
    expect(readRecord('unit', KEY)).toBeNull();
    const seen = readRecord('note', KEY)!.seen;
    expect([seen[ITEMS[0]!.ref]![0], seen[ITEMS[1]!.ref]![0]]).toEqual([1, 0]);
    expect(seen[ITEMS[0]!.ref]![1]).toBeGreaterThan(5);
  });
});

describe('兩題新題才升格', () => {
  const pass = (n: number) => Array.from({ length: n }, () => 'pass' as const);
  it('兩題新題都對前進；不足兩題新題最多留在原格，照同一個間隔再排', () => {
    const two = ITEMS.slice(0, 2);
    const old = { ...CHECK, stage: 1 };
    expect(afterUnitCheck(old, two, pass(2), 2, T, null)).toMatchObject({ stage: 2, due: addDays(T, 7) });
    for (const fresh of [0, 1]) expect(afterUnitCheck(old, two, pass(2), fresh, T, null)).toMatchObject({ stage: 1, due: addDays(T, 3) });
    expect(afterUnitCheck(old, two.slice(0, 1), pass(1), 1, T, null)).toMatchObject({ stage: 1, due: addDays(T, 3) });
    expect(afterUnitCheck(old, two, ['pass', 'fail'], 2, T, null)).toMatchObject({ stage: 1 });
    expect(afterUnitCheck(old, two, ['fail', 'fail'], 0, T, null)).toMatchObject({ stage: 0, due: addDays(T, 1) });
  });
  it('只有一題的題庫永遠不會「熟了」', () => {
    const one = ITEMS.slice(0, 1);
    let check = scheduleUnit(null, T, null);
    for (let n = 0; n < 40; n += 1) {
      const day = check.due!;
      const shown = itemsForUnitCheck(check, one, new Map([[one[0]!.ref, at(addDays(day, -30))]]), day);
      expect(shown).toHaveLength(1);
      check = afterUnitCheck(check, shown, pass(1), 1, day, null);
      expect(check.due! > day).toBe(true);
    }
    expect(tutorUnitStatus(null, check)).toBe('learning');
  });
  it('全部做過：補到兩題、最久沒出現的先，不升格；超過 21 天後又是新題', () => {
    const seenAt = seenOn('2026-12-24');
    seenAt.set(ITEMS[5]!.ref, at('2026-12-10'));
    seenAt.set(ITEMS[9]!.ref, at('2026-12-11'));
    const two = itemsForUnitCheck(CHECK, ITEMS, seenAt, T);
    expect(two.map((i) => i.ref)).toEqual([ITEMS[5]!.ref, ITEMS[9]!.ref]);
    expect(freshCount(two, seenAt, T)).toBe(0);
    expect(freshCount(itemsForUnitCheck(CHECK, ITEMS, seenAt, addDays(T, 21)), seenAt, addDays(T, 21))).toBe(2);
    // 新題只剩一題：出那一題，另一題用做過的補。
    seenAt.delete(ITEMS[0]!.ref);
    const mixed = itemsForUnitCheck(CHECK, ITEMS, seenAt, T);
    expect(mixed.map((i) => i.ref)).toEqual([ITEMS[5]!.ref, ITEMS[0]!.ref]);
  });
  it('做完寫進紀錄：昨天全部做過的單元不升格', () => {
    mergeIn([{ kind: 'note', key: KEY, at: at('2026-12-24'), data: { ...emptyNote(), seen: Object.fromEntries(ITEMS.map((i) => [i.ref, [1, at('2026-12-24')]])) } }, { kind: 'unit', key: KEY, at: at('2026-12-24'), data: CHECK }] as TutorRecord[]);
    const e = dueEntries(recordsNow(), T)[0]!;
    const two = ITEMS.slice(0, 2);
    closeReview(e, two, two.map((i) => attempt(i.ref)), T);
    expect(readRecord('unit', KEY)).toMatchObject({ stage: 0, due: addDays(T, 1) });
  });
  it('按「排進複習」不升格，已經排了的不動', () => {
    expect(scheduleUnit(null, T, null)).toEqual({ stage: 0, due: addDays(T, 1), seen: [] });
    const old = { ...CHECK, stage: 2, due: '2027-01-03' };
    expect(scheduleUnit(old, T, null)).toBe(old);
    expect(scheduleUnit(null, '2027-01-21', 1).due).toBeNull();
  });
});

describe('沒有自動批改題的單元：回想 3 題', () => {
  const SELF = [makeItem(1, 'basic', { mode: 'self', answer: ['參考'] })];
  it('單元確認出不了題，時間照回想算', () => {
    expect([isSelfUnit(SELF), isSelfUnit([]), isSelfUnit(ITEMS)]).toEqual([true, true, false]);
    expect(itemsForUnitCheck(CHECK, SELF, new Map(), T)).toEqual([]);
    expect(entryCost({ kind: 'unit', key: 'zw/analytic', unit: { subject: 'zw', unit: 'analytic' }, data: CHECK, stage: 0, due: T }, SELF, new Map(), T)).toEqual({ secs: 180, passages: 0 });
  });
  it('都記得往後一格，有一題不記得回第一格；上次不記得的先出，其餘輪流；狀態永遠是學習中', () => {
    let c: TutorUnitCheck = CHECK;
    expect(recallForCheck(c, 7)).toEqual([0, 1, 2]);
    expect(recallForCheck(c, 7, [5])).toEqual([5, 0, 1]);
    c = afterSelfCheck(c, [0, 1, 2], [true, false, true], 7, T, null);
    expect(c).toMatchObject({ stage: 0, self_stage: 0, due: addDays(T, 1), recall: { forgot: [1], next: 3 } });
    expect(recallForCheck(c, 7)).toEqual([1, 3, 4]);
    c = afterSelfCheck(c, [1, 3, 4], [true, true, true], 7, T, null);
    expect(c).toMatchObject({ stage: 0, self_stage: 1, due: addDays(T, 3), recall: { forgot: [], next: 5 } });
    expect(recallForCheck(c, 7)).toEqual([5, 6, 0]);
    c = afterSelfCheck(c, [5, 6, 0], [true, true, true], 7, T, null);
    expect([c.self_stage, c.recall?.next, tutorUnitStatus(null, c)]).toEqual([2, 1, 'learning']);
    // 題目變少了：不存在的那幾題不出。
    expect(recallForCheck({ ...c, recall: { forgot: [6], next: 5 } }, 2)).toEqual([1, 0]);
    expect(recallForCheck(c, 0)).toEqual([]);
  });
  it('再上一次課不會弄丟回想走到哪裡', () => {
    const done = finishLesson(startLesson('practice', { items: SELF, seen: new Set() }), []);
    expect(checkAfterLesson({ ...CHECK, self_stage: 2, recall: { forgot: [], next: 3 } }, done, T, null)).toMatchObject({ stage: 0, self_stage: 2, recall: { next: 3 } });
  });
});
