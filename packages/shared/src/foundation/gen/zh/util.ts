/** 國文產生器共用的小工具：都是「從查證過的表抽題」，這裡只處理抽選與文字。 */
import type { DraftOption, Rand } from '../../generator';
import type { TableRow } from '../../types';

/** 兩列不能放在同一題：同一列，或表裡註明容易混在一起。 */
export const clash = (a: TableRow, b: TableRow): boolean => a.id === b.id || !!a.avoid?.includes(b.id) || !!b.avoid?.includes(a.id);
/** 從 rows 抽 n 列，彼此與 taken 都不衝突；不夠回 null。 */
export function pickRows<T extends TableRow>(r: Rand, rows: readonly T[], n: number, taken: readonly T[] = [], ok: (x: T, got: readonly T[]) => boolean = () => true): T[] | null {
  const got: T[] = [];
  for (const x of r.shuffle(rows)) if (got.length < n && ![...taken, ...got].some((t) => clash(t, x)) && ok(x, got)) got.push(x);
  return got.length === n ? got : null;
}
/** 第一句沒有說出答案的提示；都不行就用最後一句。 */
export const safeHint = (answer: string, ...candidates: string[]): string => candidates.find((h) => !h.includes(answer)) ?? candidates.at(-1)!;
/** 拿掉粗體。選項不可以只有正解有粗體。 */
export const plainText = (s: string): string => s.replaceAll('**', '');
export const option = (text: string, note: string, mistake: DraftOption['mistake']): DraftOption => ({ text, note, mistake });
/** 把空格依序填上；兩個空格的詞用「……」分開。 */
export function fill(sentence: string, words: string): string {
  const parts = words.split('……');
  let i = 0;
  return sentence.replace(/＿+/g, () => `**${parts[i++] ?? ''}**`);
}
