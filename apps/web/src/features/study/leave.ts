/**
 * 登出、刪除帳號、「清掉，從頭開始」時這台的學習紀錄（docs/design/one-study.md §2.8）。
 * 這個檔跟著帳號選單載入，所以同步的程式要用時才載。
 *
 *   有開同步  先送出最後的變更，最多等 4 秒；確定帳號裡都有了才清掉這台的，不確定就留著並鎖住，本人登入就看得到。
 *             單元與基礎能力各自同步，所以各自確定、各自清
 *   沒開同步  不清，鎖住；學生勾了「也清掉」才清
 */
import { apiPost, getSessionNow } from '../../lib/api';
import { eraseFoundation, saveBeforeLogout } from '../foundation/leave';
import { eraseAttemptHistory, eraseAttemptsOf } from '../exams/redo/history';
import { eraseSubjectMocks } from '../mock/subject/erase';
import { dropWaiting, eraseStudyKeys, FOUNDATION_PREFIX, hasStudyData, PRACTICE_KEY, studyLock, SYNC_KEY } from './owner';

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
    if (all.some((s) => s?.finished === false && Object.keys(s.answers ?? {}).length + (s.checked?.length ?? 0) > 0)) return true;
    // 基礎能力：找起點、能力頁、今天的複習裡的那幾段做到一半。這三種不會存到帳號。
    const data = (name: string) => (JSON.parse(localStorage.getItem(FOUNDATION_PREFIX + name) ?? 'null') as { data?: unknown } | null)?.data;
    const session = data('session') as { done?: unknown[] } | null | undefined;
    const check = data('check') as { asks?: unknown[]; done?: boolean } | null | undefined;
    return (check?.done !== true && (check?.asks?.length ?? 0) > 0) || Object.keys(data('open') ?? {}).length > 0 || (session?.done?.length ?? 0) > 0;
  } catch {
    return false;
  }
}

const orLate = (save: Promise<boolean>): Promise<boolean> => Promise.race([save, new Promise<false>((done) => setTimeout(() => done(false), SAVE_WAIT_MS))]).catch(() => false);

/** 登出之前：單元的最後幾筆是不是確定都在帳號裡了。 */
async function savedToAccount(): Promise<boolean> {
  const { session, user } = getSessionNow();
  if (session !== 'in' || user === null || studyLock() !== null || !studySynced()) return false;
  return orLate(import('../tutor/sync').then((m) => m.saveAll(user)));
}

/** 基礎能力的那一份。 */
async function foundationToAccount(): Promise<boolean> {
  const { session, user } = getSessionNow();
  return session === 'in' && user !== null && studyLock() === null && (await saveBeforeLogout(user));
}

/** 登出。wipe：學生勾了「也清掉這台的學習紀錄」。伺服器沒有登出成功就丟例外，這台的什麼都不動。 */
export async function leave(path: '/auth/logout' | '/auth/logout-all', wipe: boolean): Promise<void> {
  const [saved, foundationSaved] = await Promise.all([savedToAccount(), orLate(foundationToAccount())]);
  // 這台是別人的紀錄時不可以清：登出的人不是擁有者。
  const mine = studyLock() === null;
  await apiPost(path);
  if (mine) dropWaiting();
  if (mine && wipe) {
    eraseStudyKeys(true);
    eraseAttemptHistory();
    eraseSubjectMocks();
  } else {
    if (foundationSaved) eraseFoundation();
    // 只剩擁有者這個記號時也拿掉，下一位才不會看到「這台有別人的紀錄」。
    if (saved || (foundationSaved && !hasStudyData())) eraseStudyKeys(false);
  }
}
/** 刪除帳號成功之後：這台屬於他的（或沒有主人的）一起清掉；另一個帳號的不動。 */
export function eraseAfterDelete(): void {
  const free = studyLock() === null;
  // 歷屆試題的成績每一筆都記了是誰的：這台是別人的時，他自己的那幾筆還是要刪。
  eraseAttemptsOf(getSessionNow().user, free);
  if (free) {
    eraseStudyKeys(true);
    // 各科模擬卷沒有記是誰的，和其他紀錄一樣：這台沒有別人時才清。
    eraseSubjectMocks();
  }
}
