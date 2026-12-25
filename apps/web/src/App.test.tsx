/**
 * 路由與版面：每個 modules.ts 列出的頁面都要能載入（按需載入的 chunk 對得上），標題要正確，
 * 未知路徑要顯示 404 頁而不是空白。完整的瀏覽器檢查（console error、手機溢出）在 tests/smoke.spec.ts。
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { clearDataCache } from './data/client';
import { PAGES, documentTitle, isDevPage, isPageEnabled, practiceHubGroups } from './modules';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // 首頁會打 /api/health；路由測試不關心結果，給一個永遠不回應的 fetch，避免測試結束後才更新狀態。
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});

/** 歷屆試題各分頁的頁首都寫「歷屆試題」，科目只給讀屏（分頁標題 document.title 不變）。 */
const EXAM_TAB_H1: Record<string, RegExp> = { '/math': /^歷屆試題\s*：學測數學$/, '/chinese': /^歷屆試題\s*：國文歷屆試題$/, '/social': /^歷屆試題\s*：社會歷屆試題$/, '/science': /^歷屆試題\s*：自然歷屆試題$/, '/mock': /^歷屆試題\s*：模擬考$/ };

describe('路由', () => {
  for (const page of PAGES) {
    it(`${page.path} 顯示「${page.title}」`, async () => {
      renderAt(page.path);
      // 逾時放寬到 5 秒：完成的模組（/words 約百 KB）第一次按需載入要先轉譯一大串模組，
      // 整套平行跑時偶爾超過預設的 1 秒，變成和程式無關的偶發失敗。
      // 首頁的標題是「現在先做的事」：全新的瀏覽器是每日學習（features/home/nextSteps.ts）。
      const name = page.path === '/' ? /^先學\s*幾個新單字$/ : (EXAM_TAB_H1[page.path] ?? page.title);
      const h1 = await screen.findByRole('heading', { level: 1, name }, { timeout: 5000 });
      expect(document.title).toBe(documentTitle(page));
      // 「開發中」標記與說明橫幅只出現在還沒完成的模組（status: 'dev'）。
      const titleRow = h1.parentElement;
      if (!titleRow) throw new Error('標題沒有外層元素');
      if (isDevPage(page)) {
        expect(within(titleRow).getByText('開發中')).toBeInTheDocument();
        expect(screen.getByText(/這個模組還在開發中/)).toBeInTheDocument();
      } else {
        expect(within(titleRow).queryByText('開發中')).not.toBeInTheDocument();
        expect(screen.queryByText(/這個模組還在開發中/)).not.toBeInTheDocument();
      }
    });
  }

  it('未知路徑顯示找不到頁面', async () => {
    renderAt('/no-such-page');
    expect(await screen.findByRole('heading', { level: 1, name: '找不到這個頁面' })).toBeInTheDocument();
  });
});

describe('版面', () => {
  it('側邊欄（展開每一組）與選單到得了所有頁面，目前頁面標示為 current', async () => {
    const user = userEvent.setup();
    renderAt('/cloze');
    await screen.findByRole('heading', { level: 1, name: '綜合測驗' });
    // 側邊欄與手機底部導覽都叫「主要導覽」（同時只會顯示一個，靠 CSS 切換）；第一個是側邊欄。
    const [sidebar] = screen.getAllByRole('navigation', { name: '主要導覽' });
    if (!sidebar) throw new Error('找不到側邊欄');
    expect(within(sidebar).getByRole('link', { name: '綜合測驗' })).toHaveAttribute('aria-current', 'page');
    const found = new Set<string>();
    const collect = () => within(sidebar).getAllByRole('link').forEach((a) => found.add(a.getAttribute('href') ?? ''));
    collect();
    for (const name of ['寫作', '歷屆試題', '選單']) {
      await user.click(within(sidebar).getByRole('button', { name }));
      collect();
    }
    // 學習助手的開關關著（沒有 Provider＝功能全關）：導覽不列它（docs/design/learning-assistant.md §5.1）。
    expect([...found].sort()).toEqual(PAGES.filter((p) => isPageEnabled(p, { assistant: false })).map((p) => p.path).sort());
  });

  it('題型練習的入口頁列出六種題型與寫作一組，手機到這些頁只有這條路；題庫讀不到也一樣', async () => {
    // 前面的路由測試留下永遠不回應的索引請求，先清掉快取。
    clearDataCache();
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))));
    // use() 等的資料要在 act 裡落定，React 才會接著 render。
    await act(async () => {
      renderAt('/practice');
    });
    await screen.findByText('資料載入失敗', {}, { timeout: 5000 });
    const main = screen.getByRole('main');
    const hrefs = within(main).getAllByRole('link').map((a) => a.getAttribute('href'));
    const wanted = practiceHubGroups({ assistant: false }).flatMap((g) => g.items.map((i) => i.path));
    expect(wanted.length).toBeGreaterThanOrEqual(9);
    expect(hrefs).toEqual(expect.arrayContaining(wanted));
    // 開關關著時沒有學習助手與國寫範文。
    expect(hrefs.filter((h) => h === '/assistant' || h === '/zh-writing')).toEqual([]);
  });

  it('手機的選單：設定、關於、主題；Esc 關閉並把焦點還給按鈕，選一頁會換頁並關閉', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await screen.findByRole('heading', { level: 1, name: /^先學/ }, { timeout: 5000 });
    // 第一個 header 是手機的頂端列（桌機用 CSS 藏起來），其他是頁首。
    const topBar = () => screen.getAllByRole('banner')[0] as HTMLElement;
    const button = within(topBar()).getByRole('button', { name: '選單' });
    await user.click(button);
    const list = within(topBar()).getByRole('list', { name: '選單' });
    expect(within(list).getByRole('link', { name: '關於' })).toHaveAttribute('href', '/about');
    expect(within(list).getByRole('button', { name: /^切換為深色主題/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('list', { name: '選單' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.click(screen.getByRole('link', { name: '設定' }));
    expect(await screen.findByRole('heading', { level: 1, name: '設定' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: '選單' })).not.toBeInTheDocument();
  });

  it.each(['/exams', '/math', '/chinese', '/social', '/science', '/mock'])('%s 的頁首有英文、數學、國文、社會、自然、模擬考六個分頁，目前那一個是 current', async (path) => {
    renderAt(path);
    const tabs = await screen.findByRole('navigation', { name: '歷屆試題的科目' }, { timeout: 5000 });
    expect(within(tabs).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/exams', '/math', '/chinese', '/social', '/science', '/mock']);
    expect(within(tabs).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.getAttribute('href'))).toEqual([path]);
  });
});
