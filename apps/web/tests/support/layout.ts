/**
 * 桌機版面的量測（desktop-layout.spec.ts；規則在 docs/design/desktop-polish.md §9）。
 * 量的是畫面上真的畫出來的東西（文字、框線、底色、圖、輸入框），不是容器：容器置中但內容只佔左半邊一樣是錯的。
 */
import type { Page } from '@playwright/test';

export interface LayoutBox {
  left: number;
  right: number;
}

export interface LayoutReport {
  /** 側邊欄右邊的空間（main 扣掉讓給側邊欄的 padding）。 */
  space: LayoutBox;
  /** 內容區（扣掉 --page-px）。 */
  content: LayoutBox;
  /** 頁尾的框線。 */
  footer: LayoutBox;
  /** 內容區裡畫出來的東西的左右緣；黏在頂端的列不算，頁尾不算。 */
  ink: LayoutBox;
  /** 作答工具列、篩選列裡面那一排的左右緣（放在右邊留白裡的題號方格不算）。 */
  bars: LayoutBox[];
  /** 超出內容區左右緣（容許選中列的淡底往外一點）的元素。 */
  outside: string[];
  /** 互相重疊的文字（同一個畫面裡）。 */
  overlaps: string[];
  /** 第一個 <h1> 的上緣（頁面座標）；只給讀報器的不算，是 null。 */
  titleTop: number | null;
  /** 整頁水平溢出幾 px（要用畫得出捲軸的瀏覽器量，見 desktop-layout.spec.ts 的 --hide-scrollbars）。 */
  overflow: number;
  /** 最長的一行中文有幾個字寬（rem），和它的開頭。 */
  longest: { rem: number; text: string };
}

/** 選中的列、螢光筆、題組淡底往外的容許量。 */
const BLEED_PX = 20;

export async function measureLayout(page: Page): Promise<LayoutReport> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  return page.evaluate((bleed) => {
    const main = document.querySelector<HTMLElement>('main');
    const container = main?.querySelector<HTMLElement>('[data-page-content]');
    const footerNav = main?.querySelector<HTMLElement>('footer > nav[aria-label="網站資訊"]');
    if (!main || !container || !footerNav) throw new Error('找不到 main、內容容器或頁尾');
    const inner = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { left: r.left + parseFloat(s.paddingLeft), right: r.right - parseFloat(s.paddingRight) };
    };
    const space = inner(main);
    const content = inner(container);
    const name = (el: Element) => `<${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 60)}"> ${(el.textContent ?? '').trim().slice(0, 24)}`;
    const visible = (c: string) => c !== 'transparent' && !/(,|\/)\s*0\)$/.test(c);
    /** 會捲動或裁切的祖先：看得到的只有它裡面。 */
    const clipOf = (from: Element | null) => {
      const box = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
      for (let p = from; p && p !== container; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'visible' || s.display === 'inline') continue;
        const r = p.getBoundingClientRect();
        box.left = Math.max(box.left, r.left);
        box.right = Math.min(box.right, r.right);
        box.top = Math.max(box.top, r.top);
        box.bottom = Math.min(box.bottom, r.bottom);
      }
      return box;
    };
    const ink = { left: Infinity, right: -Infinity };
    const outside: string[] = [];
    const longest = { rem: 0, text: '' };
    const texts: { el: Element; r: DOMRect }[] = [];
    const bars = Array.from(container.querySelectorAll<HTMLElement>('[data-attempt-bar], [data-sticky-bar]'));
    const add = (el: Element, left: number, right: number, clip: LayoutBox) => {
      const l = Math.max(left, clip.left);
      const r = Math.min(right, clip.right);
      if (r - l < 1) return;
      if (l < content.left - bleed || r > content.right + bleed) outside.push(name(el));
      ink.left = Math.min(ink.left, l);
      ink.right = Math.max(ink.right, r);
    };
    const range = document.createRange();
    for (const el of container.querySelectorAll('*')) {
      if (bars.includes(el as HTMLElement) || el.closest('.sr-only, dialog, svg svg, [aria-hidden="true"] *, .katex, .katex *')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) continue;
      const inBar = bars.some((b) => b.contains(el));
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 1) continue;
      const clip = clipOf(el.parentElement);
      const textClip = clipOf(el);
      const painted =
        visible(s.backgroundColor) ||
        (parseFloat(s.borderTopWidth) > 0 && visible(s.borderTopColor)) ||
        (parseFloat(s.borderBottomWidth) > 0 && visible(s.borderBottomColor)) ||
        /^(img|svg|canvas|input|textarea|select)$/i.test(el.tagName);
      if (painted && !inBar) add(el, r.left, r.right, clip);
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          if (line.width < 2) continue;
          if (!inBar) add(el, line.left, line.right, textClip);
          if (line.top < innerHeight && line.bottom > 0 && line.top < textClip.bottom - 2 && line.bottom > textClip.top + 2) texts.push({ el, r: line });
          const rem = Math.min(line.right, clip.right) - Math.max(line.left, clip.left);
          if (/[一-鿿]{8}/.test(node.textContent) && el.closest('p, li, dd') && rem / 16 > longest.rem) {
            longest.rem = Math.round((rem / 16) * 10) / 10;
            longest.text = node.textContent.trim().slice(0, 30);
          }
        }
      }
    }
    // 重疊：同一個畫面裡兩段不同元素的文字疊在一起（黏在頂端的列蓋住底下的內容是正常的，不算；行距裡的一兩 px 不算）。
    const overlaps: string[] = [];
    const flow = texts.filter((t) => !bars.some((b) => b.contains(t.el)) && !t.el.closest('[class*="overflow-y-auto"]'));
    for (let i = 0; i < flow.length; i += 1) {
      for (let j = i + 1; j < flow.length; j += 1) {
        const [a, b] = [flow[i]!, flow[j]!];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 3 && y > 8) overlaps.push(`${name(a.el)} ✕ ${name(b.el)}`);
      }
    }
    const f = footerNav.getBoundingClientRect();
    const h1 = container.querySelector<HTMLElement>('h1');
    const h1Box = h1 && !h1.closest('.sr-only') ? h1.getBoundingClientRect() : null;
    return {
      space,
      content,
      footer: { left: f.left, right: f.right },
      ink,
      bars: bars.map((b) => {
        const kids = Array.from(b.matches('[data-attempt-bar]') ? (b.firstElementChild?.children ?? []) : b.children)
          .filter((k) => k.checkVisibility() && getComputedStyle(k).position !== 'absolute')
          .map((k) => k.getBoundingClientRect())
          .filter((r) => r.width > 0);
        return { left: Math.min(...kids.map((r) => r.left)), right: Math.max(...kids.map((r) => r.right)) };
      }),
      outside: outside.slice(0, 5),
      overlaps: overlaps.slice(0, 5),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      titleTop: h1Box && h1Box.width > 2 ? h1Box.top + scrollY : null,
      longest,
    };
  }, BLEED_PX);
}
