/**
 * 分科與難度篩選。條件放在網址（?subject=history&level=hard），重新整理、分享連結都還在。
 * 難度只看官方公布的全國答對率（四捨五入到整數百分比，和畫面顯示的數字一致）：難＝低於 40%、中＝40–69%、易＝70% 以上。
 * 非選擇題沒有公布答對率，選了難度就不列。
 */
import { SOCIAL_SUBJECTS, socialCorrectRate, type SocialItem, type SocialSection, type SocialSubject } from '@gsat/shared';

export const SUBJECT_SHORT_LABELS: Record<SocialSubject, string> = { history: '歷史', geography: '地理', civics: '公民' };

export const LEVELS = ['hard', 'medium', 'easy'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = { hard: '難', medium: '中', easy: '易' };

export interface SocialFilter {
  subject: SocialSubject | null;
  level: Level | null;
}

export function ratePercent(item: Pick<SocialItem, 'stats'>): number | null {
  const rate = socialCorrectRate(item);
  return rate === null ? null : Math.round(rate * 100);
}

export function itemLevel(item: Pick<SocialItem, 'stats'>): Level | null {
  const pct = ratePercent(item);
  if (pct === null) return null;
  return pct < 40 ? 'hard' : pct < 70 ? 'medium' : 'easy';
}

export function parseFilter(params: URLSearchParams): SocialFilter {
  return {
    subject: SOCIAL_SUBJECTS.find((s) => s === params.get('subject')) ?? null,
    level: LEVELS.find((l) => l === params.get('level')) ?? null,
  };
}

export function matchesFilter(item: SocialItem, filter: SocialFilter): boolean {
  return (filter.subject === null || item.subject === filter.subject) && (filter.level === null || itemLevel(item) === filter.level);
}

/** 只留符合條件的小題；沒有小題的題組、大題整個拿掉。題組的共用題文一律保留。 */
export function filterSections(sections: readonly SocialSection[], filter: SocialFilter): SocialSection[] {
  if (filter.subject === null && filter.level === null) return [...sections];
  return sections.flatMap((s) => {
    const groups = s.groups.flatMap((g) => {
      const items = g.items.filter((i) => matchesFilter(i, filter));
      return items.length > 0 ? [{ ...g, items }] : [];
    });
    return groups.length > 0 ? [{ ...s, groups }] : [];
  });
}
