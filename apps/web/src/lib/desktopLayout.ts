/**
 * 桌機版面依路徑決定的事（docs/design/desktop-ui.md §2.3、§3.2、§4.2）：內容寬度模式、側邊欄的目前位置與自動收合。
 *
 * Layout 不知道 <Routes> 命中哪一條，所以只看 pathname。對照表用路由樣式寫，以 react-router 的 matchPath 比對，
 * 順序與 App.tsx 相同（靜態段 ai、custom、report 排在 :examId、:paperId 前面）。對照表沒有的路徑一律 standard。只有「開始畫面 → 作答」的頁在作答中覆寫（lib/contentWidth.ts），其他頁不改，避免 lazy 載入完成後才變寬。
 */
import { matchPath } from 'react-router';
import { PAGES } from '../modules';
import type { SidebarState } from './media';

/**
 * 桌機版面的規則（docs/design/desktop-polish.md §9）：內容一律在側邊欄右邊的空間（main）裡置中，左右留白相等；全站只有三種寬度：
 *   reading   46rem  一題接一題的作答頁：中文一行約 38–46 字，工具列和題目同寬；
 *   standard  59rem  列表、首頁、單字、設定、文件（其他頁都是這個）；
 *   wide      82rem  左右對照（選文｜題目、題目｜作答區）與寬的表格。
 * 同一組的頁（歷屆試題的五個分頁、題型練習的七頁、寫作的四頁）寬度一定相同，換頁時左右緣都不動（desktopLayout.test.ts 守門）。
 * 頁面自己不再放寬或縮窄整頁；文字另外限寬（max-w-3xl），清單、框線、工具列與頁尾都撐滿這個寬度。
 */
export type WidthMode = 'reading' | 'standard' | 'wide';

/** 內容區的寬度（px）：測試與說明用，和下面的 class 一致。 */
export const CONTENT_MAX_PX: Record<WidthMode, number> = { reading: 736, standard: 944, wide: 1312 };

/**
 * --page-px 是內容左右的留白：至少 2rem（main ≥ 62rem 時 2.5rem），main 比內容寬時兩邊平均分。內容容器本身撐滿 main，
 * 所以裡面的寬度就是上面的三種之一；lg:page-bar（黏在頂端的工具列、篩選列）用同一個值把底色鋪滿、內容對齊左右緣。
 */
const GUTTER = 'lg:max-w-none lg:[--page-gutter:2rem] lg:@min-[62rem]/main:[--page-gutter:2.5rem]';
export const WIDTH_CLASSES: Record<WidthMode, string> = {
  reading: `${GUTTER} lg:[--page-px:max(var(--page-gutter),calc((100cqw-46rem)/2))]`,
  standard: `${GUTTER} lg:[--page-px:max(var(--page-gutter),calc((100cqw-59rem)/2))]`,
  wide: `${GUTTER} lg:[--page-px:max(var(--page-gutter),calc((100cqw-82rem)/2))]`,
};

/** 路由樣式 → 寬度。依序比對，第一個符合的算數；沒列到的是 standard。 */
export const ROUTE_MODES: ReadonlyArray<readonly [pattern: string, mode: WidthMode]> = [
  ['/', 'standard'],
  ['/words', 'standard'],
  ['/privacy', 'standard'],
  ['/terms', 'standard'],
  ['/about', 'standard'],
  ['/settings', 'standard'],
  ['/account', 'standard'],
  ['/account/welcome', 'standard'],
  ['/ai/apply', 'standard'],
  ['/chat', 'standard'],
  ['/chat/:id', 'standard'],
  // 題型練習：題型頁打開就是左文右題，入口頁（題型 × 難度的表＋右欄）與作答頁也用同一個寬度。
  ['/practice', 'wide'],
  ['/vocabulary', 'wide'],
  ['/cloze', 'wide'],
  ['/word-bank', 'wide'],
  ['/structure', 'wide'],
  ['/reading', 'wide'],
  ['/mixed', 'wide'],
  ['/practice/:section/:tier', 'wide'],
  // 歷屆試題的六個分頁。
  ['/exams', 'standard'],
  ['/math', 'standard'],
  ['/chinese', 'standard'],
  ['/social', 'standard'],
  ['/science', 'standard'],
  ['/mock', 'standard'],
  // 開始畫面、單元清單與成績和列表同寬；作答中才換寬度（lib/contentWidth.ts）：英文考卷與模擬考有選文與題目並排的大題，
  // 用 wide；數學、社會、自然一題接一題，用 reading。
  ['/exams/:examId', 'standard'],
  ['/mock/report/:attemptId', 'standard'],
  ['/mock/:paperId', 'standard'],
  ['/mock/subject/report/:attemptId', 'standard'],
  ['/mock/subject/:paperId', 'standard'],
  ['/mock/subject/:paperId/print', 'standard'],
  ['/math/units', 'standard'],
  ['/math/:paperId', 'standard'],
  ['/math/:paperId/results', 'standard'],
  ['/social/units', 'standard'],
  ['/social/:paperId', 'standard'],
  ['/chinese/:paperId', 'standard'],
  ['/science/:paperId', 'standard'],
  // 單元題組打開就是作答。
  ['/science/units/:subject/:unit', 'reading'],
  // 國文的題組是左選文、右題目，主題題組也一樣。
  ['/chinese/units/:unit', 'wide'],
  // 單元複習（docs/design/one-study.md §1.2）：清單與閱讀的頁 standard，一題接一題的頁 reading。固定的網址寫在有參數的前面。
  // 今天的複習、找起點、從錯題來的：開始畫面與結果和清單同寬，做題時由頁面換成 reading（lib/contentWidth.ts 的 useSessionWidth）。
  ['/review', 'standard'],
  ['/review/today', 'standard'],
  ['/review/last', 'standard'],
  ['/review/plan', 'standard'],
  ['/review/start', 'reading'],
  ['/review/mixed', 'reading'],
  ['/review/:subject/:unit', 'standard'],
  ['/review/:subject/:unit/lesson', 'reading'],
  ['/review/:subject/:unit/practice', 'reading'],
  // 基礎能力：首頁與一科 standard，短課 reading。固定的網址寫在有參數的前面。
  ['/foundation', 'standard'],
  ['/foundation/check/:subject', 'standard'],
  ['/foundation/fix', 'standard'],
  ['/foundation/:subject', 'standard'],
  ['/foundation/:subject/:slug', 'reading'],
  ['/foundation/*', 'standard'],
  // 國文專區：清單、文章、卡片、練習都和首頁同寬，進出一篇時左右緣不動；註解與對照的原文在右欄或左欄，頁面自己排。
  ['/zh', 'standard'],
  ['/zh/:kind', 'standard'],
  ['/zh/:kind/:id', 'standard'],
  // 寫作的四頁、題目列表、作答頁與結果頁都同寬：從列表點進去再回來，左右緣不動。作文範文、本站仿真要在 :examId 之前。
  ['/writing', 'standard'],
  ['/translation', 'standard'],
  ['/composition', 'standard'],
  ['/zh-writing', 'standard'],
  ['/zh-writing/:id', 'standard'],
  ['/writing/translation', 'standard'],
  ['/writing/essay', 'standard'],
  ['/writing/translation/ai', 'standard'],
  ['/writing/translation/ai/:code', 'standard'],
  ['/writing/translation/:examId', 'standard'],
  ['/writing/essay/ai', 'standard'],
  ['/writing/essay/ai/:code', 'wide'],
  ['/writing/essay/custom', 'standard'],
  ['/writing/essay/exemplars', 'standard'],
  ['/writing/essay/exemplars/:id', 'standard'],
  ['/writing/essay/:examId', 'wide'],
  ['/writing/submissions/:id', 'standard'],
  // 學習助手：案例頁是左題右解析，其餘和首頁同寬。
  ['/assistant', 'standard'],
  ['/assistant/mistakes', 'standard'],
  ['/assistant/ask', 'standard'],
  ['/assistant/new', 'standard'],
  ['/assistant/case/:id', 'wide'],
  ['/assistant/papers', 'standard'],
  ['/assistant/report', 'standard'],
  ['/assistant/report/:version', 'standard'],
  ['/admin', 'standard'],
];

/** 工作區路由（作答與寫作）：寬度不夠左右對照時自動收合側邊欄。 */
const WORKSPACE_ROUTES: readonly string[] = [
  '/vocabulary',
  '/cloze',
  '/word-bank',
  '/structure',
  '/reading',
  '/mixed',
  '/practice/:section/:tier',
  '/exams/:examId',
  '/mock/:paperId',
  '/writing/translation/ai/:code',
  '/writing/translation/:examId',
  '/writing/essay/ai/:code',
  '/writing/essay/custom',
  '/writing/essay/exemplars/:id',
  '/writing/essay/:examId',
  '/writing/submissions/:id',
  '/assistant/case/:id',
];

/**
 * 標題上面有返回連結的頁：上緣少 16px，返回連結排在留白裡。全站的標題因此只有兩個高度：
 * 沒有返回連結的 32px、有返回連結的 56px（desktop-layout.spec.ts 守門）。
 */
const BACK_LINK_ROUTES: ReadonlySet<string> = new Set([
  '/practice/:section/:tier',
  '/exams/:examId',
  '/mock/:paperId',
  '/mock/report/:attemptId',
  '/mock/subject/:paperId',
  '/mock/subject/report/:attemptId',
  '/math/units',
  '/math/:paperId',
  '/math/:paperId/results',
  '/social/units',
  '/social/:paperId',
  '/science/:paperId',
  '/science/units/:subject/:unit',
  '/chinese/:paperId',
  '/chinese/units/:unit',
  '/review/today',
  '/review/last',
  '/review/plan',
  '/review/start',
  '/review/mixed',
  '/review/:subject/:unit',
  '/review/:subject/:unit/lesson',
  '/review/:subject/:unit/practice',
  '/foundation/check/:subject',
  '/foundation/fix',
  '/foundation/:subject',
  '/foundation/:subject/:slug',
  '/zh-writing/:id',
  '/zh/:kind',
  '/zh/:kind/:id',
  '/writing/translation',
  '/writing/essay',
  '/writing/translation/ai',
  '/writing/translation/ai/:code',
  '/writing/translation/:examId',
  '/writing/essay/ai',
  '/writing/essay/ai/:code',
  '/writing/essay/custom',
  '/writing/essay/exemplars',
  '/writing/essay/exemplars/:id',
  '/writing/essay/:examId',
  '/writing/submissions/:id',
  '/assistant/mistakes',
  '/assistant/ask',
  '/assistant/new',
  '/assistant/case/:id',
  '/assistant/papers',
  '/assistant/report',
  '/assistant/report/:version',
]);

/** 走預設寬度、不必列進 ROUTE_MODES 的路由（404）。只給測試用：App.tsx 新增路由時，測試逼作者決定寬度。 */
export const DEFAULT_MODE_ROUTES: readonly string[] = [
  '*',
  // 只轉址、不畫東西的舊網址。
  '/tutor', '/tutor/start', '/tutor/review', '/tutor/plan', '/tutor/mixed', '/tutor/:subject/:unit', '/foundation/today',
];

function findRoute<T extends readonly [string, unknown]>(routes: readonly T[], pathname: string): T | undefined {
  return routes.find(([pattern]) => matchPath({ path: pattern, end: true }, pathname) !== null);
}

export function desktopWidthMode(pathname: string): WidthMode {
  return findRoute(ROUTE_MODES, pathname)?.[1] ?? 'standard';
}

/** 路由表命中的那一條；「/writing/translation/ai」才不會被「/writing/translation/:examId」認走。 */
function routePattern(pathname: string): string | undefined {
  return findRoute(ROUTE_MODES, pathname)?.[0];
}

/** 作答與寫作頁（工作區路由）：寬度不夠時自動收合側邊欄。 */
export function isWorkspaceRoute(pathname: string): boolean {
  const pattern = routePattern(pathname);
  return pattern !== undefined && WORKSPACE_ROUTES.includes(pattern);
}

/** 內容容器在 ≥ lg 的寬度、左右與上下留白（手機的基底在 Layout）。mode：作答中的覆寫（lib/contentWidth.ts）。 */
export function contentClasses(pathname: string, mode: WidthMode = desktopWidthMode(pathname)): string {
  return `${WIDTH_CLASSES[mode]} ${BACK_LINK_ROUTES.has(routePattern(pathname) ?? '') ? 'lg:pt-4 lg:pb-4' : 'lg:pt-8 lg:pb-10'}`;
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
