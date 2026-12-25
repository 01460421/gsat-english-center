/**
 * 列表頁的 sticky 篩選列（docs/design/desktop-ui.md §3.3、§4.7）：篩選膠囊、頁內跳轉、筆數放在這裡，捲動後仍看得到。
 * 只在 ≥ lg 黏住（全部樣式帶 lg: 前綴），底色鋪滿 main、內容對齊頁面左右緣（page-bar），並把自己的高度寫進 <html> 的 --sticky-bar-h，給：
 *   - html 的 scroll-padding-top：Tab、錨點跳轉時內容不會被篩選列蓋住（WCAG 2.4.11）；
 *   - DataTable 的 sticky 表頭的 top；/words 篩選欄的 top 與 max-h。
 *
 * 兩種用法：包一個新的桌機元素（<StickyBar>），或把 STICKY_BAR_CLASS 與 useStickyBar 加在原本就存在的篩選容器上
 * （只加 lg: class，手機像素不變，R1）。
 */
import { useRef, type ReactNode, type RefObject } from 'react';
import { useIsDesktop } from '../../lib/media';
import { useStickyHeightVar } from './scroll';

export const STICKY_BAR_CLASS = 'lg:sticky lg:top-0 lg:z-10 lg:page-bar lg:bg-bg/95 lg:py-2 lg:backdrop-blur';

/** 在 ≥ lg 把 ref 元素的高度寫進 --sticky-bar-h（卸載時移除）。 */
export function useStickyBar(ref: RefObject<HTMLElement | null>) {
  const isDesktop = useIsDesktop();
  useStickyHeightVar(ref, '--sticky-bar-h', { enabled: isDesktop });
}

export function StickyBar({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyBar(ref);
  return (
    <div ref={ref} role={label ? 'region' : undefined} aria-label={label} data-sticky-bar="" className={`${STICKY_BAR_CLASS} ${className}`}>
      {children}
    </div>
  );
}
