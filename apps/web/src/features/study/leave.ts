/**
 * 登出、刪除帳號、「清掉，從頭開始」時這台的學習紀錄（docs/design/one-study.md §2.8）。
 * 這個檔跟著帳號選單載入，所以同步的程式要用時才載。
 *
 *   有開同步  先送出最後的變更，最多等 4 秒；確定帳號裡都有了才清掉這台的，不確定就留著並鎖住，本人登入就看得到
 *   沒開同步  不清，鎖住；學生勾了「也清掉」才清
 */
import { apiPost, getSessionNow } from '../../lib/api';
import { dropWaiting, eraseStudyKeys, PRACTICE_KEY, studyLock, SYNC_KEY } from './owner';

const SAVE_WAIT_MS = 4_000;

/** 這台正在替現在登入的人同步。 */
export function studySynced(): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null') as { user?: unknown } | null;
    const { user } = getSessionNow();
    return user !== null && v?.user === user;
  } catch {
    return false;
  }
}
/** 有沒有做到一半的練習（作答過或看過答案、還沒做完）。 */
export function hasHalfDone(): boolean {
  try {
    const all = Object.values(JSON.parse(localStorage.getItem(PRACTICE_KEY) ?? '{}') as Record<string, { finished?: unknown; answers?: object; checked?: unknown[] } | null>);
    return all.some((s) => s?.finished === false && Object.keys(s.answers ?? {}).length + (s.checked?.length ?? 0) > 0);
  } catch {
    return false;
  }
}

/** 登出之前：最後幾筆是不是確定都在帳號裡了。 */
async function savedToAccount(): Promise<boolean> {
  const { session, user } = getSessionNow();
  if (session !== 'in' || user === null || studyLock() !== null || !studySynced()) return false;
  const save = import('../tutor/sync').then((m) => m.saveAll(user));
  return Promise.race([save, new Promise<false>((done) => setTimeout(() => done(false), SAVE_WAIT_MS))]).catch(() => false);
}

/** 登出。wipe：學生勾了「也清掉這台的學習紀錄」。伺服器沒有登出成功就丟例外，這台的什麼都不動。 */
export async function leave(path: '/auth/logout' | '/auth/logout-all', wipe: boolean): Promise<void> {
  const saved = await savedToAccount();
  // 這台是別人的紀錄時不可以清：登出的人不是擁有者。
  const mine = studyLock() === null;
  await apiPost(path);
  if (mine) dropWaiting();
  if (mine && wipe) eraseStudyKeys(true);
  else if (saved) eraseStudyKeys(false);
}
/** 刪除帳號成功之後：這台屬於他的（或沒有主人的）一起清掉；另一個帳號的不動。 */
export function eraseAfterDelete(): void {
  if (studyLock() === null) eraseStudyKeys(true);
}
