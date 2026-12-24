/**
 * 學測社會科本站詳解（gsat-social-solutions/v1，寫法見 docs/social-solutions-guide.md）：前端讀到的型別與型別檢查。
 *
 * 前端檔由 apps/web/scripts/lib/social-data.mjs 產生：只有複核過的題目，已去掉維護用的 check、flags。
 * 內容品質由 tools/validate_social_solutions.py 檢查。文字都是純文字。
 */
import { isSocialSubject, type SocialItemType, type SocialSubject } from './social-exam';

export const SOCIAL_SOLUTIONS_SCHEMA_ID = 'gsat-social-solutions/v1';

/** 單元（data/social/units.json）。id 沿用課綱項目代碼，例如「his.Ba」；國中的項目結尾是「-4」。 */
export interface SocialUnit {
  id: string;
  subject: SocialSubject;
  stage: 'senior' | 'junior';
  theme: string;
  name: string;
}

export interface SocialUnits {
  version: string;
  count: number;
  units: SocialUnit[];
}

/** 一題屬於哪些單元（data/social/unit-items.json）。詳解還沒公開的題目也在裡面。 */
export interface SocialUnitItem {
  /** 卷子 id。 */
  paper: string;
  year: number;
  label: string;
  /** 第一個是主要單元。 */
  units: string[];
}

export interface SocialUnitItems {
  version: string;
  count: number;
  /** 新的年度在前，同一卷依題本順序。 */
  items: SocialUnitItem[];
}

/** 怎麼讀資料。ref：text、group.text、options、item.{圖或表 id}、group.{圖或表 id}。 */
export interface SocialReading {
  ref: string;
  how: string;
}

/** 錯的選項：單選題是選項代號，非選擇題是沒選的勾選項目文字。 */
export interface SocialWrongOption {
  option: string;
  why: string;
}

export interface SocialModelAnswerPart {
  label: string;
  /** choice＝勾選；text＝文字；drawing＝畫圖（text 說明要畫什麼）。 */
  kind: 'choice' | 'text' | 'drawing';
  /** 答題卷已經印好的開頭。 */
  lead_in: string | null;
  text: string;
  /** 字數上限。 */
  limit: number | null;
  /** 題目寫明的配分；沒有分開寫是 null。 */
  points: number | null;
}

/** 可能過期的事實。日期是 YYYY-MM-DD。 */
export interface SocialTimeSensitiveFact {
  claim: string;
  as_of: string;
  review_by: string;
  source: string;
}

export interface SocialSolution {
  no: number;
  type: SocialItemType;
  subject: SocialSubject;
  /** 1–3 個單元 id，第一個是主要單元。 */
  units: string[];
  tested: string;
  reading: SocialReading[];
  reasoning: string[];
  wrong_options: SocialWrongOption[];
  answer_display: string;
  /** 本站的示範答案；單選題是 null。 */
  model_answer: { parts: SocialModelAnswerPart[] } | null;
  /** 非選擇題的自我檢查；單選題是 []。 */
  self_check: string[];
  takeaway: string;
  common_mistake: string;
  time_sensitive: SocialTimeSensitiveFact[];
}

/** data/social/solutions/{id}.json。沒有詳解的題目不在 items 裡。 */
export interface SocialSolutions {
  version: string;
  id: string;
  count: number;
  /** 題號（字串）→ 詳解。 */
  items: Record<string, SocialSolution>;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
/** 陣列的每個元素都有這些文字欄位。 */
const rowsWith = (v: unknown, keys: readonly string[]): boolean => Array.isArray(v) && v.every((r) => isObject(r) && keys.every((k) => isString(r[k])));
const isNullable = (v: unknown, type: 'string' | 'number'): boolean => v === null || typeof v === type;

function isModelAnswer(v: unknown): boolean {
  return (
    isObject(v) &&
    Array.isArray(v.parts) &&
    v.parts.length > 0 &&
    rowsWith(v.parts, ['label', 'text']) &&
    v.parts.every(
      (p: Record<string, unknown>) =>
        ['choice', 'text', 'drawing'].includes(String(p.kind)) && isNullable(p.lead_in, 'string') && isNullable(p.limit, 'number') && isNullable(p.points, 'number'),
    )
  );
}

export function isSocialSolution(v: unknown): v is SocialSolution {
  return (
    isObject(v) &&
    Number.isInteger(v.no) &&
    isSocialSubject(v.subject) &&
    isStrings(v.units) &&
    v.units.length > 0 &&
    [v.tested, v.answer_display, v.takeaway, v.common_mistake].every(isString) &&
    rowsWith(v.reading, ['ref', 'how']) &&
    isStrings(v.reasoning) &&
    rowsWith(v.wrong_options, ['option', 'why']) &&
    isStrings(v.self_check) &&
    rowsWith(v.time_sensitive, ['claim', 'as_of', 'review_by', 'source']) &&
    ((v.type === 'single' && v.model_answer === null) || (v.type === 'constructed' && isModelAnswer(v.model_answer)))
  );
}

export function isSocialSolutions(v: unknown, id: string): v is SocialSolutions {
  return isObject(v) && v.id === id && isString(v.version) && isObject(v.items) && Object.entries(v.items).every(([no, s]) => isSocialSolution(s) && String(s.no) === no);
}

export function isSocialUnits(v: unknown): v is SocialUnits {
  return (
    isObject(v) &&
    isString(v.version) &&
    rowsWith(v.units, ['id', 'theme', 'name']) &&
    (v.units as Record<string, unknown>[]).every((u) => isSocialSubject(u.subject) && (u.stage === 'senior' || u.stage === 'junior'))
  );
}

export function isSocialUnitItems(v: unknown): v is SocialUnitItems {
  return (
    isObject(v) &&
    isString(v.version) &&
    rowsWith(v.items, ['paper', 'label']) &&
    (v.items as Record<string, unknown>[]).every((i) => Number.isInteger(i.year) && isStrings(i.units) && i.units.length > 0)
  );
}
