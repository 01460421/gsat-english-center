/** 學習進度的累計數字：從這台裝置的瀏覽器紀錄算（沒有紀錄、有紀錄、localStorage 不能用、存檔壞掉）。 */
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRACTICE_HISTORY_KEY, resetPracticeHistoryForTests } from '../practice/history';
import { MISTAKES_SCHEMA, MISTAKES_STORAGE_KEY, MISTAKES_VERSION } from '../vocab/lib/mistakes';
import { SRS_SCHEMA, SRS_STORAGE_KEY, SRS_VERSION, dayKey } from '../vocab/lib/srs';
import { resetVocabStoresForTests } from '../vocab/state';
import { ProgressSummary } from './ProgressSummary';

const DAY = 86_400_000;

function reviewCard(due: number) {
  return {
    due,
    stability: 3,
    difficulty: 5,
    elapsed_days: 3,
    scheduled_days: 3,
    learning_steps: 0,
    reps: 2,
    lapses: 0,
    state: 2,
    last_review: due - 3 * DAY,
    added_at: due - 10 * DAY,
    updated_at: due - 3 * DAY,
  };
}

function storeRecords() {
  const now = Date.now();
  localStorage.setItem(
    SRS_STORAGE_KEY,
    JSON.stringify({
      schema: SRS_SCHEMA,
      version: SRS_VERSION,
      settings: { daily_new: 10, levels: [3, 4, 5] },
      cards: {
        'apple|n.|3': reviewCard(now - 2 * DAY),
        'bridge|n.|3': reviewCard(now - DAY),
        'candle|n.|4': reviewCard(now + 5 * DAY),
      },
      today: { day: dayKey(now), new_count: 0, review_count: 0 },
      streak: { current: 2, longest: 2, last_day: dayKey(now - DAY) },
      updated_at: now,
    }),
  );
  localStorage.setItem(
    PRACTICE_HISTORY_KEY,
    JSON.stringify({
      v: 1,
      done: {
        'ai.vo.aaa': { version: 1, section: 'vocabulary', tier: 'basic', at: '2026-10-08T02:00:00.000Z', correct: 8, total: 10, hinted: 0 },
        'ai.wb.bbb': { version: 1, section: 'word_bank', tier: 'advanced', at: '2026-10-09T02:00:00.000Z', correct: 4, total: 10, hinted: 2 },
      },
      current: {},
      hints: {},
    }),
  );
  localStorage.setItem(
    MISTAKES_STORAGE_KEY,
    JSON.stringify({
      schema: MISTAKES_SCHEMA,
      version: MISTAKES_VERSION,
      items: { 'desert|n.|5': { entry_id: 'desert|n.|5', word: 'desert', wrong_count: 1, last_wrong_at: now, last_mode: 'cloze', last_source: 'bank_practice' } },
      updated_at: now,
    }),
  );
}

const renderBoth = () =>
  render(
    <MemoryRouter>
      <ProgressSummary area="practice" />
      <ProgressSummary area="vocab" />
    </MemoryRouter>,
  );
const area = (name: 'practice' | 'vocab') => within(screen.getByTestId(`progress-${name}`));
const figures = (name: 'practice' | 'vocab') => area(name).queryAllByTestId('progress-stat').map((el) => el.textContent);

beforeEach(() => {
  resetVocabStoresForTests();
  resetPracticeHistoryForTests();
});

describe('ProgressSummary', () => {
  it('沒有任何紀錄：一句提示與開始的連結，不是一排 0', () => {
    renderBoth();
    expect(area('practice').getByText(/還沒有完成的題組/)).toBeInTheDocument();
    expect(area('vocab').getByRole('link', { name: '開始每日學習' })).toHaveAttribute('href', '/words?tab=study');
    expect(screen.queryByTestId('progress-stat')).not.toBeInTheDocument();
  });

  it('有紀錄：題組與答對率、待複習單字、連續天數、錯題本，能點的連到對應的頁面', () => {
    storeRecords();
    renderBoth();
    expect(figures('practice')).toEqual(['已完成的題組2組', '答對率60%', '答對12／20 題']);
    expect(figures('vocab')).toEqual(['今日待複習2個', '已學過3個字', '連續學習2天', '單字錯題本1個字']);
    expect(area('vocab').getByRole('link', { name: '今日待複習 2 個' })).toHaveAttribute('href', '/words?tab=study');
    expect(area('vocab').getByRole('link', { name: '單字錯題本 1 個字' })).toHaveAttribute('href', '/words?tab=mistakes');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('localStorage 不能用（無痕模式、封鎖網站資料）：不會壞掉，說明紀錄存不了', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    renderBoth();
    expect(area('vocab').getByRole('status')).toHaveTextContent('這個瀏覽器無法儲存學習紀錄');
    expect(area('practice').getByText(/還沒有完成的題組/)).toBeInTheDocument();
  });

  it('存檔壞掉（不是 JSON、格式不對）：當成沒有紀錄', () => {
    localStorage.setItem(SRS_STORAGE_KEY, '{oops');
    localStorage.setItem(PRACTICE_HISTORY_KEY, '"nope"');
    localStorage.setItem(MISTAKES_STORAGE_KEY, JSON.stringify({ schema: 'other' }));
    renderBoth();
    expect(screen.queryByTestId('progress-stat')).not.toBeInTheDocument();
  });
});
