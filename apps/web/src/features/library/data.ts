/**
 * 國文專區的資料：型別與載入函式。檔案由 scripts/lib/chinese-library-data.mjs 產生（docs/design/chinese-library.md §3），
 * 每一種都是用到才下載：入口只載 index.json，清單一類一份，文章一篇一份，題目按下練習才載，搜尋開始打字才載。
 */
import { DataLoadError, fetchDataFile, isRecord, memoizeAsync } from '../../data/client';
import type { UnitFigure, UnitGroup, UnitItem, UnitTable, Tier } from '../../data/units';
import type { CardKind, LibraryKind, TextKind } from './kinds';

export interface LibraryIndex {
  kinds: { kind: LibraryKind; records: number; questions: number }[];
  units: { code: string; name: string; kinds: Partial<Record<LibraryKind, number>> }[];
  tasks: { analytic: number; expressive: number };
  /** 每一段有幾個字（決定一天讀幾段、大約幾分鐘）。 */
  /** asks：能自動批改的每一題（題目代號）要讀到第幾段才能作答，null 是要看全文。 */
  core: { id: string; title: string; chars: number[]; asks: [key: string, para: number | null][] }[];
  modern: { id: string; title: string; chars: number }[];
  /** 文章、詩詞與寫作的頂標題一共幾題。 */
  top: number;
}

/** 查證紀錄：資料裡真的記了什麼（scripts/lib/chinese-library-data.mjs 的 checkOf）。 */
export interface LibraryCheck {
  text: { method: 'corpus' | 'two_sources' | 'own'; date: string; variants: { used: string; other: string; where: string; why: string }[] } | null;
  readings: { date: string; refs: string[] } | null;
  facts: number;
  /** 不看答案作答、而且題目沒有再改過的次數。 */
  solves: number;
  /** 另外有一部分題目由別人再做過一次。 */
  partial: boolean;
  /** 卡片的練習句或快問快答，不看答案作答、之後也沒有改過的次數。 */
  self_solves: number;
  edited: boolean;
  teacher: { date: string; role: string } | null;
  open: string[];
  more_solving: boolean;
}

export interface LibraryRow {
  id: string;
  title: string;
  sub: string;
  tag: string;
  units: string[];
  n: number;
  /** 頂標題幾題（文章、詩詞、寫作才有）。 */
  top?: number;
  pack?: string;
}
interface Base {
  id: string;
  title: string;
  units: string[];
  sources: { title: string; url: string | null; role: string }[];
  check: LibraryCheck;
  related: { id: string; kind: LibraryKind; title: string; why: string }[];
}
/** 引文；go 是站內的位置（這一篇的句子、或「別篇#句子」），站內沒有就是 null。 */
export interface Quote {
  quote: string;
  go: string | null;
  from?: string;
  translation?: string;
}
export interface Note {
  term: string;
  reading: string | null;
  note: string;
}
export interface Mistake {
  wrong: string;
  why: string;
  right: string;
}
interface Author {
  name: string;
  dates: string;
  background: string;
}
export interface Sentence {
  id: string;
  para: number;
  text: string;
  translation: string;
  subject: string | null;
  pattern: string | null;
  notes: Note[];
}
interface Technique {
  name: string;
  quote: string;
  go: string | null;
  effect: string;
}
export interface CoreText extends Base {
  kind: 'core';
  n: number;
  author: Author;
  era: string;
  book: string;
  genre: string;
  context: string;
  theme: string;
  sentences: Sentence[];
  structure: { title: string; from: string; to: string; gist: string }[];
  words: { word: string; here: string; senses: { meaning: string; reading: string | null; pos: string | null; examples: Quote[] }[] }[];
  function_words: { word: string; uses: (Quote & { use: string })[] }[];
  allusions: { phrase: string; go: string | null; origin: string; effect: string }[];
  allusions_note?: string | null;
  technique: Technique[];
  mistakes: Mistake[];
  linked_texts: { title: string; record: string | null; point: string }[];
}
export interface ExtraText extends Base {
  kind: 'extra';
  n: number;
  author: Author;
  era: string;
  book: string;
  theme: string;
  genre: string;
  background: string;
  sentences: Sentence[];
  gist: string;
  outline: { from: string; to: string; gist: string }[];
  key_words: { word: string; meaning: string; go: string | null; elsewhere: Quote | null }[];
  mistakes: Mistake[];
}
export interface Poem extends Base {
  kind: 'poems';
  n: number;
  author: Author;
  era: string;
  book: string;
  category: string;
  form: string;
  rhyme: { feet: string[]; group: string; note: string | null } | null;
  pattern_note: string | null;
  background: string;
  lines: { id: string; text: string; paraphrase: string; notes: Note[] }[];
  reading: string;
  technique: Technique[];
  mistakes: Mistake[];
  compare: { title: string; author: string; point: string }[];
}
export interface ModernText extends Base {
  kind: 'modern';
  n: number;
  genre: string;
  topic: string;
  fiction_note: string | null;
  paragraphs: { id: string; text: string }[];
  figures: UnitFigure[];
  tables: UnitTable[];
  vocab: { term: string; meaning: string }[];
  reading_guide: string[];
}
export type LibraryText = CoreText | ExtraText | Poem | ModernText;

/** 一組題目；passage 是題目要看的原文。 */
export interface LibraryQuestion {
  key: string;
  unit: string;
  tier: Tier;
  /** 讀到第幾段才能作答；沒有分段或看不出來是 null。 */
  para: number | null;
  passage: string | null;
  stem: string | null;
  figures: UnitFigure[];
  tables: UnitTable[];
  items: UnitItem[];
}
interface CardBase extends Base {
  questions: LibraryQuestion[];
}
export interface Idiom extends CardBase {
  kind: 'idioms';
  reading: string;
  meaning: string;
  literal: string | null;
  origin: { status: 'certain' | 'disputed' | 'unknown'; quote: string | null; from: string | null; go?: string | null; note: string | null } | null;
  usage: { subject: string; polarity: string; grammar: string };
  misuse: { sentence: string; why: string; fix: string }[];
  near: { term: string; diff: string }[];
  opposite: { term: string; diff: string }[];
  example: string;
}
export interface WordForm extends CardBase {
  kind: 'forms';
  type: string;
  members: { char: string; reading: string; radical: string | null; meaning: string; words: string[] }[];
  reason: string;
  trick: string | null;
  traps: Mistake[];
  either_ok: string | null;
}
export interface FunctionWord extends CardBase {
  kind: 'words';
  word_class: string;
  overview: string;
  senses: { id: string; label: string; reading: string | null; meaning: string; only_one: string | null; examples: Quote[] }[];
  how_to_tell: string[];
  drills: (Quote & { answer: string; why: string })[];
}
export interface Lore extends CardBase {
  kind: 'lore';
  category: string;
  summary: string;
  points: string[];
  table: UnitTable | null;
  example: Quote | null;
  confusions: { wrong: string; right: string }[];
  quick_checks: { q: string; a: string; why: string }[];
}
export type LibraryCard = Idiom | WordForm | FunctionWord | Lore;

export interface WritingTask extends Base {
  kind: 'writing';
  n: number;
  task: 'analytic' | 'expressive';
  theme: string;
  material: { label: string | null; text: string }[];
  material_note: string | null;
  prompt: { q1: string | null; body: string };
  limits: { q1: { chars: number; lines: number } | null; body: { chars: number; lines: number } | null };
  points: string;
  tasks: string[];
  plan_steps: { step: string; do: string; minutes: number }[];
  outlines: { title: string; claim: string; points: string[]; fit: string; risk: string }[];
  off_topic: { idea: string; why: string }[];
  samples: { level: string; q1: string | null; body: string; commentary: { quote: string; note: string }[]; next_step: string }[];
  self_check: { aspect: string; question: string }[];
}
export interface ResourceLink extends LibraryRow, Omit<Base, 'units' | 'id' | 'title'> {
  kind: 'links';
  org: string;
  url: string;
  type: string;
  use_for: string[];
  how_to: string[];
  try_it: { task: string; done_when: string };
  licence: { name: string; url: string | null; summary: string; can_copy: boolean };
  cost: string;
  login: boolean;
  checked: { date: string; http_status: number | null; note: string | null };
}
export interface SearchRow {
  id: string;
  k: LibraryKind;
  t: string;
  s: string;
  m?: string;
  x?: [id: string, text: string][];
  /** 句式與手法的名稱，和它在哪一句。 */
  p?: [name: string, line: string][];
}

const has = (keys: readonly string[]) =>
  <T>(body: unknown): body is T => isRecord(body) && keys.every((k) => k in body);
const ID = /^[a-z]+-[a-z0-9-]{1,60}$/;
/** 找不到這一筆（網址打錯、內容換過代號）回傳 null，其他錯誤照樣丟出去讓頁面顯示「再試一次」。 */
async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (e) {
    if (e instanceof DataLoadError && e.kind === 'not_found') return null;
    throw e;
  }
}

const loadIndexFile = memoizeAsync((_: 'index') => fetchDataFile<LibraryIndex>('zhlib/index.json', has(['kinds', 'units', 'core'])));
export const loadLibraryIndex = (): Promise<LibraryIndex> => loadIndexFile('index');

const loadListFile = memoizeAsync((kind: LibraryKind) => fetchDataFile<{ rows: LibraryRow[] }>(`zhlib/list/${kind}.json`, has(['rows'])).then((d) => d.rows));
export const loadList = (kind: LibraryKind): Promise<LibraryRow[]> => loadListFile(kind);
export const loadLinks = (): Promise<ResourceLink[]> => loadListFile('links') as Promise<ResourceLink[]>;

const loadTextFile = memoizeAsync((id: string) => orNull(fetchDataFile<LibraryText | WritingTask>(`zhlib/text/${id}.json`, has(['kind', 'check', 'title']))));
const loadTextOf = memoizeAsync(async (key: string) => {
  const [kind, id = ''] = key.split('/');
  const r = ID.test(id) ? await loadTextFile(id) : null;
  return r?.kind === kind ? r : null;
});
export const loadText = (kind: TextKind, id: string): Promise<LibraryText | null> => loadTextOf(`${kind}/${id}`) as Promise<LibraryText | null>;
export const loadWriting = (id: string): Promise<WritingTask | null> => loadTextOf(`writing/${id}`) as Promise<WritingTask | null>;
const loadQuizFile = memoizeAsync((id: string) => fetchDataFile<{ questions: LibraryQuestion[] }>(`zhlib/quiz/${id}.json`, has(['questions'])).then((d) => d.questions));
export const loadQuiz = (id: string): Promise<LibraryQuestion[]> => loadQuizFile(id);

const loadPackFile = memoizeAsync((pack: string) => fetchDataFile<{ cards: LibraryCard[] }>(`zhlib/pack/${pack}.json`, has(['cards'])).then((d) => d.cards));
/** 幾張卡片：先看清單知道在哪一包，只下載用到的那幾包。照給的順序回傳，找不到的略過。 */
const loadCardSet = memoizeAsync(async (key: string): Promise<LibraryCard[]> => {
  const wanted = key.split(' ').map((x) => x.split(':') as [CardKind, string]);
  const lists = new Map(await Promise.all([...new Set(wanted.map(([k]) => k))].map(async (k) => [k, new Map((await loadList(k)).map((r) => [r.id, r]))] as const)));
  const packs = [...new Set(wanted.flatMap(([k, id]) => lists.get(k)?.get(id)?.pack ?? []))];
  const cards = new Map((await Promise.all(packs.map(loadPackFile))).flat().map((c) => [c.id, c]));
  return wanted.flatMap(([, id]) => cards.get(id) ?? []);
});
export const loadCards = (cards: readonly { kind: CardKind; id: string }[]): Promise<LibraryCard[]> =>
  cards.length === 0 ? Promise.resolve([]) : loadCardSet(cards.map((c) => `${c.kind}:${c.id}`).join(' '));
const loadCardFile = memoizeAsync(async (key: string) => {
  const [kind, id] = key.split(':') as [CardKind, string];
  return (await loadCards([{ kind, id }]))[0] ?? null;
});
export const loadCard = (kind: CardKind, id: string): Promise<LibraryCard | null> => loadCardFile(`${kind}:${id}`);

const loadSearchFile = memoizeAsync((_: 'search') => fetchDataFile<{ rows: SearchRow[] }>('zhlib/search.json', has(['rows'])).then((d) => d.rows));
export const loadSearch = (): Promise<SearchRow[]> => loadSearchFile('search');

export type { UnitGroup };
