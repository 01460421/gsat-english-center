/**
 * 補基礎的人要回去的地方（docs/design/one-study.md §2.4）：網址放在 ?back=，按鈕上寫出那個地方的名稱。
 * 名稱由網址對照出來，不看參數裡的文字。
 */
import { isFoundationSubject, isSkillId } from '@gsat/shared/foundation';
import { use } from 'react';
import { findUnit, loadUnitIndex, type UnitIndex } from '../../data/units';
import { settled } from '../study/settled';
import { examOfKey, paperName } from '../study/examKey';
import { TODAY_PATH } from '../tutor/paths';
import { subjectName, type SkillMap } from './data';

/** 只收站內的路徑。 */
export const safeBack = (v: string | null): string | null => (v !== null && /^\/(?!\/)[\w\-/.?=&%#:]*$/.test(v) ? v : null);
export const withBack = (to: string, back: string | null): string => (back === null ? to : `${to}${to.includes('?') ? '&' : '?'}back=${encodeURIComponent(back)}`);

const UNIT = /^\/review\/([a-z]+)\/([a-z0-9_]+)(\/practice)?$/;
const PAPER = /^\/(?:exams|math|chinese|social|science)\/([a-z0-9-]+?)(?:\/results)?$/;
/** 依主題挑歷屆題的頁（各卷混在一起）：哪一份卷子要從網址與題目的錨點合起來看。 */
const TOPIC = /^\/(math|chinese|social|science)\/units(?:\/([a-z]+))?(?:\/[\w-]+)?$/;
const TOPIC_PAPER: Record<string, string> = { chinese: 'gsat-chinese', social: 'gsat-social', science: 'gsat-nat', physics: 'ast-phy', chemistry: 'ast-chem', biology: 'ast-bio' };
/** 數學的錨點是「gsat-matha-115:3」，其他科是「115-18」；看不出來是 null。 */
function topicItem(page: string, subject: string | undefined, no: string): string | null {
  const m = page === 'math' ? /^([a-z0-9-]+):(.+)$/.exec(no) : /^(\d{2,3}r?)-(.+)$/.exec(no);
  if (!m) return null;
  const paper = page === 'math' ? m[1]! : `${TOPIC_PAPER[page === 'science' ? (subject ?? '') : page] ?? ''}-${m[1]!}`;
  return examOfKey(`${paper}#${m[2]!}`)?.label ?? null;
}
const decoded = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
};

/** units 是 null 時（清單沒載到）單元不寫名稱。 */
export function placeOf(back: string, map: SkillMap, units: UnitIndex | null): string {
  const url = new URL(back, 'https://site.invalid');
  const path = url.pathname;
  if (path === '/') return '首頁';
  if (path === TODAY_PATH) return '今天的複習';
  if (path === '/review') return '單元複習';
  const unit = UNIT.exec(path);
  if (unit) {
    const name = units && findUnit(units, unit[1]!, unit[2]!)?.unit.name;
    return `${name ? `〈${name}〉` : '剛剛那個單元'}${unit[3] ? '的練習' : ''}`;
  }
  const no = /^#(?:q|mq|sq|nq|zq)-(.+)$/.exec(decoded(url.hash))?.[1];
  const topic = TOPIC.exec(path);
  if (topic) return (no === undefined ? null : topicItem(topic[1]!, topic[2], no)) ?? '剛剛那個主題';
  const paper = PAPER.exec(path);
  if (paper) {
    return (no === undefined ? null : examOfKey(`${paper[1]!}#${no}`)?.label) ?? paperName(paper[1]!) ?? '剛剛那份考卷';
  }
  const skill = /^\/foundation\/([a-z]+)(?:\/([a-z0-9-]+))?$/.exec(path);
  if (skill && isFoundationSubject(skill[1])) {
    if (skill[2] === undefined) return `${subjectName(skill[1])}的基礎能力`;
    const id = `f.${skill[1]}.${skill[2]}`;
    const name = isSkillId(id) ? map.skills.get(id)?.name : undefined;
    if (name) return `「${name}」`;
  }
  return '剛剛那一頁';
}
/** 按鈕上的字；只有要寫單元名稱時才載單元清單。 */
export function useBackLabel(back: string | null, map: SkillMap): string {
  if (back === null) return '';
  const units = UNIT.test(new URL(back, 'https://site.invalid').pathname) ? use(settled(loadUnitIndex())) : null;
  return `回到${placeOf(back, map, units).replace(/^(?=\d)/, ' ')}`;
}
