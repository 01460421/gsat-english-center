/**
 * 網址帶著題號（/math/gsat-115-ma#mq-3）進來時跳到那一題。卷子要先載入、選好作答模式，題目才會出現，
 * 所以等到那個元素真的在畫面上才捲過去，只跳一次。
 * 文意選填、篇章結構、摘要句的題目沒有自己的區塊，只有選文裡的空格（data-question="21"）：跳到那個空格。
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router';

/** 題號可能有中文與括號：「一、2」「二(3)」；網址裡是編碼過的。 */
const ITEM = /^(q|mq|sq|nq|zq)-([^\s"\\]+)$/;
const decoded = (hash: string): string => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
};
/** 其他題目都出現了、這一題還是沒有：再等一下就不找了，不要一直盯著整頁的變化。 */
const GIVE_UP_MS = 5000;

export function HashJump() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const id = decoded(hash);
    const m = ITEM.exec(id);
    if (!m) return;
    const [, prefix, label] = m;
    let observer: MutationObserver | null = null;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const jump = () => {
      const block = document.getElementById(id);
      const el = block ?? document.querySelector<HTMLElement>(`main [data-question="${label}"]`);
      if (!el) {
        if (timer === null && observer && document.querySelector(`main [id^="${prefix}-"]`)) timer = setTimeout(() => observer?.disconnect(), GIVE_UP_MS);
        return false;
      }
      observer?.disconnect();
      frame = requestAnimationFrame(() => {
        el.scrollIntoView({ block: block ? 'start' : 'center' });
        if (!el.contains(document.activeElement)) {
          if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
          el.focus({ preventScroll: true });
        }
      });
      return true;
    };
    const stop = () => {
      observer?.disconnect();
      if (timer !== null) clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
    if (jump()) return stop;
    observer = new MutationObserver(jump);
    observer.observe(document.body, { childList: true, subtree: true });
    return stop;
  }, [pathname, hash]);
  return null;
}
