/**
 * 基礎能力進度的唯一存放處（docs/design/foundation.md §13.1）：這台裝置的 localStorage，每個學科一個鍵。
 *
 *   gsat-foundation:v1:{學科}   { v, owner, rows }   一個能力一列
 *   gsat-foundation:v1:prefs    選的科目、自己指定的能力（每天幾分鐘在學習紀錄的偏好，這裡的 minutes 不再用）
 *   gsat-foundation:v1:session  今天的複習裡，基礎能力那幾段做到哪裡
 *   gsat-foundation:v1:open     能力頁上做到一半的那一段（去補先備再回來，停在同一題）
 *   gsat-foundation:v1:check    找起點做到哪裡
 *   gsat-foundation:v1:pace     每題大約幾秒（只留在這台裝置）
 *
 *   - 讀回來逐列檢查；不認得的那幾列不顯示、不同步，寫回去時原樣附在後面（退版再升版才不會少東西）；
 *   - 整份讀不懂時先把原文另外留著（tutor/kept.ts），留好了才覆蓋；版本比程式新時只讀不寫；
 *   - 寫入前先看別的分頁有沒有先寫，有就合併；
 *   - 存不了時照常練習，那幾列留在記憶體，下次寫入時再試；畫面用 useCanSave() 寫明；
 *   - 每一份都記擁有者：登入的人和存的人不同時不顯示，只問要不要清除；
 *   - 整台的學習紀錄鎖住時（study/owner.ts 的 studyLock）這裡也不顯示、不寫入；還在確認是誰（loading）也一樣。
 */
import { useSyncExternalStore } from 'react';
import { FOUNDATION_SUBJECTS, mergeProgress, parseSkillId, type FoundationSubject, type ProgressRow, type SkillId } from '@gsat/shared/foundation';
import { clockAt, cleanPrefs, cleanRow, DEFAULT_PREFS, mergePrefs, type CheckAsk, type CheckPlanItem, type Clock, type Drill, type FoundationPrefs, type PlanBlock } from '@gsat/shared/foundation/engine';
import { TUTOR_DAILY_MINUTES, type TutorDailyMinutes } from '@gsat/shared';
import { getSessionNow } from '../../lib/api';
import { claimStudy, studyLock, subscribeOwner, type StudyLock } from '../study/owner';
import { clearKeptOf, keepText } from '../tutor/kept';
import { removeKeys } from './keys';
import { studyPrefs } from './tutorStore';

export const FOUNDATION_PREFIX = 'gsat-foundation:v1:';
const VERSION = 1;
/** 不認得的列最多附這麼多，其餘另外留著。 */
const UNKNOWN_MAX = 200;
export const GUEST = 'guest';
const keyOf = (name: string): string => FOUNDATION_PREFIX + name;

interface Box<T> {
  v: number;
  owner: string;
  data: T;
}
export interface FoundationState {
  rows: ReadonlyMap<SkillId, ProgressRow>;
  prefs: FoundationPrefs;
  session: DaySession | null;
  /** 這台裝置上的進度是別人的（另一個帳號）。 */
  foreign: boolean;
  /** 還在確認現在是誰：先不顯示、不寫入。 */
  waiting: boolean;
  /** 存的格式比這個程式新：只讀不寫。 */
  newer: boolean;
}

/** 一塊做到哪一步：lesson 看短課、faded 補一步、drill 做題、done 看結果。 */
export type BlockStage = 'lesson' | 'faded' | 'drill' | 'done';
export interface DoneTurn {
  id: SkillId;
  correct: boolean;
  hints: number;
}
export interface DaySession {
  day: string;
  minutes: TutorDailyMinutes;
  blocks: PlanBlock[];
  at: number;
  stage: BlockStage;
  drill: Drill | null;
  done: DoneTurn[];
  /** 開始時每個能力的狀態，收尾時說得出哪裡不一樣。 */
  before: Record<string, string>;
  /** 補一步那題的題目固定不變，這裡只記總題數，給「第幾題」用。 */
  total: number;
}

/** 登入的人；null＝還不知道（還在載入，或連不上伺服器）。不知道時不擋，才不會離線就看不到自己的進度。 */
let me: string | null = null;
let lock: StudyLock = null;
let state: FoundationState | null = null;
/** 上一次沒寫進去的是哪幾個鍵；blocked 是整個不能讀寫。 */
const failed = new Set<string>();
/** 沒寫進去的那幾列：別的分頁寫了、這裡重讀時還要在。 */
const unsaved = new Map<SkillId, ProgressRow>();
const listeners = new Set<() => void>();
const emit = (): void => {
  for (const f of [...listeners]) f();
};

function readBox(name: string): Box<unknown> | null {
  let text: string | null;
  try {
    text = localStorage.getItem(keyOf(name));
    failed.delete('blocked');
  } catch {
    failed.add('blocked');
    return null;
  }
  return parseBox(text);
}
const isSubject = (name: string): boolean => (FOUNDATION_SUBJECTS as readonly string[]).includes(name);
function parseBox(text: string | null): Box<unknown> | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Partial<Box<unknown>> | null;
    return o && typeof o === 'object' && typeof o.v === 'number' && typeof o.owner === 'string' ? { v: o.v, owner: o.owner, data: o.data } : null;
  } catch {
    return null;
  }
}
/** 要覆蓋的那一份讀不懂：原文先另外留好；留不了就不可以覆蓋。做到一半的東西（session、open…）壞了就算了，不留。 */
function readyToWrite(name: string): boolean {
  const isRows = isSubject(name);
  if (!isRows && name !== 'prefs') return true;
  const text = localStorage.getItem(keyOf(name));
  if (!text) return true;
  const data = parseBox(text)?.data;
  return (isRows ? Array.isArray(data) : cleanPrefs(data) !== null) || keepText(keyOf(name), text);
}
function writeBox(name: string, data: unknown): void {
  // 訪客的進度在登入之後就是這個人的：下一次寫入改成他的代號。
  try {
    // 單元與基礎能力是同一個人的：整台的擁有者也一起記。記不下來就不寫。
    if (!claimStudy() || !readyToWrite(name)) throw new Error('not ready');
    localStorage.setItem(keyOf(name), JSON.stringify({ v: VERSION, owner: me ?? readBox(name)?.owner ?? GUEST, data }));
    // 存得進去了：做到一半的那幾種不用再記；某一科的進度沒存進去時，要等那一科自己存好。
    for (const k of [...failed]) if (k === name || !(isSubject(k) || k === 'prefs')) failed.delete(k);
  } catch {
    failed.add(name);
  }
}
/** 一科的進度：看得懂的，和原樣附在後面的。同一個能力有兩列（新版寫的、退版後又練的）就合併。 */
function rowsIn(box: Box<unknown> | null, subject: FoundationSubject): { rows: ProgressRow[]; unknown: unknown[] } {
  const rows = new Map<SkillId, ProgressRow>();
  const unknown: unknown[] = [];
  for (const v of Array.isArray(box?.data) ? (box.data as unknown[]) : []) {
    const r = cleanRow(v);
    if (r && parseSkillId(r.id)?.subject === subject) rows.set(r.id, rows.has(r.id) ? mergeProgress(rows.get(r.id)!, r) : r);
    else unknown.push(v);
  }
  return { rows: [...rows.values()], unknown };
}
function writeRows(subject: FoundationSubject, rows: readonly ProgressRow[]): void {
  let rest = rowsIn(readBox(subject), subject).unknown;
  if (rest.length > UNKNOWN_MAX && keepText(keyOf(subject), JSON.stringify(rest.slice(UNKNOWN_MAX)))) rest = rest.slice(0, UNKNOWN_MAX);
  writeBox(subject, [...rows, ...rest]);
  for (const r of rows)
    if (failed.has(subject)) unsaved.set(r.id, r);
    else unsaved.delete(r.id);
}

const isStage = (v: unknown): v is BlockStage => v === 'lesson' || v === 'faded' || v === 'drill' || v === 'done';
function cleanSession(v: unknown): DaySession | null {
  const s = v as DaySession | null;
  if (typeof s !== 'object' || s === null || typeof s.day !== 'string' || !TUTOR_DAILY_MINUTES.includes(s.minutes) || !Array.isArray(s.blocks) || s.blocks.length === 0) return null;
  if (!Number.isInteger(s.at) || s.at < 0 || s.at > s.blocks.length || !isStage(s.stage) || !Array.isArray(s.done)) return null;
  if (!s.blocks.every((b) => (b.kind === 'mixed' ? Array.isArray(b.skills) && Array.isArray(b.partners) : typeof b.skill === 'string'))) return null;
  if (s.drill !== null && (typeof s.drill !== 'object' || !Array.isArray(s.drill.turns) || !Array.isArray(s.drill.skills))) return null;
  return s;
}

function load(): FoundationState {
  const rows = new Map<SkillId, ProgressRow>();
  let foreign = lock === 'other' || lock === 'out';
  let waiting = lock === 'loading';
  let newer = false;
  const { session: now } = getSessionNow();
  const boxOf = (name: string): Box<unknown> | null => {
    const b = readBox(name);
    if (!b) return null;
    if (b.v > VERSION) {
      newer = true;
      return null;
    }
    if (now === 'loading' && b.owner !== GUEST) waiting = true;
    if (me !== null && b.owner !== me && b.owner !== GUEST) {
      foreign = true;
      return null;
    }
    return b;
  };
  for (const s of FOUNDATION_SUBJECTS) for (const r of rowsIn(boxOf(s), s).rows) rows.set(r.id, r);
  for (const [id, r] of unsaved) rows.set(id, rows.has(id) ? mergeProgress(rows.get(id)!, r) : r);
  const prefs = cleanPrefs(boxOf('prefs')?.data) ?? DEFAULT_PREFS;
  const session = cleanSession(boxOf('session')?.data);
  return foreign || waiting ? { rows: new Map(), prefs: DEFAULT_PREFS, session: null, foreign, waiting, newer } : { rows, prefs, session, foreign, waiting, newer };
}
export const foundationState = (): FoundationState => (state ??= load());
const locked = (): boolean => foundationState().newer || foundationState().foreign || foundationState().waiting;
/** 不是現在這個人的，或還不知道是誰：讀不到。 */
const hidden = (): boolean => foundationState().foreign || foundationState().waiting;
const set = (patch: Partial<FoundationState>): void => {
  state = { ...foundationState(), ...patch };
  emit();
};

// ───────────────────────── 做到一半的東西（只留在這台裝置，不同步） ─────────────────────────

/** 能力頁上做到一半的一段。只留最近 3 個能力。 */
export function openDrill(id: SkillId): Drill | null {
  const box = readBox('open');
  if (!box || box.v > VERSION || hidden()) return null;
  const d = (box.data as Record<string, unknown> | null)?.[id] as Drill | undefined;
  return d && Array.isArray(d.turns) && Array.isArray(d.skills) && d.skills[0] === id ? d : null;
}
export function saveOpenDrill(id: SkillId, d: Drill | null): void {
  if (locked()) return;
  const old = Object.entries((readBox('open')?.data as Record<string, Drill> | null) ?? {}).filter(([k]) => k !== id);
  writeBox('open', Object.fromEntries([...(d ? [[id, d] as const] : []), ...old].slice(0, 3)));
}
export interface OpenCheck {
  subject: FoundationSubject;
  /** 必做的三條，或自己選的一塊（路線名稱）。 */
  route: string | null;
  day: string;
  seed: number;
  asks: CheckAsk[];
  current: { ref: string; step: CheckPlanItem } | null;
  /** 看過結果了：留著，按了「開始這一課」再返回還看得到。 */
  done?: boolean;
}
export function openCheck(): OpenCheck | null {
  const box = readBox('check');
  if (!box || box.v > VERSION || hidden()) return null;
  const c = box.data as OpenCheck | null;
  return c && typeof c === 'object' && Array.isArray(c.asks) && typeof c.subject === 'string' && typeof c.seed === 'number' ? c : null;
}
export function saveCheck(c: OpenCheck | null): void {
  if (!locked()) writeBox('check', c);
}

/** 有變的能力，給同步用。 */
const dirtyListeners = new Set<(ids: readonly SkillId[]) => void>();
export function onRowsSaved(f: (ids: readonly SkillId[]) => void): () => void {
  dirtyListeners.add(f);
  return () => dirtyListeners.delete(f);
}
/** 存幾列。fromSync：從帳號合併回來的，不必再送出去。 */
export function saveRows(changed: readonly ProgressRow[], fromSync = false): void {
  if (changed.length === 0) return;
  const now = foundationState();
  const rows = new Map(now.rows);
  const subjects = new Set<FoundationSubject>();
  for (const r of changed) subjects.add(parseSkillId(r.id)!.subject);
  // 之前沒存進去的科目這次一起再試。
  for (const id of unsaved.keys()) subjects.add(parseSkillId(id)!.subject);
  if (!locked())
    for (const s of subjects) {
      // 另一個分頁剛寫過的先收進來；和記憶體裡一樣的不用合併（同一個時間點的改動以新的為準）。
      for (const stored of rowsIn(readBox(s), s).rows) {
        const mine = rows.get(stored.id);
        if (!mine) rows.set(stored.id, stored);
        else if (JSON.stringify(mine) !== JSON.stringify(stored)) rows.set(stored.id, mergeProgress(mine, stored));
      }
    }
  for (const r of changed) {
    const base = now.rows.get(r.id);
    const latest = rows.get(r.id);
    rows.set(r.id, latest === undefined || latest === base ? r : mergeProgress(latest, r));
  }
  if (!locked()) for (const s of subjects) writeRows(s, [...rows.values()].filter((r) => parseSkillId(r.id)!.subject === s));
  set({ rows });
  if (!fromSync) for (const f of [...dirtyListeners]) f(changed.map((r) => r.id));
}
export function savePrefs(patch: Partial<Omit<FoundationPrefs, 'updated_at'>>): void {
  const prefs = { ...foundationState().prefs, ...patch, updated_at: Math.max(Date.now(), foundationState().prefs.updated_at + 1) };
  if (!locked()) writeBox('prefs', prefs);
  set({ prefs });
  for (const f of [...dirtyListeners]) f([]);
}
/** 從帳號來的偏好，時間照原樣。 */
export function adoptPrefs(prefs: FoundationPrefs): void {
  if (!locked()) writeBox('prefs', prefs);
  set({ prefs });
}
export function saveSession(session: DaySession | null): void {
  if (!locked()) {
    if (session) writeBox('session', session);
    else
      try {
        localStorage.removeItem(keyOf('session'));
        failed.delete('session');
      } catch {
        failed.add('session');
      }
  }
  set({ session });
}
/** 沒選過這一科就加進去：不是從找起點進來的人，學到一半的課今天的複習也要接得到。 */
export function joinSubject(id: SkillId): void {
  const { subject } = parseSkillId(id)!;
  const { subjects } = foundationState().prefs;
  if (!subjects.includes(subject)) savePrefs({ subjects: [...subjects, subject] });
}
/** 加入「自己指定的」，今天的複習會先排它。 */
export const pickSkill = (id: SkillId): void => savePrefs({ picked: [id, ...foundationState().prefs.picked.filter((x) => x !== id)].slice(0, 5) });

/** 清掉這台裝置上的全部基礎能力進度（登出、換人用、刪除）。 */
export function clearFoundation(): void {
  try {
    removeKeys(FOUNDATION_PREFIX);
  } catch {
    // 不能存資料的瀏覽器：本來就沒有東西。
  }
  clearKeptOf('foundation');
  failed.clear();
  unsaved.clear();
  state = null;
  emit();
}

// ───────────────────────── 每題幾秒 ─────────────────────────

/** 太久的（離開座位）不算；資料少於 10 題時回 null。 */
export function notePace(seconds: number): void {
  if (!(seconds > 1 && seconds < 600) || locked()) return;
  const old = readBox('pace')?.data as { n?: number; s?: number } | undefined;
  const n = Math.min(typeof old?.n === 'number' ? old.n : 0, 60);
  const s = typeof old?.s === 'number' ? old.s : 0;
  writeBox('pace', { n: n + 1, s: (s * n + seconds) / (n + 1) });
}
export function pace(): number | null {
  const p = readBox('pace')?.data as { n?: number; s?: number } | undefined;
  return typeof p?.n === 'number' && p.n >= 10 && typeof p.s === 'number' ? Math.max(15, Math.min(240, p.s)) : null;
}

// ───────────────────────── 匯出、匯入 ─────────────────────────

export function exportProgress(): string {
  const s = foundationState();
  return JSON.stringify({ schema: 'gsat-foundation-progress/v1', exported_at: new Date().toISOString(), prefs: s.prefs, rows: [...s.rows.values()] }, null, 1);
}
/** 現在寫得進去嗎：別人的、較新版本存的、還不知道是誰時都不行。 */
export const canImport = (s: FoundationState): boolean => !s.newer && !s.foreign && !s.waiting;
/** 匯入進度與選過的科目；檔案不對回 null。和現有的合併，不會蓋掉比較新的。saved：從 localStorage 讀回來確定都在。 */
export function importProgress(text: string): { skills: number; saved: boolean } | null {
  let o: { schema?: unknown; rows?: unknown; prefs?: unknown };
  try {
    o = JSON.parse(text) as { schema?: unknown; rows?: unknown; prefs?: unknown };
  } catch {
    return null;
  }
  if (o?.schema !== 'gsat-foundation-progress/v1' || !Array.isArray(o.rows)) return null;
  const now = foundationState().rows;
  const rows = o.rows.map(cleanRow).filter((r): r is ProgressRow => r !== null);
  if (locked()) return { skills: rows.length, saved: false };
  saveRows(rows.map((r) => (now.has(r.id) ? mergeProgress(now.get(r.id)!, r) : r)));
  const theirs = cleanPrefs(o.prefs);
  const mine = foundationState().prefs;
  if (theirs && mergePrefs(mine, theirs) !== mine) {
    adoptPrefs(theirs);
    for (const f of [...dirtyListeners]) f([]);
  }
  const stored = new Set(FOUNDATION_SUBJECTS.flatMap((s) => rowsIn(readBox(s), s).rows.map((r) => r.id)));
  return { skills: rows.length, saved: failed.size === 0 && rows.every((r) => stored.has(r.id)) };
}

// ───────────────────────── React ─────────────────────────

const reread = (): void => {
  state = null;
  emit();
};
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== null && !e.key.startsWith(FOUNDATION_PREFIX)) return;
    // 清掉了：記憶體裡還沒存進去的也不要再寫回來。
    if (e.key === null || (e.newValue === null && e.key !== keyOf('session'))) {
      failed.clear();
      unsaved.clear();
    }
    reread();
  });
}
function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
export const useFoundation = (): FoundationState => useSyncExternalStore(subscribe, foundationState, foundationState);
export const useCanSave = (): boolean => useSyncExternalStore(subscribe, () => failed.size === 0, () => true);

/** 現在是誰、整台鎖住了沒：和單元的紀錄看同一個地方（study/owner.ts），每一頁都不必自己問。連不上伺服器時是 null，不擋自己的進度。 */
function whoNow(): void {
  const { session, user } = getSessionNow();
  me = session === 'in' ? user : session === 'out' ? GUEST : null;
  lock = studyLock();
}
let seen = '';
const seenNow = (): string => `${getSessionNow().session === 'loading'} ${me} ${lock}`;
whoNow();
seen = seenNow();
subscribeOwner((erased) => {
  const before = me;
  whoNow();
  // 清掉了，或換成另一個帳號：沒存進去的那幾列不是現在這個人的。
  if (erased || (before !== null && before !== GUEST && me !== null && me !== before)) {
    failed.clear();
    unsaved.clear();
  }
  if (!erased && seen === seenNow()) return;
  seen = seenNow();
  reread();
});
export const foundationOwner = (): string | null => me;

/** 現在的時間與考試日；每次作答都重新拿一次，過了午夜才會換日期。 */
export const clockNow = (): Clock => clockAt(Date.now(), studyPrefs().exam_date);
export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Array.from({ length: 22 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
export const newSeed = (): number => (typeof crypto !== 'undefined' && 'getRandomValues' in crypto ? crypto.getRandomValues(new Uint32Array(1))[0]! : Math.floor(Math.random() * 2 ** 32));

/** 測試用：丟掉記憶體裡的快取。 */
export function resetFoundationStore(): void {
  whoNow();
  seen = seenNow();
  state = null;
  failed.clear();
  unsaved.clear();
  emit();
}
