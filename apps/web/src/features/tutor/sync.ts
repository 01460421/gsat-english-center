/**
 * 把進度存到帳號（docs/design/tutor.md §8；features.tutorSync 打開才有）。
 *
 * 學生按下按鈕才開始。每次打開家教頁先抓帳號裡的全部紀錄，合併後把這台比較新的傳上去；之後有動作時累積 30 秒或離開頁面時送一次。
 * 同一筆取較晚的，所以重送、斷線重試、換順序結果都一樣，不需要記「傳到哪裡了」。
 * 帳號裡的進度被刪除過（reset 變了）：這台停止同步，不把舊的傳回去，這台裝置上的進度留著。
 * 停止、登出或換帳號之後，還在路上的那一次不會再寫任何東西（每次等完伺服器都先看 alive()）。
 */
import { cleanTutorRecord, mergeNotes, mergeTutorRecords, sameNote, TUTOR_LIMITS, TUTOR_RECORD_KINDS, type TutorRecord } from '@gsat/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { apiDelete, ApiRequestError, apiGet, apiPut, useMe } from '../../lib/api';
import { useTutorSyncOpen } from './ai';
import { studyLock, SYNC_KEY } from '../study/owner';
import { allRecords, mergeIn, replaceRecords, settleRecords, useRecords } from './store';

const FLUSH_MS = 30_000;
/** 失敗後隔多久再試：30 秒、1 分、2 分、4 分，之後每 5 分鐘。 */
const RETRY_MAX_MS = 5 * 60_000;
/** 一批的大小上限；伺服器收到 256 KB（TUTOR_BODY_MAX）。 */
export const BATCH_BYTES = 200 * 1024;
const idOf = (r: Pick<TutorRecord, 'kind' | 'key'>): string => `${r.kind} ${r.key}`;
const isLive = (r: TutorRecord): boolean => r.data !== null && r.kind !== 'reset';

/** user：替哪個帳號同步；reset：開始時帳號裡最近一次刪除的時間。 */
interface SyncSetting {
  user: string;
  reset: number;
}
/** full：帳號裡的筆數到上限，有些沒有存進帳號（這台還在）。 */
export type SyncStatus = 'idle' | 'busy' | 'saved' | 'full' | 'failed' | 'stopped';

let status: SyncStatus = 'idle';
const listeners = new Set<() => void>();
const setStatus = (s: SyncStatus): void => {
  status = s;
  for (const f of [...listeners]) f();
};
function readSetting(): SyncSetting | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null');
    const o = v as Partial<SyncSetting> | null;
    return o && typeof o.user === 'string' && typeof o.reset === 'number' ? { user: o.user, reset: o.reset } : null;
  } catch {
    return null;
  }
}
function writeSetting(s: SyncSetting | null): void {
  try {
    if (s) localStorage.setItem(SYNC_KEY, JSON.stringify(s));
    else localStorage.removeItem(SYNC_KEY);
  } catch {
    // 存不了就只在這次開著的時候不同步；進度本來就還在這台。
  }
  setStatus(s ? status : 'idle');
}
export const syncingFor = (user: string | null): boolean => user !== null && readSetting()?.user === user;

/** 帳號裡現在有什麼：代號 → 紀錄。這個分頁第一次同步時抓一次；換了帳號就重抓。 */
let server: { user: string; map: Map<string, TutorRecord> } | null = null;
/** 每次開始、停止都加一：之前還在路上的那一次看到號碼變了就不再往下做。 */
let epoch = 0;
let fails = 0;
let running: Promise<void> | null = null;
/** 開始或停止：丟掉還在路上的那一次。 */
function restart(): void {
  epoch += 1;
  running = null;
  server = null;
  fails = 0;
}
export function resetSync(): void {
  restart();
  status = 'idle';
}

function parsePage(body: unknown): { records: TutorRecord[]; next: string | null } {
  const o = (typeof body === 'object' && body !== null ? body : {}) as { records?: unknown; next_cursor?: unknown };
  if (!Array.isArray(o.records)) throw new Error('家教進度的回應格式不對');
  return { records: o.records.map(cleanTutorRecord).filter((r): r is TutorRecord => r !== null), next: typeof o.next_cursor === 'string' ? o.next_cursor : null };
}
export async function fetchAccountRecords(): Promise<TutorRecord[]> {
  const out: TutorRecord[] = [];
  let cursor: string | null = null;
  // 一人最多約 900 筆；多留幾頁，壞掉的游標也不會抓不完。
  for (let i = 0; i < 12; i += 1) {
    const page = parsePage(await apiGet(`/api/tutor/records${cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`}`));
    out.push(...page.records);
    cursor = page.next;
    if (cursor === null) break;
  }
  return out;
}
const resetAt = (list: Iterable<TutorRecord>): number => {
  for (const r of list) if (r.kind === 'reset') return r.at;
  return 0;
};

export interface AccountView {
  records: TutorRecord[];
  hasProgress: boolean;
}
export async function lookAtAccount(): Promise<AccountView> {
  const records = await fetchAccountRecords();
  return { records, hasProgress: records.some(isLive) };
}
/** 時間改成 reset 之後。note 每一題有自己的時間，要一題一題改。 */
function afterReset(r: TutorRecord, reset: number): TutorRecord {
  if (reset === 0) return r;
  const at = Math.max(r.at, reset + 1);
  if (r.kind !== 'note' || !r.data) return { ...r, at };
  const marks = <T extends Record<string, [0 | 1, number]>>(m: T): T => Object.fromEntries(Object.entries(m).map(([k, [ok, t]]) => [k, [ok, Math.max(t, reset + 1)]])) as T;
  const tests = Object.fromEntries(Object.entries(r.data.tests).map(([k, t]) => [k, { ...t, at: Math.max(t.at, reset + 1) }]));
  return { ...r, at, data: { ...r.data, tests, seen: marks(r.data.seen), exam: marks(r.data.exam) } };
}
/** 學生按了開始。merge：這台裝置的進度也是他的；否則換成帳號裡的。 */
export async function startSync(user: string, account: AccountView, merge: boolean): Promise<void> {
  // 這台是別人的紀錄時不可以開始：會把那個人的東西換掉。
  if (studyLock() !== null) throw new Error('這台的學習紀錄屬於另一個帳號');
  restart();
  const reset = resetAt(account.records);
  // 帳號以前刪除過：學生現在明確要存，舊的時間改成刪除之後，才不會又被當成刪掉的。
  const mine = merge ? allRecords().filter((r) => r.kind !== 'reset').map((r) => afterReset(r, reset)) : [];
  replaceRecords(mergeTutorRecords(account.records, mine), merge);
  server = { user, map: new Map(account.records.map((r) => [idOf(r), r])) };
  writeSetting({ user, reset });
  await flush(user);
}
export const stopSync = (): void => {
  restart();
  writeSetting(null);
};
/** 刪除帳號裡的家教進度；這台裝置的留著，並停止同步。 */
export async function deleteAccountRecords(): Promise<void> {
  // 先丟掉還在路上的上傳；刪除失敗時設定還在，下一次照常同步。
  restart();
  await apiDelete('/api/tutor/records');
  stopSync();
}

/** 抓一次（這個分頁第一次）、合併、把比較新的傳上去。同時只有一個在跑。 */
export function flush(user: string): Promise<void> {
  if (running) return running;
  const p: Promise<void> = run(user).finally(() => {
    if (running === p) running = null;
  });
  running = p;
  return p;
}

const encoder = new TextEncoder();
/** 依筆數與大小分批：一筆大課有好幾 KB，100 筆可能超過伺服器一次收的大小。 */
export function batchesOf(list: readonly TutorRecord[]): TutorRecord[][] {
  const out: TutorRecord[][] = [];
  let size = Infinity;
  for (const r of list) {
    const n = encoder.encode(JSON.stringify(r)).length + 1;
    if (size + n > BATCH_BYTES || out.at(-1)!.length >= TUTOR_LIMITS.syncBatch) {
      out.push([]);
      size = 0;
    }
    out.at(-1)!.push(r);
    size += n;
  }
  return out;
}
/** 這台因為筆數到上限丟掉的舊紀錄，帳號裡也刪掉：不刪的話帳號一直是滿的，新的永遠存不進去。 */
function droppedHere(known: ReadonlyMap<string, TutorRecord>): TutorRecord[] {
  const local = allRecords();
  const here = new Set(local.map(idOf));
  const full = new Set(TUTOR_RECORD_KINDS.filter((k) => local.filter((r) => r.kind === k).length >= TUTOR_LIMITS.records[k]));
  return [...known.values()].filter((r) => isLive(r) && full.has(r.kind) && !here.has(idOf(r))).map((r) => ({ ...r, at: r.at + 1, data: null }) as TutorRecord);
}

async function run(user: string): Promise<void> {
  const setting = readSetting();
  if (setting?.user !== user) return;
  const mine = epoch;
  // 登出後鎖住、或這台變成別人的：什麼都不再寫。
  const alive = (): boolean => epoch === mine && readSetting()?.user === user && studyLock() === null;
  if (!alive()) return;
  const stopped = (): void => {
    stopSync();
    setStatus('stopped');
  };
  let full = false;
  try {
    if (server?.user !== user) {
      setStatus('busy');
      const records = await fetchAccountRecords();
      if (!alive()) return;
      if (resetAt(records) !== setting.reset) return stopped();
      server = { user, map: new Map(records.map((r) => [idOf(r), r])) };
      mergeIn(records);
    }
    const known = server.map;
    const newer = [...droppedHere(known), ...allRecords().filter((r) => r.kind !== 'reset' && r.at > (known.get(idOf(r))?.at ?? 0))];
    const queue = batchesOf(newer);
    for (let batch = queue.shift(); batch; batch = queue.shift()) {
      setStatus('busy');
      let back: TutorRecord[] = [];
      try {
        back = parsePage(await apiPut('/api/tutor/records', { records: batch })).records;
      } catch (err) {
        if (!alive()) return;
        if (err instanceof ApiRequestError && err.status === 413) {
          // 還是太大：切成兩半再送；一筆就超過的那一筆不送。
          if (batch.length > 1) queue.unshift(batch.slice(0, Math.ceil(batch.length / 2)), batch.slice(Math.ceil(batch.length / 2)));
          else known.set(idOf(batch[0]!), batch[0]!);
          continue;
        }
        // 帳號裡的筆數到上限：放得下的已經存了，後面幾批照送。
        if (!(err instanceof ApiRequestError && err.reason === 'tutor_records')) throw err;
        full = true;
      }
      if (!alive()) return;
      if (resetAt(back) > setting.reset) return stopped();
      // 送出的這幾筆都處理過了（沒收的也不再重送），伺服器比較新的收回來；時間被伺服器改過的跟著改。
      for (const r of [...batch, ...back]) known.set(idOf(r), r);
      settleRecords(batch, back);
      mergeIn(back);
    }
    fails = 0;
    setStatus(full ? 'full' : 'saved');
  } catch {
    if (!alive()) return;
    // 斷線或伺服器忙：進度在這台，過一會兒、連上網路或重新打開時再送。
    fails += 1;
    setStatus('failed');
  }
}

/** 帳號裡已經有 mine 這一筆（或更新的）。 */
function inAccount(mine: TutorRecord, theirs: TutorRecord | undefined): boolean {
  if (mine.kind === 'reset') return true;
  if (theirs === undefined) return mine.data === null;
  if (mine.kind === 'note' && theirs.kind === 'note' && mine.data && theirs.data) return sameNote(mergeNotes(theirs.data, mine.data), theirs.data);
  return theirs.at >= mine.at;
}
/** 送出最後的變更，再向伺服器讀一次，逐筆確定都在了。只看「剛才送成功」不夠：太大的、超過上限的伺服器不會收。 */
export async function saveAll(user: string): Promise<boolean> {
  await flush(user);
  // 剛才可能是等到更早開始的那一次。
  await flush(user);
  if (status !== 'saved' || !syncingFor(user) || studyLock() !== null) return false;
  const account = new Map((await fetchAccountRecords()).map((r) => [idOf(r), r]));
  return studyLock() === null && allRecords().every((r) => inAccount(r, account.get(idOf(r))));
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => status, () => 'idle' as const);
}
/** 掛在家教頁的外框：開著同步時，打開頁面抓一次，之後累積 30 秒或離開時送。 */
export function useTutorSync(): void {
  const open = useTutorSyncOpen();
  const { me } = useMe();
  const user = me.user ? String(me.user.id) : null;
  const map = useRecords();
  const now = useSyncStatus();
  const on = open && syncingFor(user);
  // 換了一個人登入：不替上一位繼續同步。他的進度留在這台，新的人要存時會先被問是不是自己的。
  useEffect(() => {
    if (user !== null && readSetting() !== null && !syncingFor(user)) stopSync();
  }, [user]);
  useEffect(() => {
    if (!on || user === null) return;
    void flush(user);
    const leave = () => {
      if (document.visibilityState === 'hidden') void flush(user);
    };
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      void flush(user);
    };
  }, [on, user]);
  useEffect(() => {
    if (!on || user === null || now !== 'failed') return;
    const again = () => void flush(user);
    const t = setTimeout(again, Math.min(RETRY_MAX_MS, FLUSH_MS * 2 ** Math.max(0, fails - 1)));
    window.addEventListener('online', again);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', again);
    };
  }, [on, user, now]);
  useEffect(() => {
    if (!on || user === null || now === 'busy') return;
    const t = setTimeout(() => void flush(user), FLUSH_MS);
    return () => clearTimeout(t);
    // now 不放進來：狀態變了不必重新計時。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, user, map]);
}
