/** 國綜歷屆試題頁面：列表與搜尋、練習模式、部分給分、選文面板、語譯與補註時機、打字作答與自評、已移除的選文、考試模式、主題題組。 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { setDesktopViewport } from '../../test/viewport';
import { loadChineseAttempt, chineseSelfScores } from './attempt';
import ChineseLandingPage from './ChineseLandingPage';
import ChinesePaperPage from './ChinesePaperPage';
import ChineseUnitPage from './ChineseUnitPage';
import { MINI_114, MINI_115, MINI_INDEX, MINI_SEARCH, MINI_SOLUTIONS } from './testFixtures';

const ID = MINI_115.id;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
let solutionsOk = true;
let requested: string[] = [];

async function renderAt(path: string) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/chinese" element={<ChineseLandingPage />} />
          <Route path="/chinese/:paperId" element={<ChinesePaperPage />} />
          <Route path="/chinese/units/:unit" element={<ChineseUnitPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  return view;
}

function card(label: string): HTMLElement {
  const el = document.getElementById(`zq-${label}`);
  if (!el) throw new Error(`找不到第 ${label} 題`);
  return el;
}
const labels = () => [...document.querySelectorAll('[id^="zq-"]')].map((e) => e.id.slice(3));
const option = (label: string, letter: string, role: 'radio' | 'checkbox' = 'radio') => within(card(label)).getByRole(role, { name: new RegExp(`^${letter}`) });
/** 看答案、交卷會碰到 use()，點擊一律用 await act 包住（理由同自然科頁面的測試）。真實的鍵盤與滑鼠操作在 tests/chinese.spec.ts。 */
const click = (el: Element) => act(async () => void fireEvent.click(el));
const type = (el: Element, value: string) => act(async () => void fireEvent.change(el, { target: { value } }));
const reveal = (label: string) => click(within(card(label)).getByRole('button', { name: '看答案' }));

async function start(mode: 'practice' | 'exam', search = '') {
  const view = await renderAt(`/chinese/${ID}${search}`);
  expect(await screen.findByRole('heading', { level: 1, name: MINI_115.title })).toBeInTheDocument();
  if (mode === 'exam') await click(screen.getByRole('radio', { name: /考試模式/ }));
  await click(screen.getByRole('button', { name: '開始作答' }));
  return view;
}

beforeEach(() => {
  solutionsOk = true;
  requested = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requested.push(url);
      if (url.endsWith('/chinese/index.json')) return json(MINI_INDEX);
      if (url.endsWith('/chinese/search.json')) return json({ version: 'test', rows: MINI_SEARCH });
      if (url.endsWith(`/chinese/${ID}.json`)) return json(MINI_115);
      if (url.endsWith(`/chinese/${MINI_114.id}.json`)) return json(MINI_114);
      const sol = /\/chinese\/solutions\/(.+)\.json$/.exec(url);
      if (sol && solutionsOk) return json({ version: 'test', id: sol[1], ...MINI_SOLUTIONS });
      return new Response('not found', { status: 404 });
    }),
  );
});
afterEach(() => clearDataCache());

describe('/chinese 列表', () => {
  it('卷子、進度、已移除的篇數、依主題挑歷屆題', async () => {
    const view = await start('practice');
    await click(option('1', 'B'));
    view.unmount();
    await renderAt('/chinese');
    const link = await screen.findByRole('link', { name: /^115 國綜/ });
    expect(link).toHaveAttribute('href', `/chinese/${ID}`);
    expect(link).toHaveTextContent('作答中・1／4 題');
    expect(link).toHaveTextContent('1 篇選文已移除');
    const unit = screen.getByRole('link', { name: /^白話散文與小說/ });
    expect(unit).toHaveAttribute('href', '/chinese/units/prose_fiction');
    expect(unit).toHaveTextContent('4 題');
  });
  it('開始打字才下載搜尋資料；結果連到那一題，直接開始練習', async () => {
    const view = await renderAt('/chinese');
    const box = await screen.findByRole('searchbox', { name: '搜尋題目與選文' });
    expect(requested.some((u) => u.includes('search.json'))).toBe(false);
    await type(box, '林某');
    const hit = await screen.findByRole('link', { name: /115 國綜 第 2–4 題/ });
    expect(hit).toHaveAttribute('href', `/chinese/${ID}?item=2`);
    await type(box, '找不到的字');
    expect(await screen.findByText(/^找不到「找不到的字」/)).toBeInTheDocument();
    view.unmount();
    await renderAt(`/chinese/${ID}?item=2`);
    await waitFor(() => expect(card('2')).toHaveFocus());
  });
  it('從搜尋進來只看不答：不留紀錄，也可以改選作答方式；作答後才存', async () => {
    const view = await renderAt(`/chinese/${ID}?item=2`);
    await waitFor(() => expect(card('2')).toHaveFocus());
    expect(loadChineseAttempt(ID)).toBeNull();
    await click(screen.getByRole('button', { name: '改選作答方式' }));
    expect(screen.getByRole('radio', { name: /考試模式/ })).toBeInTheDocument();
    view.unmount();
    expect(loadChineseAttempt(ID)).toBeNull();
    await renderAt(`/chinese/${ID}?item=2`);
    await click(option('2', 'B'));
    expect(loadChineseAttempt(ID)?.answers).toEqual({ '2': 'B' });
    expect(screen.queryByRole('button', { name: '改選作答方式' })).toBeNull();
  });
  it('本站補註的作者：搜尋得到，結果不寫出來', async () => {
    await renderAt('/chinese');
    await type(await screen.findByRole('searchbox', { name: '搜尋題目與選文' }), '王某');
    const hit = await screen.findByRole('link', { name: /115 國綜 第 2–4 題/ });
    expect(hit).toHaveTextContent('符合本站補註的作者或作品');
    expect(hit).not.toHaveTextContent('王某');
  });
});

describe('練習模式', () => {
  it('看答案前不下載詳解；看答案後鎖住，顯示全國答對率、難度、主題與詳解', async () => {
    await start('practice');
    await click(option('1', 'A'));
    expect(card('1')).not.toHaveTextContent('答對率');
    expect(requested.some((u) => u.includes('/solutions/'))).toBe(false);
    await reveal('1');
    const q = card('1');
    expect(q).toHaveFocus();
    expect(within(q).getByText('答錯')).toBeInTheDocument();
    expect(q).toHaveTextContent('全國答對率 80%（官方統計）・穩定基礎・主題：字音字形字義');
    expect(await within(q).findByText('第1題的關鍵')).toBeInTheDocument();
    expect(q).toHaveTextContent('AI 撰寫・已由第二次獨立解題核對');
    expect(within(q).getByText('每個選項').parentElement).toHaveTextContent('(B)答案選項B的理由');
    expect(option('1', 'B')).toBeDisabled();
  });

  it('多選依選項給部分分：漏一個選項得 2.4 分，標出漏選', async () => {
    await start('practice');
    await click(option('3', 'A', 'checkbox'));
    await reveal('3');
    expect(card('3')).toHaveTextContent('部分給分得分 2.4／4（錯 1 個選項）正確答案：(A)(C)');
    expect(card('3')).toHaveTextContent('全國得分率 50%');
    expect(card('3')).toHaveTextContent('答案，漏選');
  });

  it('缺字用部件說明，表格、欄名選項、詩的分行與註釋都在；沒有露出標記', async () => {
    await start('practice');
    expect(screen.getByRole('table')).toHaveTextContent('賣豆花');
    expect(option('5', 'A').closest('label')).toHaveTextContent('人我物石');
    expect(screen.getByText('江水的聲音。')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('一葉知秋至');
    expect(document.body.textContent).not.toMatch(/\[\[|<box>|<u>/);
  });

  it('已移除的選文：只留出處，題目上面寫明，題目照常可以作答', async () => {
    await start('practice');
    expect(card('5')).toHaveTextContent('這一題用到的選文已移除，請對照官方試題作答。');
    expect(card('5')).toHaveTextContent('選文已移除，請看官方試題。');
    expect(card('5')).toHaveTextContent('出處：改寫自林某〈河邊〉');
    await click(option('5', 'B'));
    await reveal('5');
    expect(within(card('5')).getByText('答對')).toBeInTheDocument();
  });

  it('手機：「看選文」打開面板；題目說的「第二段」直接打開到那一段', async () => {
    await start('practice');
    const [button] = screen.getAllByRole('button', { name: '看選文' });
    await click(button!);
    const sheet = await screen.findByRole('dialog', { name: '第 2–4 題的選文' });
    expect(sheet).toHaveTextContent('老榕樹');
    await click(within(sheet).getByRole('button', { name: /關閉/ }));
    await click(within(card('2')).getByRole('button', { name: '看「第二段」' }));
    const again = await screen.findByRole('dialog', { name: '第 2–4 題的選文' });
    await waitFor(() => expect(document.activeElement).toHaveTextContent('攤子搬走了'));
    expect(again).toContainElement(document.activeElement as HTMLElement);
  });

  it('桌機：選文在左欄，「第二段」把焦點移到左欄那一段，不開面板', async () => {
    setDesktopViewport();
    await start('practice');
    await click(within(card('2')).getByRole('button', { name: '看「第二段」' }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent('攤子搬走了'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('桌機：依據指到沒有段號的選文，整篇標出來並移過去；「回到第 3 題」回到剛才的按鈕', async () => {
    setDesktopViewport();
    await start('practice');
    await reveal('3');
    const button = await within(card('3')).findByRole('button', { name: '看乙文' });
    button.focus();
    await click(button);
    const poem = screen.getByRole('region', { name: '乙文' });
    await waitFor(() => expect(poem).toHaveFocus());
    expect(poem).toHaveClass('bg-primary-soft');
    await click(within(poem).getByRole('button', { name: '回到第 3 題' }));
    expect(button).toHaveFocus();
  });

  it('手機：依據指到沒有段號的選文，面板捲到那一篇', async () => {
    await start('practice');
    await reveal('3');
    await click(await within(card('3')).findByRole('button', { name: '看乙文' }));
    const sheet = await screen.findByRole('dialog', { name: '第 2–4 題的選文' });
    await waitFor(() => expect(within(sheet).getByRole('region', { name: '乙文' })).toHaveFocus());
  });

  it('篩選後只看得到一題，也要整組都看過答案才有語譯與補註的作者', async () => {
    await start('practice', '?type=multi');
    expect(labels()).toEqual(['3']);
    await reveal('3');
    expect(await within(card('3')).findByText('第3題的關鍵')).toBeInTheDocument();
    expect(screen.queryByText('語譯與詞語解釋')).toBeNull();
    expect(document.body).not.toHaveTextContent('王某');
  });

  it('空的方框與波浪底線有名稱給報讀；選項群組的名稱有題幹', async () => {
    await start('practice');
    const group = screen.getByRole('radiogroup', { name: '第 5 題：方框內與波浪底線處，依據下表，正確的是：' });
    expect(within(group).getByRole('radio', { name: /^D.*方框\s*的葉/ })).toBeInTheDocument();
  });

  it('語譯與本站補註的作者：這篇選文的題目都看過答案才出現', async () => {
    await start('practice');
    expect(document.body).not.toHaveTextContent('王某');
    await reveal('2');
    await reveal('3');
    expect(document.body).not.toHaveTextContent('王某');
    expect(screen.queryByText('語譯與詞語解釋')).toBeNull();
    await reveal('4');
    expect(await screen.findByText('語譯與詞語解釋')).toBeInTheDocument();
    expect(document.body).toHaveTextContent('作者：王某・作品：〈秋〉（題本沒有印，本站補註）');
  });

  it('非選擇題：打字算字數，超過會說明；看答案後鎖住，對照給分點自評，可以取消', async () => {
    const view = await start('practice');
    const box = () => within(card('4')).getByRole('textbox');
    expect(card('4')).toHaveTextContent('（1）4 分・作答字數：10字以內・不可抄錄原文');
    await type(box(), '秋天來了，天氣變得很涼快');
    expect(card('4')).toHaveTextContent('12／10 字，超過字數');
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    await type(box(), '秋天來了');
    expect(card('4')).toHaveTextContent('4／10 字');
    await reveal('4');
    expect(box()).toHaveAttribute('readonly');
    await click(await within(card('4')).findByRole('checkbox', { name: /寫出秋天/ }));
    expect(card('4')).toHaveTextContent('你寫的：秋天來了');
    expect(card('4')).toHaveTextContent('自評 3／4 分');
    expect(chineseSelfScores.load(ID)).toEqual({ '4': { score: 3, picks: [0] } });
    view.unmount();
    await renderAt(`/chinese/${ID}`);
    expect(await within(card('4')).findByRole('checkbox', { name: /寫出秋天/ })).toBeChecked();
    expect(box()).toHaveValue('秋天來了');
    await click(within(card('4')).getByRole('button', { name: '取消自評' }));
    expect(card('4')).toHaveTextContent('還沒自評');
  });

  it('篩選：題型與難度；沒有題目時可以列出全部', async () => {
    setDesktopViewport();
    await start('practice');
    await click(screen.getByRole('radio', { name: '多選題' }));
    expect(labels()).toEqual(['3']);
    expect(screen.getByText('這裡列出 3 題中的 1 題')).toBeInTheDocument();
    await click(screen.getByRole('radio', { name: '穩定基礎' }));
    expect(labels()).toEqual([]);
    await click(screen.getByRole('button', { name: '列出全部題目' }));
    expect(labels()).toHaveLength(5);
  });

  it('詳解上次沒載到：看下一題答案時自動重試，前一題也補上', async () => {
    solutionsOk = false;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await start('practice');
    await reveal('1');
    expect(await within(card('1')).findByText(/詳解暫時載入失敗/)).toBeInTheDocument();
    solutionsOk = true;
    await reveal('5');
    expect(await within(card('5')).findByText('第5題的關鍵')).toBeInTheDocument();
    expect(within(card('1')).getByText('第1題的關鍵')).toBeInTheDocument();
    log.mockRestore();
  });

  it('沒有獨立核對過的題目照實寫，有爭議的說明給學生看', async () => {
    await start('practice');
    await reveal('5');
    await waitFor(() => expect(card('5')).toHaveTextContent('AI 撰寫・答案與官方相同'));
    expect(card('5')).toHaveTextContent('兩次獨立解題都漏選');
    expect(card('5')).not.toHaveTextContent('已由第二次獨立解題核對');
  });

  it('詳解載入失敗：題目與批改照常，只有詳解區說明', async () => {
    solutionsOk = false;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await start('practice');
    await click(option('1', 'B'));
    await reveal('1');
    expect(await within(card('1')).findByText(/詳解暫時載入失敗/)).toBeInTheDocument();
    expect(within(card('1')).getByText('答對')).toBeInTheDocument();
    solutionsOk = true;
    await click(within(card('1')).getByRole('button', { name: '再試一次' }));
    expect(await within(card('1')).findByText('第1題的關鍵')).toBeInTheDocument();
    log.mockRestore();
  });
});

describe('考試模式', () => {
  it('交卷前不能看答案也不能篩選；交卷後有分數、全國平均，可以只看沒拿滿分的', async () => {
    await start('exam', '?type=multi');
    expect(labels()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: '看答案' })).toBeNull();
    expect(screen.queryByRole('region', { name: '篩選題目' })).toBeNull();
    await click(option('1', 'B'));
    await click(option('3', 'A', 'checkbox'));
    await click(screen.getByRole('button', { name: '交卷' }));
    await click(screen.getByRole('button', { name: '確定交卷' }));
    expect(screen.getByRole('heading', { name: '交卷結果' })).toHaveFocus();
    const result = screen.getByRole('region', { name: '交卷結果' });
    expect(result).toHaveTextContent('4.4／10');
    expect(result).toHaveTextContent('全對 1／4 題，未答 2 題');
    // 0.8×2×3＋0.5×4＝6.8，取整數。
    expect(result).toHaveTextContent('全國平均約 7 分');
    expect(result).toHaveTextContent('已評 0／1 題');
    // 交卷後先看到整份：網址上原本的篩選不帶進來。
    expect(labels()).toHaveLength(5);
    const table = within(result).getByRole('table', { name: '逐題結果', hidden: true });
    expect(within(table).getByRole('row', { name: /^4 非選擇/, hidden: true })).toHaveTextContent('沒打字');
  });

  it('成績裡的題號連到被篩掉的題目：先列出全部再跳過去', async () => {
    setDesktopViewport();
    await start('exam');
    await click(screen.getByRole('button', { name: '交卷' }));
    await click(screen.getByRole('button', { name: '確定交卷' }));
    await click(screen.getByRole('radio', { name: '多選題' }));
    expect(labels()).toEqual(['3']);
    await click(within(screen.getByRole('region', { name: '交卷結果' })).getByRole('link', { name: '第 4 題' }));
    expect(labels()).toHaveLength(5);
    await waitFor(() => expect(card('4')).toHaveFocus());
    expect(screen.getByRole('radio', { name: '多選題' })).not.toBeChecked();
  });

  it('清除作答後篩選也清掉', async () => {
    setDesktopViewport();
    await start('practice');
    await click(screen.getByRole('radio', { name: '多選題' }));
    await click(screen.getByRole('button', { name: '清除作答紀錄' }));
    await click(screen.getByRole('button', { name: '確定清除' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    await click(screen.getByRole('button', { name: '開始作答' }));
    expect(labels()).toHaveLength(5);
  });

  it('按開始作答後，焦點在頁首（和其他科相同），從第一題的開頭看起', async () => {
    await start('exam');
    expect(screen.getByRole('heading', { level: 1, name: '115 國綜' })).toHaveFocus();
  });
});

describe('主題題組', () => {
  it('直接開始練習，各年度的題目排在一起，詳解對得上年度', async () => {
    await renderAt('/chinese/units/prose_fiction');
    await waitFor(() => expect(labels()).toEqual(['115-2', '115-3', '114-2', '114-3']));
    expect(screen.getByRole('heading', { level: 3, name: '第 3 題' })).toBeInTheDocument();
    expect(card('114-2')).toHaveTextContent('114 學年度第 2 題');
    await click(option('114-2', 'B'));
    await reveal('114-2');
    expect(await within(card('114-2')).findByText('第2題的關鍵')).toBeInTheDocument();
    expect(within(card('114-2')).getByRole('button', { name: '看甲文第 2 段' })).toBeInTheDocument();
  });
  it('沒有這個主題、卷子代號不對：說明並給回列表的連結', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = await renderAt('/chinese/units/nope');
    expect(await screen.findByRole('heading', { name: '找不到這個主題的題目' })).toBeInTheDocument();
    view.unmount();
    await renderAt('/chinese/gsat-chinese-999');
    expect(await screen.findByRole('heading', { name: '找不到這份卷子' })).toBeInTheDocument();
    log.mockRestore();
  });
});
