/**
 * 全站版面（手機優先；docs/design/highlighter-redesign.md §3）。
 *
 *   手機（< lg）：頂端列（品牌＋登入或頭像選單）＋內容＋底部導覽 5 項；對話 /chat/:id 沒有底部導覽（nav/PhoneNav.tsx）。
 *   桌機（≥ lg）：左側固定側邊欄 6 項，可收合成圖示欄（nav/Sidebar.tsx），沒有底部導覽。
 *
 * 頁面元件是按需載入的，Suspense 與錯誤邊界只包住內容區：載入中或載入失敗時導覽列仍可操作。
 */
import { ArrowUp } from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { HashJump } from './HashJump';
import { OnboardingRedirect } from '../features/account/RequireAccount';
import { ContentWidthContext } from '../lib/contentWidth';
import { WIDTH_CLASSES, contentClasses, desktopWidthMode, isWorkspaceRoute, resolveSidebarState, sidebarActivePath, type WidthMode } from '../lib/desktopLayout';
import { useDesktopPref, type SidebarPref } from '../lib/desktopPrefs';
import { useHotkeys, type HotkeyDef } from '../lib/hotkeys';
import { TimedSessionContext, createTimedSessionRegistry } from '../lib/timedSession';
import {
  MQ,
  MainWidthProvider,
  SIDEBAR_AUTO_COLLAPSE_BELOW,
  captureFocus,
  useIsDesktop,
  useMediaQuery,
  useViewportNarrowerThan,
} from '../lib/media';
import { LeaveSessionDialog, type LeavePrompt } from './desktop/LeaveSessionDialog';
import { OpenShortcutHelpContext } from './desktop/shortcutHelpContext';
import { BottomNav, TopBar } from './nav/PhoneNav';
import { TopBarSlotContext } from './nav/topBarSlot';
import { Sidebar } from './nav/Sidebar';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { Dialog } from './ui/Dialog';
import { ToastProvider } from './ui/Toast';

/** 鍵盤快捷鍵說明：第一次打開才下載（只在 ≥ lg 用得到）。 */
const ShortcutHelp = lazy(() => import('./desktop/ShortcutHelp'));

/**
 * 側邊欄展開或收合（§3.2）：使用者的設定（localStorage）優先；沒設定過時，工作區路由在寬度不夠時自動收合（不寫進設定），
 * 離開工作區路由就恢復展開。判斷在 render 時同步算出，換頁時不會先展開再收起。觸控為主的裝置一律展開。
 * 切換前先記下焦點（lib/media.ts 的 captureFocus）：main 的寬度在同一次 render 就跨過 ws，首頁、/practice 會換樹，
 * 新的樹 commit 後由 MainWidthProvider 找回同一個連結（不在 ResizeObserver 才記，那時已經換完樹了）。
 */
function useSidebarState(pathname: string, isDesktop: boolean, pointerFine: boolean) {
  const [pref, setPref] = useDesktopPref<SidebarPref>('sidebar', null);
  const workspace = isWorkspaceRoute(pathname);
  const narrowForWorkspace = useViewportNarrowerThan(SIDEBAR_AUTO_COLLAPSE_BELOW, isDesktop && pointerFine && workspace && pref === null);
  const state = resolveSidebarState({ pref, desktop: isDesktop, pointerFine, workspace, narrowForWorkspace });
  const toggle = useCallback(() => {
    captureFocus();
    setPref(state === 'collapsed' ? 'expanded' : 'collapsed');
  }, [state, setPref]);
  return { state, toggle };
}

// ───────────────────────── 頁尾與桌機的浮動元件 ─────────────────────────

/**
 * 每頁底部的條款連結：Google 登入的品牌審查會檢查首頁有沒有連到隱私權政策。
 * 桌機（≥ lg）：寬度與左右留白和內容容器相同、框線移到裡面的 nav，左右緣和內容對齊；另外多一個「鍵盤快捷鍵」。
 * 頁尾在 <main> 裡，可以列印的頁（[data-report-print]）用 report-screen-only 不印它。
 */
function SiteFooter({ width, onOpenHelp, onLinkClickCapture }: { width: WidthMode; onOpenHelp: () => void; onLinkClickCapture: (e: MouseEvent) => void }) {
  const linkCls = 'inline-flex min-h-11 items-center underline hover:text-fg';
  return (
    <footer
      onClickCapture={onLinkClickCapture}
      className={`report-screen-only mx-auto w-full max-w-5xl border-t border-line px-4 py-2 text-sm text-muted lg:border-t-0 lg:px-(--page-px) lg:pt-0 ${WIDTH_CLASSES[width]}`}
    >
      <nav aria-label="網站資訊" className="flex flex-wrap gap-x-5 lg:border-t lg:border-line">
        <Link to="/privacy" className={linkCls}>
          隱私權說明
        </Link>
        <Link to="/terms" className={linkCls}>
          服務條款
        </Link>
        <button
          type="button"
          onClick={onOpenHelp}
          aria-haspopup="dialog"
          className="hidden min-h-11 items-center underline lg:inline-flex lg:hover:text-fg"
        >
          鍵盤快捷鍵
        </button>
      </nav>
    </footer>
  );
}

/**
 * 「回到頂端」（≥ lg）：捲過兩個視窗高之後才出現（頁面至少三個視窗高）。固定在右下角，放在 main 外面（R5）。
 * 判斷用 IntersectionObserver：文件頂端的 1px 哨兵，root 的上緣往上延伸兩個視窗高，哨兵離開就是捲過兩個視窗高。
 * 按下後捲回頂端，焦點移到頁面的 <h1>（按鈕會消失，焦點不能留在它上面掉到 body）。
 */
function BackToTop() {
  const sentinelRef = useRef<HTMLSpanElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setShow(!entry.isIntersecting);
      },
      { rootMargin: '200% 0px 0px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const toTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    const heading = document.querySelector<HTMLElement>('main h1');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };

  return (
    <>
      <span ref={sentinelRef} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 h-px w-px" />
      {show && (
        <button data-back-to-top=""
          type="button"
          onClick={toTop}
          className="fixed right-6 bottom-6 z-20 inline-flex size-11 items-center justify-center rounded-control border border-line bg-surface text-muted shadow-(--shadow-pop) hover:text-fg"
        >
          <ArrowUp aria-hidden="true" className="size-5" />
          <span className="sr-only">回到頂端</span>
        </button>
      )}
    </>
  );
}

/**
 * 快捷鍵說明的程式（lazy chunk）載入失敗時（網站剛重新部署、舊分頁的 chunk 不見了，或離線）：只在這裡顯示一個小對話框
 * 請學生重新整理，不讓錯誤往上拋到沒有錯誤邊界的地方、把整個畫面卸載（首頁的 ProgressBoundary 也是同一個理由）。
 * 每次打開說明都是新掛載的邊界；React.lazy 會記住失敗，所以重新整理之前再按也是這個對話框。
 */
class ShortcutHelpBoundary extends Component<{ onClose: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('鍵盤快捷鍵說明載入失敗', error, info.componentStack);
  }

  override render() {
    return this.state.failed ? <ShortcutHelpUnavailable onClose={this.props.onClose} /> : this.props.children;
  }
}

function ShortcutHelpUnavailable({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="鍵盤快捷鍵"
      onClose={onClose}
      size="sm"
      description="說明暫時載入不了，可能是網站剛更新。請重新整理頁面後再試一次。"
    />
  );
}

/** 頁面載入中：標題與幾行內容的骨架，先佔住高度（docs/design/css-overhaul.md §7.2）。 */
function PageLoading() {
  return (
    <div className="min-h-dvh">
      <p role="status" className="sr-only">
        載入中…
      </p>
      <div aria-hidden="true" className="space-y-4">
        <div className="h-9 w-2/5 max-w-xs rounded-control bg-surface-2" />
        <div className="space-y-5 pt-4">
          {['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5'].map((w) => (
            <div key={w} className={`h-5 rounded-nav bg-surface-2 ${w}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Layout() {
  const location = useLocation();
  const activePath = sidebarActivePath(location.pathname);
  const mainRef = useRef<HTMLElement>(null);
  const [topBarSlot, setTopBarSlot] = useState<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();
  const pointerFine = useMediaQuery(MQ.pointerFine);
  const sidebar = useSidebarState(location.pathname, isDesktop, pointerFine);
  // 收合只在有滑鼠或觸控板的裝置提供（iPad 橫向也是 1024，但沒有 hover，收合後只剩看不懂的圖示）。
  const canCollapse = isDesktop && pointerFine;
  // 作答中的內容寬度（lib/contentWidth.ts）；沒有覆寫時照路由表。
  const [widthOverride, setWidthOverride] = useState<WidthMode | null>(null);
  const width = widthOverride ?? desktopWidthMode(location.pathname);
  const contentWidth = useMemo(() => ({ mode: width, setOverride: setWidthOverride }), [width]);
  const [helpOpen, setHelpOpen] = useState(false);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  // 計時中離開確認（lib/timedSession.ts）：作答頁登記剩餘時間，這裡在 ≥ lg 攔截側邊欄、帳號選單與頁尾的站內連結。
  const navigate = useNavigate();
  const [timedSessions] = useState(createTimedSessionRegistry);
  const [leavePrompt, setLeavePrompt] = useState<LeavePrompt | null>(null);
  const interceptLeave = useCallback(
    (e: MouseEvent) => {
      const info = timedSessions.current();
      if (!isDesktop || !info) return;
      // 新分頁、新視窗、下載（Ctrl／⌘／Shift＋點、中鍵）不會離開這一頁，照常開。
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target !== '' && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      // 同一頁（網址相同）不算離開；比的是路由的目前位置。
      if (url.origin !== window.location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      const remainingSec = info.remainingSec();
      if (remainingSec === null) return;
      // 只 preventDefault（不 stopPropagation）：react-router 的 Link 看到 defaultPrevented 就不換頁，帳號選單照樣收起來。
      e.preventDefault();
      setLeavePrompt({ to: `${url.pathname}${url.search}${url.hash}`, remainingSec, leaveNote: info.leaveNote, opener: link });
    },
    [isDesktop, timedSessions, location.pathname, location.search],
  );
  const stay = useCallback(() => setLeavePrompt(null), []);
  const leave = useCallback(() => {
    const to = leavePrompt?.to;
    setLeavePrompt(null);
    if (to) navigate(to);
  }, [leavePrompt, navigate]);
  // 縮到 < lg 時說明對話框跟著卸載（只在桌機 render），卸載不會發 close 事件：這裡把狀態也關掉，
  // 否則放大回桌機時對話框會自己跳出來。離開確認也一樣（手機不攔，縮小之後就當作沒按）。
  useEffect(() => {
    if (!isDesktop) {
      setHelpOpen(false);
      setLeavePrompt(null);
    }
  }, [isDesktop]);

  // 換頁後回到頂端：SPA 換頁不會自動捲動，停在上一頁的位置會讓人以為沒換頁。
  // 一定要用 layout effect：資料已經在手上的頁面會立刻捲到指定的段落（子元件的 effect），晚了就把它蓋回頂端。
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // 全站快捷鍵（§8）：? 開說明、[ 收合／展開側邊欄。只在 ≥ lg 登記（R7）。
  const focusWasInSidebar = useRef(false);
  const toggle = sidebar.toggle;
  const toggleSidebar = useCallback(() => {
    focusWasInSidebar.current = document.activeElement?.closest('[data-sidebar]') != null;
    toggle();
  }, [toggle]);
  const hotkeys = useMemo<HotkeyDef[]>(
    () => [
      { keys: ['?'], description: '開啟快捷鍵說明', group: '全站', run: openHelp },
      { keys: ['['], description: '收合／展開側邊欄', group: '全站', when: () => canCollapse, run: toggleSidebar },
    ],
    [openHelp, toggleSidebar, canCollapse],
  );
  useHotkeys(hotkeys, { enabled: isDesktop });

  return (
    <ToastProvider>
      <div className="min-h-dvh bg-bg text-fg">
        <a
          href="#main"
          className="sr-only z-50 rounded-control bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          跳到主要內容
        </a>
        {/* 登入後還沒同意條款或沒填年齡區間：導到 /account/welcome（features/account/RequireAccount.tsx）。 */}
        <OnboardingRedirect />
        <Sidebar
          sidebar={sidebar.state}
          canCollapse={canCollapse}
          onToggle={toggleSidebar}
          focusWasInside={focusWasInSidebar}
          activePath={activePath}
          onOpenHelp={openHelp}
          onLinkClickCapture={interceptLeave}
        />
        <TopBar pathname={location.pathname} slotRef={setTopBarSlot} />
        {/*
          main 撐滿視窗高、直排 flex：頁尾在頁面載入前後都在底部，不會跳（docs/design/css-overhaul.md §7.2）。
          ≥ lg 另外是 container（@container/main，分欄看它的內容寬，§2.2）。內容容器一定要 w-full：flex 直排容器裡左右 margin: auto 的子元素不會被拉伸，會縮成內容寬度。
        */}
        <main
          id="main"
          ref={mainRef}
          className={`flex min-h-dvh flex-col pb-(--bottom-nav-h) lg:pb-0 ${sidebar.state === 'collapsed' ? 'lg:pl-16' : 'lg:pl-64'} lg:@container/main`}
        >
          <MainWidthProvider mainRef={mainRef} sidebar={sidebar.state}>
            <div data-page-content="" data-width-mode={width} className={`mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-8 lg:px-(--page-px) ${contentClasses(location.pathname, width)}`}>
              {/* key：換頁時重設錯誤邊界，上一頁的錯誤不會卡在下一頁。 */}
              <ContentWidthContext value={contentWidth}>
              <RouteErrorBoundary key={location.pathname}>
                <Suspense fallback={<PageLoading />}>
                  <OpenShortcutHelpContext.Provider value={openHelp}>
                    <TimedSessionContext value={timedSessions}>
                      <TopBarSlotContext value={topBarSlot}>
                        <HashJump />
                        <Outlet />
                      </TopBarSlotContext>
                    </TimedSessionContext>
                  </OpenShortcutHelpContext.Provider>
                </Suspense>
              </RouteErrorBoundary>
              </ContentWidthContext>
            </div>
            <SiteFooter width={width} onOpenHelp={openHelp} onLinkClickCapture={interceptLeave} />
          </MainWidthProvider>
        </main>
        <BottomNav pathname={location.pathname} activePath={activePath} />
        {isDesktop && <BackToTop />}
        {isDesktop && leavePrompt && <LeaveSessionDialog prompt={leavePrompt} onStay={stay} onLeave={leave} />}
        {isDesktop && helpOpen && (
          <ShortcutHelpBoundary onClose={closeHelp}>
            <Suspense fallback={null}>
              <ShortcutHelp onClose={closeHelp} />
            </Suspense>
          </ShortcutHelpBoundary>
        )}
      </div>
    </ToastProvider>
  );
}
