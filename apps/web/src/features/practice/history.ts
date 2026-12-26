/**
 * 題庫練習的本機紀錄（localStorage）：做過哪些題組、每一格目前在做哪一組、作答中看過幾層提示、
 * 交卷後固定下來的填充判分（graded，見下方 GradedRecord）。
 *
 * 為什麼存在本機：登入與作答紀錄（D1）還沒做；「抽一組沒做過的」只要記得做過哪些 uid 就夠了。
 * 題組的作答內容本身沿用歷屆試題的作答紀錄（features/exams/attempt.ts，鍵是 practice:{uid}@{version}），
 * 這裡只記練習層級的資料。
 *
 * 「做過」以 uid 判斷、不看版本：改版（@2）通常只是修正錯字或解析，學生已經看過這篇文章了。
 *
 * localStorage 在無痕模式、被封鎖的網站資料或某些內嵌瀏覽器裡會丟例外，讀寫一律包 try/catch：
 * 存不進去仍然可以練習（紀錄留在記憶體），只是重新整理後會忘記做過哪些。
 *
 * 全部題組共用一個鍵，兩個分頁各練一組時不能把自己記憶體裡的整份寫回去（會蓋掉另一個分頁剛做完的）：
 * 每次修改都先讀儲存裡最新的一份，把這次的修改套上去再寫；別的分頁寫入時（storage 事件）畫面跟著更新。
 */
import type { TutorRef } from '@gsat/shared';
import { useSyncExternalStore } from 'react';
import type { PracticeSectionType, Tier } from '../../data/bank';
import type { OpenStatus } from '../exams/scoring';

export const PRACTICE_HISTORY_KEY = 'gsat-bank-practice:v1';
/** 最多記幾組做過的紀錄；超過時丟掉最早做的（每筆約 100 位元組，500 筆約 50 KB）。 */
export const MAX_DONE = 500;

export interface DoneRecord {
  version: number;
  section: PracticeSectionType;
  tier: Tier;
  /** 交卷時間（ISO 8601）。 */
  at: string;
  correct: number;
  total: number;
  /** 用了提示的題目數（用了提示照樣計分，但不算「第一次就答對」，SPEC §4.2）。 */
  hinted: number;
}

/** 一題填充、簡答固定下來的判分（exams/scoring.ts 的 OpenOutcome 去掉 kind、max；max 每次從題目讀）。 */
export interface FrozenOpenOutcome {
  earned: number;
  status: OpenStatus;
  matched: string | null;
}

/**
 * 交卷後第一次算出來的填充、簡答判分，之後畫面一律讀這一份（scoring.ts 的 scorePractice 的 frozen 參數）。
 * 填充的「拼字錯誤」「字形錯誤」要查單字索引，索引下載的早晚（或下載失敗）不能讓同一份答案的分數變來變去。
 */
export interface GradedRecord {
  /** 這次交卷的時間（作答紀錄的 submittedAt）：同一組重做再交卷時，舊的判分就不適用。 */
  submittedAt: string;
  /** 依題號。 */
  open: Readonly<Record<string, FrozenOpenOutcome>>;
  /** 照對調後計分的兩格填充（interchangeable_with）。 */
  swapped: readonly (readonly [string, string])[];
}

export interface PracticeHistory {
  v: 1;
  /** 做完（交卷）的題組，鍵是 uid。 */
  done: Readonly<Record<string, DoneRecord>>;
  /** 每一格（`${section}/${tier}`）目前在做的題組 `uid@version`：重新整理或離開再回來，接著做同一組。 */
  current: Readonly<Record<string, string>>;
  /** 作答中每一題看過幾層提示：`uid@version` → 題號 → 層數。交卷後保留到換下一組，解析卡要顯示。 */
  hints: Readonly<Record<string, Readonly<Record<string, number>>>>;
  /** 交卷後固定下來的填充、簡答判分：`uid@version` → GradedRecord。保留到換下一組（和 hints 一起清掉）。 */
  graded: Readonly<Record<string, GradedRecord>>;
}

export function emptyHistory(): PracticeHistory {
  return { v: 1, done: {}, current: {}, hints: {}, graded: {} };
}

const OPEN_STATUSES: ReadonlySet<string> = new Set<OpenStatus>([
  'correct',
  'form',
  'spelling',
  'extra_words',
  'copied',
  'too_many_words',
  'wrong',
  'unanswered',
]);

/** 一筆 graded；形狀不對回傳 null（那一筆丟掉，畫面會重新判分）。 */
function parseGraded(raw: unknown): GradedRecord | null {
  if (!isRecord(raw) || typeof raw['submittedAt'] !== 'string' || !isRecord(raw['open']) || !Array.isArray(raw['swapped'])) return null;
  const open: Record<string, FrozenOpenOutcome> = {};
  for (const [label, o] of Object.entries(raw['open'])) {
    if (!isRecord(o) || !isFiniteNumber(o['earned']) || typeof o['status'] !== 'string' || !OPEN_STATUSES.has(o['status'])) return null;
    const matched = o['matched'];
    if (matched !== null && typeof matched !== 'string') return null;
    open[label] = { earned: o['earned'], status: o['status'] as OpenStatus, matched };
  }
  const swapped: [string, string][] = [];
  for (const pair of raw['swapped'] as unknown[]) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') return null;
    swapped.push([pair[0], pair[1]]);
  }
  return { submittedAt: raw['submittedAt'], open, swapped };
}

export function cellKey(section: PracticeSectionType, tier: Tier): string {
  return `${section}/${tier}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 讀回來的資料可能是舊版程式寫的或被使用者改過：逐筆檢查，壞掉的那筆丟掉，不讓整份紀錄作廢。 */
export function parseHistory(raw: unknown): PracticeHistory {
  if (!isRecord(raw) || raw['v'] !== 1) return emptyHistory();
  const done: Record<string, DoneRecord> = {};
  if (isRecord(raw['done'])) {
    for (const [uid, r] of Object.entries(raw['done'])) {
      if (!isRecord(r)) continue;
      const { version, section, tier, at, correct, total, hinted } = r;
      if (!isFiniteNumber(version) || typeof section !== 'string' || typeof tier !== 'string' || typeof at !== 'string') continue;
      if (!isFiniteNumber(correct) || !isFiniteNumber(total)) continue;
      done[uid] = {
        version,
        section: section as PracticeSectionType,
        tier: tier as Tier,
        at,
        correct,
        total,
        hinted: isFiniteNumber(hinted) ? hinted : 0,
      };
    }
  }
  const current: Record<string, string> = {};
  if (isRecord(raw['current'])) {
    for (const [cell, key] of Object.entries(raw['current'])) if (typeof key === 'string') current[cell] = key;
  }
  const hints: Record<string, Record<string, number>> = {};
  if (isRecord(raw['hints'])) {
    for (const [key, perQ] of Object.entries(raw['hints'])) {
      if (!isRecord(perQ)) continue;
      const clean: Record<string, number> = {};
      for (const [label, n] of Object.entries(perQ)) if (isFiniteNumber(n) && n > 0) clean[label] = Math.floor(n);
      hints[key] = clean;
    }
  }
  const graded: Record<string, GradedRecord> = {};
  if (isRecord(raw['graded'])) {
    for (const [key, rec] of Object.entries(raw['graded'])) {
      const clean = parseGraded(rec);
      if (clean) graded[key] = clean;
    }
  }
  return { v: 1, done, current, hints, graded };
}

function trimDone(done: Record<string, DoneRecord>): Record<string, DoneRecord> {
  const entries = Object.entries(done);
  if (entries.length <= MAX_DONE) return done;
  entries.sort(([, a], [, b]) => b.at.localeCompare(a.at));
  return Object.fromEntries(entries.slice(0, MAX_DONE));
}

/** 一個題組交卷：記成做過，提示紀錄留著（解析卡要顯示用了幾層）。 */
export function recordDone(h: PracticeHistory, uid: string, record: DoneRecord): PracticeHistory {
  return { ...h, done: trimDone({ ...h.done, [uid]: record }) };
}

export function setCurrent(h: PracticeHistory, cell: string, key: string | null): PracticeHistory {
  if ((h.current[cell] ?? null) === key) return h;
  const current = { ...h.current };
  if (key === null) delete current[cell];
  else current[cell] = key;
  return { ...h, current };
}

/** 看下一層提示。 */
export function revealHint(h: PracticeHistory, key: string, label: string, max: number): PracticeHistory {
  const perQ = h.hints[key] ?? {};
  const used = perQ[label] ?? 0;
  if (used >= max) return h;
  return { ...h, hints: { ...h.hints, [key]: { ...perQ, [label]: used + 1 } } };
}

/**
 * 交卷後第一次判分：固定下來（之後重新整理、單字索引晚到或下載失敗，分數都不變）。
 * 別的分頁已經重做同一組、更晚交卷時留那一份：這裡還停在舊的成績，兩邊輪流蓋掉對方會沒完沒了。
 */
export function recordGraded(h: PracticeHistory, key: string, record: GradedRecord): PracticeHistory {
  const kept = h.graded[key];
  if (kept && kept.submittedAt > record.submittedAt) return h;
  return { ...h, graded: { ...h.graded, [key]: record } };
}

/**
 * 換下一組時清掉上一組的提示紀錄與固定下來的判分（做過的紀錄已經記下用了提示的題數與答對題數；
 * 作答紀錄本身由呼叫端用 clearAttempt 清掉）。
 */
export function clearGroupRecords(h: PracticeHistory, key: string): PracticeHistory {
  if (!(key in h.hints) && !(key in h.graded)) return h;
  const hints = { ...h.hints };
  const graded = { ...h.graded };
  delete hints[key];
  delete graded[key];
  return { ...h, hints, graded };
}

/** 題組最多改版到第幾版。「做過」看 uid 不看版本，單元題庫收的可能是別的版本；scripts/lib/past-paper.data.test.ts 會查夠不夠。 */
export const MAX_GROUP_VERSION = 5;
let seen: { of: PracticeHistory['done']; refs: ReadonlyMap<TutorRef, number> } | null = null;
/** 做過的題組裡的每一題，用單元題庫的題目代號 → 交卷的毫秒。單元挑新題時用，只讀。 */
export function practiceSeen(): ReadonlyMap<TutorRef, number> {
  const { done } = getPracticeHistory();
  if (seen?.of === done) return seen.refs;
  const refs = new Map<TutorRef, number>();
  for (const [uid, r] of Object.entries(done)) {
    const at = Date.parse(r.at);
    if (!(at > 0)) continue;
    for (let v = 1; v <= Math.max(MAX_GROUP_VERSION, r.version); v += 1) for (let n = 1; n <= r.total; n += 1) refs.set(`bank:${uid}@${v}#${n}`, at);
  }
  seen = { of: done, refs };
  return refs;
}

// ---------------------------------------------------------------------------
// store
// ---------------------------------------------------------------------------

export interface HistorySnapshot {
  value: PracticeHistory;
  /** 最近一次寫入是否成功；false 時畫面提示「這個瀏覽器無法儲存練習紀錄」。 */
  persisted: boolean;
}

type Change = (prev: PracticeHistory) => PracticeHistory;

/** 儲存裡的內容與讀出來的紀錄；內容沒變就沿用同一個物件，畫面不會白白重繪。 */
let stored: { text: string | null; value: PracticeHistory } | null = null;
/** 還沒存進去的修改（空間滿、不能寫）：下一次讀最新的紀錄時再套上去，不會丟掉，也不會蓋掉別的分頁寫的。 */
let unsaved: Change[] = [];
let snapshot: HistorySnapshot | null = null;
let listening = false;
const listeners = new Set<() => void>();

/** 儲存裡最新的一份，加上這個分頁還沒存進去的修改。讀不到（localStorage 被封鎖）時沿用上次讀到的。 */
function readLatest(): PracticeHistory {
  try {
    const text = window.localStorage.getItem(PRACTICE_HISTORY_KEY);
    if (!stored || stored.text !== text) stored = { text, value: parseText(text) };
  } catch {
    stored ??= { text: null, value: emptyHistory() };
  }
  return unsaved.reduce((h, change) => change(h), stored.value);
}

function parseText(text: string | null): PracticeHistory {
  try {
    return text === null ? emptyHistory() : parseHistory(JSON.parse(text));
  } catch {
    return emptyHistory();
  }
}

function show(next: HistorySnapshot): void {
  if (snapshot && next.value === snapshot.value && next.persisted === snapshot.persisted) return;
  snapshot = next;
  for (const l of [...listeners]) l();
}

function onStorage(e: StorageEvent): void {
  if (e.key === null || e.key === PRACTICE_HISTORY_KEY) show({ value: readLatest(), persisted: unsaved.length === 0 });
}

function getSnapshot(): HistorySnapshot {
  if (!listening) {
    listening = true;
    window.addEventListener('storage', onStorage);
  }
  snapshot ??= { value: readLatest(), persisted: true };
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPracticeHistory(): PracticeHistory {
  return getSnapshot().value;
}

/**
 * 改紀錄：讀最新的一份 → 套上這次的修改 → 寫 localStorage → 通知訂閱者。值沒變就不寫。
 * fn 可能重跑（存不進去時留著，之後再套一次）：只能從 prev 算，時間要在外面先取好。
 */
export function updatePracticeHistory(fn: Change): void {
  getSnapshot();
  const prev = readLatest();
  const next = fn(prev);
  if (next !== prev) {
    try {
      const text = JSON.stringify(next);
      window.localStorage.setItem(PRACTICE_HISTORY_KEY, text);
      stored = { text, value: next };
      unsaved = [];
    } catch {
      unsaved.push(fn);
    }
  }
  show({ value: next, persisted: unsaved.length === 0 });
}

export function usePracticeHistory(): HistorySnapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** 測試用：丟掉記憶體裡的紀錄，下一次使用時重新從 localStorage 讀。 */
export function resetPracticeHistoryForTests(): void {
  snapshot = null;
  stored = null;
  unsaved = [];
}
