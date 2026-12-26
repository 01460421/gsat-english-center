/** 再寫一次（六種卷子）：成績留著、作答清空；別的分頁、空間滿、清除全部、單元複習不重複算。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question, QuestionGroup } from '../../../data/exams';
import { chineseAttemptKey, chineseSelfScores, clearChineseAttempt, redoChineseAttempt } from '../../chinese/attempt';
import { clearMathAttempt, mathAttemptKey, redoMathAttempt } from '../../math/attempt';
import { doneExamIds } from '../../mock/storage';
import { clearScienceAttempt, redoScienceAttempt, scienceAttemptKey } from '../../science/attempt';
import { clearSocialAttempt, redoSocialAttempt, socialAttemptKey } from '../../social/attempt';
import { pastRecords } from '../../study/pastPaper';
import { attemptStorageKey, clearAttempt, createAttempt, examAttemptPersistence, type AttemptState } from '../attempt';
import { pickQuestions } from '../ExamRetry';
import { groupLayout } from '../paper';
import { hasAttemptHistory, pastAttempts, type Finished } from './history';
import { finishedOf, pickItems } from './pick';
import { hasOwnWork, openRetry, redoStored, retryKey, retryPersistence, type RedoResult } from './redo';

const FINISHED: Finished = { earned: 62, max: 78, wrong: ['3', '7'] };
const submitted = (id: string, start = '2026-12-20T01:00:00.000Z'): AttemptState => ({
  ...createAttempt(id, 'exam', 6000, new Date(start)),
  answers: { '1': 'A' },
  elapsedSec: 3000,
  submittedAt: '2026-12-20T02:00:00.000Z',
  submitReason: 'manual',
  result: { earned: 62, autoMax: 78 },
});
type Case = [name: string, id: string, key: (id: string) => string, redo: (s: AttemptState, f: Finished) => RedoResult, clear: (id: string, shown?: AttemptState) => boolean];
const CASES: Case[] = [
  ['英文', 'gsat-115', attemptStorageKey, (s, f) => redoStored(examAttemptPersistence, s, f), clearAttempt],
  ['數學', 'gsat-matha-115', mathAttemptKey, redoMathAttempt, clearMathAttempt],
  ['國綜', 'gsat-chinese-115', chineseAttemptKey, redoChineseAttempt, clearChineseAttempt],
  ['社會', 'gsat-social-115', socialAttemptKey, redoSocialAttempt, clearSocialAttempt],
  ['自然', 'gsat-nat-115', scienceAttemptKey, redoScienceAttempt, clearScienceAttempt],
  ['分科物理', 'ast-phy-115', scienceAttemptKey, redoScienceAttempt, clearScienceAttempt],
];

/** happy-dom 的 Storage 是 Proxy，換掉整個 localStorage 才擋得到寫入。 */
function failWrites(when: (key: string, real: Storage) => boolean): void {
  const real = window.localStorage;
  vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
    getItem: (k: string) => real.getItem(k),
    removeItem: (k: string) => real.removeItem(k),
    setItem: (k: string, v: string) => {
      if (when(k, real)) throw new DOMException('full', 'QuotaExceededError');
      real.setItem(k, v);
    },
  } as unknown as Storage);
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe.each(CASES)('%s', (_, id, key, redo, clear) => {
  const put = (s: AttemptState) => localStorage.setItem(key(id), JSON.stringify(s));
  it('再寫一次：成績搬進歷次成績，作答清空', () => {
    put(submitted(id));
    localStorage.setItem(retryKey(id), '{}');
    expect(redo(submitted(id), FINISHED)).toBe('cleared');
    expect(localStorage.getItem(key(id))).toBeNull();
    expect(localStorage.getItem(retryKey(id))).toBeNull();
    expect(pastAttempts(id)).toEqual([{ start: '2026-12-20T01:00:00.000Z', at: '2026-12-20T02:00:00.000Z', sec: 3000, mode: 'exam', ...FINISHED }]);
  });
  it('別的分頁已經重新開始：不動那一次，成績也不記兩筆', () => {
    redo(submitted(id), FINISHED);
    const fresh = createAttempt(id, 'practice', null, new Date('2026-12-21T01:00:00.000Z'));
    put(fresh);
    expect(redo(submitted(id), FINISHED)).toBe('other');
    expect(JSON.parse(localStorage.getItem(key(id))!)).toEqual(fresh);
    expect(pastAttempts(id)).toHaveLength(1);
  });
  it('成績存不進去：什麼都不動', () => {
    put(submitted(id));
    const before = localStorage.getItem(key(id));
    failWrites((k) => k.startsWith('gsat-attempt-history'));
    expect(redo(submitted(id), FINISHED)).toBe('full');
    expect(localStorage.getItem(key(id))).toBe(before);
  });
  it('清除交過卷的，較早的成績也刪掉；寫到一半的「清除重來」不刪', () => {
    redo(submitted(id), FINISHED);
    const half = createAttempt(id, 'practice', null);
    put(half);
    clear(id, half);
    expect(pastAttempts(id)).toHaveLength(1);
    put(submitted(id));
    clear(id, submitted(id));
    expect(hasAttemptHistory()).toBe(false);
  });
  it('乙分頁的舊成績按「清除作答」：甲已經按過再寫一次，說好的較早成績還是會刪，甲新的作答不動', () => {
    redo(submitted(id), FINISHED);
    expect(clear(id, submitted(id))).toBe(true);
    expect(hasAttemptHistory()).toBe(false);
    redo(submitted(id), FINISHED);
    const fresh = createAttempt(id, 'practice', null, new Date('2026-12-21T01:00:00.000Z'));
    put(fresh);
    expect(clear(id, submitted(id))).toBe(false);
    expect(hasAttemptHistory()).toBe(false);
    expect(JSON.parse(localStorage.getItem(key(id))!)).toEqual(fresh);
  });
});

describe('只重寫錯的題的紀錄', () => {
  const ID = 'gsat-chinese-115';
  const one = retryPersistence('2026-12-20T01:00:00.000Z');
  it('跟著那一次交卷：之後別次交卷讀不到上次留下的', () => {
    expect(one.save(submitted(ID))).toBe(true);
    expect(one.load(ID)).toEqual(submitted(ID));
    expect(retryPersistence('2026-12-22T01:00:00.000Z').load(ID)).toBeNull();
  });
  it('從成績再按一次：做完的重新練，做到一半的接著做', () => {
    const half = { ...submitted(ID), submittedAt: null };
    one.save(half);
    openRetry(ID, '2026-12-20T01:00:00.000Z');
    expect(one.load(ID)).toEqual(half);
    one.save(submitted(ID));
    openRetry(ID, '2026-12-20T01:00:00.000Z');
    expect(localStorage.getItem(retryKey(ID))).toBeNull();
  });
});

it('打的字與自評：有才要先問', () => {
  const outcomes = { '1': { kind: 'auto' }, '2': { kind: 'manual' } };
  expect(hasOwnWork({ '1': 'A', '2': ['', ''] }, outcomes, 'self')).toBe(false);
  expect(hasOwnWork({ '2': '我寫的字' }, outcomes)).toBe(true);
  expect(hasOwnWork({ '9w': ['我寫的字'] }, outcomes)).toBe(true);
  localStorage.setItem('self', '{"2":[]}');
  expect(hasOwnWork({}, outcomes, 'self')).toBe(false);
  localStorage.setItem('self', '{"2":3}');
  expect(hasOwnWork({}, outcomes, 'self')).toBe(true);
});

it('空間滿了但清出作答就夠：先拿掉作答再存成績', () => {
  const id = 'gsat-115';
  localStorage.setItem(attemptStorageKey(id), JSON.stringify(submitted(id)));
  failWrites((_, real) => real.getItem(attemptStorageKey(id)) !== null);
  expect(redoStored(examAttemptPersistence, submitted(id), FINISHED)).toBe('cleared');
  expect(pastAttempts(id)).toHaveLength(1);
});

it('自評跟著作答清掉', () => {
  localStorage.setItem(chineseSelfScores.key('gsat-chinese-115'), '{}');
  redoChineseAttempt(submitted('gsat-chinese-115'), FINISHED);
  expect(localStorage.getItem(chineseSelfScores.key('gsat-chinese-115'))).toBeNull();
});

it('模擬考的「做過」：按過再寫一次還是算，開考之後才寫的不算', () => {
  redoStored(examAttemptPersistence, submitted('gsat-115'), FINISHED);
  expect(doneExamIds(['gsat-115', 'gsat-114'])).toEqual(new Set(['gsat-115']));
  expect(doneExamIds(['gsat-115'], '2026-12-19T00:00:00.000Z').size).toBe(0);
});

it('沒做對的題：練習模式沒寫也沒看的不算', () => {
  const s = { mode: 'practice' as const, answers: { '1': 'A', '2': 'B' }, revealed: ['3'] };
  const outcomes = { '1': { kind: 'auto', status: 'correct' }, '2': { kind: 'auto', status: 'partial' }, '3': { kind: 'auto', status: 'unanswered' }, '4': { kind: 'auto', status: 'unanswered' }, '5': { kind: 'manual' } };
  expect(finishedOf({ earned: 1, autoMax: 9 }, outcomes, s).wrong).toEqual(['2', '3']);
  expect(finishedOf({ earned: 1, autoMax: 9 }, outcomes, { ...s, mode: 'exam' }).wrong).toEqual(['2', '3', '4']);
});

it('挑題：題組的選文留著，沒有題目的題組與大題拿掉', () => {
  const sections = [
    { id: 'a', groups: [{ id: 'g1', passage: '選文', items: [{ label: '1' }, { label: '2' }] }, { id: 'g2', passage: '', items: [{ label: '3' }] }] },
    { id: 'b', groups: [{ id: 'g3', passage: '', items: [{ label: '4' }] }] },
  ];
  expect(pickItems(sections, ['2'])).toEqual([{ id: 'a', groups: [{ id: 'g1', passage: '選文', items: [{ label: '2' }] }] }]);
});

it('英文挑題之後，綜合測驗與選項庫題組還是同一種作答介面', () => {
  const q = (label: string, mode: string) => ({ label, no: Number(label), mode, options: mode === 'single_choice' ? { A: 'a', B: 'b' } : null }) as unknown as Question;
  const cloze = { id: 'c', passage: 'x [[11]] y [[12]]', passage_parts: null, options_bank: null, questions: [q('11', 'single_choice'), q('12', 'single_choice')] } as unknown as QuestionGroup;
  const bank = { ...cloze, id: 'b', passage: 'x [[21]] y [[22]]', options_bank: { A: 'a', B: 'b' }, questions: [q('21', 'bank_choice'), q('22', 'bank_choice')] } as unknown as QuestionGroup;
  const picked = pickQuestions({ sections: [{ id: 's', groups: [cloze, bank] }] } as unknown as Parameters<typeof pickQuestions>[0], ['12', '21']);
  expect(picked.sections[0]!.groups.map((g) => [groupLayout(g), g.questions.map((x) => x.label)])).toEqual([['cloze', ['12']], ['bank', ['21']]]);
});

it('重寫之後再交卷：同一題在單元裡只有一筆，複習的日期不重排', () => {
  const stamp = () => 1_000_000_000_000;
  const units = { '3': ['zh/a'] };
  const first = pastRecords(new Map(), stamp, 'gsat-chinese-115', { '3': [0, 1_000_000_000_000] }, units);
  const map = new Map(first.map((r) => [`${r.kind} ${r.key}`, r]));
  const due = first.find((r) => r.kind === 'unit');
  expect(due).toBeDefined();
  const again = pastRecords(map, stamp, 'gsat-chinese-115', { '3': [0, 1_000_000_500_000] }, units);
  const note = again.find((r) => r.kind === 'note')!;
  expect(Object.keys((note.data as { exam: object }).exam)).toEqual(['gsat-chinese-115#3']);
  expect(again.some((r) => r.kind === 'unit')).toBe(false);
});
