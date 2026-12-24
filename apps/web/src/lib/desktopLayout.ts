/**
 * 桌機版面依路徑決定的事（docs/design/desktop-ui.md §2.3、§3.2、§4.2）：內容寬度模式、側邊欄的目前位置與自動收合。
 *
 * Layout 不知道 <Routes> 命中哪一條，所以只看 pathname。對照表用路由樣式寫，以 react-router 的 matchPath 比對，
 * 順序與 App.tsx 相同（靜態段 ai、custom、report 排在 :examId、:paperId 前面）。對照表沒有的路徑一律 default：
 * 新路由忘了登記時也是最安全的寬度（維持 max-w-5xl）。頁面不能自己改模式，避免 lazy 載入完成後才變寬、畫面跳動。
 */
import { matchPath } from 'react-router';
import { PAGES } from '../modules';
import type { SidebarState } from './media';

/**
 * 每一頁的左緣都一樣（docs/design/highlighter-redesign.md §3）：內容靠左排，模式只決定最寬到哪裡，換頁時標題與分頁不會左右跳。
 *   narrow 51rem（條款、設定、帳號）；default 59rem；list 和 default 一樣，但頁面自己放寬（bleed，到 82rem），頁尾也放寬；
 *   workspace 59rem、上下留白較小，左右對照的選文與題目、寫作工作區自己放寬。
 */
export type WidthMode = 'narrow' | 'default' | 'list' | 'workspace';

/** 左右內距：一般 2.5rem（main 不到 62rem 時 2rem，把寬度留給內容）；main 比 82rem 寬很多時兩邊平均留白，內容不會全擠在左邊。 */
const PAGE_PX = 'lg:mx-0 lg:[--page-px:2rem] lg:@min-[62rem]/main:[--page-px:max(2.5rem,calc((100cqw-82rem)/2))]';
const MAX_NARROW = 'lg:max-w-[calc(51rem+2*var(--page-px))]';
const MAX_DEFAULT = 'lg:max-w-[calc(59rem+2*var(--page-px))]';

/**
 * 內容容器在 ≥ lg 的寬度與內距（基底是 max-w-5xl px-4 pt-4 pb-8）。--page-px 是內容的左右內距，
 * 工具列與 StickyBar 用 lg:page-bar 撐滿 main；bleed 工具類也用它算寬度。
 */
export const MODE_CLASSES: Record<WidthMode, string> = {
  narrow: `${PAGE_PX} ${MAX_NARROW} lg:pt-8 lg:pb-10`,
  default: `${PAGE_PX} ${MAX_DEFAULT} lg:pt-8 lg:pb-10`,
  list: `${PAGE_PX} ${MAX_DEFAULT} lg:pt-8 lg:pb-10`,
  workspace: `${PAGE_PX} ${MAX_DEFAULT} lg:pt-4 lg:pb-4`,
};

/** 頁尾：左右內距和內容相同，框線才會和內容對齊（§3.1）；list 的 nav 用 bleed（Layout 的 SiteFooter）。 */
export const FOOTER_MODE_CLASSES: Record<WidthMode, string> = {
  narrow: `${PAGE_PX} ${MAX_NARROW}`,
  default: `${PAGE_PX} ${MAX_DEFAULT}`,
  list: `${PAGE_PX} ${MAX_DEFAULT}`,
  workspace: `${PAGE_PX} ${MAX_DEFAULT}`,
};

/** 路由樣式 → 模式（§2.3 的對照表）。依序比對，第一個符合的算數。 */
export const ROUTE_MODES: ReadonlyArray<readonly [pattern: string, mode: WidthMode]> = [
  ['/privacy', 'narrow'],
  ['/terms', 'narrow'],
  ['/about', 'narrow'],
  ['/settings', 'narrow'],
  ['/account', 'narrow'],
  ['/account/welcome', 'narrow'],
  ['/ai/apply', 'narrow'],
  // 整頁放寬的列表頁（§16.7）：首頁（ws 寬度的儀表板）、題庫練習、兩個寫作題型頁、寫作、題目列表、歷屆試題、模擬考。
  // 首頁與 /practice 不到 ws 時是原本的版面，但那時 main 不到 58.5rem，放寬的寬度就等於內容寬，頁尾一樣對齊。
  ['/', 'list'],
  ['/practice', 'list'],
  ['/translation', 'list'],
  ['/composition', 'list'],
  ['/writing', 'list'],
  ['/writing/translation', 'list'],
  ['/writing/essay', 'list'],
  ['/exams', 'list'],
  ['/mock', 'list'],
  ['/vocabulary', 'workspace'],
  ['/cloze', 'workspace'],
  ['/word-bank', 'workspace'],
  ['/structure', 'workspace'],
  ['/reading', 'workspace'],
  ['/mixed', 'workspace'],
  ['/practice/:section/:tier', 'workspace'],
  ['/exams/:examId', 'workspace'],
  ['/mock/report/:attemptId', 'default'],
  ['/mock/:paperId', 'workspace'],
  ['/writing/translation/ai', 'list'],
  ['/writing/translation/ai/:code', 'workspace'],
  ['/writing/translation/:examId', 'workspace'],
  ['/writing/essay/ai', 'list'],
  ['/writing/essay/ai/:code', 'workspace'],
  ['/writing/essay/custom', 'workspace'],
  // 作文範文（docs/design/model-essays.md §8.3）：一定要在 :examId 之前（否則 /writing/essay/exemplars 會先對到作答頁的 workspace）。
  // 首頁（表單、確認、清單）預設寬度；結果頁是工作區（寬度不夠時側邊欄自動收合，三欄才放得下）。
  ['/writing/essay/exemplars', 'default'],
  ['/writing/essay/exemplars/:id', 'workspace'],
  ['/writing/essay/:examId', 'workspace'],
  ['/writing/submissions/:id', 'workspace'],
  // 學習聊天（docs/design/chat.md §3）：預設寬度；桌機左邊對話列表、右邊對話（頁面自己排）。
  ['/chat', 'default'],
  ['/chat/:id', 'default'],
  // 學習助手（docs/design/learning-assistant.md §1.9）：首頁與錯題清單放寬、確認頁窄版、貼上題目預設寬度、案例頁是工作區。
  ['/assistant', 'list'],
  ['/assistant/mistakes', 'list'],
  ['/assistant/ask', 'narrow'],
  ['/assistant/new', 'default'],
  ['/assistant/case/:id', 'workspace'],
  // 加強卷（docs/design/weak-paper.md §9.3）：預設寬度；桌機左欄設定、右欄預覽（頁面自己排）。
  ['/assistant/papers', 'default'],
  // 學習報告：預設寬度；ws 寬度起左側加目錄（報告內容自己排）。
  ['/assistant/report', 'default'],
  ['/assistant/report/:version', 'default'],
  // 國寫範文的獨立頁（docs/design/assistant-subjects.md「國寫範文」的「獨立頁」）：首頁（選題、貼上、確認、清單）與結果頁都是預設寬度
  // （結果頁一欄：題目收合在上面、示範在下面，不必自動收合側邊欄）。
  ['/zh-writing', 'default'],
  ['/zh-writing/:id', 'default'],
  // 學測數學（docs/design/math.md P2）：入口是放寬的列表頁；作答頁與成績頁預設寬度（作答頁在 ≥ lg 自己排右側的題號一覽，
  // 不必收合側邊欄）。成績頁的靜態段 results 在 :paperId 後面，matchPath 要求整段相符，順序不影響。
  ['/math', 'list'],
  ['/math/units', 'default'],
  ['/math/:paperId', 'default'],
  ['/math/:paperId/results', 'default'],
  // 社會歷屆試題：同數學。
  ['/social', 'list'],
  ['/social/units', 'default'],
  ['/social/:paperId', 'default'],
  // 自然科歷屆試題：同數學。
  ['/science', 'list'],
  ['/science/:paperId', 'default'],
  ['/science/units/:subject/:unit', 'default'],
];

/**
 * 確定走 default、不必列進 ROUTE_MODES 的路由（單字、後台、404）。只給測試用：
 * App.tsx 新增路由時，測試要求它出現在 ROUTE_MODES 或這裡，逼新路由的作者決定寬度。
 */
export const DEFAULT_MODE_ROUTES: readonly string[] = ['/words', '/admin', '*'];

export function desktopWidthMode(pathname: string): WidthMode {
  for (const [pattern, mode] of ROUTE_MODES) {
    if (matchPath({ path: pattern, end: true }, pathname)) return mode;
  }
  return 'default';
}

/** 作答與寫作頁（工作區路由）：寬度不夠時自動收合側邊欄。 */
export function isWorkspaceRoute(pathname: string): boolean {
  return desktopWidthMode(pathname) === 'workspace';
}

/**
 * 側邊欄要標成目前頁的那一項（同一時間只有一項 aria-current="page"）。
 * /writing/translation* 屬於「中譯英」、/writing/essay* 屬於「英文作文」（題目列表與作答頁都是從這兩頁點進去的），
 * 其他 /writing* 是「寫作」；子頁（/exams/gsat-115、/practice/reading/basic）屬於它的列表頁。對不到任何一項時回傳 null。
 */
export function sidebarActivePath(pathname: string): string | null {
  if (/^\/writing\/translation(?:\/|$)/.test(pathname)) return '/translation';
  if (/^\/writing\/essay(?:\/|$)/.test(pathname)) return '/composition';
  if (pathname === '/') return '/';
  for (const page of PAGES) {
    if (page.path !== '/' && (pathname === page.path || pathname.startsWith(`${page.path}/`))) return page.path;
  }
  return null;
}

/**
 * 側邊欄展開或收合（§3.2）：
 *   - < lg 或觸控為主的裝置（沒有 pointer: fine）：一律展開（收合後只剩圖示，沒有 hover 看不懂）；
 *   - 使用者自己設定過：照設定；
 *   - 沒設定過：工作區路由、而且展開時 main 會小於 ws（58.5rem；版面寬 < 1192，lib/media.ts 的 SIDEBAR_AUTO_COLLAPSE_BELOW）
 *     才自動收合（不寫進設定）。
 */
export function resolveSidebarState(opts: {
  pref: SidebarState | null;
  desktop: boolean;
  pointerFine: boolean;
  workspace: boolean;
  narrowForWorkspace: boolean;
}): SidebarState {
  if (!opts.desktop || !opts.pointerFine) return 'expanded';
  if (opts.pref) return opts.pref;
  return opts.workspace && opts.narrowForWorkspace ? 'collapsed' : 'expanded';
}
