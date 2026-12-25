/**
 * 依主題挑歷屆題（/math/units）的整合測試（迷你卷子 testFixtures.ts）：清單、同一頁兩卷題號相同時互不影響、看答案只下載那一卷的詳解、
 * 篩選、自評、重做只清這個主題、整份卷子的作答不受影響、找不到主題。
 */
import type { MathUnitItem } from '@gsat/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import type { MathPaper } from '../../data/math';
import { UNIT_ATTEMPT_ID, loadMathAttempt, loadSelfScores, mathAttemptKey, startMathAttempt } from './attempt';
import MathUnitsPage from './MathUnitsPage';
import { MINI_AST, MINI_MATH, MINI_SOLUTIONS, jsonResponse } from './testFixtures';
import { prepareMathDom } from './testSetup';

const PAPER_105: MathPaper = { ...MINI_AST, id: 'ast-matha-105', era: '舊課綱', year: 105 };
const PAPER_B: MathPaper = { ...MINI_MATH, id: 'gsat-mathb-115', subject: 'math_b' };

const row = (paper: string, no: number, over: Partial<MathUnitItem>): MathUnitItem => ({ paper, no, label: String(no), type: 'single', units: ['real_numbers'], rate: null, level: null, scope: null, ...over });
const ITEMS: MathUnitItem[] = [
  row('gsat-matha-115', 1, { rate: 0.81, level: '穩定基礎' }),
  row('gsat-matha-115', 5, { type: 'constructed', level: '進階練習' }),
  row('gsat-mathb-115', 1, { rate: 0.25, level: '超越頂標', scope: 'partial' }),
  row('ast-matha-111', 13, { type: 'constructed', units: ['integrals'], level: '進階練習' }),
  row('ast-matha-105', 13, { type: 'constructed', units: ['derivative_apps'], scope: 'out' }),
  row('ast-matha-111', 13, { type: 'constructed', units: ['derivative_apps'] }),
];

const WAIT = { timeout: 5000 };
let requested: string[] = [];

/**
 * 按了會開始下載資料的按鈕：放在 await act 裡按，React 才會在資料到了之後重繪
 * （user.click 的 act 不等非同步工作，畫面會停在「載入中…」；瀏覽器裡沒有這個問題，e2e 有測）。
 */
const clickToLoad = (el: HTMLElement) =>
  act(async () => {
    el.click();
  });

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

async function renderAt(path: string) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/math/units" element={<MathUnitsPage />} />
          <Route path="*" element={null} />
        </Routes>
        <Where />
      </MemoryRouter>,
    );
  });
}

const card = (name: RegExp) => screen.findByRole('article', { name }, WAIT);

beforeAll(prepareMathDom);

beforeEach(() => {
  window.localStorage.clear();
  requested = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requested.push(url.replace(/^.*\/math\//, ''));
      if (url.endsWith('/math/units.json')) return jsonResponse({ version: 'test', count: ITEMS.length, items: ITEMS });
      if (url.endsWith('/math/gsat-matha-115.json')) return jsonResponse(MINI_MATH);
      if (url.endsWith('/math/gsat-mathb-115.json')) return jsonResponse(PAPER_B);
      if (url.endsWith('/math/ast-matha-111.json')) return jsonResponse(MINI_AST);
      if (url.endsWith('/math/ast-matha-105.json')) return jsonResponse(PAPER_105);
      if (url.endsWith('/math/solutions/gsat-matha-115.json')) return jsonResponse(MINI_SOLUTIONS);
      return new Response('not found', { status: 404 });
    }),
  );
});

afterEach(() => clearDataCache());

describe('主題清單', () => {
  it('列出題數與平均答對率；選考科寫進網址；只下載題目索引', async () => {
    const user = userEvent.setup();
    await renderAt('/math/units');
    expect(screen.getByRole('heading', { level: 1, name: '數學：依主題挑歷屆題' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /^實數與指數\s*平均全國答對率 53%\s*3 題$/ })).toHaveAttribute('href', '/math/units?unit=real_numbers');
    await user.click(screen.getByRole('radio', { name: '數學甲' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/math/units?subject=ast-a');
    expect(screen.getByRole('link', { name: /^積分/ })).toHaveAttribute('href', '/math/units?unit=integrals&subject=ast-a');
    expect(screen.queryByRole('link', { name: /^實數與指數/ })).toBeNull();
    expect(screen.getByRole('link', { name: '數學歷屆試題列表' })).toHaveAttribute('href', '/math?subject=ast-a');
    expect(requested).toEqual(['units.json']);
  });
});

describe('一個主題', () => {
  it('兩卷的第 1 題各自作答；看答案只下載那一卷的詳解；整份卷子的作答不變', async () => {
    const user = userEvent.setup();
    startMathAttempt('gsat-matha-115', 'practice', null).setAnswer('1', '5');
    const before = window.localStorage.getItem(mathAttemptKey('gsat-matha-115'));
    await renderAt('/math/units?unit=real_numbers');
    const a = await card(/^115 數A 第 1 題$/);
    const b = await card(/^115 數B 第 1 題$/);
    expect(a).toHaveTextContent('全國答對率 81%・穩定基礎');
    expect(b).toHaveTextContent('全國答對率 25%・超越頂標・部分超出現行學測範圍');
    expect(screen.queryByRole('article', { name: /第 2 題/ })).toBeNull();

    await user.click(within(a).getByRole('radio', { name: /^2/ }));
    expect(within(b).getByRole('radio', { name: /^2/ })).not.toBeChecked();
    await clickToLoad(within(a).getByRole('button', { name: '看答案與詳解' }));
    expect(within(a).getByText('答對', { exact: true })).toBeInTheDocument();
    expect(await within(a).findByText('AI 撰寫・已獨立驗算', {}, WAIT)).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: '看答案與詳解' })).toBeInTheDocument();
    expect(requested.filter((r) => r.startsWith('solutions/'))).toEqual(['solutions/gsat-matha-115.json']);
    expect(await screen.findByText(/這個主題的歷屆題看過 1／3 題；選擇（填）題 1 題中答對 1 題/)).toBeInTheDocument();

    expect(loadMathAttempt(UNIT_ATTEMPT_ID)).toMatchObject({ answers: { 'gsat-matha-115:1': '2' }, revealed: ['gsat-matha-115:1'] });
    expect(window.localStorage.getItem(mathAttemptKey('gsat-matha-115'))).toBe(before);
  });

  it('題組只列出一部分時說明清楚；非選擇題看完詳解後自評；重做只清這個主題', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(mathAttemptKey(UNIT_ATTEMPT_ID), JSON.stringify({ ...startMathAttempt(UNIT_ATTEMPT_ID, 'practice', null).getState(), revealed: ['ast-matha-111:13'] }));
    await renderAt('/math/units?unit=real_numbers&subject=a');
    const q5 = await card(/^115 數A 第 5 題$/);
    expect(screen.getByText(/這個題組有 2 題，這裡只列出標了「實數與指數」、符合篩選的 1 題/)).toBeInTheDocument();
    expect(q5).toHaveTextContent('進階練習（本站估計）');
    await clickToLoad(within(q5).getByRole('button', { name: '看答案與詳解' }));
    await user.selectOptions(within(q5).getByRole('combobox', { name: '自評分數' }), '6');
    expect(loadSelfScores(UNIT_ATTEMPT_ID)).toEqual({ 'gsat-matha-115:5': 6 });

    await user.click(screen.getByRole('button', { name: '重做這個主題' }));
    expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '確定清除' }));
    expect(loadMathAttempt(UNIT_ATTEMPT_ID)?.revealed).toEqual(['ast-matha-111:13']);
    expect(loadSelfScores(UNIT_ATTEMPT_ID)).toEqual({});
    expect(within(await card(/^115 數A 第 5 題$/)).getByRole('button', { name: '看答案與詳解' })).toBeInTheDocument();
  });

  it('舊課綱超出範圍的題目註明分科測驗；選「只列現行範圍」後不列，寫進網址', async () => {
    const user = userEvent.setup();
    await renderAt('/math/units?unit=derivative_apps');
    expect(await screen.findByText(/現行分科測驗不考/, {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /^只列現行範圍\s*1$/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/math/units?unit=derivative_apps&scope=in');
    expect(screen.queryByText(/現行分科測驗不考/)).toBeNull();
    expect(await card(/^111 數甲 第 13 題$/)).toBeInTheDocument();
  });

  it('依考科、難度篩選；沒有符合的題目可以一次清掉條件', async () => {
    const user = userEvent.setup();
    await renderAt('/math/units?unit=real_numbers');
    await card(/^115 數A 第 1 題$/);
    await user.click(screen.getByRole('radio', { name: /^超越頂標/ }));
    await waitFor(() => expect(screen.queryByRole('article', { name: /數A/ })).toBeNull());
    expect(await card(/^115 數B 第 1 題$/)).toBeInTheDocument();
    expect(screen.getByText('3 題中符合條件的 1 題')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('where')).toHaveTextContent('/math/units?unit=real_numbers&level=top');
    // 選項的題數跟著其他條件算：超越頂標只有數學B 有題目。
    expect(within(screen.getByRole('combobox', { name: '考科' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['全部考科', '數學B（1 題）']);

    await renderAt('/math/units?unit=integrals&subject=a');
    await clickToLoad(await screen.findByRole('button', { name: '列出這個主題的全部題目' }));
    expect(await card(/^111 數甲 第 13 題$/)).toBeInTheDocument();
  });

  it('找不到的主題代碼：說明並回到清單', async () => {
    await renderAt('/math/units?unit=nope');
    expect(screen.getByRole('heading', { level: 1, name: '找不到這個主題' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '看全部主題' })).toHaveAttribute('href', '/math/units');
  });
});
