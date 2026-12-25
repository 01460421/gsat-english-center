import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AttemptContext } from '../AttemptContext';
import { AttemptStore, createAttempt, saveAttempt } from '../attempt';
import { AttemptTimer } from './ExamToolbar';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-08T01:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

const show = (store: AttemptStore) => {
  const onTimeout = vi.fn();
  render(
    <AttemptContext value={store}>
      <AttemptTimer onTimeout={onTimeout} />
    </AttemptContext>,
  );
  return onTimeout;
};
/** 分頁在背景、瀏覽器忙：時間過了好幾秒，計時器只醒來一次。 */
const jump = (sec: number) =>
  act(() => {
    vi.setSystemTime(Date.now() + (sec - 1) * 1000);
    vi.advanceTimersByTime(1000);
  });

it('跳過幾秒也會提醒剩下的時間，只提醒最近的一個；時間到才交卷', () => {
  const onTimeout = show(new AttemptStore(createAttempt('gsat-115', 'exam', 700)));
  jump(97);
  expect(screen.queryByText(/^剩下/)).toBeNull();
  jump(7);
  expect(screen.getByText('剩下 10 分鐘')).toBeInTheDocument();
  jump(560);
  expect(screen.getByText('剩下 1 分鐘')).toBeInTheDocument();
  expect(onTimeout).not.toHaveBeenCalled();
  jump(60);
  expect(onTimeout).toHaveBeenCalled();
});

it('別的分頁清除重來：從新的一次重新計時', () => {
  const store = new AttemptStore(createAttempt('gsat-115', 'practice', null));
  saveAttempt(store.getState());
  show(store);
  jump(30);
  expect(screen.getByRole('timer', { name: '已用時間 30 秒' })).toBeInTheDocument();
  act(() => {
    saveAttempt(createAttempt('gsat-115', 'practice', null, new Date()));
    store.sync();
  });
  jump(4);
  expect(screen.getByRole('timer', { name: '已用時間 4 秒' })).toBeInTheDocument();
});

it('別的分頁計時走得比較前面：從那裡接著算；別的分頁交卷後停下來', () => {
  const store = new AttemptStore(createAttempt('gsat-115', 'exam', 700));
  saveAttempt(store.getState());
  const onTimeout = show(store);
  jump(10);
  act(() => new AttemptStore(store.getState()).setElapsed(300));
  jump(1);
  jump(5);
  expect(screen.getByRole('timer', { name: /^剩餘時間 6 分 3[45] 秒$/ })).toBeInTheDocument();
  act(() => new AttemptStore(store.getState()).submit('manual', { earned: 0, autoMax: 1 }));
  jump(900);
  expect(onTimeout).not.toHaveBeenCalled();
  expect(store.submittedHere).toBe(false);
});
