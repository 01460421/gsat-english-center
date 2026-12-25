/** 登出時也要認得的鍵；獨立成檔，帳號選單才不用下載整個進度程式。 */
export const FOUNDATION_SYNC_KEY = 'gsat-foundation:v1:sync';

/** 刪掉這個開頭的每一個鍵。先列完再刪：瀏覽器刪掉幾個之後會重排順序，一邊數一邊刪會漏掉。讀不到 localStorage 時照樣丟出錯誤。 */
export function removeKeys(prefix: string): void {
  const all = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  for (const k of all) if (k?.startsWith(prefix)) localStorage.removeItem(k);
}
