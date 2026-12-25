/** 社會歷屆試題頁面：列表進度、練習模式（看答案、詳解、篩選、放大圖）、考試模式與交卷成績、非選擇題自我檢查、續作、依主題挑歷屆題。 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import SocialLandingPage from './SocialLandingPage';
import SocialPaperPage from './SocialPaperPage';
import SocialUnitsPage from './SocialUnitsPage';
import { UNIT_ATTEMPT_ID, loadSelfChecks, loadSocialAttempt } from './attempt';
import { tableCells } from './components/Media';
import { MINI_SOCIAL, MINI_SOCIAL_114, MINI_SOCIAL_INDEX, MINI_SOLUTIONS, MINI_SOLUTIONS_114, MINI_UNITS, MINI_UNIT_ITEMS } from './testFixtures';

const ID = MINI_SOCIAL.id;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

async function renderAt(path: string) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/social" element={<SocialLandingPage />} />
          <Route path="/social/units" element={<SocialUnitsPage />} />
          <Route path="/social/:paperId" element={<SocialPaperPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return view;
}

function card(label: string): HTMLElement {
  const el = document.getElementById(`sq-${label}`);
  if (!el) throw new Error(`找不到第 ${label} 題`);
  return el;
}

/** 按下去會讓元件等詳解檔：要在等得到的 act 裡按，載入完才會重畫（依主題挑歷屆題沒有每秒更新的計時器會順便重畫）。 */
async function press(user: ReturnType<typeof userEvent.setup>, el: HTMLElement) {
  await act(() => user.click(el));
}

async function start(mode: 'practice' | 'exam', search = '') {
  const user = userEvent.setup();
  const view = await renderAt(`/social/${ID}${search}`);
  expect(await screen.findByRole('heading', { level: 1, name: MINI_SOCIAL.title })).toBeInTheDocument();
  if (mode === 'exam') await user.click(screen.getByRole('radio', { name: /考試模式/ }));
  await user.click(screen.getByRole('button', { name: '開始作答' }));
  return { user, view };
}

const FILES: Record<string, unknown> = {
  'index.json': MINI_SOCIAL_INDEX,
  'units.json': MINI_UNITS,
  'unit-items.json': MINI_UNIT_ITEMS,
  [`${ID}.json`]: MINI_SOCIAL,
  'gsat-social-114.json': MINI_SOCIAL_114,
  [`solutions/${ID}.json`]: MINI_SOLUTIONS,
  'solutions/gsat-social-114.json': MINI_SOLUTIONS_114,
};
/** 社會資料檔；override 給 null 是讀不到。 */
function serve(override: Record<string, unknown> = {}) {
  const files = { ...FILES, ...override };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = files[url.split('/social/')[1] ?? ''];
      return body ? json(body) : new Response('error', { status: 500 });
    }),
  );
}
const requested = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url).split('/social/')[1]);

beforeEach(() => serve());
afterEach(() => clearDataCache());

describe('/social 列表', () => {
  it('列出卷子與進度、詳解題數，有依主題挑歷屆題的入口', async () => {
    const { user, view } = await start('practice');
    await user.click(within(card('1')).getByRole('radio', { name: /^B/ }));
    view.unmount();
    await renderAt('/social');
    const link = await screen.findByRole('link', { name: /^115 社會/ });
    expect(link).toHaveAttribute('href', `/social/${ID}`);
    expect(link).toHaveTextContent('作答中・單選 1／4 題');
    expect(screen.getByText(/詳解 4／5 題/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^依主題挑歷屆題/ })).toHaveAttribute('href', '/social/units');
  });
});

describe('練習模式', () => {
  it('作答前不露答案；看答案後鎖住、顯示對錯與全國答對率，焦點留在題目', async () => {
    const { user } = await start('practice');
    const q2 = card('2');
    expect(q2).not.toHaveTextContent('答對率');
    await user.click(within(q2).getByRole('radio', { name: /^A/ }));
    await user.click(within(q2).getByRole('button', { name: /^看(答案|示範)/ }));
    expect(within(q2).getByText('答錯')).toBeInTheDocument();
    expect(within(q2).getByText(/正確答案/).parentElement).toHaveTextContent('正確答案：(B)');
    expect(q2).toHaveTextContent('全國答對率 35%（官方統計），難度：難。');
    for (const r of within(q2).getAllByRole('radio')) expect(r).toBeDisabled();
    expect(q2).toHaveFocus();
    expect(card('3')).not.toHaveTextContent('正確答案');
  });

  it('依分科與難度篩選，題組題文保留；沒有符合的題目時可以清掉', async () => {
    const { user } = await start('practice');
    await user.click(screen.getByRole('button', { name: '篩選' }));
    await user.click(screen.getByRole('radio', { name: '公民' }));
    await user.click(screen.getByRole('button', { name: '看 1 題' }));
    // 收起來之後按鈕寫著選了什麼。
    expect(screen.getByRole('button', { name: '篩選：公民' })).toBeInTheDocument();
    expect(screen.getByText('列出 5 題中的 1 題')).toBeInTheDocument();
    expect(document.getElementById('sq-2')).toBeNull();
    expect(card('3')).toBeInTheDocument();
    const group = screen.getByRole('region', { name: '2-3為題組' });
    expect(group).toHaveTextContent('共用題文，見圖1。');
    expect(group).toHaveTextContent('篩選後列出 2 題中的 1 題');
    await user.click(screen.getByRole('button', { name: '篩選：公民' }));
    await user.click(screen.getByRole('radio', { name: '難' }));
    await user.click(screen.getByRole('button', { name: '看 0 題' }));
    expect(screen.getByText('這份卷子沒有符合條件的題目。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '列出全部題目' }));
    expect(card('5')).toBeInTheDocument();
  });

  it('圖有寬高與替代文字，可以放大、縮回；讀不到時改顯示說明', async () => {
    const { user } = await start('practice');
    const group = screen.getByRole('region', { name: '2-3為題組' });
    const img = within(group).getByRole('img', { name: 'f2a 的完整文字描述' });
    expect(img).toHaveAttribute('width', '800');
    expect(img).toHaveAttribute('height', '400');
    expect(img.style.width).toBe('500px');
    await user.click(within(group).getByRole('button', { name: '放大圖1' }));
    expect(img.style.width).toBe('800px');
    await user.click(within(group).getByRole('button', { name: '縮回圖1' }));
    expect(img.style.width).toBe('500px');
    fireEvent.error(img);
    expect(within(group).getByText(/圖片已移除或暫時讀不到，請看官方試題/)).toBeInTheDocument();
  });

  it('已下架的圖：題組的圖與選項的圖都改顯示說明，不放圖、不請求圖檔、沒有放大；其他圖照常', async () => {
    const removed = { file: '', removed: true };
    const paper = structuredClone(MINI_SOCIAL);
    Object.assign(paper.sections[0]!.groups[1]!.figures[0]!, removed);
    Object.assign(paper.sections[0]!.groups[2]!.items[0]!.options_figures!.C!, removed);
    serve({ [`${ID}.json`]: paper });
    const { user } = await start('practice');
    const group = screen.getByRole('region', { name: '2-3為題組' });
    expect(within(group).getByText('圖1：圖片已移除，請看官方試題。圖的說明：f2a 的完整文字描述')).toBeInTheDocument();
    expect(within(group).queryByRole('img')).not.toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: /放大/ })).not.toBeInTheDocument();
    const q4 = card('4');
    expect(within(q4).getAllByRole('img')).toHaveLength(3);
    expect(within(q4).queryByRole('button', { name: '放大選項 C 的圖' })).not.toBeInTheDocument();
    expect(within(q4).getByRole('button', { name: '放大選項 D 的圖' })).toBeInTheDocument();
    // 選項照樣選得到，名稱讀得到圖的說明。
    const option = within(q4).getByRole('radio', { name: /^C.*圖片已移除，請看官方試題。圖的說明：f4c 的完整文字描述/ });
    await user.click(option);
    expect(option).toBeChecked();
  });

  it('題文換行分成各自的段落', async () => {
    await start('practice');
    const group = screen.getByRole('region', { name: '5為題組' });
    expect(within(group).getByText('另一段題文。').tagName).toBe('P');
    expect(within(group).getByText('第二段。').tagName).toBe('P');
  });

  it('選項是圖：放大按鈕不會選到選項', async () => {
    const { user } = await start('practice');
    await user.click(within(card('4')).getByRole('button', { name: '放大選項 C 的圖' }));
    expect(within(card('4')).getByRole('radio', { name: /^C/ })).not.toBeChecked();
  });

  it('詳解：看答案後才下載；選錯的選項排第一並標出來，圖表寫圖號，連到同主題的題目', async () => {
    const { user } = await start('practice');
    expect(requested()).not.toContain(`solutions/${ID}.json`);
    const q2 = card('2');
    await user.click(within(q2).getByRole('radio', { name: /^C/ }));
    await press(user, within(q2).getByRole('button', { name: '看答案與詳解' }));
    const sol = await within(q2).findByRole('region', { name: '第 2 題詳解' });
    expect(await within(sol).findByText('第2題考什麼')).toBeVisible();
    expect(sol).toHaveTextContent('AI 撰寫・已獨立解題核對');
    expect(sol).toHaveTextContent('圖1：先看圖例。');
    expect(sol).toHaveTextContent('表1：比人口。');
    const wrong = within(sol).getByRole('heading', { name: '其他選項錯在哪' }).parentElement!;
    expect(within(wrong).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['(C) 你選的 C 錯在這裡。', '(A) A 錯在這裡。', '(D) D 錯在這裡。']);
    expect(await within(sol).findByRole('link', { name: '地圖' })).toHaveAttribute('href', '/social/units?unit=geo.Ac');
    // 回報還沒開放，照實寫。
    await user.click(within(sol).getByText(/回報詳解錯誤/));
    expect(sol).toHaveTextContent('「115 學年度社會第 2 題」');
    expect(card('3')).not.toHaveTextContent('本站詳解');
    // 可能會變的資料：過了重查日期的那一筆才提醒。
    await press(user, within(card('3')).getByRole('button', { name: '看答案與詳解' }));
    const facts = (await within(card('3')).findByRole('heading', { name: '可能會變的資料' })).parentElement!;
    const [old, fresh] = within(facts).getAllByRole('listitem');
    expect(old).toHaveTextContent('已經過了預定重查的日期');
    expect(fresh).toHaveTextContent('法條二的規定。（2026-12-01 查證，來源：乙來源）');
    expect(fresh).not.toHaveTextContent('。。');
    expect(fresh).not.toHaveTextContent('重查');
    // 同一卷只下載一次。
    expect(requested().filter((f) => f === `solutions/${ID}.json`)).toHaveLength(1);
  });

  it('還在確認的題目照實寫；詳解下載失敗時題目照常，可以再試', async () => {
    serve({ [`solutions/${ID}.json`]: null });
    const { user } = await start('practice');
    const q4 = card('4');
    await press(user, within(q4).getByRole('button', { name: '看答案與詳解' }));
    expect(await within(q4).findByText('詳解載入失敗，請檢查網路後再試一次。')).toBeInTheDocument();
    expect(q4).toHaveTextContent('正確答案：(B)');
    serve();
    await press(user, within(q4).getByRole('button', { name: '再試一次' }));
    expect(await within(q4).findByText('這一題的詳解還在確認，確認好才會放上來。')).toBeInTheDocument();
  });

  it('非選擇題：紙上作答，看示範答案後自我檢查；勾選留在這台裝置，清除作答時一起清掉', async () => {
    const { user, view } = await start('practice');
    const q5 = card('5');
    expect(within(q5).getByText('請在紙上作答')).toBeInTheDocument();
    expect(q5).toHaveTextContent('不提供官方參考答案');
    expect(within(q5).getByRole('table', { name: '作答表格' })).toHaveTextContent('□甲');
    expect(within(q5).getByText('理由', { selector: 'u' })).toBeInTheDocument();
    expect(q5).not.toHaveTextContent('示範的理由');
    await press(user, within(q5).getByRole('button', { name: '看示範答案與自我檢查' }));
    expect(await within(q5).findByRole('heading', { name: '示範答案' })).toBeInTheDocument();
    expect(q5).toHaveTextContent('勾選（勾選・1 分）甲');
    expect(q5).toHaveTextContent('理由（3 分・20 字以內）因為示範的理由');
    expect(q5).toHaveTextContent('作答表格：兩欄都要填。');
    expect(q5).toHaveTextContent('乙：乙不符合。');
    expect(q5).not.toHaveTextContent('得分');
    const check = within(q5).getByRole('group', { name: '自我檢查' });
    expect(check).toHaveTextContent('做到 0／2 點');
    await user.click(within(check).getByRole('checkbox', { name: '有沒有寫理由？' }));
    expect(check).toHaveTextContent('做到 1／2 點');
    expect(loadSelfChecks(ID)).toEqual({ 5: [1] });
    view.unmount();
    await renderAt(`/social/${ID}`);
    expect(await within(card('5')).findByRole('checkbox', { name: '有沒有寫理由？' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: '清除重來' }));
    await user.click(screen.getByRole('button', { name: '確定清除' }));
    expect(loadSelfChecks(ID)).toEqual({});
  });
});

describe('考試模式', () => {
  it('交卷前沒有篩選與看答案（網址帶篩選也列出整份）；交卷後顯示成績與每題答案', async () => {
    const { user } = await start('exam', '?subject=history');
    expect(screen.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
    expect(screen.queryByRole('region', { name: '篩選題目' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^看(答案|示範)/ })).toBeNull();
    await user.click(within(card('1')).getByRole('radio', { name: /^B/ }));
    await user.click(within(card('2')).getByRole('radio', { name: /^C/ }));
    await user.click(screen.getByRole('button', { name: '交卷' }));
    expect(screen.getByText(/還有 2 題選擇題沒有作答/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '確定交卷' }));
    const heading = screen.getByRole('heading', { name: '交卷結果' });
    expect(heading).toHaveFocus();
    const summary = heading.closest('section')!;
    expect(summary).toHaveTextContent('單選題2／8');
    expect(summary).toHaveTextContent('答對 1／4 題，未答 2 題');
    expect(summary).toHaveTextContent('非選擇題 4 分在紙上作答');
    expect(loadSocialAttempt(ID)?.result).toEqual({ earned: 2, autoMax: 8 });
    // 交卷後網址帶的篩選生效，可以拿來檢討。
    expect(card('1')).toHaveTextContent('答對');
    // 答對的詳解先收起來；非選擇題直接打開。
    expect((await within(card('1')).findByText('第1題考什麼')).closest('details')).not.toHaveAttribute('open');
    expect((await within(card('5')).findByRole('heading', { name: '示範答案' })).closest('details')).toHaveAttribute('open');
    await user.click(screen.getByRole('button', { name: /^篩選：/ }));
    await user.click(within(screen.getByRole('group', { name: '分科' })).getByRole('radio', { name: '全部' }));
    expect(card('4')).toHaveTextContent('未作答');
    expect((await within(card('2')).findByText('第2題考什麼')).closest('details')).toHaveAttribute('open');
    expect(screen.getAllByRole('button', { name: /^第 2 題，答錯/ }).length).toBeGreaterThan(0);
  });

  it('重新打開可以接著寫', async () => {
    const { user, view } = await start('exam');
    await user.click(within(card('3')).getByRole('radio', { name: /^D/ }));
    view.unmount();
    await renderAt(`/social/${ID}`);
    expect(await screen.findByText(/已接續上次的作答進度（考試模式，已答 1 題）/)).toBeInTheDocument();
    expect(within(card('3')).getByRole('radio', { name: /^D/ })).toBeChecked();
  });
});

describe('依主題挑歷屆題', () => {
  it('清單：依分科列出全部主題與題數，沒考過的照實寫', async () => {
    const user = userEvent.setup();
    await renderAt('/social/units');
    expect(await screen.findByRole('link', { name: /^歷史主題/ })).toHaveTextContent('2 題');
    await user.click(screen.getByRole('radio', { name: '地理' }));
    expect(screen.getByRole('link', { name: /^地圖/ })).toHaveAttribute('href', '/social/units?unit=geo.Ac');
    expect(screen.getByText('沒考過的主題').closest('li')).toHaveTextContent('國中範圍這五年沒有考');
    expect(screen.queryByRole('link', { name: /沒考過的主題/ })).toBeNull();
  });

  it('同一主題跨年度：題號一樣也分開作答，詳解各讀各的；可以篩選與重做', async () => {
    const user = userEvent.setup();
    const view = await renderAt('/social/units?unit=geo.Ac');
    expect(await screen.findByRole('heading', { level: 1, name: '地圖' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['115 學年度3 題', '114 學年度1 題']);
    expect(screen.getByRole('region', { name: '114 年 2-3為題組' })).toHaveTextContent('這個主題有 2 題中的 1 題');
    expect(document.getElementById('sq-114-3')).toBeNull();
    const q = card('114-2');
    expect(within(q).getByRole('heading', { level: 3, name: '114 年第 2 題' })).toBeInTheDocument();
    await user.click(within(q).getByRole('radio', { name: /^B/ }));
    expect(within(card('115-2')).getByRole('radio', { name: /^B/ })).not.toBeChecked();
    await press(user, within(q).getByRole('button', { name: '看答案與詳解' }));
    expect(await within(q).findByText('114 的重點。')).toBeInTheDocument();
    expect(requested()).not.toContain(`solutions/${ID}.json`);
    expect(screen.getByText('這個主題的歷屆題看過 1／4 題・單選答對 1／1 題')).toBeInTheDocument();
    expect(loadSocialAttempt(UNIT_ATTEMPT_ID)).toMatchObject({ answers: { '114-2': 'B' }, revealed: ['114-2'] });
    // 難度：第 4 題 70%（易）。
    await user.click(screen.getByRole('radio', { name: '易' }));
    expect(screen.getByText(/列出 4 題中的 1 題/)).toBeInTheDocument();
    expect(card('115-4')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '114' }));
    expect(screen.getByText('沒有符合條件的題目。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '列出全部題目' }));
    // 重新打開還在；清單顯示進度。
    view.unmount();
    const list = await renderAt('/social/units?subject=geography');
    expect(await screen.findByRole('link', { name: /^地圖/ })).toHaveTextContent('歷屆題看過 1／4 題');
    list.unmount();
    await renderAt('/social/units?unit=geo.Ac');
    expect(await within(card('114-2')).findByText('答對')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重做這個主題' }));
    await user.click(screen.getByRole('button', { name: '確定清除' }));
    expect(card('114-2')).not.toHaveTextContent('正確答案');
    expect(loadSocialAttempt(UNIT_ATTEMPT_ID)).toMatchObject({ answers: {}, revealed: [] });
  });

  it('重做只清這個主題的題目；最後一個主題沒有「下一個」；代碼不對有說明', async () => {
    const user = userEvent.setup();
    const view = await renderAt('/social/units?unit=his.Da');
    await press(user, within(await screen.findByRole('article', { name: '115 年第 5 題' })).getByRole('button', { name: /^看示範/ }));
    await user.click(await screen.findByRole('checkbox', { name: '有沒有勾甲？' }));
    expect(screen.queryByRole('link', { name: /^下一個主題/ })).toBeNull();
    view.unmount();
    const other = await renderAt('/social/units?unit=geo.Ac');
    await press(user, within(await screen.findByRole('article', { name: '115 年第 2 題' })).getByRole('button', { name: /^看答案/ }));
    await user.click(screen.getByRole('button', { name: '重做這個主題' }));
    await user.click(screen.getByRole('button', { name: '確定清除' }));
    expect(loadSocialAttempt(UNIT_ATTEMPT_ID)?.revealed).toEqual(['115-5']);
    expect(loadSelfChecks(UNIT_ATTEMPT_ID)).toEqual({ '115-5': [0] });
    other.unmount();
    await renderAt('/social/units?unit=geo.Zz');
    expect(await screen.findByRole('heading', { name: '找不到這個主題' })).toBeInTheDocument();
  });
});

it('卷子代號不對：找不到這份卷子，不發請求', async () => {
  await renderAt('/social/gsat-115');
  expect(await screen.findByRole('heading', { name: '找不到這份卷子' })).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it('合併儲存格：被蓋掉的格子不畫', () => {
  const [table] = MINI_SOCIAL.sections[0]!.groups[1]!.tables;
  expect(tableCells(table!).map((row) => row.map((c) => [c.text, c.rowSpan, c.colSpan]))).toEqual([
    [['區域', 2, 1], ['人口', 1, 2]],
    [['男', 1, 1], ['女', 1, 1]],
    [['北', 1, 1], ['10', 1, 1], ['20', 1, 1]],
  ]);
});
