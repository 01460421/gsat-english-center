/**
 * 國文專區的進度，只存在這台裝置（localStorage 的 gsat-zh-library:v1）：
 *   cards   字詞卡：第幾次、哪一天再看。間隔和單元複習相同（隔 1、3、7、14 天；忘了從隔 1 天重來），設定了考試日也一樣縮短
 *   read    文章讀到第幾段
 *   miss    答錯的題；之後沒看提示答對一次就移除
 *   seen    做過的題上次對（1）或錯（0），最近做的排在後面；「做 3 題」用它換題目
 *   quiz    每一篇最近一次練習的成績
 *   drafts  國寫的草稿
 *   style   「接著讀」要讀文言還是現代文
 *   day     今天學了幾張新卡、讀的是哪一篇第幾段、做過題目沒有（日期換了就重算）
 * 這台的學習紀錄是別人的（study/owner.ts）就不讀也不寫，這次做的只留在記憶體；登出、清掉也跟著那一支。
 * 讀寫都包 try/catch：不能存的時候留在記憶體，寫入函式回傳 false，頁面照實說。
 */
import { useSyncExternalStore } from 'react';
import { TUTOR_REVIEW_DAYS, TUTOR_REVIEW_DONE, type TutorRecord } from '@gsat/shared';
import { addDays, isDay, today, type ItemResult } from '../review/store';
import { daysToExam, examOf } from '../study/examDate';
import { claimStudy, LIBRARY_KEY, studyLock, subscribeOwner } from '../study/owner';
import { prefsOf } from '../tutor/store';
import { CARD_KINDS, isCardKind, type CardKind } from './kinds';

export { LIBRARY_KEY };
/** 每一類一天最多給幾張新卡；「新的」那一輪是各類加起來（學完可以自己再加）。 */
export const NEW_PER_DAY = 10;

export interface CardState {
  kind: CardKind;
  stage: number;
  due: string | null;
}
/** 今天讀的那一篇：從第 from 段讀到第 to 段；一次的份到第 end 段。 */
export interface ReadToday {
  id: string;
  title: string;
  from: number;
  to: number;
  end: number;
}
export interface DayState {
  date: string;
  /** 今天每一類各學了幾張新卡。 */
  fresh: Partial<Record<CardKind, number>>;
  cards: boolean;
  read: ReadToday | null;
  quiz: boolean;
}
/** title：專區首頁的「接著寫」要寫題目，首頁不下載清單。 */
export interface Draft {
  q1: string;
  body: string;
  title?: string;
}
export type ReadStyle = 'core' | 'modern';
export interface LibraryState {
  cards: Record<string, CardState>;
  read: Record<string, { para: number; done: boolean; at: number }>;
  miss: string[];
  seen: Record<string, 0 | 1>;
  style: ReadStyle;
  quiz: Record<string, { right: number; total: number; at: string }>;
  drafts: Record<string, Draft>;
  day: DayState;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const noDay = (date: string): DayState => ({ date, fresh: {}, cards: false, read: null, quiz: false });
/** 每一欄都檢查型別：存壞的欄位當成沒有，不讓整頁打不開。 */
function mapOf<T>(v: unknown, f: (x: Record<string, unknown>) => T | null): Record<string, T> {
  return Object.fromEntries(Object.entries(isObject(v) ? v : {}).flatMap(([k, x]) => {
    const out = isObject(x) ? f(x) : null;
    return out === null ? [] : [[k, out]];
  }));
}
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
function readToday(v: unknown): ReadToday | null {
  if (!isObject(v) || text(v['id']) === '' || text(v['title']) === '') return null;
  const [from, to, end] = [count(v['from']), count(v['to']), count(v['end'])];
  return from >= 1 && to >= from ? { id: text(v['id']), title: text(v['title']), from, to, end: Math.max(1, end) } : null;
}
export function parseLibraryState(body: unknown): LibraryState {
  const b = isObject(body) ? body : {};
  const d = isObject(b['day']) ? b['day'] : {};
  return {
    cards: mapOf(b['cards'], (x) => (typeof x['kind'] === 'string' && isCardKind(x['kind']) ? { kind: x['kind'], stage: Math.min(TUTOR_REVIEW_DONE, count(x['stage'])), due: isDay(x['due']) ? x['due'] : null } : null)),
    read: mapOf(b['read'], (x) => ({ para: count(x['para']), done: x['done'] === true, at: count(x['at']) })),
    miss: Array.isArray(b['miss']) ? b['miss'].filter((x): x is string => typeof x === 'string') : [],
    seen: Object.fromEntries(Object.entries(isObject(b['seen']) ? b['seen'] : {}).filter((e): e is [string, 0 | 1] => e[1] === 0 || e[1] === 1)),
    style: b['style'] === 'modern' ? 'modern' : 'core',
    quiz: mapOf(b['quiz'], (x) => (isDay(x['at']) ? { right: count(x['right']), total: count(x['total']), at: x['at'] } : null)),
    drafts: mapOf(b['drafts'], (x) => ({ q1: text(x['q1']), body: text(x['body']), ...(text(x['title']) === '' ? {} : { title: text(x['title']) }) })),
    day: isDay(d['date']) ? { date: d['date'], fresh: Object.fromEntries(CARD_KINDS.map((k) => [k, count(isObject(d['fresh']) ? d['fresh'][k] : 0)]).filter(([, n]) => n !== 0)), cards: d['cards'] === true, read: readToday(d['read']), quiz: d['quiz'] === true } : noDay(''),
  };
}

const listeners = new Set<() => void>();
/** 沒有存進去的那一份：不能存的瀏覽器，或這台是別人的紀錄時這次做的。 */
let memory: string | null = null;
let cached: { text: string | null; state: LibraryState } | null = null;
function readText(): string | null {
  if (memory !== null || studyLock() !== null) return memory;
  try {
    return localStorage.getItem(LIBRARY_KEY);
  } catch {
    return null;
  }
}
export function libraryState(): LibraryState {
  const text = readText();
  if (cached && cached.text === text) return cached.state;
  let body: unknown = null;
  try {
    body = text === null ? null : JSON.parse(text);
  } catch {
    // 壞掉的紀錄當成沒有。
  }
  cached = { text, state: parseLibraryState(body) };
  return cached.state;
}
function write(change: Partial<LibraryState>): boolean {
  const text = JSON.stringify({ ...libraryState(), ...change });
  let ok = true;
  try {
    if (studyLock() !== null || !claimStudy()) throw new Error('不是這個人的，或記不下是誰的');
    localStorage.setItem(LIBRARY_KEY, text);
    memory = null;
  } catch {
    ok = false;
    memory = text;
  }
  for (const f of [...listeners]) f();
  return ok;
}
/** 換人、登出、清掉：記憶體裡那一份不是現在這個人的，丟掉。 */
let lastLock = studyLock();
subscribeOwner((erased) => {
  const lock = studyLock();
  if (erased || lock !== lastLock) memory = null;
  lastLock = lock;
  for (const f of [...listeners]) f();
});
function subscribe(f: () => void): () => void {
  const on = (e: StorageEvent) => {
    if (e.key === null || e.key === LIBRARY_KEY) f();
  };
  listeners.add(f);
  window.addEventListener('storage', on);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', on);
  };
}
export const useLibrary = (): LibraryState => useSyncExternalStore(subscribe, libraryState, libraryState);
export function resetLibraryForTests(): void {
  memory = null;
  cached = null;
  lastLock = studyLock();
}

export const dayOf = (s: LibraryState, date: string = today()): DayState => (s.day.date === date ? s.day : noDay(date));
const withDay = (change: (d: DayState) => Partial<DayState>, date: string): DayState => {
  const d = dayOf(libraryState(), date);
  return { ...d, ...change(d) };
};

// ───────────── 字詞卡 ─────────────

/** 今天該看的卡，過期最久的在前。 */
export const dueCards = (s: LibraryState, date: string = today()): { id: string; kind: CardKind }[] =>
  Object.entries(s.cards)
    .filter(([, c]) => c.due !== null && c.due <= date)
    .sort(([, a], [, b]) => (a.due! < b.due! ? -1 : 1))
    .map(([id, c]) => ({ id, kind: c.kind }));

/** 第 stage 次之後哪一天再看：間隔最多是離考試天數的一半，考前一天與走完四次之後不再排。 */
function dueAfter(stage: number, day: string, left: number | null): string | null {
  const days = TUTOR_REVIEW_DAYS[stage];
  if (days === undefined || (left !== null && left <= 1)) return null;
  return addDays(day, left === null ? days : Math.max(1, Math.min(days, Math.floor(left / 2))));
}
/** 翻過一張卡。第一次一律明天再看；之後記得就把間隔拉長一格，忘了從隔 1 天重來。 */
export function markCard(id: string, kind: CardKind, remembered: boolean, records: ReadonlyMap<string, TutorRecord> = new Map(), date: string = today()): boolean {
  const s = libraryState();
  const old = s.cards[id];
  const stage = old && remembered ? Math.min(TUTOR_REVIEW_DONE, old.stage + 1) : 0;
  return write({
    cards: { ...s.cards, [id]: { kind, stage, due: dueAfter(stage, date, daysToExam(examOf(prefsOf(records), date), date)) } },
    day: withDay((d) => (old ? {} : { fresh: { ...d.fresh, [kind]: (d.fresh[kind] ?? 0) + 1 } }), date),
  });
}
/** 網站已經拿掉的卡片：不再排，不然會一直算成到期；看過幾次留著。 */
export const stopCards = (ids: readonly string[]): boolean => write({ cards: Object.fromEntries(Object.entries(libraryState().cards).map(([id, c]) => [id, ids.includes(id) ? { ...c, due: null } : c])) });
export const markCardsDone = (date: string = today()): boolean => write({ day: withDay(() => ({ cards: true }), date) });

/** 今天學了幾張新卡；kind 是 null 時各類加起來。 */
export const freshToday = (s: LibraryState, kind: CardKind | null, date: string = today()): number => {
  const { fresh } = dayOf(s, date);
  return kind === null ? CARD_KINDS.reduce((n, k) => n + (fresh[k] ?? 0), 0) : (fresh[kind] ?? 0);
};
/** 看過（排進字詞卡）的張數。 */
export const learnedCards = (s: LibraryState, kind: CardKind): number => Object.values(s.cards).filter((c) => c.kind === kind).length;

/** 一輪最多複習幾張到期的，其他下一輪。 */
export const DUE_MAX = 30;
/** 一張複習約 10 秒、一張新的約 20 秒：到期的加新的，一天不超過 5 分鐘。 */
const DAY_SECONDS = DUE_MAX * 10;
/** 還可以學幾張新的：到期的多，新的就少給。left：還沒學過的一共幾張。 */
export function newCards(s: LibraryState, left: number, date: string = today()): number {
  const due = Math.min(DUE_MAX, dueCards(s, date).length);
  return Math.max(0, Math.min(NEW_PER_DAY - freshToday(s, null, date), left, Math.floor((DAY_SECONDS - due * 10) / 20)));
}

// ───────────── 文章 ─────────────

/** 文言連註解一起讀，一分鐘約 40 字；一天的份大約 5 分鐘。短的段落合在一起，長的段落自己一天。 */
const CLASSICAL_PER_MINUTE = 40;
const DAY_CHARS = 5 * CLASSICAL_PER_MINUTE;
const MODERN_PER_MINUTE = 200;
/** 從第 from 段開始，今天讀到第幾段。chars 是每一段的字數。 */
export function dayEnd(chars: readonly number[], from: number): number {
  let to = from;
  let sum = chars[from - 1] ?? 0;
  while (to < chars.length && sum + chars[to]! <= DAY_CHARS) {
    sum += chars[to]!;
    to += 1;
  }
  return to;
}
export const classicalMinutes = (chars: readonly number[], from: number, to: number): number => Math.max(1, Math.round(chars.slice(from - 1, to).reduce((n, c) => n + c, 0) / CLASSICAL_PER_MINUTE));
export const modernMinutes = (chars: number): number => Math.max(2, Math.round(chars / MODERN_PER_MINUTE));

/**
 * 讀完第 para 段；chars 是全文每一段的字數（不分段的給一個數）。記下今天讀的是哪一篇、第幾段到第幾段；
 * 換讀別篇就改記那一篇，「做 3 題」跟著換成剛讀的。
 */
export function markRead(r: { id: string; title: string }, para: number, chars: readonly number[], date: string = today()): boolean {
  const s = libraryState();
  const change = (d: DayState): Partial<DayState> => {
    const old = d.read;
    if (old?.id === r.id) return { read: { ...old, from: Math.min(old.from, para), to: Math.max(old.to, para) } };
    // 一次標到後面的段落：從上次讀到的下一段算起。
    const from = Math.min(para, (s.read[r.id]?.para ?? 0) + 1);
    return { read: { id: r.id, title: r.title, from, to: para, end: dayEnd(chars, from) }, quiz: false };
  };
  return write({ read: { ...s.read, [r.id]: { para, done: para >= chars.length, at: Date.now() } }, day: withDay(change, date) });
}
/** 換文言或現代文。這一次的份還沒讀完也可以換：不再先接著它，讀到第幾段還記著，換回來就從那裡接。 */
export function setReadStyle(style: ReadStyle): boolean {
  const { day } = libraryState();
  return write({ style, ...(day.read && day.read.to < day.read.end ? { day: { ...day, read: { ...day.read, end: day.read.to } } } : {}) });
}
export function clearRead(id: string): boolean {
  const { [id]: _old, ...read } = libraryState().read;
  return write({ read });
}

// ───────────── 練習 ─────────────

const MISS_MAX = 300;
export function recordLibraryResults(results: readonly ItemResult[]): boolean {
  if (results.length === 0) return true;
  const right = new Set(results.filter((r) => r.result === 'right').map((r) => r.ref));
  const wrong = results.filter((r) => r.result !== 'right').map((r) => r.ref);
  const miss = [...libraryState().miss.filter((r) => !right.has(r) && !wrong.includes(r)), ...wrong].slice(-MISS_MAX);
  return write({ miss, seen: withSeen(results.map((r) => [r.ref, r.result === 'right' ? 1 : 0])) });
}
/** 做過的題移到最後面：對的題要重出時，從最久沒做的開始。 */
function withSeen(list: readonly (readonly [string, 0 | 1])[]): LibraryState['seen'] {
  const seen = { ...libraryState().seen };
  for (const [ref, right] of list) {
    delete seen[ref];
    seen[ref] = right;
  }
  return seen;
}
export const forgetLibraryMiss = (ref: string): boolean => write({ miss: libraryState().miss.filter((r) => r !== ref), seen: withSeen([[ref, 1]]) });
export const missesOf = (s: LibraryState, id: string): string[] => s.miss.filter((r) => r.startsWith(`lib:${id}.`));
/**
 * 練習做完。part：只做其中幾題（做 3 題、只做答錯的），不蓋掉整份的成績。
 * 今天做過題目：從「做幾題」做完，或任何一次做滿 3 題。
 */
export function saveQuiz(id: string | null, right: number, total: number, { part = false, daily = false }: { part?: boolean; daily?: boolean } = {}, date: string = today()): boolean {
  const s = libraryState();
  const keep = id === null || total === 0 || (part && (s.quiz[id]?.total ?? 0) > total);
  return write({ ...(keep ? {} : { quiz: { ...s.quiz, [id]: { right, total, at: date } } }), day: withDay((d) => ({ quiz: d.quiz || daily || total >= 3 }), date) });
}

// ───────────── 國寫草稿 ─────────────

export const charCount = (text: string): number => Array.from(text.replace(/\s/g, '')).length;
export const draftChars = (d: Draft): number => charCount(d.q1 + d.body);
/** 有草稿的題目，最近寫的在前。 */
export const draftList = (s: LibraryState): (Draft & { id: string })[] => Object.entries(s.drafts).flatMap(([id, d]) => (draftChars(d) > 0 ? [{ id, ...d }] : [])).reverse();
/** 剛寫的放最後。 */
export function saveDraft(id: string, draft: Draft): boolean {
  const { [id]: _old, ...rest } = libraryState().drafts;
  return write({ drafts: draft.q1 === '' && draft.body === '' ? rest : { ...rest, [id]: draft } });
}
