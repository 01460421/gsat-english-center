/**
 * 聊天教學（docs/design/chat-teaching.md）：站內題目的代號、候選索引的形狀與聊天多出的欄位，網站與 Worker 共用。
 * 題幹、選項與答案一律由程式從站內公開資料讀出；AI 只能從這次的候選裡選一個代號。
 */
import type { AssistSection } from './assist';
import type { Tier } from './tiers';

/** 一題的代號：歷屆 `exam:gsat-115#12`；題庫 `bank:ai.vo.029307@1#3`。# 後面是題號（考卷題號或組內第幾題）。 */
export type TeachRef = string;
export const TEACH_REF_PATTERN = /^(?:exam:[a-z0-9-]{3,40}|bank:[a-z0-9.]{3,40}@[1-9]\d{0,3})#[1-9]\d{0,2}$/;
export function isTeachRef(v: unknown): v is TeachRef {
  return typeof v === 'string' && v.length <= 100 && TEACH_REF_PATTERN.test(v);
}

/** 可以在對話裡當場作答的大題（單選；其他大題只附站內連結）。 */
export const TEACH_SECTIONS = ['vocabulary', 'cloze', 'reading'] as const satisfies readonly AssistSection[];
export type TeachSection = (typeof TEACH_SECTIONS)[number];

/** 候選索引 data/teach/english.json 的一筆（鍵名短：Worker 每次要讀整份）。 */
export interface TeachIndexEntry {
  r: TeachRef;
  s: TeachSection;
  /** 題庫的難度；歷屆是 null。 */
  t: Tier | null;
  /** 技能代碼（封閉清單）。 */
  k: string[];
  /** 這一題考的字與選項的原形（小寫），用來依單字找題。 */
  w: string[];
  /** 全國答對率（%）；沒有是 null。 */
  p: number | null;
  /** 學年度；題庫是 null。 */
  y: number | null;
  /** 出版社題組的來源 id（bank/sources.json）；其他沒有這個欄位。 */
  src?: string;
}
export interface TeachIndexFile {
  version: string;
  count: number;
  entries: TeachIndexEntry[];
}

/** 每一輪最多給 AI 幾筆候選。 */
export const TEACH_CANDIDATES_MAX = 3;

/** 送出訊息時附的題目（SendChatMessageBody.about）：學生正在問的那一題與選了哪個選項（沒作答是 null）。 */
export interface ChatAbout {
  ref: TeachRef;
  choice: string | null;
}
