/**
 * 窄螢幕上折不開的長公式（一整個分數、根號、化學式）縮小到放得下，不用左右捲才看得完。
 * 全部公式共用一個 ResizeObserver：瀏覽器排版完才量，不會為了幾百條公式反覆重算版面。
 */

/** 最多縮到原本的七成；再小就看不清楚，剩下的照舊在自己的框裡捲動。 */
export const MIN_FIT = 0.7;

let observer: ResizeObserver | null = null;
const watched = new Set<HTMLElement>();

function fit(entries: readonly ResizeObserverEntry[]): void {
  // 先全部量完再改，中間不必重排。
  const sizes = entries.map(({ target }) => ({ el: target as HTMLElement, scroll: target.scrollWidth, client: target.clientWidth }));
  for (const { el, scroll, client } of sizes) {
    if (client === 0 || scroll <= client + 1) continue;
    const now = Number.parseFloat(el.style.fontSize) / 100 || 1;
    const next = Math.max(MIN_FIT, Math.floor(now * (client / scroll) * 98) / 100);
    if (next >= now) continue;
    el.style.fontSize = `${next * 100}%`;
    // 公式變小，外框可能跟著變窄：重新排版後再量一次，直到放得下或縮到底。
    observer?.unobserve(el);
    observer?.observe(el);
  }
}

/** 視窗變寬（轉成橫的）時先還原，再重新量。 */
let lastWidth = 0;
function reset(): void {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  for (const el of watched) {
    el.style.removeProperty('font-size');
    observer?.unobserve(el);
    observer?.observe(el);
  }
}

export function fitWidth(el: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  if (watched.size === 0) {
    lastWidth = window.innerWidth;
    window.addEventListener('resize', reset);
  }
  observer ??= new ResizeObserver(fit);
  watched.add(el);
  observer.observe(el);
  return () => {
    watched.delete(el);
    observer?.unobserve(el);
    if (watched.size === 0) window.removeEventListener('resize', reset);
  };
}
