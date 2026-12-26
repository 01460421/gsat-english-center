/** 各科模擬卷：計分、紀錄、看過的題、改版。卷子用 tests/fixtures/subject-mock（五種題型都有）。 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import raw from '../../../../tests/fixtures/subject-mock/ph-1.json';
import { MockSession } from '../session';
import { claimKey, loadHistory, recordKey } from '../storage';
import { notesOf, recordResults, resetStoreForTests } from '../../review/store';
import { collectContinueItems } from '../../home/continueItems';
import { toLoadedPaper, type MockFile } from './data';
import { mockPaperName } from './names';
import { acceptInUnit, canAccept, missedUnits, recordToUnits, seenCount, seenLabels, unacceptInUnit, unitOfItemRef } from './record';
import { NOT_JUDGED, scorePaper, scoreQuestion, tally, totalOf, weakest } from './score';
import { activeAttempt, loadMeta, loadSubjectHistory, openedPapers, parseMeta, startAttempt, SUBJECT_HISTORY_LIMIT, upsertSubjectHistory } from './store';

const paper = toLoadedPaper(raw as unknown as MockFile);
const RIGHT = { 1: ['2'], 2: ['1', '3'], 3: ['-', '2'], 4: ['牛頓'], 5: ['1'], 6: ['我的理由'] };
const ALL_SELF = { 6: { on: [0, 1, 2], done: true }, 7: { on: [0, 1], done: true } };

beforeEach(() => {
  localStorage.clear();
  resetStoreForTests();
});
afterEach(() => localStorage.clear());

describe('卷子', () => {
  it('題號連續、題組不拆、每題有自己的單元與分數', () => {
    expect(paper.questions.map((q) => [q.label, q.unit, q.points, q.fresh])).toEqual([
      ['1', 'ph/energy', 3, false], ['2', 'ph/energy', 5, false], ['3', 'ph/newton', 6, false], ['4', 'ph/newton', 2, false],
      ['5', 'ph/energy', 4, true], ['6', 'ph/newton', 6, true], ['7', 'ph/newton', 4, true],
    ]);
    expect(paper.questions.slice(4).every((q) => q.group === paper.questions[4]!.group)).toBe(true);
    expect(paper.questions[5]!.selfPoints).toEqual([3, 3, 0]);
    expect(paper.index.sections.map((s) => s.label)).toEqual(['選擇與填充', '混合題或非選擇題']);
    expect(paper.index.sectionOf.get('6')).toBe('s2');
    expect(mockPaperName('ma-2')).toBe('學測數學A模擬卷（二）');
  });
});

describe('計分', () => {
  const one = (label: string, answer: string[], judged = NOT_JUDGED) => scoreQuestion(paper.questions[Number(label) - 1]!, { [label]: answer }, judged);
  it('全對、全錯、沒答', () => {
    const full = scorePaper(paper, RIGHT, { accepted: [], self: ALL_SELF });
    expect([full.auto, full.autoMax, full.self, full.selfMax, totalOf(full)]).toEqual([20, 20, 10, 10, 30]);
    const none = scorePaper(paper, {});
    expect([none.auto, none.self, none.selfDone, totalOf(none)]).toEqual([0, 0, 0, null]);
    expect(scorePaper(paper, { 1: ['1'], 2: ['2', '4', '5'], 3: ['1', '2'], 4: ['公尺'], 5: ['2'] }).auto).toBe(0);
  });
  it('多選照選項給部分分數，最低 0', () => {
    expect(one('2', ['1', '3']).earned).toBe(5);
    expect(one('2', ['1']).earned).toBe(3);
    expect(one('2', ['1', '2']).earned).toBe(1);
    expect(one('2', ['2', '4']).earned).toBe(0);
    expect(one('2', []).earned).toBe(0);
  });
  it('選填錯一格就不給分', () => {
    expect(one('3', ['-', '3']).earned).toBe(0);
    expect(one('3', ['-']).earned).toBe(0);
    expect(one('3', ['−', '2']).earned).toBe(6);
  });
  it('自評一半；還沒按「評好了」的不算進自評分數，也沒有總分', () => {
    const half = scorePaper(paper, {}, { accepted: [], self: { 6: { on: [0, 2], done: true }, 7: { on: [0], done: false } } });
    expect([half.self, half.selfDone, half.selfCount, totalOf(half)]).toEqual([3, 1, 2, null]);
    expect(totalOf(scorePaper(paper, {}, { accepted: [], self: { 6: { on: [], done: true }, 7: { on: [0], done: true } } }))).toBe(2);
  });
  it('短答改判只對寫了的那一題有效', () => {
    expect(one('4', ['牛頓力'], { accepted: ['4'], self: {} }).earned).toBe(2);
    expect(one('4', [], { accepted: ['4'], self: {} }).earned).toBe(0);
  });
  it('大題與單元加起來等於整份；不含看過的題可以另外算', () => {
    const s = scorePaper(paper, RIGHT, { accepted: [], self: ALL_SELF });
    expect(s.sections.reduce((n, x) => n + x.auto + x.self, 0)).toBe(30);
    expect(s.units.reduce((n, x) => n + x.max, 0)).toBe(30);
    expect(tally(s.scores.filter((x) => x.q.label !== '3')).auto).toBe(14);
    expect(weakest(s.units)).toEqual([]);
    expect(weakest(scorePaper(paper, { ...RIGHT, 3: ['1', '1'] }).units).map((u) => u.unit)).toEqual(['ph/newton']);
  });
});

describe('紀錄', () => {
  it('用自己的鍵；重新打開接得上，不碰英文模擬考的紀錄', () => {
    const { record, persisted } = startAttempt(paper, ['2']);
    expect(persisted).toBe(true);
    expect(recordKey(record.id)).toMatch(/^gsat-subject-mock:v1:attempt:sm-ph-1-/);
    expect(claimKey(record.id)).toMatch(/^gsat-subject-mock:v1:claim:sm-/);
    expect(Object.keys(localStorage).every((k) => k.startsWith('gsat-subject-mock:v1:'))).toBe(true);
    const found = activeAttempt('ph-1');
    expect([found?.record.id, found?.meta?.paper_sha, found?.meta?.seen]).toEqual([record.id, 'sha-1', ['2']]);
    expect(record.durationSec).toBe(80 * 60);
    expect(collectContinueItems(Date.now())).toMatchObject([{ kind: 'mock', title: '分科物理模擬卷（一）', to: '/mock/subject/ph-1' }]);
  });
  it('交卷用這份卷的計分，之後沒有作答中的卷子', () => {
    const { record } = startAttempt(paper, []);
    const session = new MockSession(record);
    session.attempt.setAnswer('1', ['2']);
    const done = session.submit((answers) => ({ earned: scorePaper(paper, answers).auto, autoMax: 20 }), 'manual');
    expect(done?.attempt.result).toEqual({ earned: 3, autoMax: 20 });
    expect(activeAttempt('ph-1')).toBeNull();
    expect(loadHistory()).toEqual([]);
  });
  it('交卷紀錄最多 20 筆，擠掉的連作答一起刪；壞掉的略過', () => {
    const first = startAttempt(paper, []).record;
    const entry = (id: string, day: number) => ({ id, paper: 'ph-1', version: 1, submittedAt: new Date(Date.UTC(2026, 0, day)).toISOString(), auto: 1, autoMax: 20, self: 0, selfMax: 10, selfDone: false });
    upsertSubjectHistory(entry(first.id, 1));
    for (let i = 2; i <= SUBJECT_HISTORY_LIMIT + 1; i += 1) upsertSubjectHistory(entry(`sm-ph-1-${i}`, i));
    expect(loadSubjectHistory()).toHaveLength(SUBJECT_HISTORY_LIMIT);
    expect(loadMeta(first.id)).toBeNull();
    expect(localStorage.getItem(recordKey(first.id))).toBeNull();
    localStorage.setItem('gsat-subject-mock:v1:history', JSON.stringify([entry('a', 1), { id: 'b' }, 3]));
    expect(loadSubjectHistory().map((e) => e.id)).toEqual(['a']);
    expect(parseMeta({ v: 1 })).toBeNull();
  });
});

describe('單元複習', () => {
  it('看過的題照單元紀錄算；交過這份卷就全部算看過', () => {
    recordResults('ph/energy', [{ ref: 'unit:ph.energy.a1#1', result: 'wrong', skill: null }]);
    expect(unitOfItemRef('unit:ph.energy.a1#1')).toBe('ph/energy');
    expect(seenLabels(paper, false)).toEqual(['1']);
    expect(seenLabels(paper, true)).toHaveLength(7);
    expect(seenCount(['unit:ph.energy.a1#1', 'unit:ph.newton.a3#1'], { 'ph/energy': notesOf('ph/energy') })).toBe(1);
  });
  it('只有題庫的題記回單元；專為卷子寫的和非選擇題不記', () => {
    expect(recordToUnits(scorePaper(paper, { ...RIGHT, 2: ['1'] }).scores)).toBe(true);
    expect(notesOf('ph/energy').seen).toEqual({ 'unit:ph.energy.a1#1': 1, 'unit:ph.energy.a2#1': 0 });
    expect(notesOf('ph/newton').seen).toEqual({ 'unit:ph.newton.a3#1': 1, 'unit:ph.newton.a4#1': 1 });
  });
  it('重做錯題的連結只給這次有記進錯題的單元', () => {
    expect([...missedUnits(scorePaper(paper, { ...RIGHT, 5: ['2'] }).scores)]).toEqual([]);
    expect([...missedUnits(scorePaper(paper, { ...RIGHT, 2: ['1'], 4: ['公尺'] }).scores)]).toEqual(['ph/energy', 'ph/newton']);
  });
  it('短答改判可以取消；答案只是數字時，數字不同不能改判', () => {
    const q = paper.questions[3]!;
    recordToUnits(scorePaper(paper, { ...RIGHT, 4: ['牛頓力'] }).scores);
    expect(notesOf('ph/newton').seen[q.ref]).toBe(0);
    acceptInUnit(q);
    expect(notesOf('ph/newton').seen[q.ref]).toBe(1);
    unacceptInUnit(q);
    expect(notesOf('ph/newton').seen[q.ref]).toBe(0);
    expect(canAccept(q, ['牛頓力'])).toBe(true);
    const number = { ...q, item: { ...q.item, accepted: ['70'] } };
    expect([['59'], ['70 公克'], ['約 70'], ['七十']].map((a) => canAccept(number, a))).toEqual([false, true, true, false]);
    expect(canAccept(paper.questions[0]!, ['1'])).toBe(false);
  });
  it('開考過就記得，放棄之後也算看過', () => {
    expect(openedPapers().size).toBe(0);
    startAttempt(paper, []);
    expect([...openedPapers()]).toEqual(['ph-1']);
  });
});
