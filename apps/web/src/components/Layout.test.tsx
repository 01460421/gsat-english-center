/**
 * 桌機殼層（components/Layout.tsx，設計文件 §3）：側邊欄的收合（只在有滑鼠的裝置）、[ 與 ? 快捷鍵、工作區路由的自動收合、
 * 目前位置、帳號選單，以及手機（< lg）上這些都不作用。路由與頁面的完整測試在 App.test.tsx。
 */
import { FOUNDATION_OPEN } from '../features/study/open';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetHotkeysForTests } from '../lib/hotkeys';
import { useTimedSession } from '../lib/timedSession';
import { setDesktopViewport } from '../test/viewport';
import { SessionProvider } from '../lib/api';
import { FEATURES_ON, mockApi, signedInMe } from '../features/account/testing';
import { Layout } from './Layout';

afterEach(() => resetHotkeysForTests());

function Page() {
  return (
    <>
      <h1>測試頁</h1>
      <label>
        搜尋
        <input />
      </label>
      <Link to="/writing/essay/gsat-115">去寫作文</Link>
      <Link to="/">回首頁</Link>
    </>
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<Page />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const sidebar = () => document.querySelector('aside[data-sidebar]');
const main = () => document.getElementById('main');

/**
 * 可以手動切換的 (min-width: 64rem)：happy-dom 的 setViewport 從桌機縮到手機時，matches 會變但不發 change 事件
 * （放大時會發），測「縮到 < lg 再放大」要自己發。其他查詢照 happy-dom。
 */
function controllableLg() {
  let desktop = true;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const original = window.matchMedia.bind(window);
  vi.stubGlobal('matchMedia', (query: string) => {
    if (query !== '(min-width: 64rem)') return original(query);
    return {
      media: query,
      get matches() {
        return desktop;
      },
      addEventListener: (_type: string, l: (e: MediaQueryListEvent) => void) => listeners.add(l),
      removeEventListener: (_type: string, l: (e: MediaQueryListEvent) => void) => listeners.delete(l),
    } as unknown as MediaQueryList;
  });
  return {
    set(value: boolean) {
      desktop = value;
      for (const l of [...listeners]) l({ matches: value } as MediaQueryListEvent);
    },
  };
}

/** 觸控為主的裝置：(pointer: fine) 不成立，其他查詢照 happy-dom。 */
function emulateTouchOnly() {
  const original = window.matchMedia.bind(window);
  vi.stubGlobal('matchMedia', (query: string) => {
    const mql = original(query);
    if (query !== '(pointer: fine)') return mql;
    return { matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList;
  });
}

describe('桌機側邊欄', () => {
  const sideNav = () => within(sidebar() as HTMLElement).getByRole('navigation', { name: '主要導覽' });

  it('7 項；目前頁所在的組自動展開，按另一組改開那一組，再按一次收起來', async () => {
    const user = userEvent.setup();
    setDesktopViewport();
    renderAt('/cloze');
    const nav = sideNav();
    const practice = within(nav).getByRole('button', { name: '題型練習' });
    expect(practice).toHaveAttribute('aria-expanded', 'true');
    expect(within(document.getElementById(practice.getAttribute('aria-controls') ?? '') as HTMLElement).getAllByRole('link').map((a) => a.textContent)).toEqual([
      '題庫練習',
      '詞彙題',
      '綜合測驗',
      '文意選填',
      '篇章結構',
      '閱讀測驗',
      '混合題',
    ]);
    expect(within(nav).getByRole('link', { name: '綜合測驗' })).toHaveAttribute('aria-current', 'page');
    const exams = within(nav).getByRole('button', { name: '歷屆試題' });
    expect(exams).toHaveAttribute('aria-expanded', 'false');
    await user.click(exams);
    expect(exams).toHaveAttribute('aria-expanded', 'true');
    expect(practice).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav).getByRole('link', { name: '模擬考' })).toHaveAttribute('href', '/mock');
    await user.click(exams);
    expect(exams).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: '收合側邊欄' })).toHaveAttribute('aria-expanded', 'true');
  });

  it.each([
    ['/review/today', '今天的複習'], ['/review', '單元複習'], ['/review/last', '單元複習'], ['/review/ma/exp_log/practice', '單元複習'],
    ['/foundation', FOUNDATION_OPEN ? '基礎短課' : '基礎能力'], ['/foundation/check/math', FOUNDATION_OPEN ? '基礎短課' : '基礎能力'],
  ])('%s：目前頁只有「%s」', (path, label) => {
    setDesktopViewport();
    renderAt(path);
    expect(within(sideNav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent)).toEqual([label]);
    expect(within(sideNav()).getByRole('list', { name: '全站' }).children).toHaveLength(7);
  });

  it('底部的選單：設定、關於、主題、鍵盤快捷鍵；Esc 關閉並把焦點還給按鈕', async () => {
    const user = userEvent.setup();
    setDesktopViewport();
    renderAt('/settings');
    const nav = sideNav();
    const button = within(nav).getByRole('button', { name: '選單' });
    await user.click(button);
    const panel = document.getElementById(button.getAttribute('aria-controls') ?? '') as HTMLElement;
    expect(within(panel).getByRole('link', { name: '設定' })).toHaveAttribute('aria-current', 'page');
    expect(within(panel).getByRole('link', { name: '關於' })).toHaveAttribute('href', '/about');
    expect(within(panel).getByRole('button', { name: /^切換為深色主題/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: '鍵盤快捷鍵' })).toHaveAttribute('aria-keyshortcuts', '?');
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('從選單打開鍵盤快捷鍵，關掉之後焦點回到選單鈕', async () => {
    const user = userEvent.setup();
    setDesktopViewport();
    renderAt('/');
    const button = within(sideNav()).getByRole('button', { name: '選單' });
    await user.click(button);
    await user.click(within(sideNav()).getByRole('button', { name: '鍵盤快捷鍵' }));
    await user.click(await screen.findByRole('button', { name: '關閉' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('收合時焦點在子項上：子項不見之後焦點到展開鈕，不掉到頁面最上面', () => {
    setDesktopViewport();
    renderAt('/cloze');
    within(sideNav()).getByRole('link', { name: '綜合測驗' }).focus();
    fireEvent.keyDown(document.activeElement as Element, { key: '[', code: 'BracketLeft' });
    expect(sidebar()).toHaveAttribute('data-sidebar', 'collapsed');
    expect(screen.getByRole('button', { name: '展開側邊欄' })).toHaveFocus();
    expect(within(sideNav()).getByRole('link', { name: '題型練習' })).toHaveAttribute('aria-current', 'true');
  });

  it('有到期的單字時「單字」顯示數量', async () => {
    const { createSrsState, rateCard, serializeSrsState } = await import('../features/vocab/lib/srs');
    const then = new Date(Date.now() - 3_600_000);
    window.localStorage.setItem('gsat-vocab-srs', serializeSrsState(rateCard(rateCard(createSrsState(then.getTime()), 'apple|n.|3', 1, then), 'bridge|n.|3', 1, then)));
    setDesktopViewport();
    renderAt('/');
    expect(await within(sideNav()).findByRole('link', { name: /^單字\s*2 個字到期$/ })).toBeInTheDocument();
  });

  it('寫作的子頁亮「中譯英」「英文作文」，同一時間只有一項是目前頁', () => {
    setDesktopViewport();
    renderAt('/writing/translation/gsat-115');
    const nav = sideNav();
    expect(within(nav).getByRole('link', { name: '中譯英' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: '寫作練習' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(1);
  });

  it('收合鈕與 [ 鍵切換，記在 gsat-ui:v1:sidebar；收合時項目文字是 sr-only（可存取名稱不變）', async () => {
    const user = userEvent.setup();
    setDesktopViewport();
    renderAt('/');
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    expect(main()).toHaveClass('lg:pl-64');
    await user.click(screen.getByRole('button', { name: '收合側邊欄' }));
    expect(sidebar()).toHaveAttribute('data-sidebar', 'collapsed');
    expect(main()).toHaveClass('lg:pl-16');
    expect(window.localStorage.getItem('gsat-ui:v1:sidebar')).toBe('collapsed');
    const [nav] = screen.getAllByRole('navigation', { name: '主要導覽' });
    expect(within(nav as HTMLElement).getByRole('link', { name: '單字' })).toHaveAttribute('data-tip', '單字');
    fireEvent.keyDown(document.body, { key: '[', code: 'BracketLeft' });
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    expect(window.localStorage.getItem('gsat-ui:v1:sidebar')).toBe('expanded');
  });

  it('收合時學習助手自己一個圖示：它是「學習聊天」的子項，沒有別的入口', async () => {
    mockApi({ 'GET /api/features': { ...FEATURES_ON, assistant: true }, 'GET /api/me': signedInMe() });
    window.localStorage.setItem('gsat-ui:v1:sidebar', 'collapsed');
    setDesktopViewport();
    render(
      <MemoryRouter>
        <SessionProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="*" element={<Page />} />
            </Route>
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    const link = await within(sidebar() as HTMLElement).findByRole('link', { name: '學習助手' });
    expect(link).toHaveAttribute('href', '/assistant');
    expect(link).toHaveAttribute('data-tip', '學習助手');
  });

  it('觸控為主的裝置沒有收合鈕、[ 不作用，已存的「收合」也不套用', () => {
    emulateTouchOnly();
    window.localStorage.setItem('gsat-ui:v1:sidebar', 'collapsed');
    setDesktopViewport(1024, 768);
    renderAt('/');
    expect(screen.queryByRole('button', { name: /側邊欄/ })).not.toBeInTheDocument();
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    fireEvent.keyDown(document.body, { key: '[', code: 'BracketLeft' });
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
  });

  it('工作區路由寬度不夠、沒設定過：自動收合（不寫進設定）；回到一般頁恢復展開', async () => {
    const user = userEvent.setup();
    setDesktopViewport(1100, 640);
    renderAt('/');
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    await user.click(screen.getByRole('link', { name: '去寫作文' }));
    expect(sidebar()).toHaveAttribute('data-sidebar', 'collapsed');
    expect(window.localStorage.getItem('gsat-ui:v1:sidebar')).toBeNull();
    await user.click(screen.getByRole('link', { name: '回首頁' }));
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
  });

  it('寬度夠（≥ 1192，main 展開時 ≥ 58.5rem）不自動收合；自己按過展開之後不再自動收合', async () => {
    const user = userEvent.setup();
    setDesktopViewport(1366, 640);
    renderAt('/writing/essay/gsat-115');
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    act(() => setDesktopViewport(1100, 640));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(sidebar()).toHaveAttribute('data-sidebar', 'collapsed');
    await user.click(screen.getByRole('button', { name: '展開側邊欄' }));
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
    expect(window.localStorage.getItem('gsat-ui:v1:sidebar')).toBe('expanded');
  });
});

describe('鍵盤快捷鍵說明', () => {
  it('? 打開（第一次才載入），在輸入框裡按 ? 不打開', async () => {
    setDesktopViewport();
    renderAt('/');
    fireEvent.keyDown(screen.getByRole('textbox', { name: '搜尋' }), { key: '?', code: 'Slash', shiftKey: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog', { name: '鍵盤快捷鍵' })).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '?', code: 'Slash', shiftKey: true });
    const dialog = await screen.findByRole('dialog', { name: '鍵盤快捷鍵' });
    expect(within(dialog).getByText('收合／展開側邊欄')).toBeInTheDocument();
  });

  it('開著時縮到 < lg（對話框跟著卸載）、再放大回桌機：對話框不會自己再跳出來', async () => {
    setDesktopViewport();
    const lg = controllableLg();
    renderAt('/');
    fireEvent.keyDown(document.body, { key: '?', code: 'Slash', shiftKey: true });
    await screen.findByRole('dialog', { name: '鍵盤快捷鍵' });
    act(() => lg.set(false));
    expect(screen.queryByRole('dialog', { name: '鍵盤快捷鍵' })).not.toBeInTheDocument();
    act(() => lg.set(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('dialog', { name: '鍵盤快捷鍵' })).not.toBeInTheDocument();
    // 再按 ? 照常打開。
    fireEvent.keyDown(document.body, { key: '?', code: 'Slash', shiftKey: true });
    expect(await screen.findByRole('dialog', { name: '鍵盤快捷鍵' })).toBeInTheDocument();
  });

  it('側邊欄的快捷鍵按鈕與頁尾的「鍵盤快捷鍵」都能打開，關閉後焦點回到按鈕', async () => {
    const user = userEvent.setup();
    setDesktopViewport();
    renderAt('/');
    const footer = within(screen.getByRole('navigation', { name: '網站資訊' })).getByRole('button', { name: '鍵盤快捷鍵' });
    await user.click(footer);
    await user.click(await screen.findByRole('button', { name: '關閉' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(footer).toHaveFocus();
  });
});

describe('手機（< lg）', () => {
  it('沒有收合鈕，? 與 [ 不作用', async () => {
    renderAt('/');
    expect(screen.queryByRole('button', { name: /側邊欄/ })).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: '?', code: 'Slash', shiftKey: true });
    fireEvent.keyDown(document.body, { key: '[', code: 'BracketLeft' });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog', { name: '鍵盤快捷鍵' })).not.toBeInTheDocument();
    expect(sidebar()).toHaveAttribute('data-sidebar', 'expanded');
  });
});

describe('手機的頂端列與底部導覽', () => {
  const bottomNav = () => screen.getAllByRole('navigation', { name: '主要導覽' }).find((n) => n.hasAttribute('data-bottom-nav')) ?? null;

  it.each(['/review', '/review/today', '/review/last', '/review/ma/exp_log', '/review/ma/exp_log/lesson', '/review/ma/exp_log/practice', '/foundation'])('%s 亮「題型練習」，只亮一格；學習聊天才亮「聊天」', (path) => {
    const { unmount } = renderAt(path);
    expect(within(bottomNav() as HTMLElement).getAllByRole('link').filter((a) => a.hasAttribute('aria-current')).map((a) => a.textContent)).toEqual(['題型練習']);
    unmount();
    renderAt('/chat');
    expect(within(bottomNav() as HTMLElement).getByRole('link', { name: '聊天' })).toHaveAttribute('aria-current', 'page');
  });

  it('5 項、沒有「更多」；目前頁屬於哪一項就亮哪一項（中譯英在題型練習、模擬考在歷屆試題）', () => {
    const { unmount } = renderAt('/translation');
    const nav = bottomNav() as HTMLElement;
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['首頁', '聊天', '單字', '題型練習', '歷屆試題']);
    expect(screen.queryByRole('button', { name: '更多' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: '題型練習' })).toHaveAttribute('aria-current', 'true');
    unmount();
    renderAt('/mock');
    expect(within(bottomNav() as HTMLElement).getByRole('link', { name: '歷屆試題' })).toHaveAttribute('aria-current', 'true');
  });

  it('對話裡（/chat/:id）沒有底部導覽，頂端列換成返回；/chat 照常', () => {
    const { unmount } = renderAt('/chat/abc');
    expect(bottomNav()).toBeNull();
    expect(screen.getByRole('link', { name: '回到學習聊天' })).toHaveAttribute('href', '/chat');
    unmount();
    renderAt('/chat');
    expect(bottomNav()).not.toBeNull();
    expect(screen.queryByRole('link', { name: '回到學習聊天' })).not.toBeInTheDocument();
  });
});

// ───────────────────────── 計時中離開確認（docs/design/desktop-polish.md §4.7） ─────────────────────────

/** 計時中的作答頁：登記剩 1 小時 23 分 45 秒（模擬考的說法）。 */
function TimedPage() {
  useTimedSession(true, () => 5025, '離開之後時間照樣倒數。');
  return (
    <>
      <h1>計時中</h1>
      <Link to="/exams">頁面裡的連結</Link>
    </>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname}</p>;
}

function renderTimed() {
  return render(
    <MemoryRouter initialEntries={['/mock/gsat-115']}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/mock/:paperId" element={<TimedPage />} />
          <Route path="*" element={<Page />} />
        </Route>
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );
}

describe('計時中離開確認', () => {
  it('桌機：點側邊欄的站內連結先問；「留下來作答」網址不變、焦點回到連結；「離開」才換頁', async () => {
    setDesktopViewport();
    const user = userEvent.setup();
    renderTimed();
    const home = within(sidebar() as HTMLElement).getByRole('link', { name: '首頁' });
    await user.click(home);
    const dialog = await screen.findByRole('dialog', { name: '要離開作答頁嗎？' });
    expect(dialog).toHaveAccessibleDescription(/計時還在進行（剩\s?1:23:45\s?），作答已存在這台裝置。離開之後時間照樣倒數。$/);
    expect(within(dialog).getByRole('button', { name: '留下來作答' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: '留下來作答' }));
    expect(screen.queryByRole('dialog', { name: '要離開作答頁嗎？' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/mock/gsat-115');
    expect(home).toHaveFocus();

    // Esc 也是留下來；頁尾的連結一樣要問。
    await user.click(screen.getByRole('link', { name: '服務條款' }));
    expect(await screen.findByRole('dialog', { name: '要離開作答頁嗎？' })).toBeInTheDocument();
    fireEvent(screen.getByRole('dialog', { name: '要離開作答頁嗎？' }), new Event('cancel'));
    expect(screen.queryByRole('dialog', { name: '要離開作答頁嗎？' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/mock/gsat-115');

    await user.click(home);
    await user.click(within(await screen.findByRole('dialog', { name: '要離開作答頁嗎？' })).getByRole('button', { name: '離開' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/');
  });

  it('桌機：頁面裡自己的連結、Ctrl＋點（新分頁）不攔', async () => {
    setDesktopViewport();
    const user = userEvent.setup();
    renderTimed();
    fireEvent.click(within(sidebar() as HTMLElement).getByRole('link', { name: '首頁' }), { ctrlKey: true });
    expect(screen.queryByRole('dialog', { name: '要離開作答頁嗎？' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '頁面裡的連結' }));
    expect(screen.queryByRole('dialog', { name: '要離開作答頁嗎？' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/exams');
  });

  it('手機：不攔（底部導覽與頁尾照常換頁）', async () => {
    const user = userEvent.setup();
    renderTimed();
    await user.click(screen.getByRole('link', { name: '服務條款' }));
    expect(screen.queryByRole('dialog', { name: '要離開作答頁嗎？' })).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/terms');
  });

  it('側邊欄的每個清單都有名稱（全站；展開的組用組名）', () => {
    setDesktopViewport();
    renderAt('/reading');
    const nav = within(sidebar() as HTMLElement).getByRole('navigation', { name: '主要導覽' });
    const names = within(nav)
      .getAllByRole('list')
      .map((list) => list.getAttribute('aria-label') ?? document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent);
    expect(names).toEqual(['全站', '題型練習', '基礎能力']);
  });
});
