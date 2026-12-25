/**
 * 數學頁面的整合測試（迷你卷子 testFixtures.ts）：入口的數A／數B 分頁、練習模式看答案與詳解、選填作答、
 * 交卷後到成績頁（分數、逐題結果、答對率、詳解準備中、非選擇題自評）、續作與找不到卷子。
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { loadMathAttempt, mathAttemptPersistence } from './attempt';
import { AttemptStore, createAttempt } from '../exams/attempt';
import MathLandingPage from './MathLandingPage';
import MathPaperPage from './MathPaperPage';
import MathResultsPage from './MathResultsPage';
import { MINI_AST, MINI_INDEX_WITH_AST, MINI_MATH, MINI_MATH_INDEX, MINI_SOLUTIONS, jsonResponse } from './testFixtures';
import { prepareMathDom } from './testSetup';

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

async function renderAt(path: string) {
  await act(async () => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/math" element={<MathLandingPage />} />
          <Route path="/math/:paperId" element={<MathPaperPage />} />
          <Route path="/math/:paperId/results" element={<MathResultsPage />} />
        </Routes>
        <Where />
      </MemoryRouter>,
    );
  });
}

function card(label: string): HTMLElement {
  const el = document.getElementById(`mq-${label}`);
  if (!el) throw new Error(`找不到第 ${label} 題`);
  return el;
}

let solutionsRequested = 0;
let index = MINI_MATH_INDEX;

/**
 * 等詳解出現的逾時：詳解區用 Suspense，資料到了之後 React 至少隔 300ms（FALLBACK_THROTTLE_MS）才換掉「詳解載入中…」，
 * happy-dom 在 CI 或整套測試一起跑時常拖到 1 秒以上，超過 findBy 預設的 1 秒（建置後的 Chromium 實測：請求 +80ms 完成、+400ms 顯示）。
 */
const SOLUTION_WAIT = { timeout: 5000 };

beforeAll(prepareMathDom);

beforeEach(() => {
  solutionsRequested = 0;
  index = MINI_MATH_INDEX;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/math/index.json')) return jsonResponse(index);
      if (url.endsWith('/math/ast-matha-111.json')) return jsonResponse(MINI_AST);
      if (url.endsWith('/math/gsat-matha-115.json')) return jsonResponse(MINI_MATH);
      if (url.endsWith('/math/solutions/gsat-matha-115.json')) {
        solutionsRequested += 1;
        return jsonResponse(MINI_SOLUTIONS);
      }
      return new Response('not found', { status: 404 });
    }),
  );
});

afterEach(() => clearDataCache());

describe('/math 入口', () => {
  it('預設數學A；切到數學B 寫進網址；沒有舊課綱卷子時不出現「舊課綱」分頁', async () => {
    const user = userEvent.setup();
    await renderAt('/math');
    expect(await screen.findByRole('heading', { level: 1, name: /^歷屆試題\s*：學測數學$/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /數學A/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /舊課綱/ })).toBeNull();
    const link = screen.getByRole('link', { name: /^115 數A/ });
    expect(link).toHaveAttribute('href', '/math/gsat-matha-115');
    // 課綱寫在清單上面那一條，每一列不重複。
    expect(screen.getByText(/^108課綱・共 1 份卷子/)).toBeInTheDocument();
    expect(within(link).getByText('本站詳解 1／5 題')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /數學B/ }));
    expect(screen.getByRole('link', { name: /^115 數B/ })).toHaveAttribute('href', '/math/gsat-mathb-115');
    expect(screen.getByText('詳解準備中')).toBeInTheDocument();
  });
});

describe('作答頁', () => {
  async function startPractice() {
    const user = userEvent.setup();
    await renderAt('/math/gsat-matha-115');
    expect(await screen.findByRole('heading', { level: 1, name: MINI_MATH.title })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '開始作答' }));
    return user;
  }

  it('練習模式：作答後看答案與詳解（看了才下載詳解），顯示得分、答對率與本站詳解', async () => {
    const user = await startPractice();
    expect(solutionsRequested).toBe(0);
    const q1 = card('1');
    await user.click(within(q1).getByRole('radio', { name: /^1/ }));
    await user.click(within(q1).getByRole('button', { name: '看答案與詳解' }));
    expect(within(q1).getByText('答錯')).toBeInTheDocument();
    expect(within(q1).getByText('全國答對率 81%（官方統計）')).toBeInTheDocument();
    expect(await within(q1).findByText('關鍵', {}, SOLUTION_WAIT)).toBeInTheDocument();
    expect(within(q1).getByText('AI 撰寫・已獨立驗算')).toBeInTheDocument();
    expect(solutionsRequested).toBe(1);
    for (const r of within(q1).getAllByRole('radio')) expect(r).toBeDisabled();
  });

  it('多選部分得分、選填逐格作答；非選擇題有紙上作答說明與拍照批改預告（不是可按的按鈕）', async () => {
    const user = await startPractice();
    const q2 = card('2');
    await user.click(within(q2).getByRole('checkbox', { name: /^2/ }));
    await user.click(within(q2).getByRole('checkbox', { name: /^3/ }));
    await user.click(within(q2).getByRole('button', { name: '看答案與詳解' }));
    expect(within(q2).getByText('部分得分')).toBeInTheDocument();
    expect(within(q2).getByText('得分 3／5')).toBeInTheDocument();
    expect(await within(q2).findByText('詳解準備中', {}, SOLUTION_WAIT)).toBeInTheDocument();

    const q3 = card('3');
    expect(within(q3).getByRole('table')).toBeInTheDocument();
    await user.click(within(within(q3).getByRole('group', { name: /3-1 格/ })).getByRole('radio', { name: '1' }));
    await user.click(within(within(q3).getByRole('group', { name: /3-2 格/ })).getByRole('radio', { name: '2' }));
    expect(loadMathAttempt('gsat-matha-115')?.answers['3']).toEqual(['1', '2']);

    const q5 = card('5');
    expect(within(q5).getByText(/請在紙上作答/)).toBeInTheDocument();
    expect(within(q5).getByText('拍照 AI 批改即將推出')).toBeInTheDocument();
    expect(within(q5).queryByRole('button', { name: /拍照/ })).toBeNull();
  });

  it('交卷後到成績頁：自動批改分數、逐題結果、詳解、非選擇題自評', async () => {
    const user = await startPractice();
    await user.click(within(card('1')).getByRole('radio', { name: /^2/ }));
    await user.click(within(card('4')).getByRole('radio', { name: /^2/ }));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    const confirm = screen.getByRole('group', { name: '確認交卷' });
    expect(within(confirm).getByText(/還有 2 題選擇（填）題沒有作答/)).toBeInTheDocument();
    await act(async () => {
      await user.click(within(confirm).getByRole('button', { name: '確定交卷' }));
    });
    expect(await screen.findByRole('heading', { name: '交卷結果' })).toBeInTheDocument();
    const summary = screen.getByRole('heading', { name: '交卷結果' }).closest('section')!;
    expect(within(summary).getByText('8')).toBeInTheDocument();
    expect(within(summary).getByText('／18')).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: '逐題結果' })).getAllByRole('row');
    expect(rows).toHaveLength(6);
    expect(within(rows[1]!).getByText('答對')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('81%')).toBeInTheDocument();
    expect(within(rows[3]!).getByText('未答')).toBeInTheDocument();
    expect(await within(card('1')).findByText('關鍵', {}, SOLUTION_WAIT)).toBeInTheDocument();
    await user.selectOptions(within(card('5')).getByRole('combobox', { name: '自評分數' }), '6');
    expect(within(summary).getByText(/合計（含自評）/)).toHaveTextContent('合計（含自評）：14／26 分');
    expect(JSON.parse(window.localStorage.getItem('gsat-math-self:v1:gsat-matha-115') ?? '{}')).toEqual({ '5': 6 });
  });

  it('有作答紀錄時直接續作；考試模式不顯示看答案', async () => {
    const store = new AttemptStore(createAttempt('gsat-matha-115', 'exam', 6000), true, mathAttemptPersistence);
    mathAttemptPersistence.save(store.getState());
    store.setAnswer('2', ['1']);
    await renderAt('/math/gsat-matha-115');
    expect(await screen.findByText(/已接續上次的作答進度（考試模式，已答 1 題）/)).toBeInTheDocument();
    expect(within(card('2')).getByRole('checkbox', { name: /^1/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: '看答案與詳解' })).toBeNull();
    expect(screen.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
  });

  it('沒交卷就打開成績頁：提示還沒有交卷', async () => {
    await renderAt('/math/gsat-matha-115/results');
    expect(await screen.findByRole('heading', { name: '還沒有交卷' })).toBeInTheDocument();
  });

  it('卷子代號不對：找不到這份卷子（不發請求）', async () => {
    await renderAt('/math/gsat-matha-1x5');
    expect(await screen.findByRole('heading', { name: '找不到這份卷子' })).toBeInTheDocument();
  });
});

describe('分科測驗（數學甲、數學乙）', () => {
  it('沒有分科測驗卷子時，入口不出現「分科測驗」', async () => {
    await renderAt('/math');
    await screen.findByRole('link', { name: /^115 數A/ });
    expect(screen.queryByRole('radio', { name: '分科測驗' })).toBeNull();
  });

  it('有卷子時可切到分科測驗：分頁換成數學甲／數學乙，寫進網址，切回學測恢復原樣', async () => {
    index = MINI_INDEX_WITH_AST;
    const user = userEvent.setup();
    await renderAt('/math');
    await user.click(await screen.findByRole('radio', { name: '分科測驗' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/math?subject=ast-a');
    expect(screen.getByRole('radio', { name: /數學甲/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /數學A/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^111 數甲/ })).toHaveAttribute('href', '/math/ast-matha-111');
    expect(screen.getByRole('heading', { level: 1, name: /分科測驗數學/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /數學乙/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/math?subject=ast-b');
    await user.click(screen.getByRole('radio', { name: '學測' }));
    expect(screen.getByRole('radio', { name: /數學A/ })).toBeChecked();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/math$/);
  });

  it('題組共用題文的 [[TABLE:1]] 換成表格，畫在原本的位置', async () => {
    const table = { caption: null, rows: [['甲型', '20']] };
    const section = MINI_AST.sections[1] as (typeof MINI_AST.sections)[number];
    const before = section.groups[0] as (typeof section.groups)[number];
    section.groups[0] = { ...before, stem: '成本如下表：\n[[TABLE:1]]\n售價另計。', tables: [table] };
    try {
      await renderAt('/math/ast-matha-111');
      await userEvent.click(await screen.findByRole('button', { name: '開始作答' }));
      const box = screen.getByText('成本如下表：').closest('div')!;
      expect(box.textContent).toMatch(/成本如下表：.*甲型.*20.*售價另計。/s);
      expect(document.body.textContent).not.toContain('[[TABLE');
    } finally {
      section.groups[0] = before;
    }
  });

  it('作答與成績：8 分多選部分給分顯示 4.8，單格選填用題號圈號，回到數學甲列表', async () => {
    const user = userEvent.setup();
    await renderAt('/math/ast-matha-111');
    expect(await screen.findByRole('heading', { level: 1, name: MINI_AST.title })).toBeInTheDocument();
    expect(document.title).toContain('111 數甲｜分科測驗數學');
    expect(screen.getByRole('link', { name: /分科測驗數學列表/ })).toHaveAttribute('href', '/math?subject=ast-a');
    expect(screen.getByText(/每題 8 分就是 4\.8 分、1\.6 分/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '開始作答' }));
    await user.click(within(card('4')).getByRole('checkbox', { name: /^1/ }));
    await user.click(within(card('4')).getByRole('button', { name: '看答案與詳解' }));
    expect(within(card('4')).getByText('得分 4.8／8')).toBeInTheDocument();
    await user.click(within(within(card('12')).getByRole('group', { name: /第 12 題第 12 列/ })).getByRole('radio', { name: '3' }));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    await act(async () => {
      await user.click(within(screen.getByRole('group', { name: '確認交卷' })).getByRole('button', { name: '確定交卷' }));
    });
    const summary = (await screen.findByRole('heading', { name: '交卷結果' })).closest('section')!;
    expect(within(summary).getByText('6.8')).toBeInTheDocument();
    expect(within(summary).getByText('／10')).toBeInTheDocument();
    expect(loadMathAttempt('ast-matha-111')?.answers['12']).toEqual(['3']);
    expect(window.localStorage.getItem('gsat-math-attempt:v1:ast-matha-111')).not.toBeNull();
  });
});
