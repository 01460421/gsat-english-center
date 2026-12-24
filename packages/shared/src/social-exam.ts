/**
 * 學測社會科歷屆試題（gsat-social-exam/v1，格式見 docs/social-exam-json-schema.md）：型別、常數與共用純函式。
 *
 * 批改只有單選：答案相同得全分，否則 0（含未答、劃記不只一個）。非選擇題（constructed）不自動給分，只列配分。
 * 作答值是選項代號字串（"A"～"D"）；非選擇題不存作答。
 *
 * 只描述資料裡會讀到的欄位；前端拿到的檔案（build-data.mjs 的輸出）去掉了 sources、extraction、圖的 PDF 座標，
 * 各函式的參數只要求用得到的欄位，原始檔與前端檔都能直接傳進來。
 */

export const SOCIAL_EXAM_SCHEMA_ID = 'gsat-social-exam/v1';

/** 題目的分科（依內容標的，不是官方分類）。 */
export const SOCIAL_SUBJECTS = ['history', 'geography', 'civics'] as const;
export type SocialSubject = (typeof SOCIAL_SUBJECTS)[number];

export const SOCIAL_SUBJECT_LABELS: Record<SocialSubject, string> = {
  history: '歷史',
  geography: '地理',
  civics: '公民與社會',
};

export const SOCIAL_SECTION_TYPES = ['single', 'mixed', 'constructed'] as const;
export type SocialSectionType = (typeof SOCIAL_SECTION_TYPES)[number];

export const SOCIAL_ITEM_TYPES = ['single', 'constructed'] as const;
export type SocialItemType = (typeof SOCIAL_ITEM_TYPES)[number];

export const SOCIAL_ITEM_TYPE_LABELS: Record<SocialItemType, string> = {
  single: '單選題',
  constructed: '非選擇題',
};

export const SOCIAL_OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;
export type SocialOptionKey = (typeof SOCIAL_OPTION_KEYS)[number];

export const SOCIAL_FIGURE_KINDS = ['map', 'chart', 'photo', 'illustration', 'document', 'diagram', 'table_image'] as const;
export type SocialFigureKind = (typeof SOCIAL_FIGURE_KINDS)[number];

export interface SocialFigure {
  id: string;
  /** 題本的圖號（「圖6」「照片1」）；沒有圖號是 null。圖號已經印在圖檔裡，畫面不要再顯示一次。 */
  label: string | null;
  kind: SocialFigureKind;
  alt: string;
  /** 原始檔是 repo 內的路徑；前端檔是相對 /data/ 的路徑。 */
  file: string;
  width: number;
  height: number;
}

export interface SocialTable {
  id: string;
  /** 題本的表號（「表3」）；沒有表號是 null。 */
  caption: string | null;
  /** data＝題目給的資料；answer_form＝非選擇題的作答表格（空白格讓學生填）。 */
  kind: 'data' | 'answer_form';
  /** 前幾列是表頭。 */
  header_rows: number;
  rows: string[][];
  /** 合併儲存格 [列, 欄, 跨列, 跨欄]，從 0 起算；被合併掉的格子是空字串。 */
  merges?: [number, number, number, number][];
  note?: string;
}

/** 全國統計，0–1。只有單選題有。 */
export interface SocialItemStats {
  /** 答對率。 */
  P: number;
  /** 鑑別度。 */
  D: number;
}

export interface SocialItem {
  no: number;
  label: string;
  type: SocialItemType;
  subject: SocialSubject;
  /** 可含 [[TABLE:k]]、[[FIG:k]]（本題的第 k 個表、圖）與 <u>、<b>。 */
  stem: string;
  /** 單選題才有；選項是圖時文字為空字串，看 options_figures。 */
  options: Record<string, string> | null;
  options_figures?: Record<string, SocialFigure>;
  answer: string | null;
  points: number;
  stats?: SocialItemStats | null;
  constructed?: {
    official_answer_stored: false;
    /** 要畫圖或在圖上標示。 */
    has_drawing: boolean;
    /** 作答表格與可勾選的選項只印在答題卷，題本沒有。 */
    sheet_only: boolean;
  };
  figures: SocialFigure[];
  tables: SocialTable[];
}

export interface SocialGroup {
  id: string;
  /** 「23-25為題組」；單題是 null。 */
  group_label: string | null;
  /** 題組共用的題文，只存一次；單題是 null。 */
  stem: string | null;
  figures: SocialFigure[];
  tables: SocialTable[];
  items: SocialItem[];
}

export interface SocialSection {
  id: string;
  type: SocialSectionType;
  title: string;
  instructions: string | null;
  points_total: number;
  groups: SocialGroup[];
}

export interface SocialPart {
  title: string;
  points: number;
  sections: string[];
}

export interface SocialPaperBase {
  schema: string;
  id: string;
  exam: 'gsat';
  subject: 'social';
  /** 學年度（民國年）。 */
  year: number;
  session: string;
  title: string;
  time_minutes: number;
  full_score: number;
  scoring_rules: Record<string, string> | null;
  parts: SocialPart[];
  sections: SocialSection[];
}

/** data/social/index.json 的一份卷子。 */
export interface SocialPaperSummary {
  id: string;
  subject: 'social';
  year: number;
  session: string;
  title: string;
  time_minutes: number;
  full_score: number;
  question_count: number;
  single_count: number;
  constructed_count: number;
  /** 自動批改的滿分（單選）。 */
  auto_max: number;
  manual_max: number;
  has_stats: boolean;
  /** 已公開的本站詳解題數。 */
  solution_count: number;
  subjects: Record<SocialSubject, number>;
  sections: { id: string; type: SocialSectionType; title: string; question_count: number; points_total: number }[];
}

// ---------------------------------------------------------------------------
// 型別檢查
// ---------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isSocialSubject(v: unknown): v is SocialSubject {
  return typeof v === 'string' && (SOCIAL_SUBJECTS as readonly string[]).includes(v);
}

export function isSocialOptionKey(v: unknown): v is SocialOptionKey {
  return typeof v === 'string' && (SOCIAL_OPTION_KEYS as readonly string[]).includes(v);
}

export function isSocialTable(v: unknown): v is SocialTable {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    (v.caption === null || typeof v.caption === 'string') &&
    (v.kind === 'data' || v.kind === 'answer_form') &&
    Number.isInteger(v.header_rows) &&
    Array.isArray(v.rows) &&
    v.rows.length > 0 &&
    v.rows.every((r) => Array.isArray(r) && r.every((c) => typeof c === 'string'))
  );
}

export function isSocialFigure(v: unknown): v is SocialFigure {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    (v.label === null || typeof v.label === 'string') &&
    typeof v.kind === 'string' &&
    (SOCIAL_FIGURE_KINDS as readonly string[]).includes(v.kind) &&
    typeof v.alt === 'string' &&
    typeof v.file === 'string' &&
    typeof v.width === 'number' &&
    typeof v.height === 'number'
  );
}

export function isSocialItem(v: unknown): v is SocialItem {
  if (!isObject(v) || !Number.isInteger(v.no) || typeof v.label !== 'string' || !isSocialSubject(v.subject)) return false;
  if (typeof v.stem !== 'string' || typeof v.points !== 'number' || !(v.points > 0)) return false;
  if (!Array.isArray(v.figures) || !v.figures.every(isSocialFigure) || !Array.isArray(v.tables) || !v.tables.every(isSocialTable)) return false;
  if (v.type === 'constructed') return v.options === null && v.answer === null && isObject(v.constructed);
  if (v.type !== 'single' || !isObject(v.options) || !isSocialOptionKey(v.answer)) return false;
  if (v.options_figures !== undefined && !(isObject(v.options_figures) && Object.values(v.options_figures).every(isSocialFigure))) return false;
  return Object.values(v.options).every((o) => typeof o === 'string') && v.answer in v.options;
}

export function isSocialPaper(v: unknown): v is SocialPaperBase {
  return (
    isObject(v) &&
    v.schema === SOCIAL_EXAM_SCHEMA_ID &&
    typeof v.id === 'string' &&
    v.subject === 'social' &&
    Number.isInteger(v.year) &&
    Array.isArray(v.parts) &&
    Array.isArray(v.sections) &&
    v.sections.every(
      (s) =>
        isObject(s) &&
        typeof s.id === 'string' &&
        (SOCIAL_SECTION_TYPES as readonly unknown[]).includes(s.type) &&
        Array.isArray(s.groups) &&
        s.groups.every(
          (g) =>
            isObject(g) &&
            (g.stem === null || typeof g.stem === 'string') &&
            Array.isArray(g.figures) &&
            g.figures.every(isSocialFigure) &&
            Array.isArray(g.tables) &&
            g.tables.every(isSocialTable) &&
            Array.isArray(g.items) &&
            g.items.every(isSocialItem),
        ),
    )
  );
}

// ---------------------------------------------------------------------------
// 走訪
// ---------------------------------------------------------------------------

export interface SocialItemRef {
  section: SocialSection;
  group: SocialGroup;
  item: SocialItem;
}

export function* iterateSocialItems(paper: Pick<SocialPaperBase, 'sections'>): Generator<SocialItemRef> {
  for (const section of paper.sections) for (const group of section.groups) for (const item of group.items) yield { section, group, item };
}

export function socialItems(paper: Pick<SocialPaperBase, 'sections'>): SocialItem[] {
  return [...iterateSocialItems(paper)].map((r) => r.item);
}

/** 全國答對率（0–1）；沒有統計回傳 null。 */
export function socialCorrectRate(item: { stats?: SocialItemStats | null }): number | null {
  return typeof item.stats?.P === 'number' ? item.stats.P : null;
}

// ---------------------------------------------------------------------------
// 題文標記：[[TABLE:k]]、[[FIG:k]]、<u>、<b>
// ---------------------------------------------------------------------------

export type SocialToken =
  | { kind: 'text'; text: string; underline: boolean; bold: boolean }
  | { kind: 'table'; index: number }
  | { kind: 'figure'; index: number };

/** 題文 → 文字片段與表、圖位置。只認 <u>、<b>；其他像標籤的文字照原樣當文字，畫面不必用 HTML 注入。 */
export function parseSocialText(text: string): SocialToken[] {
  const out: SocialToken[] = [];
  let underline = false;
  let bold = false;
  for (const part of text.split(/(<\/?[ub]>|\[\[(?:TABLE|FIG):\d+\]\])/)) {
    if (part === '') continue;
    const tag = /^<(\/?)([ub])>$/.exec(part);
    if (tag) {
      if (tag[2] === 'u') underline = tag[1] === '';
      else bold = tag[1] === '';
      continue;
    }
    const marker = /^\[\[(TABLE|FIG):(\d+)\]\]$/.exec(part);
    if (marker) out.push({ kind: marker[1] === 'TABLE' ? 'table' : 'figure', index: Number(marker[2]) });
    else out.push({ kind: 'text', text: part, underline, bold });
  }
  return out;
}

/** 去掉標記的純文字（搜尋、摘要用）。 */
export function socialPlainText(text: string): string {
  return parseSocialText(text)
    .map((t) => (t.kind === 'text' ? t.text : ''))
    .join('')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** 題文用到的表、圖序號（1 起算）。 */
export function referencedSocialMedia(text: string): { tables: Set<number>; figures: Set<number> } {
  const tables = new Set<number>();
  const figures = new Set<number>();
  for (const t of parseSocialText(text)) {
    if (t.kind === 'table') tables.add(t.index);
    else if (t.kind === 'figure') figures.add(t.index);
  }
  return { tables, figures };
}

// ---------------------------------------------------------------------------
// 批改
// ---------------------------------------------------------------------------

export type SocialAnswer = string | readonly string[];

export interface SocialAutoOutcome {
  kind: 'auto';
  max: number;
  earned: number;
  status: 'correct' | 'wrong' | 'unanswered';
}

export interface SocialManualOutcome {
  kind: 'manual';
  max: number;
}

export type SocialOutcome = SocialAutoOutcome | SocialManualOutcome;

function chosenOptions(answer: SocialAnswer | null | undefined): string[] {
  if (answer === null || answer === undefined) return [];
  return (typeof answer === 'string' ? [answer] : [...answer]).filter((v) => v !== '');
}

/** 單選：答案相同得全分；答錯、未作答、劃記不只一個都是 0，不倒扣。 */
export function gradeSocialSingle(item: Pick<SocialItem, 'answer' | 'points'>, answer: SocialAnswer | null | undefined): SocialAutoOutcome {
  const chosen = chosenOptions(answer);
  if (chosen.length === 0) return { kind: 'auto', max: item.points, earned: 0, status: 'unanswered' };
  const ok = chosen.length === 1 && item.answer !== null && chosen[0] === item.answer;
  return { kind: 'auto', max: item.points, earned: ok ? item.points : 0, status: ok ? 'correct' : 'wrong' };
}

/** 非選擇題一律回傳 manual，不自動給分。 */
export function gradeSocialItem(item: Pick<SocialItem, 'type' | 'answer' | 'points'>, answer: SocialAnswer | null | undefined): SocialOutcome {
  return item.type === 'single' ? gradeSocialSingle(item, answer) : { kind: 'manual', max: item.points };
}

export interface SocialTally {
  earned: number;
  /** 自動批改的滿分（單選）。 */
  autoMax: number;
  correctCount: number;
  autoCount: number;
  answeredCount: number;
}

export interface SocialPaperScore extends SocialTally {
  /** 非選擇題配分（不自動給分）。 */
  manualMax: number;
  /** 三個分科各自的單選成績。 */
  subjects: Record<SocialSubject, SocialTally>;
  /** 題號 → 結果。 */
  items: Record<string, SocialOutcome>;
}

const emptyTally = (): SocialTally => ({ earned: 0, autoMax: 0, correctCount: 0, autoCount: 0, answeredCount: 0 });

/** 整份卷子。answers 的鍵是題號（item.label）。 */
export function scoreSocialPaper(paper: Pick<SocialPaperBase, 'sections'>, answers: Readonly<Record<string, SocialAnswer>>): SocialPaperScore {
  const total = emptyTally();
  const subjects: Record<SocialSubject, SocialTally> = { history: emptyTally(), geography: emptyTally(), civics: emptyTally() };
  const items: Record<string, SocialOutcome> = {};
  let manualMax = 0;
  for (const { item } of iterateSocialItems(paper)) {
    const outcome = gradeSocialItem(item, answers[item.label]);
    items[item.label] = outcome;
    if (outcome.kind === 'manual') {
      manualMax += outcome.max;
      continue;
    }
    for (const t of [total, subjects[item.subject]]) {
      t.autoCount += 1;
      t.autoMax += outcome.max;
      t.earned += outcome.earned;
      if (outcome.status === 'correct') t.correctCount += 1;
      if (outcome.status !== 'unanswered') t.answeredCount += 1;
    }
  }
  return { ...total, manualMax, subjects, items };
}
