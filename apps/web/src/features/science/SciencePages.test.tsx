/** 自然歷屆試題頁面：列表與考科切換、練習模式、部分給分、自評、考試模式成績、單元題組、詳解載入失敗。 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { prepareMathDom } from '../math/testSetup';
import ScienceLandingPage from './ScienceLandingPage';
import SciencePaperPage from './SciencePaperPage';
import ScienceUnitPage from './ScienceUnitPage';
import { loadSelfScores } from './attempt';
import { MINI_114, MINI_115, MINI_INDEX, MINI_INDEX_AST, MINI_SOLUTIONS } from './testFixtures';

const ID = MINI_115.id;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
let index = MINI_INDEX;
let solutionsOk = true;
let requested: string[] = [];

async function renderAt(path: string) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/science" element={<ScienceLandingPage />} />
          <Route path="/science/:paperId" element={<SciencePaperPage />} />
          <Route path="/science/units/:subject/:unit" element={<ScienceUnitPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return view;
}

function card(label: string): HTMLElement {
  const el = document.getElementById(`nq-${label}`);
  if (!el) throw new Error(`找不到第 ${label} 題`);
  return el;
}
const labels = () => [...document.querySelectorAll('[id^="nq-"]')].map((e) => e.id.slice(3));
const option = (label: string, letter: string) => within(card(label)).getByRole('radio', { name: new RegExp(`^${letter}`) });
const check = (label: string, letter: string) => within(card(label)).getByRole('checkbox', { name: new RegExp(`^${letter}`) });

/**
 * 用 await act 包住點擊：看答案、交卷、篩選都會碰到 use()，userEvent 的同步 act 沒有等它，React 會把後續的繪製丟掉
 * （「A component suspended inside an act scope」），測試就偶爾停在「詳解載入中」。真實的鍵盤與滑鼠操作在 tests/science.spec.ts。
 */
const user = {
  click: (el: Element) => act(async () => void fireEvent.click(el)),
  selectOptions: (el: Element, value: string) => act(async () => void fireEvent.change(el, { target: { value } })),
};

async function start(mode: 'practice' | 'exam', search = '') {
  const view = await renderAt(`/science/${ID}${search}`);
  expect(await screen.findByRole('heading', { level: 1, name: MINI_115.title })).toBeInTheDocument();
  if (mode === 'exam') await user.click(screen.getByRole('radio', { name: /考試模式/ }));
  await user.click(screen.getByRole('button', { name: '開始作答' }));
  return { view };
}

beforeAll(prepareMathDom);
beforeEach(() => {
  index = MINI_INDEX;
  solutionsOk = true;
  requested = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requested.push(url);
      if (url.endsWith('/science/index.json')) return json(index);
      if (url.endsWith(`/science/${ID}.json`)) return json(MINI_115);
      if (url.endsWith(`/science/${MINI_114.id}.json`)) return json(MINI_114);
      const sol = /\/science\/solutions\/(.+)\.json$/.exec(url);
      if (sol && solutionsOk) return json({ version: 'test', id: sol[1], count: 4, items: MINI_SOLUTIONS });
      return new Response('not found', { status: 404 });
    }),
  );
});
afterEach(() => clearDataCache());

describe('/science 列表', () => {
  it('卷子、進度、依單元練習；只有自然時不顯示考科切換', async () => {
    const { view } = await start('practice');
    await user.click(option('1', 'B'));
    view.unmount();
    await renderAt('/science');
    const link = await screen.findByRole('link', { name: /^115 自然/ });
    expect(link).toHaveAttribute('href', `/science/${ID}`);
    expect(link).toHaveTextContent('作答中・1／4 題');
    expect(screen.queryByRole('navigation', { name: '自然科的考科' })).toBeNull();
    const unit = screen.getByRole('link', { name: /^力與牛頓運動定律/ });
    expect(unit).toHaveAttribute('href', '/science/units/science/phy_newton');
    expect(unit).toHaveTextContent('4 題');
  });
  it('有分科卷子時才出現切換；網址寫了沒有資料的考科就回到自然', async () => {
    index = MINI_INDEX_AST;
    const view = await renderAt('/science?subject=physics');
    const nav = await screen.findByRole('navigation', { name: '自然科的考科' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['學測自然', '分科物理']);
    expect(screen.getByRole('link', { name: /^115 物理/ })).toHaveAttribute('href', '/science/ast-phy-115');
    expect(screen.queryByRole('link', { name: /^115 自然/ })).toBeNull();
    view.unmount();
    await renderAt('/science?subject=biology');
    expect(await screen.findByRole('link', { name: /^115 自然/ })).toBeInTheDocument();
  });
});

describe('練習模式', () => {
  it('看答案前不下載詳解；看答案後鎖住，顯示全國答對率、難度、單元與詳解', async () => {
    await start('practice');
    await user.click(option('1', 'A'));
    expect(card('1')).not.toHaveTextContent('答對率');
    expect(requested.some((u) => u.includes('/solutions/'))).toBe(false);
    await user.click(within(card('1')).getByRole('button', { name: '看答案' }));
    const q = card('1');
    expect(q).toHaveFocus();
    expect(within(q).getByText('答錯')).toBeInTheDocument();
    expect(q).toHaveTextContent('全國答對率 81%（官方統計）・穩定基礎・單元：力與牛頓運動定律');
    expect(await within(q).findByText('第1題的關鍵')).toBeInTheDocument();
    expect(q).toHaveTextContent('AI 撰寫・已獨立驗算');
    // 理由照原文，只標出哪個是答案。
    expect(within(q).getByText('每個選項').parentElement).toHaveTextContent('(B)答案對：選項B的理由');
    expect(within(q).getByText('每個選項').parentElement).toHaveTextContent('(A)錯：選項A的理由');
    expect(option('1', 'B')).toBeDisabled();
  });

  it('多選：可以選好幾個、再按取消；部分給分，標出漏選與選錯；公式、圖號、表格都在', async () => {
    await start('practice');
    expect(document.querySelectorAll('.katex').length).toBeGreaterThan(3);
    expect(screen.getByRole('img', { name: 'f2a：縱軸是CO2濃度的曲線圖' })).toBeInTheDocument();
    expect(screen.getByText('圖1')).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('時間');
    for (const l of ['D', 'A', 'B']) await user.click(check('2', l));
    await user.click(check('2', 'D'));
    expect(check('2', 'D')).not.toBeChecked();
    await user.click(check('2', 'B'));
    await user.click(within(card('2')).getByRole('button', { name: '看答案' }));
    expect(card('2')).toHaveTextContent('部分給分得分 1.2／2（錯 1 個選項）正確答案：(A)(C)');
    expect(card('2')).toHaveTextContent('全國得分率 50%');
    expect(card('2')).toHaveTextContent('答案，漏選');
  });

  it('非選擇題：看答案後勾選給分點自評，存起來，可以取消', async () => {
    const { view } = await start('practice');
    expect(card('5')).toHaveTextContent('（a）填答・2 分');
    expect(card('5')).toHaveTextContent('題本沒有，所以這裡看不到');
    await user.click(within(card('5')).getByRole('button', { name: '看答案' }));
    await user.click(await within(card('5')).findByRole('checkbox', { name: /寫出雌性/ }));
    await user.click(within(card('5')).getByRole('checkbox', { name: /Dmrt1/ }));
    expect(card('5')).toHaveTextContent('自評 3／4 分');
    expect(loadSelfScores(ID)).toEqual({ '5': { score: 3, picks: [0, 2] } });
    view.unmount();
    await renderAt(`/science/${ID}`);
    expect(await within(card('5')).findByRole('checkbox', { name: /寫出雌性/ })).toBeChecked();
    await user.click(within(card('5')).getByRole('button', { name: '取消自評' }));
    expect(card('5')).toHaveTextContent('還沒自評');
    await user.click(within(card('5')).getByRole('button', { name: /都沒寫到/ }));
    expect(card('5')).toHaveTextContent('自評 0／4 分');
  });

  it('依領域、單元篩選；換領域時放掉不合的單元；沒有題目時可以列出全部', async () => {
    await start('practice');
    const bar = screen.getByRole('region', { name: '篩選題目' });
    // happy-dom 的寬度是手機版：選項在面板裡。
    const open = within(bar).queryByRole('button', { name: /^篩選/ });
    if (open) await user.click(open);
    await user.selectOptions(screen.getByLabelText('單元'), 'chem_redox');
    expect(labels()).toEqual(['3']);
    await user.click(screen.getByRole('radio', { name: '生物' }));
    expect(labels()).toEqual(['4', '5']);
    await user.click(screen.getByRole('radio', { name: '穩定基礎' }));
    await waitFor(() => expect(labels()).toEqual([]));
    await user.click(screen.getByRole('button', { name: '列出全部題目', hidden: true }));
    expect(labels()).toHaveLength(5);
  });

  it('詳解載入失敗：題目與批改照常，只有詳解區說明', async () => {
    solutionsOk = false;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await start('practice');
    await user.click(option('1', 'B'));
    await user.click(within(card('1')).getByRole('button', { name: '看答案' }));
    expect(await within(card('1')).findByText(/詳解暫時載入失敗/)).toBeInTheDocument();
    expect(within(card('1')).getByText('答對')).toBeInTheDocument();
    log.mockRestore();
  });
});

describe('考試模式', () => {
  it('交卷前不能看答案也不能篩選；交卷後有分數、全國平均、各領域、要加強的單元、自評合計，可以只看沒拿滿分的', async () => {
    await start('exam', '?field=biology');
    expect(labels()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: '看答案' })).toBeNull();
    expect(screen.queryByRole('region', { name: '篩選題目' })).toBeNull();
    await user.click(option('1', 'B'));
    await user.click(check('2', 'A'));
    await user.click(option('3', 'A'));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    expect(screen.getByText(/還有 1 題選擇題沒有作答/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '確定交卷' }));
    const heading = screen.getByRole('heading', { name: '交卷結果' });
    expect(heading).toHaveFocus();
    const result = screen.getByRole('region', { name: '交卷結果' });
    expect(result).toHaveTextContent('3.2／8');
    expect(result).toHaveTextContent('全對 1／4 題，未答 1 題');
    // 0.81＋0.5×3 題，每題 2 分 → 4.62，取整數。
    expect(result).toHaveTextContent('全國平均約 5 分');
    expect(within(result).getByRole('table', { name: '各領域選擇題成績' })).toHaveTextContent('物理1／23.2／480%');
    expect(within(result).getAllByRole('link', { name: /遺傳|氧化還原/ })[0]).toHaveAttribute('href', expect.stringContaining('/science/units/science/'));
    expect(result).toHaveTextContent('已評 0／1 題');
    await user.click(await within(card('5')).findByRole('checkbox', { name: /寫出雌性/ }));
    expect(result).toHaveTextContent('已評 1／1 題');
    // 網址上的領域篩選交卷後才生效；勾「沒拿滿分」再縮小。
    expect(labels()).toEqual(['4', '5']);
  });
});

describe('單元題組', () => {
  it('直接開始練習，各年度的題目排在一起，詳解對得上年度', async () => {
      await renderAt('/science/units/science/phy_newton');
    expect(await screen.findByRole('heading', { level: 1, name: '力與牛頓運動定律' })).toBeInTheDocument();
    expect(labels()).toEqual(['115-1', '115-2', '114-1', '114-2']);
    expect(screen.getByRole('heading', { level: 3, name: '第 3 題' })).toBeInTheDocument();
    expect(card('114-1')).toHaveTextContent('114 學年度第 1 題');
    expect(within(card('115-2').parentElement ?? document.body).getByText(/這裡列出 2 題中的 1 題/)).toBeInTheDocument();
    await user.click(option('114-1', 'B'));
    await user.click(within(card('114-1')).getByRole('button', { name: '看答案' }));
    expect(await within(card('114-1')).findByText('第1題的關鍵')).toBeInTheDocument();
    await waitFor(() => expect(requested.filter((u) => u.includes('/solutions/'))).toHaveLength(2));
  });
  it('沒有這個單元或考科：說明並給回列表的連結，不抓卷子', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await renderAt('/science/units/science/phy_optics');
    expect(await screen.findByRole('heading', { name: '找不到這個單元的題目' })).toBeInTheDocument();
    view.unmount();
    await renderAt('/science/units/history/phy_newton');
    expect(await screen.findByRole('heading', { name: '找不到這個單元的題目' })).toBeInTheDocument();
    expect(requested.some((u) => u.includes('gsat-nat'))).toBe(false);
    log.mockRestore();
  });
});

it('卷子代號不對：顯示找不到', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await renderAt('/science/gsat-nat-999');
  expect(await screen.findByRole('heading', { name: '找不到這份卷子' })).toBeInTheDocument();
  log.mockRestore();
});
