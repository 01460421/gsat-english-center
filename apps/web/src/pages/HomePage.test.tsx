/**
 * 首頁（docs/design/highlighter-redesign.md §4）：一個主要的下一步、接著做、寫作批改；沒登入、第一次來、讀不到紀錄。
 * 累計數字與「全部功能」不在首頁（ProgressSummary.test.tsx、modules.test.ts）。
 */
import type { SubmissionSummary } from '@gsat/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptStorageKey, createAttempt } from '../features/exams/attempt';
import { resetPracticeHistoryForTests } from '../features/practice/history';
import { resetVocabStoresForTests } from '../features/vocab/state';
import { FEATURES_OFF, FEATURES_ON, baseRoutes, essaySubmission, jsonResponse, meWith, translationSubmission } from '../features/writing/testing/fixtures';
import { renderPage } from '../features/writing/testing/render';
import { setDesktopViewport } from '../test/viewport';
import HomePage from './HomePage';

beforeEach(() => {
  resetVocabStoresForTests();
  resetPracticeHistoryForTests();
});

function summary(detail: ReturnType<typeof translationSubmission>, updated_at: number): SubmissionSummary {
  const { id, kind, group_id, input_mode, status, final_score, final_band, created_at, graded_at } = detail;
  return { id, kind, group_id, input_mode, status, final_score, final_band, created_at, updated_at, graded_at, custom_title: null };
}

const renderHome = (routes = baseRoutes(FEATURES_OFF)) => renderPage('/', routes, { '/': <HomePage /> });
const LATER = { timeout: 5000 };
const review = () => screen.getByRole('region', { name: /^寫作批改/ });

describe('首頁', () => {
  it('第一次來：標題就是下一步（學單字），另外三個選擇；沒有累計數字與全部功能的清單', async () => {
    renderHome();
    const primary = await screen.findByTestId('primary-step', {}, LATER);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(primary).getByRole('heading', { level: 1, name: '先學 幾個新單字' })).toBeInTheDocument();
    expect(within(primary).getByRole('link', { name: '開始學單字' })).toHaveAttribute('href', '/words?tab=study');
    expect((await screen.findAllByTestId('secondary-step')).map((a) => a.getAttribute('href'))).toEqual(['/vocabulary', '/exams', '/mock']);
    expect(screen.queryByRole('region', { name: '學習進度' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '全部功能' })).not.toBeInTheDocument();
    expect(screen.queryByText('開發中')).not.toBeInTheDocument();
  });

  it('做到一半的考卷是下一步：寫出已答幾題與進度；一個畫面只有一處螢光筆', async () => {
    const attempt = { ...createAttempt('gsat-115', 'practice', null), answers: { '1': 'B' } };
    localStorage.setItem(attemptStorageKey('gsat-115'), JSON.stringify(attempt));
    const { container } = renderHome();
    const primary = await screen.findByTestId('primary-step', {}, LATER);
    expect(primary).toHaveTextContent('繼續寫 115 學測');
    expect(primary).toHaveTextContent('已答 1／53 題');
    expect(within(primary).getByRole('link', { name: '繼續寫' })).toHaveAttribute('href', '/exams/gsat-115');
    expect(container.querySelectorAll('mark')).toHaveLength(1);
  });

  it('沒登入：眉標沒有名字，寫作批改說明怎麼開始；連不上後端才有提示', async () => {
    setDesktopViewport();
    renderHome();
    expect(screen.getByText('今天先做這件事')).toBeInTheDocument();
    expect(await within(review()).findByRole('link', { name: '選一題來寫' }, LATER)).toHaveAttribute('href', '/writing');
    expect(await screen.findByText('後端未連線')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新檢查' })).toBeInTheDocument();
  });

  it('已登入且 AI 已核准：眉標換字、最近 3 筆寫作紀錄（中譯英與作文合併，新到舊）', async () => {
    setDesktopViewport();
    renderHome({
      ...baseRoutes(FEATURES_ON, meWith()),
      'GET /api/submissions?kind=translation': () =>
        jsonResponse({ submissions: [summary(translationSubmission({ id: 't-1' }), 100), summary(translationSubmission({ id: 't-2' }), 400)], next_cursor: null }),
      'GET /api/submissions?kind=essay': () =>
        jsonResponse({ submissions: [summary(essaySubmission({ id: 'e-1' }), 300), summary(essaySubmission({ id: 'e-2' }), 200)], next_cursor: null }),
    });
    // /api/me 回來之後同一行換字，不是多插一行把下面往下推。
    const line = screen.getByText('今天先做這件事');
    expect(await screen.findByText('小明')).toBeInTheDocument();
    expect(line).toHaveTextContent('，今天先做這件事');
    await waitFor(() => expect(within(review()).getAllByRole('link')).toHaveLength(4), LATER);
    expect(within(review()).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/writing/submissions/t-2',
      '/writing/submissions/e-1',
      '/writing/submissions/e-2',
      '/writing',
    ]);
    expect(review()).toHaveTextContent('AI 批改，僅供參考');
  });

  it('讀不到批改紀錄：說一句，還是能到全部寫作紀錄', async () => {
    const down = () => jsonResponse({ error: { code: 'internal', message: 'x' } }, 500);
    renderHome({ ...baseRoutes(FEATURES_ON, meWith()), 'GET /api/submissions?kind=translation': down, 'GET /api/submissions?kind=essay': down });
    expect(await within(review()).findByText('暫時讀不到批改紀錄，請稍後再試。', {}, LATER)).toBeInTheDocument();
    expect(within(review()).getByRole('link', { name: '全部寫作紀錄' })).toHaveAttribute('href', '/writing');
  });

  it('localStorage 不能用：仍然有下一步', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    renderHome();
    expect(await screen.findByTestId('primary-step', {}, LATER)).toHaveTextContent('先學 幾個新單字');
  });
});
