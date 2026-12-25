/**
 * 讀不懂的原文另外留著（docs/design/one-study.md §2.5）：最多 3 份、共 300 KB，滿了保留最早的，不自動刪。
 * 存得進去才可以覆蓋原來的鍵，所以每一支都回傳有沒有存好。基礎能力讀不懂的也放這裡，from 看得出是哪一邊的。
 */
export const KEPT_KEY = 'gsat-tutor-kept:v1';
const MAX_ENTRIES = 3;
const MAX_CHARS = 300 * 1024;
export interface Kept {
  at: number;
  /** 原本在哪個鍵。 */
  from: string;
  text: string;
}
const isKept = (v: unknown): v is Kept => typeof v === 'object' && v !== null && typeof (v as Kept).at === 'number' && typeof (v as Kept).from === 'string' && typeof (v as Kept).text === 'string';

export function readKept(): Kept[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEPT_KEY);
    if (raw === null) return [];
    const body: unknown = JSON.parse(raw);
    if (Array.isArray(body) && body.every(isKept)) return body;
  } catch {
    if (raw === null) return [];
  }
  // 這個鍵自己壞了：整段當成一份，照樣留著。
  return [{ at: 0, from: KEPT_KEY, text: raw }];
}
/** 已經有同樣的一份就不再存。第一份不管多大都收：不收的話，這台從此存不了任何紀錄。 */
export function keepText(from: string, text: string): boolean {
  const list = readKept();
  if (list.some((k) => k.from === from && k.text === text)) return true;
  if (list.length >= MAX_ENTRIES || (list.length > 0 && list.reduce((n, k) => n + k.text.length, text.length) > MAX_CHARS)) return false;
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify([...list, { at: Date.now(), from, text }]));
    return true;
  } catch {
    return false;
  }
}
/** 學生自己按了刪除：兩邊的都不要。 */
export const clearKept = (): void => dropKeptWhere(() => true);
/** 只清單元的，或只清基礎能力的那幾份：一邊清掉時，另一邊讀不懂的原文還要留著。 */
export const clearKeptOf = (side: 'units' | 'foundation'): void => dropKeptWhere((k) => k.from.startsWith('gsat-foundation:') === (side === 'foundation'));
function dropKeptWhere(gone: (k: Kept) => boolean): void {
  try {
    const list = readKept();
    const rest = list.filter((k) => !gone(k));
    if (rest.length === 0) localStorage.removeItem(KEPT_KEY);
    else if (rest.length < list.length) localStorage.setItem(KEPT_KEY, JSON.stringify(rest));
  } catch {
    // 不能存資料的瀏覽器。
  }
}
