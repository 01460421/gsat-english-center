import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HashJump } from './HashJump';

const scroll = vi.fn();
beforeEach(() => {
  scroll.mockClear();
  Element.prototype.scrollIntoView = scroll;
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => (f(), 1));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const open = (hash: string) =>
  render(
    <MemoryRouter initialEntries={[`/x${hash}`]}>
      <HashJump />
      <main />
    </MemoryRouter>,
  );
const add = (tag: string, attrs: Record<string, string>, text = '') =>
  act(async () => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.textContent = text;
    document.querySelector('main')!.append(el);
    await Promise.resolve();
  });

describe('HashJump', () => {
  it('題目有自己的區塊就跳到那裡', async () => {
    open('#q-11');
    await add('div', { id: 'q-11' });
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(document.activeElement?.id).toBe('q-11');
  });
  it.each(['zq-3', 'mq-二(3)', 'nq-一、2'])('國綜與有中文的題號（網址是編碼過的）：%s', async (id) => {
    open(`#${encodeURIComponent(id)}`);
    await add('div', { id });
    expect(document.activeElement?.id).toBe(id);
  });
  it('文意選填只有選文裡的空格：跳到那個空格', async () => {
    open('#q-21');
    await add('button', { 'data-question': '21' }, '21');
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    expect(document.activeElement?.textContent).toBe('21');
  });
  it('題目都出來了還是找不到這一題，就不再盯著整頁', async () => {
    vi.useFakeTimers();
    const stop = vi.spyOn(MutationObserver.prototype, 'disconnect');
    open('#q-99');
    await add('div', { id: 'q-1' });
    expect(stop).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(5000));
    expect(stop).toHaveBeenCalled();
    stop.mockRestore();
  });
});
