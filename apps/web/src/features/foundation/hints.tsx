/**
 * 考題與弱點頁用的基礎能力連結（docs/design/foundation.md §11）。這個檔案很小，可以直接 import；
 * 真正的內容（能力表、連結檔）看完答案或交卷後才下載，載不到（離線、還沒有內容）就什麼都不顯示，不影響原本的頁面。
 * 基礎能力還沒開放時（study/open.ts）全部不顯示，也不下載。
 *
 * 回到考題用網址的錨點（/math/gsat-115-ma#mq-3），由 components/HashJump.tsx 捲到那一題；全站只有這一種寫法。
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { foundationOpen } from '../study/open';
import type { HintData } from './components/Hints';

type Inner = typeof import('./components/Hints');
interface Ready {
  c: Inner;
  data: HintData;
}
let got: Ready | null = null;
/**
 * 在 effect 裡載，不用 Suspense：考卷頁換篩選是 transition，裡面有東西在等下載時，整個畫面會跟著等。
 * 載過一次之後同步拿得到，換題不會閃。
 */
function useHints(needed: boolean): Ready | null {
  const want = needed && foundationOpen();
  const [ready, setReady] = useState(got);
  useEffect(() => {
    if (!want || ready) return;
    let on = true;
    import('./components/Hints')
      .then(async (c) => {
        got = { c, data: await c.loadHintData() };
        if (on) setReady(got);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [want, ready]);
  return want ? ready : null;
}
/** 現在這一頁，補完基礎要回來的地方；篩選與主題都在查詢字串裡。 */
function useHere(): string {
  const { pathname, search } = useLocation();
  return pathname + search;
}

/** 整份卷子：兩題以上的錯題都用到同一個能力才說。wrong 是題號。 */
export function PaperHints(props: { paper: string; wrong: readonly string[] }) {
  const h = useHints(props.wrong.length >= 2);
  const from = useHere();
  return h && <h.c.PaperHints data={h.data} {...props} from={from} />;
}
/** 一題答錯之後的「這一題可能用到」。anchor 是這一題的元素 id，回來時捲到同一題。 */
export function ItemHint({ anchor, ...props }: { paper: string; label: string; anchor: string }) {
  const h = useHints(true);
  const from = `${useHere()}#${encodeURIComponent(anchor)}`;
  return h && <h.c.ItemHint data={h.data} {...props} from={from} />;
}
/** 英文的弱點代碼（學習報告、加強卷）→ 可以先補的基礎。 */
export function CodeHints(props: { codes: readonly string[] }) {
  const h = useHints(props.codes.length > 0);
  const from = useHere();
  return h && <h.c.CodeHints data={h.data} {...props} from={from} />;
}
/** 測試用：忘掉載過的檔。 */
export const resetHints = (): void => {
  got = null;
};

/** 還沒開始作答、網址指到某一題時：先說等一下會到哪一題。 */
export function JumpNote() {
  const { hash } = useLocation();
  const label = /^#(?:q|mq|sq|nq|zq)-([A-Za-z0-9-]{1,8})$/.exec(hash)?.[1];
  if (label === undefined || !foundationOpen()) return null;
  return <p className="rounded-control bg-surface-2 px-4 py-3">選好模式、開始作答後，會直接到第 {label} 題。</p>;
}
