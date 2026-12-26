/**
 * 各科模擬卷在這台裝置的東西整份清掉（作答、成績、自評、開考過的卷名；鍵見 store.ts）。
 * 帳號選單每一頁都會載到這裡，所以不引用 store。紀錄沒有記是誰的：只在「刪除這台裝置的學習紀錄」、登出時勾了清掉、刪除帳號時用。
 */
export const SUBJECT_MOCK_PREFIX = 'gsat-subject-mock:v1:';

function keysHere(): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(SUBJECT_MOCK_PREFIX));
  } catch {
    return [];
  }
}
export const hasSubjectMocks = (): boolean => keysHere().length > 0;
export function eraseSubjectMocks(): void {
  try {
    for (const k of keysHere()) window.localStorage.removeItem(k);
  } catch {
    // 不能存資料的瀏覽器：本來就沒有。
  }
}
