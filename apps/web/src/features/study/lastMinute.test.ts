/** 考前重點挑哪些單元、什麼時候放入口。 */
import type { TutorRecord } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import type { UnitEntry, UnitIndex } from '../../data/units';
import { bySubject, lastUnits, missCounts, nearExam } from './lastMinute';

const unit = (code: string, exam_count: number, over: Partial<UnitEntry> = {}): UnitEntry => ({ code, name: code, state: 'full', items: 10, bank: [4, 4, 2], exams: exam_count, exam_count, before: [], foundation: [], ...over });
const INDEX: UnitIndex = {
  version: 'x', count: { units: 0, full: 0, partial: 0, none: 0, items: 0 },
  subjects: [
    { code: 'ma', name: '學測數學A', exam: 'gsat', units: [unit('a', 1), unit('b', 9), unit('c', 5), unit('d', 7)] },
    { code: 'mb', name: '學測數學B', exam: 'gsat', units: [unit('b', 8, { home: 'ma' }), unit('e', 2)] },
    { code: 'ph', name: '分科物理', exam: 'ast', units: [unit('f', 3), unit('g', 4, { state: 'none' })] },
  ],
};
const mapOf = (list: TutorRecord[]) => new Map(list.map((r) => [`${r.kind} ${r.key}`, r]));
const item = (u: string, n: number, stage = 0) => ({ kind: 'item', key: `unit:ma.${u}.g${n}#1`, at: 1, data: { unit: { subject: 'ma', unit: u }, skill: null, stage, due: null, seen: [], mistake: null } }) as unknown as TutorRecord;
const note = (key: string, data: object) => ({ kind: 'note', key, at: 1, data: { quick: null, tests: {}, seen: {}, exam: {}, ...data } }) as unknown as TutorRecord;
const PREFS = { exam: null, math_track: null } as const;
const refs = (l: ReturnType<typeof lastUnits>) => l.units.map((u) => `${u.subject.code}/${u.unit.code}`);

describe('挑哪些單元', () => {
  it('沒有紀錄：每一科考最多的 3 個；共用的只出現一次；還沒寫好的不列', () => {
    const l = lastUnits(INDEX, new Map(), PREFS);
    expect(l.byExams).toBe(true);
    expect(refs(l)).toEqual(['ma/b', 'ma/d', 'ma/c', 'mb/e', 'ph/f']);
  });
  it('分科在前；考數學B 的共用單元放數學B', () => {
    expect(refs(lastUnits(INDEX, new Map(), { exam: 'ast', math_track: 'mb' }))).toEqual(['ph/f', 'mb/b', 'mb/e']);
  });
  it('有紀錄：錯題多的在前，再來是學習中的；走完四次的錯題不算', () => {
    const map = mapOf([item('c', 1), item('a', 1), item('a', 2), item('d', 1, 4), note('ma/b', { quick: '2026-12-01' }), note('ph/f', { exam: { 'ast-phy-114#3': [0, 1] } })]);
    const l = lastUnits(INDEX, map, PREFS);
    expect(l.byExams).toBe(false);
    expect(refs(l)).toEqual(['ma/a', 'ma/c', 'ph/f', 'ma/b']);
    expect(bySubject(l.units).map((g) => g.subject.code)).toEqual(['ma', 'ph']);
    expect(missCounts(map).get('ma/a')).toBe(2);
    expect(refs(lastUnits(INDEX, map, PREFS, 'ma'))).toEqual(['ma/a', 'ma/c', 'ma/b', 'ma/d']);
  });
});
describe('什麼時候放入口', () => {
  const G = { exam: 'gsat', exam_year: 116, exam_date: null } as const;
  it('考前 14 天到考完那天', () => {
    expect(['2027-01-07', '2027-01-08', '2027-01-24', '2027-01-25'].map((d) => nearExam(G, d))).toEqual([false, true, true, false]);
  });
  it('沒有考試日不出現', () => {
    expect(nearExam({ exam: null, exam_year: null, exam_date: null }, '2027-01-20')).toBe(false);
    expect(nearExam({ exam: 'ast', exam_year: 116, exam_date: null }, '2027-07-01')).toBe(false);
  });
});
