/**
 * 聊天作答卡的答案（docs/design/chat-teaching.md §3）：localStorage 的 gsat-assist:v1:draft:chat:teach，依對話分開存。
 * 和聊天的草稿同一個前綴：登出、刪除帳號時由 clearLocalWritingData() 一起清掉；刪除一段對話時只刪那一段的（forgetTeachAnswers）。
 *
 * 只記「這段對話裡這一題選了哪個選項」，重新整理後作答卡維持已作答的樣子。刻意不寫進既有的練習紀錄：
 *   - 題庫練習的 done（practice/history.ts）以整個題組為單位；記一題會讓整組變成「做過」，抽題跳過它，首頁的題數也跟著錯。
 *   - 學習助手的 outcomes（assistant/outcomes.ts）沒有「聊天」這種來源；借用 exam／bank 會蓋掉同一題在整份作答時的紀錄、
 *     用掉 first（第一次作答），只做一題就讓整份考卷或題組變成「最近做過」「推薦已完成」；題目又是配合對話挑的，
 *     會讓報告的答對率失真。
 *
 * 上限：最多 50 段對話、每段 60 題，超過時丟掉最久沒作答的。存不進去（無痕模式、容量滿）時留在記憶體，這一頁照常可用。
 */
import { isTeachRef, type TeachRef } from '@gsat/shared';
import { useCallback, useSyncExternalStore } from 'react';
import { assistDraftKey } from '../../assistant/lib/drafts';

export const TEACH_ANSWERS_KEY = assistDraftKey('chat:teach');
export const MAX_TEACH_THREADS = 50;
export const MAX_ANSWERS_PER_THREAD = 60;

const LETTER = /^[A-O]$/;
const THREAD_ID_MAX = 100;

/** 一段對話的答案：依作答先後的 [題目代號, 選項]。 */
type AnswerPairs = readonly (readonly [TeachRef, string])[];
interface ThreadAnswers {
  at: number;
  pairs: AnswerPairs;
}
type Store = ReadonlyMap<string, ThreadAnswers>;

const isValidThread = (id: unknown): id is string => typeof id === 'string' && id !== '' && id.length <= THREAD_ID_MAX;

function trim(store: Store): Store {
  if (store.size <= MAX_TEACH_THREADS) return store;
  return new Map([...store].sort(([, a], [, b]) => b.at - a.at).slice(0, MAX_TEACH_THREADS));
}

/** 讀回來的資料逐筆檢查，壞掉的那筆丟掉。 */
export function parseTeachAnswers(raw: unknown): Store {
  const out = new Map<string, ThreadAnswers>();
  if (typeof raw !== 'object' || raw === null || (raw as { v?: unknown }).v !== 1) return out;
  const threads = (raw as { threads?: unknown }).threads;
  if (!Array.isArray(threads)) return out;
  for (const row of threads as unknown[]) {
    if (!Array.isArray(row)) continue;
    const [id, at, pairs] = row as unknown[];
    if (!isValidThread(id) || typeof at !== 'number' || !Number.isFinite(at) || !Array.isArray(pairs)) continue;
    const clean = (pairs as unknown[]).filter(
      (p): p is [TeachRef, string] => Array.isArray(p) && p.length === 2 && isTeachRef(p[0]) && typeof p[1] === 'string' && LETTER.test(p[1]),
    );
    if (clean.length > 0) out.set(id, { at, pairs: clean.slice(-MAX_ANSWERS_PER_THREAD) });
  }
  return trim(out);
}

export function withTeachAnswer(store: Store, thread: string, ref: TeachRef, choice: string, at: number): Store {
  if (!isValidThread(thread) || !isTeachRef(ref) || !LETTER.test(choice)) return store;
  const old = store.get(thread)?.pairs ?? [];
  const pairs = [...old.filter(([r]) => r !== ref), [ref, choice] as const].slice(-MAX_ANSWERS_PER_THREAD);
  return trim(new Map(store).set(thread, { at, pairs }));
}

// ───────────────────────── store ─────────────────────────

let snapshot: Store | null = null;
type Change = (store: Store) => Store;
/** 還沒寫進 localStorage 的修改（上次寫入失敗）：每次重讀之後再套用一次，直到寫入成功。 */
let pending: readonly Change[] = [];
const listeners = new Set<() => void>();

function readStorage(): Store {
  try {
    const text = window.localStorage.getItem(TEACH_ANSWERS_KEY);
    return text === null ? new Map() : parseTeachAnswers(JSON.parse(text));
  } catch {
    return new Map();
  }
}

/** localStorage 的內容加上這個分頁還沒存進去的修改。 */
function currentStore(): Store {
  return pending.reduce((store, change) => change(store), readStorage());
}

function getSnapshot(): Store {
  snapshot ??= currentStore();
  return snapshot;
}

/** 改紀錄。其他分頁可能剛寫過：先讀最新的再改。 */
function update(change: Change): void {
  pending = [...pending, change];
  snapshot = currentStore();
  try {
    window.localStorage.setItem(TEACH_ANSWERS_KEY, JSON.stringify({ v: 1, threads: [...snapshot].map(([id, t]) => [id, t.at, t.pairs]) }));
    pending = [];
  } catch {
    // 留在 pending，下次再寫。
  }
  for (const l of listeners) l();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== TEACH_ANSWERS_KEY && event.key !== null) return;
  snapshot = currentStore();
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export interface TeachAnswers {
  /** 這一題在這段對話選的選項；沒作答是 null。 */
  answerOf: (ref: TeachRef) => string | null;
  setAnswer: (ref: TeachRef, choice: string) => void;
}

/** 一段對話的作答。threadId 還沒有（新對話還沒送出）時是 null：讀不到也不寫。 */
export function useTeachAnswers(threadId: string | null): TeachAnswers {
  const thread = useSyncExternalStore(subscribe, () => (threadId === null ? undefined : getSnapshot().get(threadId)));
  const answerOf = useCallback((ref: TeachRef) => thread?.pairs.find(([r]) => r === ref)?.[1] ?? null, [thread]);
  const setAnswer = useCallback(
    (ref: TeachRef, choice: string) => {
      if (threadId === null) return;
      const at = Date.now();
      update((s) => withTeachAnswer(s, threadId, ref, choice, at));
    },
    [threadId],
  );
  return { answerOf, setAnswer };
}

/** 刪除對話時一起刪掉它的作答。 */
export function forgetTeachAnswers(threadId: string): void {
  update((s) => {
    const next = new Map(s);
    next.delete(threadId);
    return next;
  });
}

/** 登入的人變了：丟掉記憶體裡的紀錄，重新從 localStorage 讀（按登出時那裡已經清空）；清掉整份用 clear。 */
export function reloadTeachAnswers(clear = false): void {
  pending = [];
  if (clear) {
    try {
      window.localStorage.removeItem(TEACH_ANSWERS_KEY);
    } catch {
      // 不能用就算了：本來就存不進去
    }
  }
  snapshot = null;
  for (const l of listeners) l();
}

/** 測試用：丟掉記憶體裡的紀錄，下一次使用時重新從 localStorage 讀。 */
export function resetTeachAnswersForTests(): void {
  snapshot = null;
  pending = [];
}
