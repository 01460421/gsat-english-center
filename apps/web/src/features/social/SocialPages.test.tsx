/** 社會歷屆試題頁面：列表進度、練習模式（看答案、篩選、放大圖）、考試模式與交卷成績、非選擇題說明、續作。 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import SocialLandingPage from './SocialLandingPage';
import SocialPaperPage from './SocialPaperPage';
import { loadSocialAttempt } from './attempt';
import { tableCells } from './components/Media';
import { MINI_SOCIAL, MINI_SOCIAL_INDEX } from './testFixtures';

const ID = MINI_SOCIAL.id;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

async function renderAt(path: string) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/social" element={<SocialLandingPage />} />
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

async function start(mode: 'practice' | 'exam', search = '') {
  const user = userEvent.setup();
  const view = await renderAt(`/social/${ID}${search}`);
  expect(await screen.findByRole('heading', { level: 1, name: MINI_SOCIAL.title })).toBeInTheDocument();
  if (mode === 'exam') await user.click(screen.getByRole('radio', { name: /考試模式/ }));
  await user.click(screen.getByRole('button', { name: '開始作答' }));
  return { user, view };
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/social/index.json')) return json(MINI_SOCIAL_INDEX);
      if (url.endsWith(`/social/${ID}.json`)) return json(MINI_SOCIAL);
      return new Response('not found', { status: 404 });
    }),
  );
});
afterEach(() => clearDataCache());

describe('/social 列表', () => {
  it('列出卷子與進度，照實寫沒有詳解', async () => {
    const { user, view } = await start('practice');
    await user.click(within(card('1')).getByRole('radio', { name: /^B/ }));
    view.unmount();
    await renderAt('/social');
    const link = await screen.findByRole('link', { name: /^115 社會/ });
    expect(link).toHaveAttribute('href', `/social/${ID}`);
    expect(link).toHaveTextContent('作答中・單選 1／4 題');
    expect(screen.getByText('目前還沒有詳解。')).toBeInTheDocument();
  });
});

describe('練習模式', () => {
  it('作答前不露答案；看答案後鎖住、顯示對錯與全國答對率，焦點留在題目', async () => {
    const { user } = await start('practice');
    const q2 = card('2');
    expect(q2).not.toHaveTextContent('答對率');
    await user.click(within(q2).getByRole('radio', { name: /^A/ }));
    await user.click(within(q2).getByRole('button', { name: '看答案' }));
    expect(within(q2).getByText('答錯')).toBeInTheDocument();
    expect(within(q2).getByText(/正確答案/).parentElement).toHaveTextContent('正確答案：(B)');
    expect(q2).toHaveTextContent('全國答對率 35%（官方統計），難度：難。這一題還沒有詳解。');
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
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.endsWith(`/social/${ID}.json`) ? json(paper) : json(MINI_SOCIAL_INDEX))));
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

  it('非選擇題：紙上作答、附作答表格，沒有看答案的按鈕也沒有參考答案', async () => {
    await start('practice');
    const q5 = card('5');
    expect(within(q5).getByText('請在紙上作答')).toBeInTheDocument();
    expect(q5).toHaveTextContent('不提供官方參考答案');
    expect(within(q5).getByRole('table', { name: '作答表格' })).toHaveTextContent('□甲');
    expect(within(q5).getByText('理由', { selector: 'u' })).toBeInTheDocument();
    expect(within(q5).queryByRole('button')).toBeNull();
  });
});

describe('考試模式', () => {
  it('交卷前沒有篩選與看答案（網址帶篩選也列出整份）；交卷後顯示成績與每題答案', async () => {
    const { user } = await start('exam', '?subject=history');
    expect(screen.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
    expect(screen.queryByRole('region', { name: '篩選題目' })).toBeNull();
    expect(screen.queryByRole('button', { name: '看答案' })).toBeNull();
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
    await user.click(screen.getByRole('button', { name: /^篩選：/ }));
    await user.click(within(screen.getByRole('group', { name: '分科' })).getByRole('radio', { name: '全部' }));
    expect(card('4')).toHaveTextContent('未作答');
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
