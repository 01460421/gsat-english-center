/**
 * 內容寬度的覆寫（docs/design/desktop-polish.md §9.1）：同一個網址先是開始畫面、按了才開始作答的頁（考卷、模擬考），
 * 開始畫面與成績和列表同寬（路由表的寬度），只有作答中才換成作答用的寬度。Layout 提供 context，作答中的元件呼叫 useContentWidth()。
 * 在繪製前就換好（useLayoutEffect），畫面不會先用舊的寬度閃一下；離開作答時自動還原。
 */
import { createContext, useContext, useLayoutEffect } from 'react';
import { useLocation } from 'react-router';
import { desktopWidthMode, type WidthMode } from './desktopLayout';

interface ContentWidth {
  mode: WidthMode;
  setOverride: (mode: WidthMode | null) => void;
}

export const ContentWidthContext = createContext<ContentWidth | null>(null);

/** 目前內容的寬度模式（不在 Layout 裡時看路由表）。 */
export function useWidthMode(): WidthMode {
  const { pathname } = useLocation();
  return useContext(ContentWidthContext)?.mode ?? desktopWidthMode(pathname);
}

/** 這個元件在畫面上時，內容用這個寬度；null＝照路由表。 */
export function useContentWidth(mode: WidthMode | null) {
  const setOverride = useContext(ContentWidthContext)?.setOverride;
  useLayoutEffect(() => {
    if (!setOverride || mode === null) return;
    setOverride(mode);
    return () => setOverride(null);
  }, [setOverride, mode]);
}
