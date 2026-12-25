/**
 * 桌機版面依路徑決定的事（lib/desktopLayout.ts）：寬度模式的對照表、工作區路由、側邊欄的目前位置與自動收合。
 * 對照表要涵蓋 App.tsx 的每一條路由：新增路由的人一定要決定它的寬度（列進 ROUTE_MODES 或 DEFAULT_MODE_ROUTES）。
 */
import { describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';
import { EXAM_TABS, PAGES, SIDEBAR_NAV } from '../modules';
import {
  DEFAULT_MODE_ROUTES,
  ROUTE_MODES,
  desktopWidthMode,
  isWorkspaceRoute,
  resolveSidebarState,
  sidebarActivePath,
} from './desktopLayout';

/** App.tsx 裡 <Route path="…"> 的路徑（加上開頭的 /）；原始碼用 Vite 的 ?raw 匯入（src/ 的 tsconfig 沒有 node 型別）。 */
function appRoutePaths(): string[] {
  return [...appSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => (m[1] === '*' ? '*' : `/${m[1]}`));
}

describe('desktopWidthMode', () => {
  const classified = new Set([...ROUTE_MODES.map(([pattern]) => pattern), ...DEFAULT_MODE_ROUTES]);

  it('App.tsx 的每一條路由與 PAGES 的每個路徑都在對照表裡（或確定走 standard）', () => {
    const routes = appRoutePaths();
    expect(routes.length).toBeGreaterThan(15);
    for (const path of [...routes, ...PAGES.map((p) => p.path)]) {
      expect(classified.has(path), `${path} 沒有登記寬度模式（desktopLayout.ts 的 ROUTE_MODES 或 DEFAULT_MODE_ROUTES）`).toBe(true);
    }
  });

  it('三種寬度（docs/design/desktop-polish.md §9.1）', () => {
    // 開始畫面、單元清單與成績和列表同寬；作答中才由頁面換成 reading 或 wide（lib/contentWidth.ts）。
    for (const path of ['/math/gsat-matha-113', '/math/gsat-matha-113/results', '/math/units', '/social/gsat-social-113', '/social/units', '/science/gsat-nat-115', '/exams/gsat-115', '/mock/gsat-115']) {
      expect(desktopWidthMode(path), path).toBe('standard');
    }
    expect(desktopWidthMode('/science/units/physics/x')).toBe('reading');
    for (const path of ['/', '/words', '/chat', '/settings', '/about', '/account', '/privacy', '/admin', '/assistant', '/mock/report/x', '/no-such-page']) {
      expect(desktopWidthMode(path), path).toBe('standard');
    }
    for (const path of ['/practice/reading/basic', '/assistant/case/case-1', '/writing/essay/gsat-115', '/writing/essay/ai/1d423d']) {
      expect(desktopWidthMode(path), path).toBe('wide');
    }
  });

  it('同一組的頁寬度相同，換頁時左右緣不動', () => {
    const groups = [
      EXAM_TABS.map((t) => t.path),
      ['/practice', '/vocabulary', '/cloze', '/word-bank', '/structure', '/reading', '/mixed', '/practice/cloze/top'],
      ['/writing', '/translation', '/composition', '/zh-writing', '/writing/translation', '/writing/essay/ai', '/writing/translation/gsat-115', '/writing/essay/custom', '/writing/submissions/sub-1'],
    ];
    for (const paths of groups) expect(new Set(paths.map(desktopWidthMode)).size, paths.join(' ')).toBe(1);
  });

  it('側邊欄「歷屆試題」和頁面上的分頁同一個順序', () => {
    const group = SIDEBAR_NAV.find((item) => item.children?.some((c) => c.path === '/exams'));
    expect(group?.children?.map((c) => c.path)).toEqual(['/exams', '/math', '/chinese', '/social', '/science', '/mock']);
    expect(EXAM_TABS.map((t) => t.path)).toEqual(['/exams', '/math', '/chinese', '/social', '/science', '/mock']);
  });

  it('作文範文：兩條規則在 :examId 之前（結果頁是工作區；docs/design/model-essays.md §8.3）', () => {
    expect(desktopWidthMode('/writing/essay/exemplars')).toBe('standard');
    expect(isWorkspaceRoute('/writing/essay/exemplars/x')).toBe(true);
    expect(isWorkspaceRoute('/writing/essay/exemplars')).toBe(false);
    const order = ROUTE_MODES.map(([pattern]) => pattern);
    expect(order.indexOf('/writing/essay/exemplars')).toBeLessThan(order.indexOf('/writing/essay/:examId'));
    expect(order.indexOf('/writing/essay/exemplars/:id')).toBeLessThan(order.indexOf('/writing/essay/:examId'));
    expect(sidebarActivePath('/writing/essay/exemplars')).toBe('/composition');
    expect(sidebarActivePath('/writing/essay/exemplars/x')).toBe('/composition');
  });

  it('isWorkspaceRoute', () => {
    expect(isWorkspaceRoute('/exams/gsat-115')).toBe(true);
    expect(isWorkspaceRoute('/exams')).toBe(false);
    expect(isWorkspaceRoute('/writing/translation/ai')).toBe(false);
  });
});

describe('sidebarActivePath', () => {
  it('寫作的子頁依題型標「中譯英」「英文作文」，其他寫作頁標「寫作」', () => {
    expect(sidebarActivePath('/writing/translation')).toBe('/translation');
    expect(sidebarActivePath('/writing/translation/gsat-115')).toBe('/translation');
    expect(sidebarActivePath('/writing/translation/ai/1d423d')).toBe('/translation');
    expect(sidebarActivePath('/writing/essay/custom')).toBe('/composition');
    expect(sidebarActivePath('/writing/essay/ai')).toBe('/composition');
    expect(sidebarActivePath('/writing')).toBe('/writing');
    expect(sidebarActivePath('/writing/submissions/sub-1')).toBe('/writing');
  });

  it('子頁屬於它的列表頁；首頁只在 / 亮；沒有對應的項目時是 null', () => {
    expect(sidebarActivePath('/')).toBe('/');
    expect(sidebarActivePath('/exams/gsat-115')).toBe('/exams');
    expect(sidebarActivePath('/mock/report/x')).toBe('/mock');
    expect(sidebarActivePath('/practice/reading/basic')).toBe('/practice');
    expect(sidebarActivePath('/settings')).toBe('/settings');
    expect(sidebarActivePath('/about')).toBe('/about');
    expect(sidebarActivePath('/privacy')).toBeNull();
    expect(sidebarActivePath('/account')).toBeNull();
    expect(sidebarActivePath('/wordsmith')).toBeNull();
  });

  it('每個 PAGES 路徑都標自己', () => {
    for (const page of PAGES) expect(sidebarActivePath(page.path)).toBe(page.path);
  });
});

describe('resolveSidebarState', () => {
  const base = { pref: null, desktop: true, pointerFine: true, workspace: true, narrowForWorkspace: true } as const;

  it('工作區路由、寬度不夠、沒設定過、有滑鼠：自動收合', () => {
    expect(resolveSidebarState(base)).toBe('collapsed');
    expect(resolveSidebarState({ ...base, workspace: false })).toBe('expanded');
    expect(resolveSidebarState({ ...base, narrowForWorkspace: false })).toBe('expanded');
  });

  it('使用者的設定優先', () => {
    expect(resolveSidebarState({ ...base, pref: 'expanded' })).toBe('expanded');
    expect(resolveSidebarState({ ...base, workspace: false, pref: 'collapsed' })).toBe('collapsed');
  });

  it('手機與觸控為主的裝置一律展開（連已存的「收合」也不套用）', () => {
    expect(resolveSidebarState({ ...base, desktop: false, pref: 'collapsed' })).toBe('expanded');
    expect(resolveSidebarState({ ...base, pointerFine: false, pref: 'collapsed' })).toBe('expanded');
    expect(resolveSidebarState({ ...base, pointerFine: false })).toBe('expanded');
  });
});
