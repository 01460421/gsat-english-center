/** 兩個分頁共用同一份題庫練習紀錄：各自載入一份 history.ts（各有自己的記憶體），localStorage 是同一份。 */
import { beforeEach, expect, it, vi } from 'vitest';
import { fullFor } from '../foundation/testing';
import type * as History from './history';

const KEY = 'gsat-bank-practice:v1';
type Tab = typeof History;

async function openTab(): Promise<Tab> {
  vi.resetModules();
  return import('./history');
}
const done = (at: string, over: Partial<History.DoneRecord> = {}): History.DoneRecord => ({ version: 1, section: 'vocabulary', tier: 'basic', at, correct: 3, total: 4, hinted: 0, ...over });
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as History.PracticeHistory;
/** 瀏覽器只在「別的」分頁觸發 storage 事件。 */
const tellOthers = (key: string | null = KEY) => window.dispatchEvent(new StorageEvent('storage', { key }));

beforeEach(() => localStorage.clear());

it('兩個分頁各交一組：兩組的完成、正在做、提示、判分都在', async () => {
  const a = await openTab();
  const b = await openTab();
  a.updatePracticeHistory((h) => a.setCurrent(h, 'vocabulary/basic', 'ai.vo.a@1'));
  b.updatePracticeHistory((h) => b.setCurrent(h, 'vocabulary/advanced', 'ai.vo.b@1'));
  b.updatePracticeHistory((h) => b.revealHint(h, 'ai.vo.b@1', '2', 3));
  b.updatePracticeHistory((h) => b.recordDone(h, 'ai.vo.b', done('2026-12-25T01:00:00.000Z', { tier: 'advanced' })));
  b.updatePracticeHistory((h) => b.recordGraded(h, 'ai.vo.b@1', { submittedAt: '2026-12-25T01:00:00.000Z', open: {}, swapped: [] }));
  a.updatePracticeHistory((h) => a.recordDone(h, 'ai.vo.a', done('2026-12-25T01:01:00.000Z')));
  expect(Object.keys(saved().done).sort()).toEqual(['ai.vo.a', 'ai.vo.b']);
  expect(saved().current).toEqual({ 'vocabulary/basic': 'ai.vo.a@1', 'vocabulary/advanced': 'ai.vo.b@1' });
  expect(saved().hints).toEqual({ 'ai.vo.b@1': { '2': 1 } });
  expect(Object.keys(saved().graded)).toEqual(['ai.vo.b@1']);
});

it('同一組在兩個分頁都交過：只有一筆，留比較晚寫的那一次', async () => {
  const a = await openTab();
  const b = await openTab();
  a.getPracticeHistory();
  b.updatePracticeHistory((h) => b.recordDone(h, 'ai.vo.a', done('2026-12-25T01:00:00.000Z', { correct: 1 })));
  a.updatePracticeHistory((h) => a.recordDone(h, 'ai.vo.a', done('2026-12-25T02:00:00.000Z', { correct: 4 })));
  expect(Object.values(saved().done)).toEqual([done('2026-12-25T02:00:00.000Z', { correct: 4 })]);
});

it('別的分頁寫入時這個分頁跟著更新；別的鍵不理；清除之後不把舊的寫回去', async () => {
  const a = await openTab();
  const b = await openTab();
  expect(a.getPracticeHistory().done).toEqual({});
  b.updatePracticeHistory((h) => b.recordDone(h, 'ai.vo.b', done('2026-12-25T01:00:00.000Z')));
  tellOthers('gsat-theme');
  expect(a.getPracticeHistory().done).toEqual({});
  tellOthers();
  const seen = a.getPracticeHistory();
  expect(Object.keys(seen.done)).toEqual(['ai.vo.b']);
  tellOthers();
  expect(a.getPracticeHistory()).toBe(seen);
  localStorage.clear();
  tellOthers(null);
  a.updatePracticeHistory((h) => a.setCurrent(h, 'reading/top', 'ai.re.c@1'));
  expect(saved()).toEqual({ v: 1, done: {}, current: { 'reading/top': 'ai.re.c@1' }, hints: {}, graded: {} });
});

it('存不進去的修改先留著，之後存得進去時連同別的分頁寫的一起存', async () => {
  const a = await openTab();
  const b = await openTab();
  a.getPracticeHistory();
  const restore = fullFor(KEY);
  a.updatePracticeHistory((h) => a.revealHint(h, 'ai.vo.a@1', '1', 3));
  a.updatePracticeHistory((h) => a.recordDone(h, 'ai.vo.a', done('2026-12-25T01:00:00.000Z')));
  expect(Object.keys(a.getPracticeHistory().done)).toEqual(['ai.vo.a']);
  expect(localStorage.getItem(KEY)).toBeNull();
  restore();
  b.updatePracticeHistory((h) => b.recordDone(h, 'ai.vo.b', done('2026-12-25T01:00:00.000Z')));
  tellOthers();
  expect(Object.keys(a.getPracticeHistory().done).sort()).toEqual(['ai.vo.a', 'ai.vo.b']);
  a.updatePracticeHistory((h) => a.revealHint(h, 'ai.vo.a@1', '1', 3));
  expect(Object.keys(saved().done).sort()).toEqual(['ai.vo.a', 'ai.vo.b']);
  expect(saved().hints).toEqual({ 'ai.vo.a@1': { '1': 2 } });
});

it('讀得到舊版存的紀錄（沒有 hinted、graded），改了之後原本的都還在', async () => {
  const { hinted: _, ...old } = done('2026-10-01T00:00:00.000Z');
  localStorage.setItem(KEY, JSON.stringify({ v: 1, done: { 'ai.vo.old': old, broken: { at: 1 } }, current: { 'cloze/top': 'ai.cz.x@2' }, hints: { 'ai.cz.x@2': { '3': 2 } } }));
  const a = await openTab();
  a.updatePracticeHistory((h) => a.recordDone(h, 'ai.vo.new', done('2026-12-25T01:00:00.000Z')));
  expect(saved()).toEqual({
    v: 1,
    done: { 'ai.vo.old': { ...old, hinted: 0 }, 'ai.vo.new': done('2026-12-25T01:00:00.000Z') },
    current: { 'cloze/top': 'ai.cz.x@2' },
    hints: { 'ai.cz.x@2': { '3': 2 } },
    graded: {},
  });
});

it('停在舊成績的分頁不蓋掉重做之後的判分（兩個分頁不會輪流改個不停）', async () => {
  const a = await openTab();
  const b = await openTab();
  const graded = (submittedAt: string) => ({ submittedAt, open: {}, swapped: [] });
  a.updatePracticeHistory((h) => a.recordGraded(h, 'ai.mx.a@1', graded('2026-12-25T01:00:00.000Z')));
  b.updatePracticeHistory((h) => b.recordGraded(h, 'ai.mx.a@1', graded('2026-12-25T02:00:00.000Z')));
  a.updatePracticeHistory((h) => a.recordGraded(h, 'ai.mx.a@1', graded('2026-12-25T01:00:00.000Z')));
  expect(saved().graded['ai.mx.a@1']?.submittedAt).toBe('2026-12-25T02:00:00.000Z');
});
