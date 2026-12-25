/**
 * 這台裝置的學習紀錄是誰的（docs/design/one-study.md §2.8）。沒有這個鍵就是訪客。
 *
 *   訪客的            誰都可以用；登入的人第一次寫入之後改成他的
 *   A 的，A 登入      可以用；讀不到 /api/me 時也可以（不能因為伺服器壞了就把人鎖在外面）
 *   A 的，還在讀      第一次讀 /api/me 還沒回來（最多 4 秒）：先不顯示、不寫入
 *   A 的，B 登入      鎖住：不顯示、不寫入
 *   A 的，確定沒登入  鎖住
 *
 * 帳號選單每一頁都會載到這裡，所以不引用 store；store 與練習的程式訂閱這裡的變動。
 */
import { useSyncExternalStore } from 'react';
import { getSessionNow, subscribeSession } from '../../lib/api';
import { eraseFoundation } from '../foundation/leave';
import { clearKeptOf, KEPT_KEY } from '../tutor/kept';

export const OWNER_KEY = 'gsat-tutor-owner:v1';
export const SYNC_KEY = 'gsat-tutor-sync:v1';
export { KEPT_KEY };
/** 舊版單元複習的紀錄，搬進 gsat-tutor:v1 之後就不在了（features/tutor/migrateNotes.ts）。 */
export const OLD_NOTES_KEY = 'gsat-unit-review:v1';
export const PRACTICE_KEY = 'gsat-unit-practice:v1';
export const TODAY_KEY = 'gsat-study-today:v1';
/** 還沒記到單元的歷屆題對錯（pastPaper.ts），在 sessionStorage。 */
export const WAITING_KEY = 'gsat-past-paper-waiting:v1';
/** 國文專區的進度與草稿（features/library/store.ts），只在這台裝置，不會存到帳號。 */
export const LIBRARY_KEY = 'gsat-zh-library:v1';
export const FOUNDATION_PREFIX = 'gsat-foundation:v1:';
const GUEST = 'guest';

/** localStorage 寫不進去時，這個分頁自己記著是誰的：不然他登出之後，記憶體裡的紀錄會被當成訪客的。 */
let held: string | null = null;
export function studyOwner(): string {
  if (held !== null) return held;
  try {
    return localStorage.getItem(OWNER_KEY) || GUEST;
  } catch {
    return GUEST;
  }
}

/** 這個分頁最後一次確定登入的人：讀不到 /api/me 時重新整理也記得，才不會剛才確定是 B、重新整理就把 A 的給他看。登出就拿掉。 */
const TAB_USER_KEY = 'gsat-study-tab-user';
function tabUser(): string | null {
  try {
    return sessionStorage.getItem(TAB_USER_KEY);
  } catch {
    return null;
  }
}
function rememberTabUser(): void {
  const { session, user } = getSessionNow();
  try {
    if (session === 'in' && user !== null) sessionStorage.setItem(TAB_USER_KEY, user);
    else if (session === 'out') sessionStorage.removeItem(TAB_USER_KEY);
  } catch {
    // 不能存就只有這一頁記得。
  }
}
/** 現在在用的人：登入的帳號；沒登入是訪客。讀不到時是這個分頁最後一次確定的帳號，也沒有就當成這台的主人。 */
export function studyPerson(): string {
  const { session, user } = getSessionNow();
  return session === 'out' ? GUEST : (user ?? tabUser() ?? studyOwner());
}

/** other：另一個帳號的；out：沒有登入；loading：還在確認是誰。null 是可以用。 */
export type StudyLock = 'other' | 'out' | 'loading' | null;
export function studyLock(): StudyLock {
  const owner = studyOwner();
  if (owner === GUEST) return null;
  const { session } = getSessionNow();
  if (session === 'loading') return 'loading';
  if (session === 'out') return 'out';
  return studyPerson() === owner ? null : 'other';
}

/** 還不知道是誰時就寫過訪客的紀錄：這一頁後來確定是誰，就是誰寫的，不等他下一次寫入（他可能直接登出）。 */
let early = false;
/** 寫入之前呼叫（沒有鎖住時）：訪客的紀錄改成現在登入的人的。記不下來就回 false，那一次不可以寫進 localStorage。 */
export function claimStudy(): boolean {
  const { session, user } = getSessionNow();
  if ((session === 'unknown' || session === 'loading') && studyOwner() === GUEST) early = true;
  if (session !== 'in' || user === null || (held === null && studyOwner() === user)) return true;
  try {
    localStorage.setItem(OWNER_KEY, user);
    held = null;
  } catch {
    held = user;
  }
  changed();
  return held === null;
}

// ───────────────────────── 通知 ─────────────────────────

const listeners = new Set<(erased: boolean) => void>();
/** 換了擁有者、鎖住或打開、清掉了（erased）。 */
export function subscribeOwner(f: (erased: boolean) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
let lastLock: StudyLock = null;
let epoch = 0;
function changed(erased = false): void {
  const lock = studyLock();
  if (erased || lock !== lastLock) epoch += 1;
  lastLock = lock;
  for (const f of [...listeners]) f(erased);
}
subscribeSession(() => {
  rememberTabUser();
  if (early && (getSessionNow().session === 'in' || getSessionNow().session === 'out')) {
    early = false;
    if (studyLock() === null) claimStudy();
  }
  changed();
});
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === OWNER_KEY) changed();
  });
}
export const useStudyLock = (): StudyLock => useSyncExternalStore(subscribeOwner, studyLock, () => null);
/** 鎖住、打開或清掉之後換一個數字：拿來當 key，畫面上還留著的上一個人的作答才會跟著不見。 */
export const useStudyEpoch = (): number => useSyncExternalStore(subscribeOwner, () => epoch, () => 0);

// ───────────────────────── 這台有什麼 ─────────────────────────

const STUDY_KEYS: readonly string[] = ['gsat-tutor:v1', KEPT_KEY, OLD_NOTES_KEY, PRACTICE_KEY, TODAY_KEY, LIBRARY_KEY];
function keysHere(): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k !== null).filter((k) => STUDY_KEYS.includes(k) || k.startsWith(FOUNDATION_PREFIX));
  } catch {
    return [];
  }
}
function waitingHere(): boolean {
  try {
    return sessionStorage.getItem(WAITING_KEY) !== null;
  } catch {
    return false;
  }
}
/** 國文專區在這台有沒有紀錄：清掉之前要寫明。 */
export const hasLibraryData = (): boolean => keysHere().includes(LIBRARY_KEY);
export const hasStudyData = (): boolean => keysHere().length > 0 || waitingHere();
/** 登出：還沒記到單元的那幾題是這個人的，不留給下一位。 */
export function dropWaiting(): void {
  try {
    sessionStorage.removeItem(WAITING_KEY);
  } catch {
    // 本來就沒有。
  }
}
/** 清掉這台的學習紀錄，不管現在有沒有鎖住：呼叫的地方要先確定可以清。foundation：基礎能力那一邊也清。國文專區只有這台有，所以也要是真的清掉（true）才清。 */
export function eraseStudyKeys(foundation: boolean): void {
  dropWaiting();
  try {
    // 先拿掉同步設定：還在路上的同步看到設定不見了就會停。
    localStorage.removeItem(SYNC_KEY);
    for (const k of keysHere()) if (foundation || (!k.startsWith(FOUNDATION_PREFIX) && k !== KEPT_KEY && k !== LIBRARY_KEY)) localStorage.removeItem(k);
    // 基礎能力沒有一起清：它讀不懂的那幾份原文也留著。
    clearKeptOf('units');
    // 還有留下來的，擁有者就不能拿掉。
    if (keysHere().length === 0) localStorage.removeItem(OWNER_KEY);
  } catch {
    // 不能存資料的瀏覽器：本來就沒有東西。
  }
  // 基礎能力自己的同步設定與記憶體裡的進度一起清。
  if (foundation) eraseFoundation();
  held = null;
  early = false;
  changed(true);
}
/** 測試用：忘掉這個分頁自己記著的。 */
export function resetOwnerForTests(): void {
  held = null;
  early = false;
  lastLock = null;
  try {
    sessionStorage.removeItem(TAB_USER_KEY);
  } catch {
    // 沒有 sessionStorage 的測試環境。
  }
}
