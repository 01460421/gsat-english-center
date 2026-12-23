/** 目前捲到哪一題：最後一個上緣已經過了畫面上方三分之一的題目（題號一覽標出「目前這一題」）。 */
import { useEffect, useState } from 'react';

export function useCurrentItem(labels: readonly string[], anchorId: (label: string) => string): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  const key = labels.join('|');
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = window.innerHeight / 3;
      let found: string | null = null;
      for (const label of key.split('|')) {
        const el = document.getElementById(anchorId(label));
        const box = el?.getBoundingClientRect();
        // 沒有排版的元素（收起來的、測試環境）高度是 0，不算。
        if (box && box.height > 0 && box.top <= line) found = label;
      }
      setCurrent(found);
    };
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };
    schedule();
    // 桌機的內容在自己的捲動區裡：捲動事件不冒泡，要在捕捉階段聽。
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', schedule, { capture: true });
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [key, anchorId]);
  return current;
}
