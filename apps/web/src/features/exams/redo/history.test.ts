import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HISTORY_KEY, PER_PAPER, TOTAL, addAttempt, eraseAttemptHistory, eraseAttemptsOf, exportAttemptHistory, forgetAttempts, hasAttemptHistory, parseHistory, pastAttempts, recordAttempt, type PastAttempt } from './history';

const entry = (n: number, over: Partial<PastAttempt> = {}): PastAttempt => ({
  start: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(),
  at: new Date(Date.UTC(2026, 0, 1, 1, n)).toISOString(),
  earned: n,
  max: 100,
  sec: 60,
  mode: 'exam',
  wrong: ['3', '7'],
  ...over,
});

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

describe('歷次成績', () => {
  it('存進去讀得回來，舊的在前', () => {
    expect(recordAttempt('gsat-chinese-115', entry(2))).toBe(true);
    recordAttempt('gsat-chinese-115', entry(1));
    expect(pastAttempts('gsat-chinese-115')).toEqual([entry(1), entry(2)]);
    expect(pastAttempts('gsat-115')).toEqual([]);
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY)!)).toMatchObject({ v: 1 });
  });
  it('同一次（start 相同）只有一筆：兩個分頁都按了再寫一次', () => {
    recordAttempt('p', entry(1));
    recordAttempt('p', entry(1));
    expect(pastAttempts('p')).toHaveLength(1);
  });
  it('別的分頁剛寫的不會被蓋掉', () => {
    recordAttempt('p', entry(1));
    localStorage.setItem(HISTORY_KEY, JSON.stringify({ v: 1, papers: { p: [entry(1)], q: [entry(5)] } }));
    recordAttempt('p', entry(2));
    expect(pastAttempts('q')).toEqual([entry(5)]);
    expect(pastAttempts('p')).toHaveLength(2);
  });
  it('一份卷子與全部都有上限，拿掉最舊的', () => {
    let papers = {};
    for (let i = 0; i < PER_PAPER + 3; i += 1) papers = addAttempt(papers, 'p', entry(i));
    expect(Object.values(papers).flat().map((e) => (e as PastAttempt).earned)).toEqual(Array.from({ length: PER_PAPER }, (_, i) => i + 3));
    for (let i = 0; i < TOTAL; i += 1) papers = addAttempt(papers, `q${i % 40}`, entry(100 + i));
    expect(Object.values(papers).flat()).toHaveLength(TOTAL);
    expect(papers).not.toHaveProperty('p');
    // 全滿也放得進 localStorage。
    expect(JSON.stringify(papers).length).toBeLessThan(60_000);
  });
  it('剛加的那一次比全部都早交，滿了也不會拿掉它', () => {
    let papers = {};
    for (let i = 0; i < TOTAL; i += 1) papers = addAttempt(papers, `q${i % 40}`, entry(100 + i));
    papers = addAttempt(papers, 'old', entry(1));
    expect(papers).toHaveProperty('old', [entry(1)]);
    expect(Object.values(papers).flat()).toHaveLength(TOTAL);
    let one = {};
    for (let i = 0; i < PER_PAPER; i += 1) one = addAttempt(one, 'p', entry(100 + i));
    expect((addAttempt(one, 'p', entry(1))['p'] ?? []).map((e) => e.earned)).toEqual([1, ...Array.from({ length: PER_PAPER - 1 }, (_, i) => 101 + i)]);
  });
  it('共用的電腦：匯出只有自己的，刪除帳號不動別人的', () => {
    const papers = { p: [entry(1, { who: 'A' }), entry(2, { who: 'B' }), entry(3)] };
    localStorage.setItem(HISTORY_KEY, JSON.stringify({ v: 1, papers }));
    expect(exportAttemptHistory('B')).toEqual({ p: [entry(2)] });
    eraseAttemptsOf('B', false);
    expect(pastAttempts('p')).toEqual([entry(1, { who: 'A' }), entry(3)]);
    eraseAttemptsOf('C', true);
    expect(pastAttempts('p')).toEqual([entry(1, { who: 'A' })]);
  });
  it('還在畫面上的那一次可以留著', () => {
    recordAttempt('p', entry(1));
    recordAttempt('p', entry(2));
    forgetAttempts('p', entry(2).start);
    expect(pastAttempts('p')).toEqual([entry(2)]);
  });
  it('壞掉的只丟壞的那幾筆；讀不懂的整份當成沒有', () => {
    expect(parseHistory(JSON.stringify({ v: 1, papers: { p: [entry(1), { at: 'x' }, 3], q: 'no' } }))).toEqual({ p: [entry(1)] });
    expect(parseHistory('{')).toEqual({});
    expect(parseHistory(null)).toEqual({});
  });
  it('比較新的版本寫的不讀也不蓋掉', () => {
    const text = JSON.stringify({ v: 2, papers: {} });
    localStorage.setItem(HISTORY_KEY, text);
    expect(pastAttempts('p')).toEqual([]);
    expect(recordAttempt('p', entry(1))).toBe(false);
    expect(localStorage.getItem(HISTORY_KEY)).toBe(text);
  });
  it('存不進去回傳 false，不丟例外', () => {
    failWrites(() => true);
    expect(recordAttempt('p', entry(1))).toBe(false);
  });
  it('刪掉一份卷子的，或全部', () => {
    recordAttempt('p', entry(1));
    recordAttempt('q', entry(2));
    forgetAttempts('p');
    expect(pastAttempts('p')).toEqual([]);
    expect(pastAttempts('q')).toEqual([entry(2)]);
    expect(hasAttemptHistory()).toBe(true);
    eraseAttemptHistory();
    expect(localStorage.getItem(HISTORY_KEY)).toBeNull();
    expect(hasAttemptHistory()).toBe(false);
  });
});
