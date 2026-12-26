/** 頁面載入失敗：沒有網路時不叫學生重新整理（離線重新整理會變成瀏覽器的錯誤頁）。 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchChunkErrors } from '../lib/recover';
import { useTimedSession } from '../lib/timedSession';
import { RouteErrorBoundary } from './RouteErrorBoundary';

const Broken = (): never => {
  throw new TypeError('Failed to fetch dynamically imported module');
};
const online = (v: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(v);
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  delete window.gsatReload;
});

it('有網路：請學生重新整理', () => {
  online(true);
  render(<RouteErrorBoundary><Broken /></RouteErrorBoundary>);
  expect(screen.getByRole('heading', { name: '這個頁面載入失敗' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '重新整理' })).toBeInTheDocument();
});
it('沒有網路：說做完的已經存好；再試一次還是沒有網路就照實說', async () => {
  online(false);
  render(<RouteErrorBoundary><Broken /></RouteErrorBoundary>);
  expect(screen.getByText(/做完的已經存好/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '重新整理' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '再試一次' }));
  expect(screen.getByRole('status')).toHaveTextContent('還是沒有網路。');
});

/** 自動重新載入的條件與次數在 index.html（tests/recover.spec.ts）；這裡測什麼錯誤才交給它。 */
it('程式檔載入失敗才自動重新載入；一般的程式錯誤、這一頁的考卷在計時都不自動', async () => {
  online(true);
  watchChunkErrors();
  const auto = vi.fn();
  const now = vi.fn();
  window.gsatReload = { auto, now };
  const url = 'https://example.test/assets/WordsPage-abc.js';
  const gone = new TypeError(`Failed to fetch dynamically imported module: ${url}`);
  const Fails = ({ error }: { error: Error }): never => {
    throw error;
  };
  const first = render(<RouteErrorBoundary><Fails error={gone} /></RouteErrorBoundary>);
  expect(auto).not.toHaveBeenCalled();
  first.unmount();

  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: gone }));
  render(<RouteErrorBoundary><Fails error={gone} /></RouteErrorBoundary>);
  expect(auto).toHaveBeenCalledExactlyOnceWith([url]);
  await userEvent.click(screen.getByRole('button', { name: '重新整理' }));
  expect(now).toHaveBeenCalledExactlyOnceWith([url]);

  const Paper = ({ broken }: { broken: boolean }) => {
    useTimedSession(true, () => 60, '');
    return broken ? <Fails error={gone} /> : null;
  };
  const paper = render(<RouteErrorBoundary><Paper broken={false} /></RouteErrorBoundary>);
  paper.rerender(<RouteErrorBoundary><Paper broken /></RouteErrorBoundary>);
  expect(auto).toHaveBeenCalledTimes(1);
});
