/** 化學卷封面的週期表：從圖的文字說明讀出元素（components/ElementTable.tsx 重排）。 */
import type { ScienceFigure } from '@gsat/shared';

export interface ElementCell {
  no: number;
  symbol: string;
  mass: string;
}

const COUNT = 36;

/** 圖的文字說明 → 36 個元素；不是週期表或讀不齊時回傳 null。 */
export function parseElements(figure: Pick<ScienceFigure, 'kind' | 'alt' | 'removed'>): ElementCell[] | null {
  if (figure.removed || figure.kind !== 'table_image' || !figure.alt.includes('週期表')) return null;
  const cells = [...figure.alt.matchAll(/(\d+) ([A-Z][a-z]?) (\d+\.\d+)/g)].map((m) => ({ no: Number(m[1]), symbol: m[2] ?? '', mass: m[3] ?? '' }));
  return cells.length === COUNT && cells.every((c, i) => c.no === i + 1) ? cells : null;
}

/** 週期表的位置 [週期, 族]。 */
export function elementPosition(no: number): [period: number, group: number] {
  if (no <= 2) return [1, no === 1 ? 1 : 18];
  if (no <= 18) {
    const i = (no - 3) % 8;
    return [no <= 10 ? 2 : 3, i < 2 ? i + 1 : i + 11];
  }
  return [4, no - 18];
}

/**
 * 窄螢幕的位置 [列, 欄]：八欄剛好是主族（第 1、2、13～18 族），同一族上下對齊；過渡元素（21～30 號）放不進去，移到最下面兩列。
 */
export function narrowPosition(no: number): [row: number, column: number] {
  const [period, group] = elementPosition(no);
  if (group > 2 && group < 13) return [group < 8 ? 5 : 6, group < 8 ? group - 2 : group - 7];
  return [period, group > 2 ? group - 10 : group];
}
