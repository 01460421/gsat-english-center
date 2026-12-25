/**
 * 今天的複習裡基礎能力那一邊的程式，合成一包：用過基礎能力的人才下載（docs/design/one-study.md §3.4）。
 * TodayPage 與 preload 都從這裡動態載入，其他地方不要直接引用，不然又會併回每個人都要下載的那一包。
 */
import { useFoundationSync } from '../foundation/sync';

/** 做題時有沒有存到帳號，和基礎能力的頁面一樣。 */
export function FoundationSync(): null {
  useFoundationSync();
  return null;
}
export { knownBlocks, skillSource, skillsOf } from '../foundation/day';
export { loadMap, loadSkillsFully } from '../foundation/data';
export { SharedNote, SkillResult, SkillRunner, summarize } from './SkillRunner';
