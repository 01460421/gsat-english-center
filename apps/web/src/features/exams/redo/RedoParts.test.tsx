import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pastAttempts, recordAttempt } from './history';
import { EarlierAttempts, LastScore, ResultHeading, RowStatus, changeText, shortDate } from './RedoParts';

const put = (n: number, earned: number) =>
  recordAttempt('p', { start: `2026-12-0${n}T01:00:00.000Z`, at: `2026-12-0${n}T02:00:00.000Z`, earned, max: 78, sec: 600, mode: 'exam', wrong: ['3'] });
const shown = { paper: 'p', start: '2026-12-09T01:00:00.000Z', finished: { earned: 70, max: 78, wrong: [] } };
beforeEach(() => localStorage.clear());

it('日期用台灣時間，不是今年的加年份；分數的差', () => {
  expect(shortDate('2026-12-24T17:00:00Z', new Date('2026-12-26T00:00:00Z'))).toBe('12/25');
  expect(shortDate('2025-12-24T01:00:00Z', new Date('2026-12-26T00:00:00Z'))).toBe('2025/12/24');
  expect(changeText({ earned: 62.4, max: 78 }, { earned: 60, max: 78 }, '上次')).toBe('比上次多 2.4 分');
  expect(changeText({ earned: 50, max: 78 }, { earned: 60, max: 78 }, '上次')).toBe('比上次少 10 分');
  expect(changeText({ earned: 60, max: 78 }, { earned: 60, max: 78 }, '上次')).toBe('和上次同分');
  expect(changeText({ earned: 60, max: 78 }, { earned: 60, max: 80 }, '上次')).toBeNull();
});

describe('較早的成績', () => {
  it('列日期、分數與變化，可以刪除', async () => {
    put(1, 50);
    put(2, 60);
    render(<EarlierAttempts redo={shown} />);
    expect(screen.getByText('這次比上次多 10 分。')).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('60／78');
    expect(rows[0]).toHaveTextContent('比前一次多 10 分');
    expect(rows[1]).not.toHaveTextContent('前一次');
    await userEvent.click(screen.getByRole('button', { name: '刪除較早的成績' }));
    await userEvent.click(screen.getByRole('button', { name: '確定刪除' }));
    expect(pastAttempts('p')).toEqual([]);
    expect(screen.queryByRole('heading', { name: '較早的成績' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('已刪除較早的成績。');
    expect(screen.getByRole('status')).toHaveFocus();
  });
  it('別的分頁把畫面上這一次搬進來：不當成較早的，刪除較早的也不刪它', async () => {
    put(1, 50);
    put(2, 70);
    const self = { ...shown, start: '2026-12-02T01:00:00.000Z' };
    render(<EarlierAttempts redo={self} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('這次比上次多 20 分。')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '刪除較早的成績' }));
    await userEvent.click(screen.getByRole('button', { name: '確定刪除' }));
    expect(pastAttempts('p').map((e) => e.earned)).toEqual([70]);
  });
  it('沒有就不顯示', () => {
    const { container } = render(<><EarlierAttempts redo={shown} /><LastScore paper="p" /></>);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('列表那一列', () => {
  it('交過卷：最近的成績、次數、可以做什麼', () => {
    put(1, 50);
    const { container } = render(<RowStatus paper="p" submitted><span>已交卷・60／78</span></RowStatus>);
    expect(container).toHaveTextContent('已交卷・60／78寫過 2 次・看檢討或再寫');
  });
  it('滿 10 次就不寫確切的次數', () => {
    for (let i = 0; i < 14; i += 1) recordAttempt('p', { start: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), at: new Date(Date.UTC(2026, 0, 1 + i, 1)).toISOString(), earned: 1, max: 78, sec: 1, mode: 'exam', wrong: [] });
    const { container } = render(<RowStatus paper="p" submitted><span>已交卷</span></RowStatus>);
    expect(container).toHaveTextContent('寫過 10 次以上・');
  });
  it('只寫過一次不寫次數', () => {
    const { container } = render(<RowStatus paper="p" submitted><span>已交卷・60／78</span></RowStatus>);
    expect(container).toHaveTextContent('已交卷・60／78看檢討或再寫');
  });
  it('按了再寫一次、還沒交卷：上次的成績還在', () => {
    put(1, 50);
    const { container } = render(<RowStatus paper="p" submitted={false}>{null}</RowStatus>);
    expect(container).toHaveTextContent('上次 50／78・寫過 1 次');
  });
});

describe('交卷結果標題列', () => {
  const heading = (over = {}) => <ResultHeading id="t" headingRef={createRef()} redo={{ ...shown, finished: { earned: 1, max: 2, wrong: ['3'] }, hasOwnWork: () => false, onRedo: () => true, onRetry: () => undefined, ...over }} />;
  it('有錯才有「只重寫錯的題」；寫明成績會留著', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(heading({ onRetry }));
    expect(screen.getByText('再寫一次時，成績會留著，作答會清空。')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '只重寫錯的題（1 題）' }));
    expect(onRetry).toHaveBeenCalledOnce();
    rerender(heading({ finished: { earned: 2, max: 2, wrong: [] } }));
    expect(screen.queryByRole('button', { name: /只重寫錯的題/ })).not.toBeInTheDocument();
  });
  it('有打的字或自評：先問一次，取消回到按鈕', async () => {
    const onRedo = vi.fn(() => true);
    render(heading({ onRedo, hasOwnWork: () => true }));
    const button = screen.getByRole('button', { name: '再寫一次' });
    await userEvent.click(button);
    expect(onRedo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: '清掉並再寫一次' }));
    expect(onRedo).toHaveBeenCalledOnce();
  });
  it('成績存不下：寫明還沒重新開始', async () => {
    render(heading({ onRedo: () => false }));
    await userEvent.click(screen.getByRole('button', { name: '再寫一次' }));
    expect(screen.getByRole('alert')).toHaveTextContent('作答與成績都在');
  });
});
