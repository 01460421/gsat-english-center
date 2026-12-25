/** 預覽時用過的舊網址都轉到新的（docs/design/one-study.md §1.3）：查詢字串、hash 與 location.state 留著。 */
import { act, configure, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FEATURES_ON, mockApi } from '../account/testing';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../../App';

configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 60_000 });
let at = { url: '', state: null as unknown };
function Spy() {
  const l = useLocation();
  at = { url: `${l.pathname}${l.search}${l.hash}`, state: l.state };
  return null;
}
beforeEach(() => {
  localStorage.clear();
  mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null }, 'GET /data/units/index.json': { version: 'x', count: {}, subjects: [] } });
});
afterEach(() => vi.unstubAllEnvs());
it.each([
  ['/tutor', '/review'],
  ['/tutor?s=so', '/review?s=so'],
  ['/tutor/start?s=ma#x', '/review/start?s=ma#x'],
  ['/tutor/plan', '/review/plan'],
  ['/tutor/mixed', '/review/mixed'],
  ['/tutor/review', '/review/today'],
  ['/tutor/ma/exp_log', '/review/ma/exp_log/lesson'],
  ['/tutor/ma/exp_log?view=notes', '/review/ma/exp_log'],
  ['/tutor/ma/exp_log?view=write', '/review/ma/exp_log/practice?write=1'],
  ['/foundation/today', '/review/today'],
])('%s → %s', async (from, to) => {
  const { pathname, search, hash } = new URL(from, 'http://x');
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[{ pathname, search, hash, state: { keep: 1 } }]}>
        <Spy />
        <App />
      </MemoryRouter>,
    );
  });
  await waitFor(() => expect(at).toEqual({ url: to, state: { keep: 1 } }));
});
it.each(['/foundation', '/foundation/check/math', '/foundation/math/fractions'])('%s：建置時沒有發布的短課，留在同一個網址，說明可以先做什麼', async (path) => {
  vi.stubEnv('VITE_FOUNDATION_READY', '0');
  render(
    <MemoryRouter initialEntries={[path]}>
      <Spy />
      <App />
    </MemoryRouter>,
  );
  expect(await screen.findByText(/^基礎短課還在準備。/)).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['基礎能力']);
  const main = screen.getByRole('main');
  expect([...main.querySelectorAll('section a')].map((a) => a.getAttribute('href'))).toEqual(['/review/today', '/review']);
  expect(at.url).toBe(path);
});
it('/foundation：開放後是基礎短課，不是還在準備的說明', async () => {
  render(
    <MemoryRouter initialEntries={['/foundation']}>
      <Spy />
      <App />
    </MemoryRouter>,
  );
  const main = await screen.findByRole('main');
  // 這裡沒有能力表的資料檔，所以看到的是那一頁自己的「讀不到」；說明頁不讀資料。
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/data/foundation/'))).toBe(true));
  expect(main).not.toHaveTextContent('還在準備');
  expect(at.url).toBe('/foundation');
});
