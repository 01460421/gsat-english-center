// @ts-check
/**
 * 「第二個人重做過」綁在內容上（docs/foundation-writing-guide.md §7）：重做時的題目、選項、答案、選文與圖算出一個指紋，
 * 寫進 verification.sha。之後改了其中任何一個字，指紋就對不上，那個能力或資料表回到「還沒檢查」，不會發布。
 *
 * 提示、步驟、選項說明、短課文字不算：改用詞不必整課重做。題目會變的東西一定要算進去，所以是「列出不算的」，新欄位預設會算。
 */
import { createHash } from 'node:crypto';

/** @typedef {any} Json */

const NOT_SOLVED = new Set(['use', 'level', 'family', 'hints', 'steps', 'seconds', 'traps', 'note', 'mistake', 'skill', 'credit', 'caption']);
/** 欄位照名稱排，換順序不影響指紋。 @param {Json} v @returns {Json} */
function solvable(v) {
  if (Array.isArray(v)) return v.map(solvable);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).filter((k) => !NOT_SOLVED.has(k) && v[k] !== undefined).sort().map((k) => [k, solvable(v[k])]));
}
/** @param {Json} v */
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

/** 一課的固定題、補一步的那一題、選文與題目裡的圖。 @param {Json} lesson @param {(src: string) => string | null} figureText 圖檔的內容 */
export function lessonSha(lesson, figureText) {
  const items = [...lesson.items, lesson.faded.item];
  const figures = [...new Set(items.flatMap((i) => (i.figure ? [i.figure.src] : [])))].sort().map((src) => [src, figureText(src)]);
  return sha([solvable(items), solvable(lesson.faded.given), solvable(lesson.passages ?? {}), figures]);
}
/** 資料表的每一列都是題目的材料，全部算。 @param {Json} table */
export const tableSha = (table) => sha([table.id, table.rev, table.rows]);
