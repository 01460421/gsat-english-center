/** 單元內容還沒併進來時（目錄是空的）：每一頁都說清楚，不會壞掉。 */
import { configure, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { FEATURES_ON, mockApi, renderApp } from '../account/testing';
import { STUDY_PREVIEW_KEY } from '../study/open';
import { reloadTutorStore } from './store';

configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
  reloadTutorStore();
  mockApi({
    'GET /api/features': FEATURES_ON,
    'GET /api/me': { user: null },
    'GET /data/units/index.json': { version: 'x', count: {}, subjects: [] },
    'GET /data/units/terms.json': { version: 'x', units: {} },
  });
});
afterEach(() => clearDataCache());

it.each([
  ['/review', '單元複習'],
  ['/review/start', '幫我挑一個單元'],
  ['/review/plan', '讀書計畫'],
  ['/review/today', '今天的複習'],
  ['/review/mixed', '混合練習'],
  ['/review/ma/exp_log/lesson', '找不到這個頁面'],
])('%s', async (path, name) => {
  renderApp(path);
  expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
  await new Promise((r) => setTimeout(r, 100));
  expect(screen.queryByText(/現在讀不到|畫面出了問題/)).not.toBeInTheDocument();
  expect(document.querySelector('main')?.textContent).not.toMatch(/undefined|NaN/);
});
