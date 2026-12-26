/**
 * /mock 在桌機的列式卡片（docs/design/desktop-ui.md §5.8）：仍是 region「卷別」裡的 6 個 article；狀態欄多了最佳成績與最近一次、
 * ref-115 的沿用題標章（全文放 title）；考前節奏建議與配分在卷別下面並排，配分是清單。
 */
import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import MockExamPage from '../../pages/MockExamPage';
import { setDesktopViewport } from '../../test/viewport';
import { attemptStorageKey, createAttempt, type AttemptState } from '../exams/attempt';
import { bestEntry } from './MockPaperList';
import { MOCK_PAPERS, findMockPaper } from './papers';
import { upsertHistory, type MockHistoryEntry } from './storage';

const entry = (id: string, raw: number, level: number | null, submittedAt: string): MockHistoryEntry => ({
  id,
  paperId: 'gsat-115',
  submittedAt,
  raw,
  level,
  scaleYear: 115,
  predictedScore: null,
  pendingMax: 0,
});

describe('bestEntry', () => {
  it('歷次最高的原始總分；沒有紀錄是 undefined', () => {
    expect(bestEntry([])).toBeUndefined();
    const a = entry('a', 60, 10, '2026-10-17T02:00:00.000Z');
    const b = entry('b', 78, 12, '2026-10-16T02:00:00.000Z');
    expect(bestEntry([a, b])).toBe(b);
  });
});

describe('MockExamPage（桌機）', () => {
  it('6 個 article；做過的卷別寫最佳成績與最近一次；ref-115 的沿用題標章；說明在「考前準備」', () => {
    setDesktopViewport(1920, 960);
    upsertHistory(entry('a', 60, 10, '2026-10-17T02:00:00.000Z'));
    upsertHistory(entry('b', 78, 12, '2026-10-16T02:00:00.000Z'));
    render(
      <MemoryRouter>
        <MockExamPage />
      </MemoryRouter>,
    );
    const cards = within(screen.getByRole('region', { name: '卷別' })).getAllByRole('article');
    expect(cards).toHaveLength(6);
    expect(cards[0]).toHaveTextContent('已完成 2 次，最近一次 60 分、10 級分');
    expect(cards[0]).toHaveTextContent('最佳 78 分、12 級分・最近 10/17');
    const ref = findMockPaper('ref-115');
    const notice = (cards[4] as HTMLElement).querySelector('span[title]');
    expect(notice).toHaveTextContent(/^沿用題提醒/);
    expect(notice).toHaveAttribute('title', ref?.reuseNotice);
    const aside = screen.getByRole('complementary', { name: '考前準備' });
    expect(within(aside).getByRole('heading', { name: '考前節奏建議' })).toBeInTheDocument();
    // 說明區塊並排成兩欄：配分是一部分一段的清單（名稱＋配分一行、內容下一行），不是會擠斷的三欄表格。
    expect(within(aside).queryByRole('table')).not.toBeInTheDocument();
    const parts = within(aside).getAllByRole('term');
    expect(parts.map((dt) => dt.textContent)).toEqual(['第壹部分 選擇題', '第貳部分 混合題', '第參部分 非選擇題']);
    expect(within(aside).getAllByRole('definition').map((dd) => dd.textContent)).toContain('62 分');
  });
});

describe('在歷屆試題做過的卷子', () => {
  const attempt = (examId: string, over: Partial<AttemptState>) =>
    localStorage.setItem(attemptStorageKey(examId), JSON.stringify({ ...createAttempt(examId, 'exam', 6000), updatedAt: '2026-12-27T03:00:00.000Z', ...over }));
  const submitted = { answers: { '1': 'A' }, submittedAt: '2026-12-27T03:00:00.000Z', submitReason: 'manual', result: { earned: 8, autoMax: 66 } } as const;
  const cards = () => within(screen.getByRole('region', { name: '卷別' })).getAllByRole('article');
  const open = () =>
    render(
      <MemoryRouter>
        <MockExamPage />
      </MemoryRouter>,
    );

  it('交過卷的、開始寫的都照實寫出來；建議換成下一份沒看過的', () => {
    attempt('gsat-115', submitted);
    attempt('gsat-114', { answers: { '1': 'A', '2': 'B' } });
    open();
    expect(cards()[0]).toHaveTextContent('在歷屆試題做過（12/27，選擇題 8／66 分），題目看過了，分數可能偏高');
    expect(cards()[1]).toHaveTextContent('在歷屆試題打開過（12/27，已答 2 題），題目看過了，分數可能偏高');
    expect(cards().map((c) => c.textContent?.includes('建議先寫這份'))).toEqual([false, false, true, false, false, false]);
    expect(cards()[2]).toHaveTextContent('未作答・建議先寫這份');
  });

  it('當模擬考寫過之後照原本的寫成績；全部看過時建議第一份還沒當模擬考寫過的', () => {
    for (const { examId } of MOCK_PAPERS) attempt(examId, submitted);
    upsertHistory(entry('a', 60, 10, '2026-12-28T02:00:00.000Z'));
    open();
    expect(cards()[0]).toHaveTextContent('已完成 1 次，最近一次 60 分');
    expect(cards()[0]).not.toHaveTextContent('在歷屆試題做過');
    expect(cards()[1]).toHaveTextContent('在歷屆試題做過（12/27，選擇題 8／66 分），題目看過了，分數可能偏高・建議先寫這份');
  });

  it('別的分頁在歷屆試題交卷：列表跟著更新', () => {
    open();
    expect(cards()[0]).toHaveTextContent('未作答・建議先寫這份');
    attempt('gsat-115', submitted);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: attemptStorageKey('gsat-115') })));
    expect(cards()[0]).toHaveTextContent('在歷屆試題做過');
    expect(cards()[1]).toHaveTextContent('建議先寫這份');
  });
});
