/**
 * 把基礎能力的進度存到帳號（docs/design/foundation.md §13.3；FOUNDATION_SYNC 打開才有）。
 *
 * 學生按下按鈕才開始。每次打開頁面先抓帳號裡的，合併後把帳號沒有的送上去；之後做完題就送（隔幾秒併成一次）。
 * 合併和伺服器用同一支程式，所以重送、斷線重試、換順序結果都一樣，不需要記「傳到哪裡了」。
 * 帳號裡的進度在別的裝置刪除過（epoch 變了）：這台也清掉並說明，刪掉的不會又被傳回去。
 */
import { mergeProgress, type ProgressRow, type SkillId } from '@gsat/shared/foundation';
import { cleanRow, cleanSnapshot, DEFAULT_PREFS, mergePrefs, type FoundationPrefs, type FoundationSnapshot } from '@gsat/shared/foundation/engine';
import { useEffect, useSyncExternalStore } from 'react';
import { ApiRequestError, apiDelete, apiGet, apiPut, signedIn, useFeatures, useMe } from '../../lib/api';
import { FOUNDATION_SYNC_KEY } from './keys';
import { adoptPrefs, clearFoundation, foundationState, onRowsSaved, saveRows } from './store';

/** 一次送幾列：最大的列約 5 KB，25 列遠低於伺服器的 256 KB。 */
const BATCH = 25;
const WAIT_MS = 3_000;
const PATH = '/api/foundation';

/** user：替哪個帳號同步；epoch：帳號裡這一代進度的編號，刪除一次加 1。 */
interface Setting {
  user: string;
  epoch: number;
}
/** erased：帳號裡的在別處刪除了，這台也清掉了。 */
export type SyncStatus = 'idle' | 'busy' | 'saved' | 'failed' | 'erased';

let status: SyncStatus = 'idle';
let server: Map<SkillId, ProgressRow> | null = null;
let serverPrefs: FoundationPrefs | null = null;
const listeners = new Set<() => void>();
function setStatus(s: SyncStatus): void {
  status = s;
  for (const f of [...listeners]) f();
}
function readSetting(): Setting | null {
  try {
    const v = JSON.parse(localStorage.getItem(FOUNDATION_SYNC_KEY) ?? 'null') as Partial<Setting> | null;
    return v && typeof v.user === 'string' && typeof v.epoch === 'number' ? { user: v.user, epoch: v.epoch } : null;
  } catch {
    return null;
  }
}
/** 存不了就不開始同步：進度本來就只在這次開著的時候。 */
function writeSetting(s: Setting | null): void {
  try {
    if (s) localStorage.setItem(FOUNDATION_SYNC_KEY, JSON.stringify(s));
    else localStorage.removeItem(FOUNDATION_SYNC_KEY);
  } catch {
    // 同上。
  }
}
export const syncingFor = (user: string | null): boolean => user !== null && readSetting()?.user === user;

async function look(): Promise<FoundationSnapshot> {
  const snap = cleanSnapshot(await apiGet(PATH));
  if (!snap) throw new Error('基礎能力進度的回應格式不對');
  return snap;
}
export const lookAtAccount = look;
export const accountHasProgress = (s: FoundationSnapshot): boolean => s.rows.length > 0;

/** 帳號裡來的收進這台裝置。 */
function takeIn(snap: Pick<FoundationSnapshot, 'rows' | 'prefs'>): void {
  const mine = foundationState();
  const rows: ProgressRow[] = [];
  for (const r of snap.rows) {
    server?.set(r.id, r);
    const have = mine.rows.get(r.id);
    const next = have ? mergeProgress(have, r) : r;
    if (!have || JSON.stringify(cleanRow(have)) !== JSON.stringify(cleanRow(next))) rows.push(next);
  }
  saveRows(rows, true);
  if (snap.prefs) {
    serverPrefs = snap.prefs;
    // 還沒選過科目的裝置直接用帳號裡的。
    if (mine.prefs.updated_at < snap.prefs.updated_at) adoptPrefs(snap.prefs);
  }
}
/** 合併之後和帳號裡不一樣的才要送。 */
function toSend(known: ReadonlyMap<SkillId, ProgressRow>): ProgressRow[] {
  return [...foundationState().rows.values()].filter((r) => {
    const there = known.get(r.id);
    return !there || JSON.stringify(cleanRow(mergeProgress(there, r))) !== JSON.stringify(cleanRow(there));
  });
}
function prefsToSend(): FoundationPrefs | null {
  const { prefs } = foundationState();
  if (prefs.updated_at <= DEFAULT_PREFS.updated_at) return null;
  return !serverPrefs || (mergePrefs(serverPrefs, prefs) === prefs && JSON.stringify(prefs) !== JSON.stringify(serverPrefs)) ? prefs : null;
}

/** 學生按了開始。merge：這台裝置的進度也是他的；否則換成帳號裡的。 */
export async function startSync(user: string, account: FoundationSnapshot, merge: boolean): Promise<void> {
  if (!merge) clearFoundation();
  server = new Map();
  serverPrefs = null;
  writeSetting({ user, epoch: account.epoch });
  takeIn(account);
  await flush(user);
}
export function stopSync(): void {
  server = null;
  serverPrefs = null;
  writeSetting(null);
  setStatus('idle');
}
/** 刪除帳號裡的進度，並停止同步。這台裝置的留著；其他裝置下次打開時會清掉。 */
export async function deleteAccountProgress(): Promise<void> {
  await apiDelete(PATH);
  stopSync();
}

let running: Promise<void> | null = null;
let again = false;
/** 同時只有一個在跑；跑的時候又做了題，跑完再送一次。 */
export function flush(user: string): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  const loop = async (): Promise<void> => {
    do {
      again = false;
      await run(user);
    } while (again && status === 'saved');
  };
  running = loop().finally(() => {
    running = null;
  });
  return running;
}
async function run(user: string): Promise<void> {
  const setting = readSetting();
  if (setting?.user !== user || foundationState().foreign || foundationState().newer) return;
  const erased = (): void => {
    stopSync();
    clearFoundation();
    setStatus('erased');
  };
  try {
    if (server === null) {
      setStatus('busy');
      const snap = await look();
      if (snap.epoch !== setting.epoch) return erased();
      server = new Map();
      takeIn(snap);
    }
    const known = server;
    const rows = toSend(known);
    let prefs = prefsToSend();
    for (let i = 0; i < rows.length || prefs; i += BATCH) {
      setStatus('busy');
      const back = cleanSnapshot(await apiPut(PATH, { epoch: setting.epoch, rows: rows.slice(i, i + BATCH), ...(prefs ? { prefs } : {}) }));
      if (!back) throw new Error('基礎能力進度的回應格式不對');
      // 送的途中按了停止、清除或換人：回來的不收。
      if (server !== known || !syncingFor(user)) return;
      prefs = null;
      takeIn(back);
    }
    setStatus('saved');
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 409 && err.reason === 'epoch') return erased();
    // 斷線或伺服器忙：進度在這台，下一次做題或重新打開時再送。
    setStatus('failed');
  }
}
/** 登出前送完。回 true＝這台有的帳號都有了。 */
export async function flushAll(): Promise<boolean> {
  const user = readSetting()?.user;
  if (user === undefined) return false;
  await flush(user);
  return status === 'saved' && server !== null && toSend(server).length === 0;
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => status,
    () => 'idle' as const,
  );
}
/** open：這個人現在可以把進度存到帳號。user：登入的人。 */
export function useSyncAccess(): { open: boolean; user: string | null } {
  const features = useFeatures();
  const { me } = useMe();
  const who = signedIn(me);
  return { open: who !== null && (features.foundationSync === true || who.foundation_sync_preview === true), user: who ? String(who.user.id) : null };
}
/** 掛在基礎能力每一頁的外框：開著同步時，打開頁面抓一次，做完題後送，離開或恢復連線時也送。 */
export function useFoundationSync(): void {
  const { open, user } = useSyncAccess();
  useSyncStatus();
  const on = open && syncingFor(user);
  useEffect(() => {
    if (!on || user === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (): void => {
      clearTimeout(timer);
      timer = undefined;
      void flush(user);
    };
    go();
    const off = onRowsSaved(() => {
      clearTimeout(timer);
      timer = setTimeout(go, WAIT_MS);
    });
    const leave = (): void => {
      if (document.visibilityState === 'hidden' && timer !== undefined) go();
    };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('online', go);
    return () => {
      off();
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('online', go);
      if (timer !== undefined) go();
    };
  }, [on, user]);
}
/** 測試用。 */
export function resetFoundationSync(): void {
  server = null;
  serverPrefs = null;
  running = null;
  again = false;
  setStatus('idle');
}
