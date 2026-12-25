/**
 * 學測國綜歷屆試題（gsat-chinese-exam/v1，格式見 docs/chinese-exam-json-schema.md）與本站詳解（gsat-chinese-solutions/v1）：
 * 型別、單元清單、文字標記、段落指稱、著作權登記、批改。
 *
 * 計分照題本封面：
 *   - 單選：答對得全分；答錯、未作答、劃記多於一個選項都是 0。
 *   - 多選：n 個選項各自判定；全對得全分，答錯 k 個得 points × (n − 2k)/n，低於 0 或全部未作答以 0 計。
 *     國綜多選題 4 分、5 個選項：錯 1 個 2.4 分、錯 2 個 0.8 分、錯 3 個以上 0 分。
 *   - 非選擇題（constructed）：不自動給分，只列配分與字數限制。
 *
 * 作答值（ChineseAnswer）：單選 "C"；多選 ["B","E"]；非選擇題不批改。
 */

export const CHINESE_EXAM_SCHEMA_ID = 'gsat-chinese-exam/v1';
export const CHINESE_SOLUTIONS_SCHEMA_ID = 'gsat-chinese-solutions/v1';

/** 單元清單（代號 → 名稱）。來源是 data/subjects/zh/units.json，有測試比對。 */
export const CHINESE_UNITS = {
  glyph_sound: '字音字形字義',
  words_idioms: '詞語、成語與應用',
  grammar_rhetoric: '語法、修辭與文意銜接',
  classical_core: '文言推薦選文',
  classical_unseen: '課外文言',
  poetry_classical: '古典詩詞曲',
  prose_fiction: '白話散文與小說',
  poetry_modern: '現代詩',
  info_text: '知識性文本與圖表',
  culture_practical: '文化常識與應用文',
  mixed_short: '混合題與簡答',
} as const;
export type ChineseUnit = keyof typeof CHINESE_UNITS;

export const CHINESE_SECTION_TYPES = ['single', 'multi', 'mixed'] as const;
export type ChineseSectionType = (typeof CHINESE_SECTION_TYPES)[number];

export const CHINESE_ITEM_TYPES = ['single', 'multi', 'constructed'] as const;
export type ChineseItemType = (typeof CHINESE_ITEM_TYPES)[number];

export const CHINESE_ITEM_TYPE_LABELS: Record<ChineseItemType, string> = { single: '單選題', multi: '多選題', constructed: '非選擇題' };

export const CHINESE_PASSAGE_KINDS = ['prose', 'classical', 'poem', 'modern_poem', 'drama', 'dialogue', 'info'] as const;
/** prose 白話、classical 文言、poem 古典詩詞曲、modern_poem 現代詩、drama 戲曲劇本、dialogue 對話、info 公告法規與圖表資料。 */
export type ChinesePassageKind = (typeof CHINESE_PASSAGE_KINDS)[number];

export const CHINESE_PARAGRAPH_KINDS = ['p', 'quote', 'verse', 'heading', 'speech', 'list'] as const;
export type ChineseParagraphKind = (typeof CHINESE_PARAGRAPH_KINDS)[number];

export const CHINESE_FIGURE_KINDS = ['photo', 'illustration', 'diagram', 'chart', 'calligraphy', 'table_image'] as const;
export type ChineseFigureKind = (typeof CHINESE_FIGURE_KINDS)[number];

export interface ChineseFigure {
  id: string;
  label: string | null;
  kind: ChineseFigureKind;
  alt: string;
  /** 原始檔是 repo 內的路徑；前端檔是相對 /data/ 的路徑。已下架的圖是空字串。 */
  file: string;
  width: number;
  height: number;
  removed?: boolean;
}

export interface ChineseTable {
  id: string;
  /** 題本印的表名（「【表一】…」）；沒有是 null。 */
  caption: string | null;
  /** data＝題目給的資料；answer_form＝作答表格。 */
  kind: 'data' | 'answer_form';
  /** 前幾列是表頭；0 表示沒有表頭列。 */
  header_rows: number;
  rows: string[][];
  /** 合併儲存格 [列, 欄, 跨列, 跨欄]，從 0 起算；被合併掉的格子是空字串。 */
  merges?: [number, number, number, number][];
  note?: string;
}

export interface ChineseParagraph {
  /** 第幾段；只有 kind 是 p 的才有。題目說「第三段」就是 n＝3。 */
  n: number | null;
  kind: ChineseParagraphKind;
  /** 可含文字標記；verse 用換行分行。已下架的是空字串。 */
  text: string;
  /** speech 的說話者（「學者甲」「〔生〕」）。 */
  speaker?: string;
  removed?: boolean;
}

export interface ChineseNote {
  /** 被註的詞；框裡是一段說明（作者簡介、背景）時是 null。 */
  term: string | null;
  text: string;
}

/** 選文的作者與作品（data/exams/chinese-passages.json）。只有前端檔有，建置時加上。 */
export interface ChineseCredit {
  authors: { name: string; role: string }[];
  work: string | null;
  /** 作者或作品題本沒有印，是本站依內容補的。 */
  filled_in: boolean;
  note: string | null;
}

export interface ChinesePassage {
  id: string;
  /** 甲、乙、丙…；沒有是 null。 */
  label: string | null;
  title: string | null;
  kind: ChinesePassageKind;
  /** 印在哪一題之前。混合題會把乙文印在第一題後面。 */
  before: number;
  /** 題本有沒有加框。 */
  boxed: boolean;
  /** 已下架的篇章是空陣列。 */
  paragraphs: ChineseParagraph[];
  notes: ChineseNote[];
  /** 題本印的出處，不含外層括號；沒有印是 null。下架以後仍保留。 */
  source: { printed: string | null };
  /** 著作權已屆滿或不受保護的理由；還受保護或不確定的是 null，看 rights。 */
  public_domain: string | null;
  /** 著作權登記的編號（paper.rights 的 id）。 */
  rights: string[];
  figures: ChineseFigure[];
  tables: ChineseTable[];
  removed?: boolean;
  credit?: ChineseCredit;
}

/** 選文的著作權登記。站主把 decision 改成 remove，重跑匯入就會移除那一筆的內容。 */
export interface ChineseRights {
  id: string;
  /** 篇章 id（p9a、q28a）、篇章的一段（p9a:2）或選項（q28:D）。 */
  targets: string[];
  authors: { name: string; role: string }[];
  work: string | null;
  printed: string | null;
  /** protected＝作者權利還在；confirm＝沒印出處、譯者不明或年限要再查。 */
  status: 'protected' | 'confirm';
  decision: 'undecided' | 'keep' | 'remove';
  note: string | null;
}

/** 題幹或選項說的「第三段」「末段」指到哪裡。passage 是 null 表示指的是題本沒收的文章，或那一篇已下架。 */
export interface ChineseRef {
  text: string;
  passage: string | null;
  paragraph: number | null;
  line: number | null;
}

/** 非選擇題的一格。 */
export interface ChineseSlot {
  label: string | null;
  /** text＝短答；check＝勾選。 */
  kind: 'text' | 'check';
  /** 這一格的字數上限；沒有是 null。 */
  limit: number | null;
  /** 題本寫「各占N分」時才有。 */
  points: number | null;
  options: Record<string, string> | null;
  /** 要勾幾個；沒有規定是 null。 */
  pick: number | null;
}

export interface ChineseConstructedPart {
  /** 「1」「2」；整題只有一問時是 null。 */
  label: string | null;
  points: number;
  /** 題本印的字數規定，照抄。 */
  limit_text: string | null;
  /** 這一小題合計的字數上限；每格各有上限時是 null，看 slots。 */
  limit: number | null;
  /** 題本寫「不可抄錄原文」。 */
  no_copy: boolean;
  slots: ChineseSlot[];
}

/** 全國統計，0–1。只有選擇題有。 */
export interface ChineseItemStats {
  /** 答對率；多選題是得分率。 */
  P: number;
  /** 鑑別度。 */
  D: number;
}

export interface ChineseItem {
  no: number;
  label: string;
  type: ChineseItemType;
  /** 可含文字標記、[[PASSAGE:k]]、[[TABLE:k]]、[[FIG:k]]。 */
  stem: string;
  /** 只屬於這一題的選文，位置看題幹的 [[PASSAGE:k]]。 */
  passages: ChinesePassage[];
  notes: ChineseNote[];
  /** 選擇題才有；選項是圖時文字為空字串，看 options_figures。 */
  options: Record<string, string> | null;
  /** 選項排成表格時的欄名；每個選項用「｜」分成一樣多格。 */
  options_header?: string[];
  options_figures?: Record<string, ChineseFigure>;
  /** 引用受保護文字的選項的登記編號。 */
  rights?: string[];
  /** 已下架的選項代號。 */
  removed_options?: string[];
  /** 單選 "C"；多選 ["B","E"]（依字母順序）；非選擇題 null。 */
  answer: string | string[] | null;
  points: number;
  tags: { units: string[] };
  stats?: ChineseItemStats | null;
  constructed?: { official_answer_stored: false; sheet_only: boolean; parts: ChineseConstructedPart[] };
  refs: ChineseRef[];
  figures: ChineseFigure[];
  tables: ChineseTable[];
  /** 本站詳解標的難度。只有前端檔有，建置時加上。 */
  level?: ChineseDifficultyLevel | null;
}

export interface ChineseGroup {
  id: string;
  /** 「第一題（占8分）」；沒有是 null。 */
  heading: string | null;
  /** 「6-8為題組」；單題是 null。 */
  group_label: string | null;
  /** 「閱讀下文，回答6-8題。」；單題是 null。 */
  intro: string | null;
  passages: ChinesePassage[];
  items: ChineseItem[];
}

export interface ChineseSection {
  id: string;
  type: ChineseSectionType;
  title: string;
  instructions: string;
  points_total: number;
  groups: ChineseGroup[];
}

export interface ChinesePaperBase {
  schema: string;
  id: string;
  exam: 'gsat';
  subject: 'chinese';
  /** 學年度（民國年）。 */
  year: number;
  session: string;
  title: string;
  time_minutes: number;
  full_score: number;
  scoring_rules: Record<string, string> | null;
  parts: { title: string; points: number; sections: string[] }[];
  sections: ChineseSection[];
  rights: ChineseRights[];
}

// ---------------------------------------------------------------------------
// 型別檢查
// ---------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const oneOf = (list: readonly string[], v: unknown): boolean => typeof v === 'string' && list.includes(v);

const nullOrString = (v: unknown): boolean => v === null || typeof v === 'string';

const nullOrInt = (v: unknown): boolean => v === null || Number.isInteger(v);

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function isChineseUnit(v: unknown): v is ChineseUnit {
  return typeof v === 'string' && Object.hasOwn(CHINESE_UNITS, v);
}

export function isChineseTable(v: unknown): v is ChineseTable {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    nullOrString(v.caption) &&
    (v.kind === 'data' || v.kind === 'answer_form') &&
    Number.isInteger(v.header_rows) &&
    Array.isArray(v.rows) &&
    v.rows.length > 0 &&
    v.rows.every(strings)
  );
}

export function isChineseFigure(v: unknown): v is ChineseFigure {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    nullOrString(v.label) &&
    oneOf(CHINESE_FIGURE_KINDS, v.kind) &&
    typeof v.alt === 'string' &&
    typeof v.file === 'string' &&
    typeof v.width === 'number' &&
    typeof v.height === 'number'
  );
}

function hasMedia(v: Record<string, unknown>): boolean {
  return Array.isArray(v.figures) && v.figures.every(isChineseFigure) && Array.isArray(v.tables) && v.tables.every(isChineseTable);
}

const isNote = (v: unknown): boolean => isObject(v) && nullOrString(v.term) && typeof v.text === 'string';

const isParagraph = (v: unknown): boolean =>
  isObject(v) && nullOrInt(v.n) && oneOf(CHINESE_PARAGRAPH_KINDS, v.kind) && typeof v.text === 'string' && (v.kind !== 'speech' || typeof v.speaker === 'string');

export function isChinesePassage(v: unknown): v is ChinesePassage {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    nullOrString(v.label) &&
    nullOrString(v.title) &&
    oneOf(CHINESE_PASSAGE_KINDS, v.kind) &&
    Number.isInteger(v.before) &&
    Array.isArray(v.paragraphs) &&
    v.paragraphs.every(isParagraph) &&
    (v.paragraphs.length > 0 || v.removed === true) &&
    Array.isArray(v.notes) &&
    v.notes.every(isNote) &&
    isObject(v.source) &&
    nullOrString(v.source.printed) &&
    nullOrString(v.public_domain) &&
    strings(v.rights) &&
    hasMedia(v)
  );
}

export function isChineseRights(v: unknown): v is ChineseRights {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    strings(v.targets) &&
    Array.isArray(v.authors) &&
    v.authors.every((a) => isObject(a) && typeof a.name === 'string' && typeof a.role === 'string') &&
    nullOrString(v.work) &&
    nullOrString(v.printed) &&
    oneOf(['protected', 'confirm'], v.status) &&
    oneOf(['undecided', 'keep', 'remove'], v.decision) &&
    nullOrString(v.note)
  );
}

const isSlot = (v: unknown): boolean =>
  isObject(v) &&
  nullOrString(v.label) &&
  nullOrInt(v.limit) &&
  nullOrInt(v.points) &&
  nullOrInt(v.pick) &&
  (v.kind === 'check' ? isObject(v.options) && Object.values(v.options).every((o) => typeof o === 'string') : v.kind === 'text' && v.options === null);

const isPart = (v: unknown): boolean =>
  isObject(v) &&
  nullOrString(v.label) &&
  typeof v.points === 'number' &&
  nullOrString(v.limit_text) &&
  nullOrInt(v.limit) &&
  typeof v.no_copy === 'boolean' &&
  Array.isArray(v.slots) &&
  v.slots.length > 0 &&
  v.slots.every(isSlot);

const isRef = (v: unknown): boolean =>
  isObject(v) && typeof v.text === 'string' && nullOrString(v.passage) && nullOrInt(v.paragraph) && nullOrInt(v.line);

export function isChineseItem(v: unknown): v is ChineseItem {
  if (!isObject(v) || !Number.isInteger(v.no) || typeof v.label !== 'string' || typeof v.stem !== 'string') return false;
  if (typeof v.points !== 'number' || !(v.points > 0) || !hasMedia(v)) return false;
  if (!Array.isArray(v.passages) || !v.passages.every(isChinesePassage) || !Array.isArray(v.notes) || !v.notes.every(isNote)) return false;
  if (!Array.isArray(v.refs) || !v.refs.every(isRef)) return false;
  if (!isObject(v.tags) || !Array.isArray(v.tags.units) || !v.tags.units.every(isChineseUnit)) return false;
  if (v.type === 'constructed') {
    return v.options === null && v.answer === null && isObject(v.constructed) && Array.isArray(v.constructed.parts) && v.constructed.parts.length > 0 && v.constructed.parts.every(isPart);
  }
  if (!isObject(v.options) || !Object.values(v.options).every((o) => typeof o === 'string')) return false;
  if (v.options_figures !== undefined && !(isObject(v.options_figures) && Object.values(v.options_figures).every(isChineseFigure))) return false;
  const options = v.options;
  if (v.type === 'single') return typeof v.answer === 'string' && Object.hasOwn(options, v.answer);
  return v.type === 'multi' && strings(v.answer) && v.answer.length > 0 && v.answer.every((a) => Object.hasOwn(options, a));
}

export function isChinesePaper(v: unknown): v is ChinesePaperBase {
  return (
    isObject(v) &&
    v.schema === CHINESE_EXAM_SCHEMA_ID &&
    typeof v.id === 'string' &&
    v.exam === 'gsat' &&
    v.subject === 'chinese' &&
    Number.isInteger(v.year) &&
    typeof v.full_score === 'number' &&
    Array.isArray(v.parts) &&
    Array.isArray(v.rights) &&
    v.rights.every(isChineseRights) &&
    Array.isArray(v.sections) &&
    v.sections.every(
      (s) =>
        isObject(s) &&
        typeof s.id === 'string' &&
        oneOf(CHINESE_SECTION_TYPES, s.type) &&
        Array.isArray(s.groups) &&
        s.groups.every(
          (g) =>
            isObject(g) &&
            nullOrString(g.heading) &&
            nullOrString(g.group_label) &&
            nullOrString(g.intro) &&
            Array.isArray(g.passages) &&
            g.passages.every(isChinesePassage) &&
            Array.isArray(g.items) &&
            g.items.every(isChineseItem),
        ),
    )
  );
}

// ---------------------------------------------------------------------------
// 走訪
// ---------------------------------------------------------------------------

export interface ChineseItemRef {
  section: ChineseSection;
  group: ChineseGroup;
  item: ChineseItem;
}

export function* iterateChineseItems(paper: Pick<ChinesePaperBase, 'sections'>): Generator<ChineseItemRef> {
  for (const section of paper.sections) for (const group of section.groups) for (const item of group.items) yield { section, group, item };
}

export function chineseItems(paper: Pick<ChinesePaperBase, 'sections'>): ChineseItem[] {
  return [...iterateChineseItems(paper)].map((r) => r.item);
}

/** 每一篇選文，題組共用的與單題的都算，依題本順序。 */
export function chinesePassages(paper: Pick<ChinesePaperBase, 'sections'>): ChinesePassage[] {
  return paper.sections.flatMap((s) => s.groups.flatMap((g) => [...g.passages, ...g.items.flatMap((i) => i.passages)]));
}

export type ChineseGroupBlock = { kind: 'passage'; passage: ChinesePassage } | { kind: 'item'; item: ChineseItem };

/** 題組照題本的順序排：乙文印在第一題後面時，就排在第一題後面。 */
export function chineseGroupBlocks(group: Pick<ChineseGroup, 'passages' | 'items'>): ChineseGroupBlock[] {
  return group.items.flatMap((item): ChineseGroupBlock[] => [
    ...group.passages.filter((p) => p.before === item.no).map((passage) => ({ kind: 'passage' as const, passage })),
    { kind: 'item', item },
  ]);
}

/** 全國答對率（多選是得分率，0–1）；沒有統計回傳 null。 */
export function chineseCorrectRate(item: { stats?: ChineseItemStats | null }): number | null {
  return typeof item.stats?.P === 'number' ? item.stats.P : null;
}

/** 正確答案的顯示文字：單選 "(C)"、多選 "(B)(E)"；非選擇題 null。 */
export function chineseAnswerText(item: Pick<ChineseItem, 'answer'>): string | null {
  if (item.answer === null) return null;
  return (typeof item.answer === 'string' ? [item.answer] : item.answer).map((a) => `(${a})`).join('');
}

/** 排成表格的選項切成格子；沒有 options_header 時整個選項是一格。 */
export function chineseOptionCells(item: Pick<ChineseItem, 'options' | 'options_header'>, key: string): string[] {
  const text = item.options?.[key] ?? '';
  return item.options_header ? text.split('｜') : [text];
}

/** 段落指稱 → 篇章與要標出來的段落或行；指到題本沒收或已下架的內容時回傳 null。 */
export function findChineseRef(
  ref: ChineseRef,
  passages: readonly ChinesePassage[],
): { passage: ChinesePassage; paragraph: ChineseParagraph; lineText: string | null } | null {
  const passage = passages.find((p) => p.id === ref.passage && !p.removed);
  if (!passage) return null;
  if (ref.paragraph !== null) {
    const paragraph = passage.paragraphs.find((p) => p.n === ref.paragraph);
    return paragraph && !paragraph.removed ? { passage, paragraph, lineText: null } : null;
  }
  let left = ref.line ?? 0;
  for (const paragraph of passage.paragraphs) {
    if (paragraph.kind !== 'verse') continue;
    const lines = paragraph.text.split('\n');
    if (left >= 1 && left <= lines.length) return { passage, paragraph, lineText: lines[left - 1] ?? null };
    left -= lines.length;
  }
  return null;
}

/** 站主還沒決定的著作權登記。 */
export function pendingChineseRights(paper: Pick<ChinesePaperBase, 'rights'>): ChineseRights[] {
  return paper.rights.filter((r) => r.decision === 'undecided');
}

// ---------------------------------------------------------------------------
// 文字標記
// ---------------------------------------------------------------------------

export interface ChineseTextStyle {
  underline: boolean;
  /** 波浪底線。 */
  wavy: boolean;
  bold: boolean;
  italic: boolean;
  /** 行內方框。 */
  box: boolean;
  /** 襯字等小字。 */
  small: boolean;
}

export type ChineseToken =
  | ({ kind: 'text'; text: string } & ChineseTextStyle)
  /** 要填答案的空格；label 是「甲」「1」，沒有是 null。 */
  | ({ kind: 'blank'; label: string | null } & ChineseTextStyle)
  /** 還沒有電腦字碼的字，用部件描述（⿰女冒）。 */
  | ({ kind: 'rare'; parts: string } & ChineseTextStyle)
  | { kind: 'passage' | 'table' | 'figure'; index: number };

const STYLE_TAGS = { u: 'underline', w: 'wavy', b: 'bold', i: 'italic', box: 'box', small: 'small' } as const;
const MARK_KINDS = { PASSAGE: 'passage', TABLE: 'table', FIG: 'figure' } as const;

/** 只認 <u>、<w>、<b>、<i>、<box>、<small> 與 [[…]] 標記；其他照原樣當文字，畫面不必用 HTML 注入。 */
export function parseChineseText(text: string): ChineseToken[] {
  const out: ChineseToken[] = [];
  const style: ChineseTextStyle = { underline: false, wavy: false, bold: false, italic: false, box: false, small: false };
  for (const part of text.split(/(<\/?(?:u|w|b|i|box|small)>|\[\[(?:PASSAGE|TABLE|FIG):\d+\]\]|\[\[BLANK(?::[^[\]:]{1,4})?\]\]|\[\[CHAR:[^[\]:]+\]\])/)) {
    if (part === '') continue;
    const tag = /^<(\/?)(u|w|b|i|box|small)>$/.exec(part);
    const mark = /^\[\[(PASSAGE|TABLE|FIG|BLANK|CHAR)(?::([^\]]+))?\]\]$/.exec(part);
    if (tag) style[STYLE_TAGS[tag[2] as keyof typeof STYLE_TAGS]] = tag[1] === '';
    else if (mark?.[1] === 'BLANK') out.push({ kind: 'blank', label: mark[2] ?? null, ...style });
    else if (mark?.[1] === 'CHAR') out.push({ kind: 'rare', parts: mark[2] ?? '', ...style });
    else if (mark) out.push({ kind: MARK_KINDS[mark[1] as keyof typeof MARK_KINDS], index: Number(mark[2]) });
    else out.push({ kind: 'text', text: part, ...style });
  }
  return out;
}

/** 去掉標記的文字（搜尋、摘要用）；空格寫成 ＿＿。 */
export function chinesePlainText(text: string): string {
  return parseChineseText(text)
    .map((t) => (t.kind === 'text' ? t.text : t.kind === 'blank' ? `＿${t.label ?? ''}＿` : t.kind === 'rare' ? t.parts : ''))
    .join('')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** 作答字數：空白不算，標點照算。題本沒有寫標點怎麼算，這裡採較嚴的算法。 */
export function chineseAnswerLength(text: string): number {
  return [...text.replace(/\s/g, '')].length;
}

/** 一小題的作答有沒有超過字數。texts 的順序和 part.slots 相同，勾選的格子不算。 */
export function chineseOverLimit(part: Pick<ChineseConstructedPart, 'limit' | 'slots'>, texts: readonly string[]): { total: boolean; slots: boolean[] } {
  const sizes = part.slots.map((s, i) => (s.kind === 'text' ? chineseAnswerLength(texts[i] ?? '') : 0));
  return {
    total: part.limit !== null && sizes.reduce((a, b) => a + b, 0) > part.limit,
    slots: part.slots.map((s, i) => s.limit !== null && (sizes[i] ?? 0) > s.limit),
  };
}

// ---------------------------------------------------------------------------
// 批改
// ---------------------------------------------------------------------------

export type ChineseAnswer = string | readonly string[];

export interface ChineseAutoOutcome {
  kind: 'auto';
  max: number;
  earned: number;
  status: 'correct' | 'partial' | 'wrong' | 'unanswered';
  /** 多選題判斷錯的選項數 k；單選與未作答是 null。 */
  wrong: number | null;
}

export interface ChineseManualOutcome {
  kind: 'manual';
  max: number;
}

export type ChineseOutcome = ChineseAutoOutcome | ChineseManualOutcome;

const round2 = (x: number) => Math.round(x * 100) / 100;

function chosenOptions(answer: ChineseAnswer | null | undefined): string[] {
  if (answer === null || answer === undefined) return [];
  return [...new Set((typeof answer === 'string' ? [answer] : answer).filter((v) => v !== ''))];
}

/** 單選：答案相同得全分；答錯、未作答、劃記多於一個選項都是 0，不倒扣。 */
export function gradeChineseSingle(item: Pick<ChineseItem, 'answer' | 'points'>, answer: ChineseAnswer | null | undefined): ChineseAutoOutcome {
  const chosen = chosenOptions(answer);
  if (chosen.length === 0) return { kind: 'auto', max: item.points, earned: 0, status: 'unanswered', wrong: null };
  const ok = chosen.length === 1 && chosen[0] === item.answer;
  return { kind: 'auto', max: item.points, earned: ok ? item.points : 0, status: ok ? 'correct' : 'wrong', wrong: null };
}

/**
 * 多選：n 個選項各自判定，該選沒選、不該選卻選都算答錯；答錯 k 個得 points × (n − 2k)/n，低於 0 以 0 計；全部未作答得 0。
 * 四捨五入到小數點後兩位，避免浮點誤差。
 */
export function gradeChineseMulti(item: Pick<ChineseItem, 'answer' | 'points' | 'options'>, answer: ChineseAnswer | null | undefined): ChineseAutoOutcome {
  const options = Object.keys(item.options ?? {});
  const chosen = new Set(chosenOptions(answer).filter((v) => options.includes(v)));
  if (chosen.size === 0) return { kind: 'auto', max: item.points, earned: 0, status: 'unanswered', wrong: null };
  const correct = new Set(chosenOptions(item.answer));
  const wrong = options.filter((o) => chosen.has(o) !== correct.has(o)).length;
  const earned = Math.max(0, round2((item.points * (options.length - 2 * wrong)) / options.length));
  return { kind: 'auto', max: item.points, earned, status: wrong === 0 ? 'correct' : earned > 0 ? 'partial' : 'wrong', wrong };
}

/** 非選擇題一律回傳 manual，不自動給分。 */
export function gradeChineseItem(item: Pick<ChineseItem, 'type' | 'answer' | 'points' | 'options'>, answer: ChineseAnswer | null | undefined): ChineseOutcome {
  if (item.type === 'constructed') return { kind: 'manual', max: item.points };
  return item.type === 'multi' ? gradeChineseMulti(item, answer) : gradeChineseSingle(item, answer);
}

export interface ChineseTally {
  earned: number;
  /** 自動批改的滿分（選擇題）。 */
  autoMax: number;
  correctCount: number;
  autoCount: number;
  answeredCount: number;
}

export interface ChinesePaperScore extends ChineseTally {
  /** 非選擇題配分（不自動給分）。 */
  manualMax: number;
  /** 各單元的選擇題成績；一題有幾個單元就各算一次，所以加總會大於全卷。 */
  units: Record<string, ChineseTally>;
  /** 題號 → 結果。 */
  items: Record<string, ChineseOutcome>;
}

const emptyTally = (): ChineseTally => ({ earned: 0, autoMax: 0, correctCount: 0, autoCount: 0, answeredCount: 0 });

/** 整份卷子。answers 的鍵是題號（item.label）。選文下架不影響計分。 */
export function scoreChinesePaper(paper: Pick<ChinesePaperBase, 'sections'>, answers: Readonly<Record<string, ChineseAnswer>>): ChinesePaperScore {
  const total = emptyTally();
  const units: Record<string, ChineseTally> = {};
  const items: Record<string, ChineseOutcome> = {};
  let manualMax = 0;
  for (const { item } of iterateChineseItems(paper)) {
    const outcome = gradeChineseItem(item, answers[item.label]);
    items[item.label] = outcome;
    if (outcome.kind === 'manual') {
      manualMax += outcome.max;
      continue;
    }
    for (const t of [total, ...item.tags.units.map((u) => (units[u] ??= emptyTally()))]) {
      t.autoCount += 1;
      t.autoMax += outcome.max;
      t.earned = round2(t.earned + outcome.earned);
      if (outcome.status === 'correct') t.correctCount += 1;
      if (outcome.status !== 'unanswered') t.answeredCount += 1;
    }
  }
  return { ...total, manualMax, units, items };
}

// ---------------------------------------------------------------------------
// 本站詳解（data/exams/chinese-solutions/{paper-id}.json）
// ---------------------------------------------------------------------------

export const CHINESE_DIFFICULTY_LEVELS = ['穩定基礎', '進階練習', '超越頂標'] as const;
export type ChineseDifficultyLevel = (typeof CHINESE_DIFFICULTY_LEVELS)[number];

export interface ChineseEvidence {
  /** 依據在哪一篇；題幹、選項或課本知識是 null。 */
  passage: string | null;
  paragraph: number | null;
  /** 原文引句，和選文一字不差；不引是 null。 */
  quote: string | null;
  /** 這一句說明了什麼。 */
  point: string;
}

export interface ChineseSolutionPart {
  label: string | null;
  points: number;
  /** 本站自擬的示範作答，一格一項；勾選寫 checked，短答寫 text。 */
  answers: { label: string | null; text: string | null; checked: string[] | null }[];
  /** 本站自擬的給分點，加總等於 points。 */
  scoring_points: { points: number; text: string }[];
}

export interface ChineseSolution {
  no: number;
  type: ChineseItemType;
  key_idea: string;
  evidence: ChineseEvidence[];
  options: Record<string, { select: boolean; reason: string }> | null;
  parts: ChineseSolutionPart[] | null;
  common_mistake: string | null;
  difficulty: { level: ChineseDifficultyLevel; official_p: number | null; basis: '官方答對率' | '本站估計' };
  check: { official: string | null; solver_a: string; solver_b: string; agree: boolean };
  flags: { severity: 'resolved' | 'owner_review'; detail: string }[];
}

/** 文言與詩詞曲的本站自譯語譯，和選文的 paragraphs 一一對應。 */
export interface ChineseTranslation {
  passage: string;
  translation: string[];
  glossary: { term: string; meaning: string }[];
}

export interface ChineseSolutionFile {
  schema: string;
  paper_id: string;
  note: string;
  passages: ChineseTranslation[];
  items: ChineseSolution[];
}

const isSolutionPart = (p: unknown): boolean =>
  isObject(p) &&
  nullOrString(p.label) &&
  typeof p.points === 'number' &&
  Array.isArray(p.answers) &&
  p.answers.every((a) => isObject(a) && nullOrString(a.label) && nullOrString(a.text) && (a.checked === null || strings(a.checked))) &&
  Array.isArray(p.scoring_points) &&
  p.scoring_points.every((s) => isObject(s) && typeof s.points === 'number' && typeof s.text === 'string');

const isSolution = (s: unknown): boolean =>
  isObject(s) &&
  Number.isInteger(s.no) &&
  oneOf(CHINESE_ITEM_TYPES, s.type) &&
  typeof s.key_idea === 'string' &&
  Array.isArray(s.evidence) &&
  s.evidence.every((e) => isObject(e) && nullOrString(e.passage) && nullOrInt(e.paragraph) && nullOrString(e.quote) && typeof e.point === 'string') &&
  nullOrString(s.common_mistake) &&
  isObject(s.difficulty) &&
  oneOf(CHINESE_DIFFICULTY_LEVELS, s.difficulty.level) &&
  isObject(s.check) &&
  typeof s.check.agree === 'boolean' &&
  Array.isArray(s.flags) &&
  (s.type === 'constructed'
    ? s.options === null && Array.isArray(s.parts) && s.parts.every(isSolutionPart)
    : s.parts === null && isObject(s.options) && Object.values(s.options).every((o) => isObject(o) && typeof o.select === 'boolean' && typeof o.reason === 'string'));

export function isChineseSolutionFile(v: unknown): v is ChineseSolutionFile {
  return (
    isObject(v) &&
    v.schema === CHINESE_SOLUTIONS_SCHEMA_ID &&
    typeof v.paper_id === 'string' &&
    Array.isArray(v.passages) &&
    v.passages.every(
      (p) =>
        isObject(p) &&
        typeof p.passage === 'string' &&
        strings(p.translation) &&
        Array.isArray(p.glossary) &&
        p.glossary.every((g) => isObject(g) && typeof g.term === 'string' && typeof g.meaning === 'string'),
    ) &&
    Array.isArray(v.items) &&
    v.items.every(isSolution)
  );
}
