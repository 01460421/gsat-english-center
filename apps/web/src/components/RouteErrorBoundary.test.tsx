/** 頁面載入失敗：沒有網路時不叫學生重新整理（離線重新整理會變成瀏覽器的錯誤頁）。 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RouteErrorBoundary } from './RouteErrorBoundary';

const Broken = (): never => {
  throw new TypeError('Failed to fetch dynamically imported module');
};
const online = (v: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(v);
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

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
