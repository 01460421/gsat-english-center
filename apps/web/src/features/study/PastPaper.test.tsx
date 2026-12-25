/** 成績頁「可以加強的單元」與主題頁首的單元連結：單元名稱、兩個連結的網址、沒有記錄時從這次的作答算。 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { recordsNow, reloadTutorStore } from '../tutor/store';
import { PastPaperNote } from './PastPaper';
import { autoWrong, notePastPaper, reloadPastState } from './pastPaper';
import { OWNER_KEY, resetOwnerForTests } from './owner';
import { TopicUnits } from './TopicUnits';

const who = vi.hoisted(() => ({ session: 'out', user: null as string | null }));
vi.mock('../../lib/api', async (load) => ({ ...(await load<object>()), getSessionNow: () => who }));

const unit = (code: string, name: string, home?: string) => ({ code, name, field: null, state: 'full', items: 8, bank: [4, 4, 0], figures: 0, exams: 3, exam_count: 1, before: [], ...(home ? { home } : {}) });
const FILES: Record<string, unknown> = {
  'by-paper/gsat-mathb-115.json': { paper: 'gsat-mathb-115', units: { 1: ['ma/numbers'], 2: ['ma/numbers', 'mb/ratio'], 3: ['ma/numbers'] }, topics: { 1: ['number_line'], 2: ['exp_log', 'ratio'], 3: ['exp_log'] } },
  'by-paper/gsat-115.json': { paper: 'gsat-115', units: { 1: ['en/cloze'] } },
  'by-topic.json': { topics: { ma: { exp_log: ['ma/numbers', 'ma/space'] }, mb: { exp_log: ['ma/numbers'], ratio: ['mb/ratio'] }, mj: { exp_log: ['mj/limit'] } } },
  'index.json': {
    version: 'x', count: {},
    subjects: [
      { code: 'ma', name: '數學A', exam: 'gsat', units: [unit('numbers', '數與式'), unit('space', '空間')] },
      { code: 'mb', name: '數學B', exam: 'gsat', units: [unit('numbers', '數與式', 'ma'), unit('ratio', '比例')] },
      { code: 'mj', name: '數學甲', exam: 'ast', units: [unit('limit', '極限')] },
      { code: 'en', name: '英文', exam: 'gsat', units: [unit('cloze', '綜合測驗')] },
    ],
  },
};
let down = false;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearDataCache();
  resetOwnerForTests();
  reloadTutorStore();
  reloadPastState();
  down = false;
  vi.stubGlobal('fetch', async (url: string) => {
    if (down) throw new TypeError('offline');
    const name = String(url).split('/data/units/')[1] ?? '';
    return name in FILES ? new Response(JSON.stringify(FILES[name]), { headers: { 'content-type': 'application/json' } }) : new Response('', { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (el: React.ReactNode) => act(async () => void render(<MemoryRouter>{el}</MemoryRouter>));
const block = () => screen.queryByRole('region', { name: '可以加強的單元' });

describe('可以加強的單元', () => {
  it('從記錄列：單元複習的名稱與網址，後面是寫錯最多的那個主題的歷屆題', async () => {
    await notePastPaper('gsat-mathb-115', [{ label: '1', ok: true }, { label: '2', ok: false }, { label: '3', ok: false }]);
    await show(<PastPaperNote paper="gsat-mathb-115" wrong={() => ['1', '2', '3']} />);
    expect(block()).toHaveTextContent('沒做對的 2 題記到這些單元，在單元頁看得到；寫了日期的，那天會排進今天的複習：');
    // 只有排了日期的單元才寫哪一天。
    expect(within(block()!).getAllByText(/月 .* 日.*複習$/)).toHaveLength([...recordsNow().values()].filter((r) => r.kind === 'unit').length);
    const links = within(block()!).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['數與式（2 題）', '/review/ma/numbers'],
      ['這個主題的歷屆題', '/math/units?unit=exp_log&subject=b'],
      ['比例（1 題）', '/review/mb/ratio'],
      ['這個主題的歷屆題', '/math/units?unit=ratio&subject=b'],
    ]);
  });

  it('沒有記過的舊成績、學習紀錄是別人的：從寫錯的題號算，不說「記到」', async () => {
    await show(<PastPaperNote paper="gsat-mathb-115" wrong={() => ['1']} />);
    expect(block()).toHaveTextContent('沒做對的 1 題屬於這些單元：');
    expect(within(block()!).getByRole('link', { name: '數與式：這個主題的歷屆題' })).toHaveAttribute('href', '/math/units?unit=number_line&subject=b');
    cleanup();
    await notePastPaper('gsat-mathb-115', [{ label: '1', ok: false }]);
    localStorage.setItem(OWNER_KEY, 'someone');
    await show(<PastPaperNote paper="gsat-mathb-115" wrong={() => ['2']} />);
    expect(block()).toHaveTextContent('沒做對的 1 題屬於這些單元：');
    expect(block()).toHaveTextContent('比例（1 題）');
  });

  it('全部寫對、還沒交卷、對照載不到：沒有這一段；英文沒有主題頁', async () => {
    await notePastPaper('gsat-mathb-115', [{ label: '1', ok: true }]);
    await show(<PastPaperNote paper="gsat-mathb-115" wrong={() => ['1']} />);
    expect(block()).toBeNull();
    cleanup();
    await show(<PastPaperNote paper="gsat-115" done={false} wrong={() => ['1']} />);
    expect(block()).toBeNull();
    cleanup();
    await show(<PastPaperNote paper="gsat-115" wrong={() => ['1']} />);
    expect(within(block()!).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/review/en/cloze']);
    cleanup();
    clearDataCache();
    down = true;
    await show(<PastPaperNote paper="gsat-115" wrong={() => ['1']} />);
    expect(block()).toBeNull();
  });

  it('練習模式沒寫也沒看答案的不算錯', () => {
    const out = { 1: { kind: 'auto', status: 'wrong' }, 2: { kind: 'auto', status: 'unanswered' }, 3: { kind: 'auto', status: 'unanswered' }, 4: { kind: 'auto', status: 'correct' } };
    const s = { answers: { 1: 'A', 4: 'B' }, revealed: ['3'] };
    expect(autoWrong(out, { ...s, mode: 'practice' })).toEqual(['1', '3']);
    expect(autoWrong(out, { ...s, mode: 'exam' })).toEqual(['1', '2', '3']);
  });
});

describe('主題頁首的單元連結', () => {
  it('列出全部單元；好幾科時寫科目；對不到就不顯示', async () => {
    await show(<TopicUnits subjects={['ma']} topic="exp_log" />);
    expect(screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['數與式', '/review/ma/numbers'], ['空間', '/review/ma/space']]);
    cleanup();
    await show(<TopicUnits subjects={['mb']} topic="exp_log" />);
    expect(screen.getByRole('link', { name: '數與式' })).toHaveAttribute('href', '/review/mb/numbers');
    cleanup();
    await show(<TopicUnits subjects={['ma', 'mb', 'mj', 'my']} topic="exp_log" />);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['數與式（數學A）', '空間（數學A）', '極限（數學甲）']);
    cleanup();
    await show(<TopicUnits subjects={['ma']} topic="ratio" />);
    expect(document.body).toHaveTextContent(/^$/);
  });
});
