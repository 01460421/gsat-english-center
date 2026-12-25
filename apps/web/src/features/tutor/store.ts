/**
 * 學習紀錄的唯一存放處（docs/design/one-study.md §2、docs/design/tutor.md §4.5、§7.1、§8）：localStorage 的一個鍵，一筆一筆的 TutorRecord。
 *
 *   - 寫入前先重讀 localStorage 再合併（另一個分頁可能剛寫過），同一筆取較晚的，note 逐欄合併；
 *   - 不認得的那幾筆不顯示、不同步，寫回去時原樣附在後面；整份讀不懂時先把原文另外留著（kept.ts），留好了才覆蓋；
 *   - 存不了（無痕模式、空間滿了）時照常上課，那幾筆留在記憶體，下次寫入時再試；畫面用 useCanSave() 寫明；
 *   - 紀錄是別人的時候（study/owner.ts）讀到的是空的，寫入只留在記憶體，localStorage 一個字都不動；
 *   - 題目檔讀不到時任何人都不可以呼叫 remove：複習紀錄只有學生自己能刪。
 *
 * 單元複習與基礎能力也讀寫這裡，不另存一份，也不可以自己寫這個鍵。
 */
import {
  cleanTutorRecord,
  mergeNotes,
  mergeTutorRecords,
  TUTOR_LIMITS,
  TUTOR_RECORD_KINDS,
  TUTOR_RETENTION_DAYS,
  TUTOR_REVIEW_DONE,
  TUTOR_STORE_KEY,
  TUTOR_TOMBSTONE_DAYS,
  type TutorPrefs,
  type TutorRecord,
  type TutorRecordData,
  type TutorRecordKind,
} from '@gsat/shared';
import { useSyncExternalStore } from 'react';
import { claimStudy, OLD_NOTES_KEY, studyLock, subscribeOwner } from '../study/owner';
import { clearKept, clearKeptOf, KEPT_KEY, keepText, readKept, type Kept } from './kept';
import { hasNotes, readOldNotes } from './migrateNotes';

const DAY_MS = 86_400_000;
/** 不認得的紀錄最多附這麼多筆，其餘進 kept。 */
const UNKNOWN_MAX = 200;
const idOf = (kind: string, key: string): string => `${kind} ${key}`;
type RecordMap = ReadonlyMap<string, TutorRecord>;
const toMap = (list: readonly TutorRecord[]): RecordMap => new Map(list.map((r) => [idOf(r.kind, r.key), r]));

/** 現在看得到的；null 是要重讀。 */
let records: RecordMap | null = null;
/** 上一次沒有存進去的那一份；存成功之後是 null。 */
let unsaved: RecordMap | null = null;
/** 鎖住時做的，只留在記憶體，打開之後丟掉。 */
let locked: RecordMap | null = null;
let canSave = true;
const listeners = new Set<() => void>();
const emit = (): void => {
  for (const f of [...listeners]) f();
};

/** 先留還排著的，再來是考前沒有日期、還沒走完的，走完四次的最先刪。 */
const keepFirst = (r: TutorRecord): number => (r.kind !== 'item' || !r.data ? 0 : r.data.due !== null ? 2 : r.data.stage < TUTOR_REVIEW_DONE ? 1 : 0);
/** 過期的、超過上限的丟掉：同一種留最近更新的。 */
export function pruneRecords(list: readonly TutorRecord[], now: number): TutorRecord[] {
  const alive = list.filter((r) => now - r.at < (r.data === null ? TUTOR_TOMBSTONE_DAYS : TUTOR_RETENTION_DAYS[r.kind]) * DAY_MS);
  const out: TutorRecord[] = [];
  for (const kind of TUTOR_RECORD_KINDS) {
    const mine = alive.filter((r) => r.kind === kind);
    const max = TUTOR_LIMITS.records[kind];
    out.push(...(mine.length <= max ? mine : [...mine].sort((a, b) => keepFirst(b) - keepFirst(a) || b.at - a.at).slice(0, max)));
  }
  return out;
}

// ───────────────────────── 讀寫 localStorage ─────────────────────────

interface StoreFile {
  raw: string | null;
  /** ok；broken：整份讀不懂；blocked：不能讀。 */
  state: 'ok' | 'broken' | 'blocked';
  records: readonly TutorRecord[];
  unknown: readonly unknown[];
}
/** 原文沒變就不重新解析：滿的時候一份超過 1 MB，每答一題都要讀一次。 */
let parsed: StoreFile | null = null;
function readFile(): StoreFile {
  let raw: string | null;
  try {
    raw = localStorage.getItem(TUTOR_STORE_KEY);
  } catch {
    return { raw: null, state: 'blocked', records: [], unknown: [] };
  }
  if (parsed?.raw === raw) return parsed;
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : [];
  } catch {
    // 下面當成讀不懂。
  }
  if (!Array.isArray(body)) return (parsed = { raw, state: 'broken', records: [], unknown: [] });
  const known: TutorRecord[] = [];
  const unknown: unknown[] = [];
  for (const v of body as unknown[]) {
    const r = cleanTutorRecord(v);
    if (r) known.push(r);
    else unknown.push(v);
  }
  return (parsed = { raw, state: 'ok', records: mergeTutorRecords([], known), unknown });
}
/** 讀不懂的原文先留好；留不了就不可以覆蓋。 */
const readyToWrite = (file: StoreFile): boolean => file.state === 'ok' || (file.state === 'broken' && keepText(TUTOR_STORE_KEY, file.raw!));
function writeFile(next: readonly TutorRecord[], unknown: readonly unknown[]): boolean {
  let rest = unknown;
  if (rest.length > UNKNOWN_MAX && keepText(TUTOR_STORE_KEY, JSON.stringify(rest.slice(UNKNOWN_MAX)))) rest = rest.slice(0, UNKNOWN_MAX);
  const raw = JSON.stringify([...next, ...rest]);
  try {
    localStorage.setItem(TUTOR_STORE_KEY, raw);
  } catch {
    return false;
  }
  parsed = { raw, state: 'ok', records: next, unknown: rest };
  return true;
}
/** localStorage 裡的，加上之前沒存進去的。 */
const baseOf = (file: StoreFile): TutorRecord[] => pruneRecords(unsaved ? mergeTutorRecords([...unsaved.values()], file.records) : file.records, Date.now());
/** 存起來；存不了就留在記憶體。不通知畫面。 */
function save(next: readonly TutorRecord[], file: StoreFile, claim: boolean): boolean {
  canSave = readyToWrite(file) && (!claim || claimStudy()) && writeFile(next, file.unknown);
  records = toMap(next);
  unsaved = canSave ? null : records;
  return canSave;
}

/**
 * 舊版單元複習的紀錄搬進來。寫完再讀一次，確定都在了才刪舊鍵；其他情況留著，下次再試。
 * 重跑幾次結果都一樣，所以兩個分頁同時搬、搬到一半關掉都沒關係。只是搬，不算「登入的人第一次寫入」。
 */
function migrate(): void {
  let raw: string | null;
  try {
    raw = localStorage.getItem(OLD_NOTES_KEY);
  } catch {
    return;
  }
  if (raw === null) return;
  const file = readFile();
  const map = toMap(baseOf(file));
  const { notes, rest } = readOldNotes(raw, map.get('reset me')?.at);
  if (!hasNotes(file.records, notes)) {
    const stamp = stampIn(map);
    save(pruneRecords(mergeTutorRecords([...map.values()], notes.map(({ key, data }) => ({ kind: 'note', key, at: stamp('note', key), data }))), Date.now()), file, false);
  }
  if ((rest !== null && !keepText(OLD_NOTES_KEY, rest)) || !hasNotes(readFile().records, notes)) return;
  try {
    if (localStorage.getItem(OLD_NOTES_KEY) === raw) localStorage.removeItem(OLD_NOTES_KEY);
  } catch {
    // 留著，下次再試。
  }
}

function current(): RecordMap {
  if (studyLock() !== null) return (locked ??= new Map());
  if (records) return records;
  const file = readFile();
  if (file.state === 'blocked') canSave = false;
  // 讀不懂的先留一份，學生在設定裡看得到；真的要寫的時候會再確認一次。
  if (file.state === 'broken') readyToWrite(file);
  migrate();
  return (records = toMap(baseOf(readFile())));
}

// ───────────────────────── 寫入 ─────────────────────────

/** 同一筆的時間一定往前走：裝置的時鐘被調回去時，新的動作仍然算數。 */
export type Stamp = (kind: TutorRecordKind, key: string) => number;
const stampIn = (map: RecordMap): Stamp => (kind, key) => Math.max(Date.now(), (map.get(idOf(kind, key))?.at ?? 0) + 1, (map.get('reset me')?.at ?? 0) + 1);

/** 全部的寫入都走這裡：change 收到的是剛從 localStorage 讀出來的。回傳有沒有存起來。 */
function commit(change: (base: TutorRecord[]) => TutorRecord[]): boolean {
  if (studyLock() !== null) {
    const base = [...current().values()];
    const next = change(base);
    if (next !== base) locked = toMap(next);
    emit();
    return false;
  }
  current();
  const file = readFile();
  const base = baseOf(file);
  const next = change(base);
  if (next === base) return canSave;
  const ok = save(pruneRecords(next, Date.now()), file, true);
  emit();
  return ok;
}
/** 看著最新的紀錄決定要寫什麼（另一個分頁剛做過的也看得到），一次寫完。空的就不寫。 */
export function updateRecords(build: (map: RecordMap, stamp: Stamp) => readonly TutorRecord[]): boolean {
  return commit((base) => {
    const map = toMap(base);
    const list = build(map, stampIn(map));
    return list.length === 0 ? base : mergeTutorRecords(base, list);
  });
}
/** 收進一批紀錄（從帳號抓回來的）。 */
export const mergeIn = (incoming: readonly TutorRecord[]): boolean => updateRecords(() => incoming);

/**
 * 伺服器收下時改過時間的（這台的時鐘快了）：改用伺服器的那一份。只有這台在送出之後沒有再改過的才換，
 * 不換的話這台永遠以為自己比較新，會一直重送，也會蓋掉別的裝置後來的進度。
 */
export function settleRecords(sent: readonly TutorRecord[], back: readonly TutorRecord[]): void {
  const mine = new Map(sent.map((r) => [idOf(r.kind, r.key), r.at]));
  commit((base) => {
    const next = new Map(toMap(base));
    let changed = false;
    for (const r of back) {
      const id = idOf(r.kind, r.key);
      const old = next.get(id);
      if (r.kind === 'reset' || old === undefined || r.at >= old.at || mine.get(id) !== old.at) continue;
      next.set(id, r.kind === 'note' && r.data && old.kind === 'note' && old.data ? { ...r, data: mergeNotes(old.data, r.data) } : r);
      changed = true;
    }
    return changed ? [...next.values()] : base;
  });
}

export const allRecords = (): TutorRecord[] => [...current().values()];
export function readRecord<K extends TutorRecordKind>(kind: K, key: string): TutorRecordData[K] | null {
  return (current().get(idOf(kind, key))?.data as TutorRecordData[K] | null | undefined) ?? null;
}
export const recordOf = <K extends TutorRecordKind>(kind: K, key: string, at: number, data: TutorRecordData[K] | null): TutorRecord => ({ kind, key, at, data }) as TutorRecord;
export const writeRecord = <K extends TutorRecordKind>(kind: K, key: string, data: TutorRecordData[K]): boolean => updateRecords((_, stamp) => [recordOf(kind, key, stamp(kind, key), data)]);
export const removeRecord = (kind: TutorRecordKind, key: string): boolean => updateRecords((map, stamp) => (map.get(idOf(kind, key))?.data ? [recordOf(kind, key, stamp(kind, key), null)] : []));

/** 整份換掉（開始同步時）。keepRest：不認得的與另外留著的原文也是他的，照樣留著；否則一起清掉。 */
export function replaceRecords(list: readonly TutorRecord[], keepRest: boolean): boolean {
  if (studyLock() !== null) return false;
  current();
  const file = readFile();
  if (!keepRest) forget();
  const ok = save(pruneRecords(mergeTutorRecords([], list), Date.now()), keepRest ? file : { ...file, state: file.state === 'blocked' ? 'blocked' : 'ok', unknown: [] }, true);
  emit();
  return ok;
}
/** 全部不要了：記憶體裡的、另外留著的、還沒搬的，連同那個鍵。拿掉鍵不是寫空陣列：別的分頁靠這個知道是清掉了，不會把記憶體裡的再寫回來。 */
function forget(): void {
  records = unsaved = null;
  parsed = null;
  clearKeptOf('units');
  try {
    localStorage.removeItem(OLD_NOTES_KEY);
    localStorage.removeItem(TUTOR_STORE_KEY);
  } catch {
    // 不能存資料的瀏覽器。
  }
}
/** 刪除這台裝置的全部紀錄。withReset：同步中的帳號要留一筆 reset，其他裝置才不會把舊的傳回來。 */
export function clearRecords(withReset: boolean): void {
  if (studyLock() !== null) {
    locked = null;
    return emit();
  }
  if (withReset) {
    replaceRecords([recordOf('reset', 'me', stampIn(current())('reset', 'me'), {})], false);
    return;
  }
  forget();
  canSave = true;
  emit();
}

/** 讀不懂、還留著的原文；鎖住時不給看。連備份都存不了的那一份也列出來，學生才拿得走。 */
export function keptTexts(): Kept[] {
  if (studyLock() !== null) return [];
  current();
  const file = readFile();
  const kept = readKept();
  return file.state === 'broken' && !kept.some((k) => k.text === file.raw) ? [...kept, { at: 0, from: TUTOR_STORE_KEY, text: file.raw! }] : kept;
}
/** 學生自己按了刪除。 */
export function dropKept(): void {
  if (studyLock() !== null) return;
  clearKept();
  try {
    if (readFile().state === 'broken') localStorage.removeItem(TUTOR_STORE_KEY);
  } catch {
    // 不能存資料的瀏覽器。
  }
  // 剛才留在記憶體裡的，現在存得進去了。
  if (unsaved) commit((base) => [...base]);
  emit();
}

// ───────────────────────── 訂閱 ─────────────────────────

function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
/** 換了擁有者、鎖住、打開或清掉。 */
subscribeOwner((erased) => {
  records = null;
  if (erased) unsaved = null;
  if (erased || studyLock() === null) locked = null;
  if (erased) canSave = true;
  emit();
});
/** 別的分頁寫了；沒有畫面在訂閱時也要聽，不然下一次讀到的是舊的。 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== TUTOR_STORE_KEY && e.key !== OLD_NOTES_KEY && e.key !== KEPT_KEY) return;
    if (e.key === null || (e.key === TUTOR_STORE_KEY && readFile().raw === null && readFile().state === 'ok')) unsaved = null;
    records = null;
    emit();
  });
}
/** 測試用：丟掉記憶體裡的，下次從 localStorage 重讀。 */
export function reloadTutorStore(): void {
  records = unsaved = locked = null;
  parsed = null;
  canSave = true;
  emit();
}

/** 全部紀錄（內容變了才換一個 Map，可以直接當 useMemo 的依賴）。 */
export function useRecords(): ReadonlyMap<string, TutorRecord> {
  return useSyncExternalStore(subscribe, current, current);
}
/** 現在的全部紀錄（不在畫面裡時用）。 */
export const recordsNow = (): ReadonlyMap<string, TutorRecord> => current();
export function useCanSave(): boolean {
  return useSyncExternalStore(subscribe, () => canSave, () => true);
}

export interface Entry<K extends TutorRecordKind> {
  key: string;
  at: number;
  data: TutorRecordData[K];
}
/** 某一種的紀錄（不含刪掉的）。 */
export function listOf<K extends TutorRecordKind>(map: ReadonlyMap<string, TutorRecord>, kind: K): Entry<K>[] {
  const out: Entry<K>[] = [];
  for (const r of map.values()) if (r.kind === kind && r.data !== null) out.push({ key: r.key, at: r.at, data: r.data as TutorRecordData[K] });
  return out;
}
export function getOf<K extends TutorRecordKind>(map: ReadonlyMap<string, TutorRecord>, kind: K, key: string): TutorRecordData[K] | null {
  return (map.get(idOf(kind, key))?.data as TutorRecordData[K] | null | undefined) ?? null;
}

export const DEFAULT_PREFS: TutorPrefs = { exam: null, exam_year: null, exam_asked: false, exam_date: null, target: null, math_track: null, daily: 10, timer: false, start: {} };
export const prefsOf = (map: ReadonlyMap<string, TutorRecord>): TutorPrefs => getOf(map, 'prefs', 'me') ?? DEFAULT_PREFS;
export const writePrefs = (patch: Partial<TutorPrefs>): boolean => updateRecords((map, stamp) => [recordOf('prefs', 'me', stamp('prefs', 'me'), { ...prefsOf(map), ...patch })]);
