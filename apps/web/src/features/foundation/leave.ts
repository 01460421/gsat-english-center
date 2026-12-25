/**
 * 登出與刪除帳號時要做的事，由 study/leave.ts 與 study/owner.ts 呼叫（帳號選單在每一頁，所以這個檔不匯入進度程式，需要時才下載）。
 *   - 有把進度存到帳號的人登出：先送完最後的，確定存好了才清掉這台裝置的，登入後會回來；
 *   - 沒有存到帳號的人登出：進度只有這台裝置有，不清掉；每一份都記著是誰的，別的帳號看不到。
 */
import { clearKeptOf } from '../tutor/kept';
import { FOUNDATION_SYNC_KEY, removeKeys } from './keys';

/** 登出前先呼叫。user 是現在登入的人；這台替別人同步時不送也不清。回 true＝帳號裡已經有完整的一份，登出後可以清掉這台的。 */
export async function saveBeforeLogout(user: string): Promise<boolean> {
  try {
    const setting = JSON.parse(localStorage.getItem(FOUNDATION_SYNC_KEY) ?? 'null') as { user?: unknown } | null;
    if (setting?.user !== user) return false;
    return await (await import('./sync')).flushAll();
  } catch {
    return false;
  }
}
/** 清掉這台裝置上的基礎能力進度，連同讀不懂、另外留著的那幾份。 */
export function eraseFoundation(): void {
  clearKeptOf('foundation');
  try {
    removeKeys('gsat-foundation:');
    // 同一個分頁裡已經開著的頁面靠這個事件重讀。
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
  } catch {
    // 不能用就算了：本來就存不進去。
  }
}
