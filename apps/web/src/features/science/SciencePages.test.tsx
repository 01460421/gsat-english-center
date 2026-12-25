/** 自然歷屆試題頁面：列表與考科切換、練習模式、部分給分、自評、考試模式成績、主題題組、詳解載入失敗。 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { AttemptStore } from '../exams/attempt';
import { prepareMathDom } from '../math/testSetup';
import ScienceLandingPage from './ScienceLandingPage';
import SciencePaperPage from './SciencePaperPage';
import ScienceUnitPage from './ScienceUnitPage';
import { scienceAttemptPersistence, scienceSelfScores } from './attempt';
import { CHEM_SOLUTIONS, MINI_114, MINI_115, MINI_CHEM, MINI_INDEX, MINI_INDEX_AST, MINI_INDEX_OLD, MINI_OLD, MINI_SOLUTIONS } from './testFixtures';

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
      if (url.endsWith(`/science/${MINI_CHEM.id}.json`)) return json(MINI_CHEM);
      if (url.endsWith(`/solutions/${MINI_CHEM.id}.json`)) return json({ version: 'test', id: MINI_CHEM.id, count: 2, items: CHEM_SOLUTIONS });
      if (url.endsWith(`/science/${MINI_OLD.id}.json`)) return json(MINI_OLD);
      const sol = /\/science\/solutions\/(.+)\.json$/.exec(url);
      if (sol && solutionsOk) return json({ version: 'test', id: sol[1], count: 4, items: MINI_SOLUTIONS });
      return new Response('not found', { status: 404 });
    }),
  );
});
afterEach(() => clearDataCache());

describe('/science 列表', () => {
  it('卷子、進度、依主題挑歷屆題；只有自然時不顯示考科切換', async () => {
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
    expect(document.title).toMatch(/^分科物理歷屆試題｜/);
    // 沒有全國答對率：寫明難度是本站估計。
    expect(screen.getByRole('article')).toHaveTextContent('難度是本站估計的');
    expect(screen.getByRole('article')).not.toHaveTextContent('全國答對率與詳解');
    view.unmount();
    await renderAt('/science?subject=biology');
    expect(await screen.findByRole('link', { name: /^115 自然/ })).toBeInTheDocument();
  });
});

describe('練習模式', () => {
  it('看答案前不下載詳解；看答案後鎖住，顯示全國答對率、難度、主題與詳解', async () => {
    await start('practice');
    await user.click(option('1', 'A'));
    expect(card('1')).not.toHaveTextContent('答對率');
    expect(requested.some((u) => u.includes('/solutions/'))).toBe(false);
    await user.click(within(card('1')).getByRole('button', { name: '看答案' }));
    const q = card('1');
    expect(q).toHaveFocus();
    expect(within(q).getByText('答錯')).toBeInTheDocument();
    expect(q).toHaveTextContent('全國答對率 81%（官方統計）・穩定基礎・主題：力與牛頓運動定律');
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
    expect(scienceSelfScores.load(ID)).toEqual({ '5': { score: 3, picks: [0, 2] } });
    view.unmount();
    await renderAt(`/science/${ID}`);
    expect(await within(card('5')).findByRole('checkbox', { name: /寫出雌性/ })).toBeChecked();
    await user.click(within(card('5')).getByRole('button', { name: '取消自評' }));
    expect(card('5')).toHaveTextContent('還沒自評');
    await user.click(within(card('5')).getByRole('button', { name: /都沒寫到/ }));
    expect(card('5')).toHaveTextContent('自評 0／4 分');
  });

  it('依領域、主題篩選；換領域時放掉不合的主題；沒有題目時可以列出全部', async () => {
    await start('practice');
    const bar = screen.getByRole('region', { name: '篩選題目' });
    // happy-dom 的寬度是手機版：選項在面板裡。
    const open = within(bar).queryByRole('button', { name: /^篩選/ });
    if (open) await user.click(open);
    await user.selectOptions(screen.getByLabelText('主題'), 'chem_redox');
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
  it('開始作答後焦點在卷子標題；非選擇題不叫人按還沒有的「看答案」；時間到時開著的題號面板會關掉', async () => {
    await start('exam');
    expect(screen.getByRole('heading', { level: 1, name: '115 自然' })).toHaveFocus();
    expect(card('5')).toHaveTextContent('交卷後對照給分點自評');
    expect(card('5')).not.toHaveTextContent('看答案');
    await user.click(screen.getByRole('button', { name: /已答.*打開題號/ }));
    expect(screen.getByRole('dialog', { name: '題號' })).toBeInTheDocument();
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] });
    try {
      vi.advanceTimersByTime(3 * 3600_000);
      await waitFor(() => expect(screen.getByRole('heading', { name: '交卷結果' })).toHaveFocus(), { timeout: 4000 });
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByText('時間到，已自動交卷。')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card('5')).toHaveTextContent('請在紙上作答（4 分），再對照給分點自評');
  });

  it('成績裡的題號連結：那一題被篩選藏起來時，先列出全部再跳過去', async () => {
    await start('exam', '?field=physics');
    await user.click(screen.getByRole('button', { name: '交卷' }));
    await user.click(screen.getByRole('button', { name: '確定交卷' }));
    expect(labels()).toEqual(['1', '2']);
    await user.click(within(screen.getByRole('region', { name: '交卷結果' })).getByRole('link', { name: '第 5 題' }));
    expect(labels()).toHaveLength(5);
    expect(card('5')).toHaveFocus();
  });

  it('交卷前不能看答案也不能篩選；交卷後有分數、全國平均、各領域、自評合計，可以只看沒拿滿分的', async () => {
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
    expect(result).toHaveTextContent('已評 0／1 題');
    await user.click(await within(card('5')).findByRole('checkbox', { name: /寫出雌性/ }));
    expect(result).toHaveTextContent('已評 1／1 題');
    // 網址上的領域篩選交卷後才生效；勾「沒拿滿分」再縮小。
    expect(labels()).toEqual(['4', '5']);
  });
});

describe('分科測驗', () => {
  const open = async (mode: 'practice' | 'exam') => {
    await renderAt(`/science/${MINI_CHEM.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: MINI_CHEM.title })).toBeInTheDocument();
    if (mode === 'exam') await user.click(screen.getByRole('radio', { name: /考試模式/ }));
    await user.click(screen.getByRole('button', { name: '開始作答' }));
  };

  it('不寫任何全國數字，難度標明是本站估計；有爭議的選項在詳解最前面說明，也標在那個選項上', async () => {
    await open('practice');
    await user.click(within(card('2')).getByRole('button', { name: '看答案' }));
    expect(card('2')).toHaveTextContent('難度 超越頂標（本站估計）・主題：溶液');
    expect(card('2')).not.toHaveTextContent('全國');
    expect(await within(card('2')).findByText('選項 (C) 有爭議')).toBeInTheDocument();
    expect(within(card('2')).getByText('每個選項').parentElement).toHaveTextContent('(C)答案有爭議對：選項C的理由');
    expect(card('2')).not.toHaveTextContent('已獨立驗算');
    await user.click(within(card('1')).getByRole('button', { name: '看答案' }));
    expect(await within(card('1')).findByText('AI 撰寫・已獨立驗算')).toBeInTheDocument();
    expect(card('1')).not.toHaveTextContent('有爭議');
  });

  it('參考資料：從工具列打開，36 個元素都是文字，還有氣體常數', async () => {
    await open('practice');
    await user.click(screen.getAllByRole('button', { name: '參考資料' })[0] as HTMLElement);
    const dialog = screen.getByRole('dialog', { name: '參考資料' });
    const cells = within(within(dialog).getByRole('list', { name: /元素週期表/ })).getAllByRole('listitem');
    expect(cells).toHaveLength(36);
    expect(cells[25]).toHaveTextContent('26Fe55.8');
    expect(dialog).toHaveTextContent('二、理想氣體常數');
    expect(within(dialog).queryByRole('img')).toBeNull();
  });

  it('成績：沒有全國平均與「全國」欄，改列各難度得分', async () => {
    await open('exam');
    await user.click(option('1', 'B'));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    await user.click(screen.getByRole('button', { name: '確定交卷' }));
    const result = screen.getByRole('region', { name: '交卷結果' });
    expect(result).not.toHaveTextContent('全國平均');
    expect(result).toHaveTextContent('難度是本站估計的');
    expect(within(result).getByRole('table', { name: '各難度選擇題成績' })).toHaveTextContent('穩定基礎1／12／2超越頂標0／10／2');
    expect(within(result).queryByRole('columnheader', { name: '全國', hidden: true })).toBeNull();
    // 穩定基礎拿滿分：建議從有丟分的那一級開始。
    expect(result).toHaveTextContent('先把「超越頂標」丟掉的分數補回來');
    expect(result).not.toHaveTextContent('先把「穩定基礎」');
  });

  it('全部拿滿分時不寫「丟掉的分數」', async () => {
    await open('exam');
    await user.click(option('1', 'B'));
    await user.click(check('2', 'A'));
    await user.click(check('2', 'C'));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    await user.click(screen.getByRole('button', { name: '確定交卷' }));
    expect(screen.getByRole('region', { name: '交卷結果' })).toHaveTextContent('4／4');
    expect(screen.getByRole('region', { name: '交卷結果' })).not.toHaveTextContent('丟掉的分數');
    expect(await within(card('1')).findByText('AI 撰寫・已獨立驗算')).toBeInTheDocument();
  });
});

it('詳解還有地方待確認：在詳解最前面寫明，不寫已獨立驗算', async () => {
  const five = MINI_SOLUTIONS['5'];
  if (!five) throw new Error('缺測試資料');
  MINI_SOLUTIONS['5'] = { ...five, checked: false, pending: true };
  try {
    await start('practice');
    await user.click(within(card('5')).getByRole('button', { name: '看答案' }));
    expect(await within(card('5')).findByText('這題的詳解還沒確認完')).toBeInTheDocument();
    expect(card('5')).toHaveTextContent('底圖只印在當年的答題卷');
    expect(card('5')).not.toHaveTextContent('已獨立驗算');
  } finally {
    MINI_SOLUTIONS['5'] = five;
  }
});

describe('101–110 指定科目考試', () => {
  const reveal = (label: string) => user.click(within(card(label)).getByRole('button', { name: '看答案' }));

  it('列表：現行的卷子在上面，舊課程的收在下面一區，寫明補考；主題題數分開寫', async () => {
    index = MINI_INDEX_OLD;
    await renderAt('/science?subject=chemistry');
    expect(await screen.findByText(/共 1 份卷子/)).toBeInTheDocument();
    const old = screen.getByText(/101–110 學年度指定科目考試（1 份，舊課程）/).closest('details') as HTMLElement;
    expect(old).not.toHaveAttribute('open');
    expect(within(old).getByRole('link', { name: /^109 化學補考/, hidden: true })).toHaveAttribute('href', '/science/ast-chem-109r');
    expect(within(old).queryByRole('link', { name: /^115/, hidden: true })).toBeNull();
    expect(screen.getByRole('link', { name: /^溶液/ })).toHaveTextContent('2 題＋舊 3 題');
    // 交過的舊卷：這一區收著也看得到；開合記在網址，按上一頁回來還開著。
    AttemptStore.start(MINI_OLD.id, 'exam', 4800, scienceAttemptPersistence).submit('manual', { earned: 2, autoMax: 6 });
    cleanup();
    await renderAt('/science?subject=chemistry&old=1');
    const again = (await screen.findByText(/101–110 學年度指定科目考試（1 份/)).closest('details') as HTMLElement;
    expect(again).toHaveAttribute('open');
    expect(again.querySelector('summary')).toHaveTextContent('已交卷 1 份');
  });

  it('題號照題本；超出現行課程的題目有註明；給分的特別規定寫出來', async () => {
    await renderAt(`/science/${MINI_OLD.id}`);
    expect(await screen.findByText(/有 1 題超出現行課程/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '開始作答' }));
    expect(screen.getByRole('heading', { level: 1, name: '109 化學補考' })).toHaveFocus();
    expect(within(card('一、1')).getByRole('heading', { name: '非選擇題一、1' })).toBeInTheDocument();
    expect(within(card('3')).getByText('超出現行課程，看原因').closest('details')).toHaveTextContent('現行課程不教這個反應。');
    expect(card('1')).not.toHaveTextContent('超出現行課程');
    await user.click(option('1', 'C'));
    await reveal('1');
    expect(card('1')).toHaveTextContent('答對得分 2／2正確答案：(B)或(C)');
    expect(card('1')).toHaveTextContent('官方答案檔註明 B 或 C 均給分。');
    const marks = (label: string) => within(card(label)).getAllByRole('radio').map((r) => r.closest('label')?.dataset['result']);
    expect(option('1', 'C').closest('label')).toHaveTextContent('你選的，答對了');
    expect(option('1', 'B').closest('label')).toHaveTextContent('也給分');
    expect(marks('1').filter((m) => m === 'wrong')).toEqual([]);
    await user.click(option('2', 'A'));
    await reveal('2');
    expect(card('2')).toHaveTextContent('正確答案：無答案，一律給分');
    expect(new Set(marks('2'))).toEqual(new Set(['neutral']));
    expect(option('2', 'A').closest('label')).toHaveTextContent('你選的');
  });

  it('依主題挑題分段：先列現行的題目，切到舊的那一段才下載，超出現行課程的不列', async () => {
    index = MINI_INDEX_OLD;
    await renderAt('/science/units/chemistry/chem_solutions');
    await waitFor(() => expect(labels()).toEqual(['115-1', '115-2']));
    expect(requested.some((u) => u.includes('109r'))).toBe(false);
    const nav = screen.getByRole('navigation', { name: '學年度' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['111–115', '106–110']);
    await user.click(within(nav).getByRole('link', { name: '106–110' }));
    await waitFor(() => expect(labels()).toEqual(['109r-1', '109r-2', '109r-一、1']));
    expect(card('109r-一、1')).toHaveTextContent('第 3 題109 學年度補考非選擇題一、1');
    expect(localStorage.getItem('gsat-science-attempt:v1:unit-chemistry-chem_solutions-106-110')).not.toBeNull();
  });
});

describe('主題題組', () => {
  it('直接開始練習，各年度的題目排在一起，詳解對得上年度', async () => {
      await renderAt('/science/units/science/phy_newton');
    expect(await screen.findByRole('heading', { level: 1, name: '力與牛頓運動定律' })).toBeInTheDocument();
    expect(labels()).toEqual(['115-1', '115-2', '114-1', '114-2']);
    expect(screen.getByRole('heading', { level: 3, name: '第 3 題' })).toBeInTheDocument();
    expect(card('114-1')).toHaveTextContent('114 學年度第 1 題');
    const group = within(card('115-2').parentElement ?? document.body);
    expect(group.getByText(/這裡列出 2 題中的 1 題/)).toBeInTheDocument();
    // 用不到的別題收起來，可以打開來看；不是作答用的題目卡。
    expect(group.getByText('看同題組的其他 1 題')).toBeInTheDocument();
    expect(group.getByRole('region', { name: '115 學年度第 3 題（只供參考）', hidden: true })).toHaveTextContent('第3題的題幹');
    expect(group.queryByText(/下面的題目會用到/)).toBeNull();
    await user.click(option('114-1', 'B'));
    await user.click(within(card('114-1')).getByRole('button', { name: '看答案' }));
    expect(await within(card('114-1')).findByText('第1題的關鍵')).toBeInTheDocument();
    await waitFor(() => expect(requested.filter((u) => u.includes('/solutions/'))).toHaveLength(2));
  });
  it('題文要靠同題組的別題：那一題直接放在上面', async () => {
    const items = MINI_115.sections[0]?.groups[1]?.items ?? [];
    const third = items[1];
    if (!third) throw new Error('缺測試資料');
    const { stem } = third;
    third.stem = '承第2題，哪個正確？';
    try {
      await renderAt('/science/units/science/chem_redox');
      await waitFor(() => expect(labels()).toContain('115-3'));
      const box = card('115-3').parentElement ?? document.body;
      expect(within(box).getByText(/下面的題目會用到同題組的這一題/)).toBeInTheDocument();
      expect(within(box).getByRole('region', { name: '115 學年度第 2 題（只供參考）' })).toHaveTextContent('哪些正確？（應選2項）');
      expect(within(box).queryByText(/看同題組的其他/)).toBeNull();
    } finally {
      third.stem = stem;
    }
  });
  it('沒有這個主題或考科：說明並給回列表的連結，不抓卷子', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await renderAt('/science/units/science/phy_optics');
    expect(await screen.findByRole('heading', { name: '找不到這個主題的題目' })).toBeInTheDocument();
    view.unmount();
    await renderAt('/science/units/history/phy_newton');
    expect(await screen.findByRole('heading', { name: '找不到這個主題的題目' })).toBeInTheDocument();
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
