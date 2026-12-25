/**
 * 開始作答、清除重來時換整個畫面：原本按的按鈕會消失，頁面也從長變短（或反過來）。
 * 先讓新畫面畫出來，再捲回頂端、把焦點移到頁面的 <h1>，學生才會從第一題的開頭看起，鍵盤與報讀也不會掉回選單。
 */
import { flushSync } from 'react-dom';

export function switchView(update: () => void): void {
  flushSync(update);
  window.scrollTo({ top: 0 });
  const heading = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}
