import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OUTCOMES_KEY } from '../../assistant/outcomes';
import { PRACTICE_HISTORY_KEY } from '../../practice/history';
import {
  MAX_ANSWERS_PER_THREAD,
  MAX_TEACH_THREADS,
  TEACH_ANSWERS_KEY,
  forgetTeachAnswers,
  parseTeachAnswers,
  resetTeachAnswersForTests,
  useTeachAnswers,
  withTeachAnswer,
} from './useTeachAnswers';

const REF = 'exam:gsat-115#1';

/** 容量滿的 localStorage：讀得到、寫不進去（happy-dom 的 Storage 是 Proxy，換掉原型上的 setItem 沒有效果）。 */
function fullStorage() {
  const real = window.localStorage;
  const full = {
    getItem: (key: string) => real.getItem(key),
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
  } as unknown as Storage;
  return vi.spyOn(window, 'localStorage', 'get').mockReturnValue(full);
}

beforeEach(() => {
  window.localStorage.clear();
  resetTeachAnswersForTests();
});
afterEach(() => vi.restoreAllMocks());

describe('useTeachAnswers', () => {
  it('依對話分開存，重新載入後還在，不碰練習紀錄', () => {
    const a = renderHook(() => useTeachAnswers('t1'));
    const b = renderHook(() => useTeachAnswers('t2'));
    act(() => a.result.current.setAnswer(REF, 'B'));
    expect(a.result.current.answerOf(REF)).toBe('B');
    expect(b.result.current.answerOf(REF)).toBeNull();
    a.unmount();
    resetTeachAnswersForTests();
    expect(renderHook(() => useTeachAnswers('t1')).result.current.answerOf(REF)).toBe('B');
    expect(window.localStorage.getItem(OUTCOMES_KEY)).toBeNull();
    expect(window.localStorage.getItem(PRACTICE_HISTORY_KEY)).toBeNull();
  });

  it('還沒有對話代號時不寫；刪除對話時一起刪掉', () => {
    const none = renderHook(() => useTeachAnswers(null));
    act(() => none.result.current.setAnswer(REF, 'B'));
    expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).toBeNull();
    const t = renderHook(() => useTeachAnswers('t1'));
    act(() => t.result.current.setAnswer(REF, 'B'));
    act(() => forgetTeachAnswers('t1'));
    expect(t.result.current.answerOf(REF)).toBeNull();
    expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).not.toContain('t1');
  });

  it('另一個分頁寫入時同步', () => {
    const t = renderHook(() => useTeachAnswers('t1'));
    window.localStorage.setItem(TEACH_ANSWERS_KEY, JSON.stringify({ v: 1, threads: [['t1', 5, [[REF, 'C']]]] }));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: TEACH_ANSWERS_KEY })));
    expect(t.result.current.answerOf(REF)).toBe('C');
  });

  it('localStorage 不能寫時留在記憶體，連續作答都在', () => {
    fullStorage();
    const t = renderHook(() => useTeachAnswers('t1'));
    act(() => t.result.current.setAnswer(REF, 'B'));
    act(() => t.result.current.setAnswer('exam:gsat-115#2', 'C'));
    expect([t.result.current.answerOf(REF), t.result.current.answerOf('exam:gsat-115#2')]).toEqual(['B', 'C']);
    vi.restoreAllMocks();
    expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).toBeNull();
  });

  it('沒存進去的答案不會被另一個分頁的寫入蓋掉，之後寫得進去時一起存', () => {
    const OTHER = 'exam:gsat-115#2';
    const t = renderHook(() => useTeachAnswers('t1'));
    const full = fullStorage();
    act(() => t.result.current.setAnswer(REF, 'B'));
    full.mockRestore();
    window.localStorage.setItem(TEACH_ANSWERS_KEY, JSON.stringify({ v: 1, threads: [['t1', 5, [[OTHER, 'C']]], ['t2', 6, [[REF, 'D']]]] }));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: TEACH_ANSWERS_KEY })));
    expect([t.result.current.answerOf(REF), t.result.current.answerOf(OTHER)]).toEqual(['B', 'C']);
    act(() => forgetTeachAnswers('t2'));
    act(() => resetTeachAnswersForTests());
    t.unmount();
    const again = renderHook(() => useTeachAnswers('t1')).result.current;
    expect([again.answerOf(REF), again.answerOf(OTHER)]).toEqual(['B', 'C']);
    expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).not.toContain('t2');
  });

  it('上限：最舊的對話與最舊的題目先丟；壞資料逐筆丟掉', () => {
    let s = parseTeachAnswers(null);
    for (let i = 1; i <= MAX_TEACH_THREADS + 5; i += 1) s = withTeachAnswer(s, `t${i}`, REF, 'A', i);
    expect(s.size).toBe(MAX_TEACH_THREADS);
    expect(s.has('t5')).toBe(false);
    for (let i = 1; i <= MAX_ANSWERS_PER_THREAD + 5; i += 1) s = withTeachAnswer(s, 't55', `exam:gsat-114#${i}`, 'A', 100 + i);
    expect(s.get('t55')?.pairs).toHaveLength(MAX_ANSWERS_PER_THREAD);
    expect(s.get('t55')?.pairs.at(-1)?.[0]).toBe(`exam:gsat-114#${MAX_ANSWERS_PER_THREAD + 5}`);
    expect(withTeachAnswer(s, 't55', 'bad', 'A', 1)).toBe(s);
    const parsed = parseTeachAnswers({ v: 1, threads: [['ok', 1, [[REF, 'B'], ['bad', 'B'], [REF, 'zz']]], ['', 1, [[REF, 'B']]], 3, ['x', 'no', []]] });
    expect([...parsed]).toEqual([['ok', { at: 1, pairs: [[REF, 'B']] }]]);
  });
});
