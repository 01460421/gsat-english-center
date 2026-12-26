/**
 * 換頁才下載的程式（React.lazy 的 chunk）載入失敗：多半是網站剛更新，舊分頁要的 /assets/ 檔已經不在。
 * 整頁都載不出來時（RouteErrorBoundary），畫面上沒有東西會不見，所以自動重新載入一次；什麼時候可以自動、最多幾次，
 * 都由 index.html 的行內腳本決定（入口程式自己載入失敗時這個檔案還沒有執行，規則只能放在那裡）。
 * 頁面裡的一小塊載入失敗時（快捷鍵說明、首頁的一區）不自動：學生可能正在用同一頁的其他東西。
 */
import { timedSessionRunning } from './timedSession';

declare global {
  interface Window {
    /** index.html 的行內腳本提供；單元測試沒有。 */
    gsatReload?: { auto: (urls: readonly string[]) => void; now: (urls: readonly string[]) => void };
  }
}

const chunkErrors = new WeakSet<object>();

/** Vite 在動態匯入（含它的樣式表）失敗時發出這個事件，接著丟出同一個錯誤；記下來，錯誤邊界才分得出是檔案沒了還是程式出錯。 */
export function watchChunkErrors(): void {
  window.addEventListener('vite:preloadError', (e) => {
    const { payload } = e as Event & { payload?: unknown };
    if (typeof payload === 'object' && payload !== null) chunkErrors.add(payload);
  });
}

/** 錯誤訊息裡的檔案網址（Safari 不寫網址，就是空的）。 */
function filesOf(error: Error): string[] {
  return /(?:https?:\/\/[^/\s]+)?\/assets\/\S+/.exec(error.message)?.slice(0, 1) ?? [];
}

export function autoReload(error: Error): void {
  if (chunkErrors.has(error) && !timedSessionRunning()) window.gsatReload?.auto(filesOf(error));
}

/** 學生按了「重新整理」。 */
export function reloadNow(error: Error): void {
  if (window.gsatReload) window.gsatReload.now(filesOf(error));
  else window.location.reload();
}
