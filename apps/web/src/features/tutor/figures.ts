/**
 * 先把等一下會看到的圖抓下來（docs/design/tutor.md §3.2）：出現第一題之後在背景做，斷線時重點與下一題的圖還在。
 * 一次兩張、排在後面，不和題目搶網路；開了節省流量的不做。
 */
import type { TutorFigure, TutorItem, TutorUnitReview } from '@gsat/shared';
import { DATA_BASE_URL } from '../../data/client';

const AT_ONCE = 2;
/** 重點和例題最多先抓這麼多張。 */
export const REVIEW_FIGURES = 12;
const kept = new Map<string, HTMLImageElement>();
const queue: string[] = [];
let running = 0;

const saving = (): boolean => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
function pump(): void {
  while (running < AT_ONCE && queue.length > 0) {
    const file = queue.shift()!;
    const img = new Image();
    running += 1;
    kept.set(`${DATA_BASE_URL}${file}`, img);
    const next = (ok: boolean) => () => {
      running -= 1;
      // 失敗的下次再試。
      if (!ok) kept.delete(`${DATA_BASE_URL}${file}`);
      pump();
    };
    img.onload = next(true);
    img.onerror = next(false);
    img.src = `${DATA_BASE_URL}${file}`;
  }
}
/** first：放到最前面（下一題的圖比重點的急）。 */
export function prefetchFigures(list: ReadonlyArray<TutorFigure | null>, first = false): void {
  if (saving()) return;
  const fresh = [...new Set(list.flatMap((f) => (f ? [f.file] : [])))].filter((f) => !kept.has(`${DATA_BASE_URL}${f}`) && !queue.includes(f));
  if (first) queue.unshift(...fresh);
  else queue.push(...fresh);
  pump();
}
export const reviewFigures = (r: Pick<TutorUnitReview, 'key_points' | 'examples'>): Array<TutorFigure | null> => [...r.key_points.map((p) => p.figure), ...r.examples.map((e) => e.figure)].filter((f) => f !== null).slice(0, REVIEW_FIGURES);
export const itemFigures = (i: TutorItem | null): TutorFigure[] => i?.figures ?? [];

/** 等圖真的載好（今天的複習，整輪先載好才能說可以離線做）。有一張沒載到就是 false。 */
export const loadFigures = (list: ReadonlyArray<TutorFigure | null>): Promise<boolean> => loadImages(list.flatMap((f) => (f ? [`${DATA_BASE_URL}${f.file}`] : [])));
/** 同上，給網址。 */
export async function loadImages(urls: readonly string[]): Promise<boolean> {
  const done = await Promise.all(
    [...new Set(urls)].map((url) => {
      const old = kept.get(url);
      if (old?.complete && old.naturalWidth > 0) return true;
      return new Promise<boolean>((ok) => {
        const img = new Image();
        img.onload = () => {
          // 留著參照，斷線後畫面上的同一張圖才不必再下載。
          kept.set(url, img);
          ok(true);
        };
        img.onerror = () => ok(false);
        img.src = url;
      });
    }),
  );
  return done.every(Boolean);
}
