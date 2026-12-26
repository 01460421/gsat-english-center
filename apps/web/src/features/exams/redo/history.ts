/**
 * 按「再寫一次」時留下來的成績：每份卷子寫過幾次、每次幾分、哪些題沒做對（五科共用，只在這台裝置）。
 *
 *   gsat-attempt-history:v1   { v: 1, papers: { "gsat-chinese-115": [{ start, at, earned, max, sec, mode, wrong, who }, …] } }
 *
 * 只留成績，不留作答內容，一次大約 0.2 KB。每份卷子最多 PER_PAPER 次、全部最多 TOTAL 次，超過就拿掉最舊的。
 * 還在畫面上的那一次（作答紀錄裡已交卷的）不在這裡，按「再寫一次」才搬進來；以前交的卷不用轉換格式。
 *
 * 共用的電腦：who 是按「再寫一次」時登入的帳號（沒登入、讀不到就不寫）。匯出只給自己的；刪除帳號不動別人的。
 *
 * 兩個分頁：每次寫入前都重讀最新的一份，start（開始作答的時間）相同就是同一次，不會記兩筆。
 * 讀到壞掉的資料只丟壞的那幾筆；讀到比較新的版本（v 不是 1）時不讀也不寫，免得蓋掉。
 */
import { useMemo, useSyncExternalStore } from 'react';
import { getSessionNow } from '../../../lib/api';
import type { AttemptMode, AttemptState } from '../attempt';

export const HISTORY_KEY = 'gsat-attempt-history:v1';
export const PER_PAPER = 10;
export const TOTAL = 200;
/** 一次最多記幾個沒做對的題號（最長的卷子六十幾題）。 */
const WRONG_MAX = 120;

export interface PastAttempt {
  /** 開始作答的時間（ISO）；一次作答的代號。 */
  start: string;
  /** 交卷時間（ISO）。 */
  at: string;
  earned: number;
  max: number;
  /** 用時（秒）。 */
  sec: number;
  mode: AttemptMode;
  /** 沒做對的題號（自動批改的題目）。 */
  wrong: readonly string[];
  /** 記下來時登入的帳號代號；沒有就是沒登入時記的。 */
  who?: string;
}
type Papers = Readonly<Record<string, readonly PastAttempt[]>>;
const NONE: readonly PastAttempt[] = [];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isTime = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));

function parseEntry(raw: unknown): PastAttempt | null {
  if (!isObj(raw)) return null;
  const { start, at, earned, max, sec, mode, wrong, who } = raw;
  if (!isTime(start) || !isTime(at) || !isAmount(earned) || !isAmount(max) || !isAmount(sec)) return null;
  if (mode !== 'practice' && mode !== 'exam') return null;
  const labels = Array.isArray(wrong) ? wrong.filter((l): l is string => typeof l === 'string').slice(0, WRONG_MAX) : [];
  return { start, at, earned, max, sec, mode, wrong: labels, ...(typeof who === 'string' && who !== '' && { who }) };
}
const byTime = (a: PastAttempt, b: PastAttempt): number => Date.parse(a.at) - Date.parse(b.at);

/** null：是比較新的版本寫的，不要動它。 */
export function parseHistory(text: string | null): Papers | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return {};
  }
  if (!isObj(raw)) return {};
  if (raw['v'] !== 1) return typeof raw['v'] === 'number' && raw['v'] > 1 ? null : {};
  if (!isObj(raw['papers'])) return {};
  return Object.fromEntries(
    Object.entries(raw['papers']).flatMap(([id, list]) => {
      const entries = Array.isArray(list) ? list.map(parseEntry).filter((e) => e !== null) : [];
      return entries.length > 0 ? [[id, entries.sort(byTime)] as const] : [];
    }),
  );
}

/** 加一次，並守住上限。拿掉的是以前的：剛加的那一次說好會留著，就算交卷的時間比較早也不拿掉。 */
export function addAttempt(papers: Papers, id: string, entry: PastAttempt): Papers {
  const added = { ...entry, wrong: entry.wrong.slice(0, WRONG_MAX) };
  const mine = [...(papers[id] ?? []).filter((e) => e.start !== entry.start).slice(1 - PER_PAPER), added].sort(byTime);
  const next: Record<string, readonly PastAttempt[]> = { ...papers, [id]: mine };
  const all = Object.entries(next).flatMap(([paper, list]) => list.map((e) => ({ paper, e })));
  if (all.length <= TOTAL) return next;
  const drop = new Set(all.filter(({ e }) => e !== added).sort((a, b) => byTime(a.e, b.e)).slice(0, all.length - TOTAL).map(({ e }) => e));
  return Object.fromEntries(Object.entries(next).flatMap(([paper, list]) => {
    const kept = list.filter((e) => !drop.has(e));
    return kept.length > 0 ? [[paper, kept] as const] : [];
  }));
}

/** 畫面上算好的成績。 */
export type Finished = Pick<PastAttempt, 'earned' | 'max' | 'wrong'>;
export function entryOf(s: AttemptState, finished: Finished): PastAttempt | null {
  return s.submittedAt === null ? null : { start: s.startedAt, at: s.submittedAt, sec: s.elapsedSec, mode: s.mode, ...finished };
}

// ───────────────────────── 讀寫 ─────────────────────────

/** 上次讀到的原文與內容：列表一次問一百多份卷子，原文沒變就不重讀。 */
let cache: { text: string | null; papers: Papers | null } = { text: null, papers: {} };
function read(): Papers | null {
  let text: string | null;
  try {
    text = window.localStorage.getItem(HISTORY_KEY);
  } catch {
    return {};
  }
  if (text !== cache.text) cache = { text, papers: parseHistory(text) };
  return cache.papers;
}

const listeners = new Set<() => void>();
function write(papers: Papers): boolean {
  try {
    if (Object.keys(papers).length === 0) window.localStorage.removeItem(HISTORY_KEY);
    else window.localStorage.setItem(HISTORY_KEY, JSON.stringify({ v: 1, papers }));
  } catch {
    return false;
  }
  for (const f of [...listeners]) f();
  return true;
}

/** 較早的幾次，舊的在前。 */
export const pastAttempts = (id: string): readonly PastAttempt[] => read()?.[id] ?? NONE;
export const hasAttemptHistory = (): boolean => Object.keys(read() ?? {}).length > 0;
const keepOnly = (papers: Papers, keep: (e: PastAttempt) => boolean): Papers =>
  Object.fromEntries(Object.entries(papers).flatMap(([id, list]) => {
    const kept = list.filter(keep);
    return kept.length > 0 ? [[id, kept] as const] : [];
  }));
/** 匯出用：這個帳號登入時記下來的。別人的、沒登入時記的（共用電腦上不知道是誰）都不放。 */
export const exportAttemptHistory = (user: string): Papers =>
  Object.fromEntries(Object.entries(keepOnly(read() ?? {}, (e) => e.who === user)).map(([id, list]) => [id, list.map(({ who: _, ...e }) => e)]));

/** 存不進去（空間滿、停用網站資料）時回傳 false。 */
export function recordAttempt(id: string, entry: PastAttempt): boolean {
  const papers = read();
  const { session, user } = getSessionNow();
  return papers !== null && write(addAttempt(papers, id, session === 'in' && user !== null ? { ...entry, who: user } : entry));
}
/** 刪掉一份卷子較早的成績。keep：還在畫面上的那一次（別的分頁可能已經把它搬進來），留著。 */
export function forgetAttempts(id: string, keep?: string): boolean {
  const papers = read();
  if (!papers?.[id]) return true;
  const { [id]: mine, ...rest } = papers;
  const kept = mine!.filter((e) => e.start === keep);
  return write(kept.length > 0 ? { ...rest, [id]: kept } : rest);
}
/** 刪除帳號：這個帳號的；unowned 是沒登入時記的也刪。別人的留著。 */
export function eraseAttemptsOf(user: string | null, unowned: boolean): void {
  const papers = read();
  if (papers) write(keepOnly(papers, (e) => (e.who === undefined ? !unowned : e.who !== user)));
  // 比較新的版本寫的分不出是誰的：這台沒有別人時才整份刪。
  else if (unowned) eraseAttemptHistory();
}
/** 全部刪掉（刪除這台裝置的學習紀錄）。 */
export function eraseAttemptHistory(): void {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // 不能存資料的瀏覽器：本來就沒有。
  }
  for (const f of [...listeners]) f();
}

function subscribe(f: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === HISTORY_KEY) f();
  };
  listeners.add(f);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', onStorage);
  };
}
/** shown：畫面上那一次的 start。別的分頁按過「再寫一次」時它也在這裡，但它不是較早的，不列。 */
export function usePastAttempts(id: string, shown?: string): readonly PastAttempt[] {
  const all = useSyncExternalStore(subscribe, () => pastAttempts(id));
  return useMemo(() => all.filter((e) => e.start !== shown), [all, shown]);
}
export const useHasAttemptHistory = (): boolean => useSyncExternalStore(subscribe, hasAttemptHistory);
