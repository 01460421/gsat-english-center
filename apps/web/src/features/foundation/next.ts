/** 「接下來做什麼」只算一次：首頁、科目頁、學完一課、找起點的結果都問這裡，不會各說各話。 */
import { OPENS_NEXT, type FoundationSubject, type SkillId } from '@gsat/shared/foundation';
import { chooseLesson, daysBetween, nextCheck, startOrder, statusOf } from '@gsat/shared/foundation/engine';
import type { SkillMap } from './data';
import { KEEP_CHECK_DAYS } from './day';
import { clockNow, openCheck, type FoundationState } from './store';
import { studyPrefs } from './tutorStore';

/** 「有理數、數線」這種名字本身就有頓號，並列時要加引號。 */
export const nameList = (names: readonly string[]): string => names.map((n) => `「${n}」`).join('、');

/** 找起點用的路線：route 是 null 時走必做的那幾條。 */
export const checkRoutes = (map: SkillMap, subject: FoundationSubject, route: string | null) =>
  (map.index.subjects.find((s) => s.subject === subject)?.routes ?? []).filter((r) => (route === null ? !r.optional : r.name === route));

/** 這一科接下來學哪一個，和今天的複習用同一個函式。社會各科的路線會用到共同能力，一起看。 */
export function nextFor(map: SkillMap, rows: FoundationState['rows'], subject: FoundationSubject, skip: readonly SkillId[] = []) {
  const shared = checkRoutes(map, subject, null).some((r) => r.stations.some((id) => map.skills.get(id)?.subject === 'common'));
  const id = chooseLesson({ minutes: 5, subjects: shared && subject !== 'common' ? [subject, 'common'] : [subject], skills: map.plan, rows, clock: clockNow(), track: studyPrefs().track }, new Set(skip));
  return id ? map.skills.get(id) : undefined;
}

/** 這一科「從這裡補」的那一個；其他缺的寫「之後再補」，一次只看一個。 */
export function firstGap(map: SkillMap, rows: FoundationState['rows'], subject: FoundationSubject): SkillId | null {
  const gaps = [...map.skills.values()].filter((s) => s.subject === subject && statusOf(rows.get(s.id)) === 'gap').map((s) => s.id);
  const next = nextFor(map, rows, subject);
  return next && gaps.includes(next.id) ? next.id : (startOrder(gaps, map.skills)[0] ?? null);
}

/** 這一科找起點走的每一站都會了（和結果頁的「基礎夠了」同一個意思）：下一課是想再補才做，不催。 */
export function checkedAll(map: SkillMap, rows: FoundationState['rows'], subject: FoundationSubject): boolean {
  const stations = checkRoutes(map, subject, null).flatMap((r) => r.stations);
  return stations.length > 0 && stations.every((id) => OPENS_NEXT.includes(statusOf(rows.get(id))));
}

/** 做到一半的找起點，留 7 天。at 是接下來的第幾題。 */
export interface PendingCheck {
  subject: FoundationSubject;
  route: string | null;
  to: string;
  at: number;
}
export function pendingCheck(map: SkillMap): PendingCheck | null {
  const c = openCheck();
  if (!c || c.done || c.asks.length === 0 || daysBetween(c.day, clockNow().today) > KEEP_CHECK_DAYS) return null;
  const routes = checkRoutes(map, c.subject, c.route);
  if (routes.length === 0 || c.asks.some((a) => !map.skills.has(a.skill) || !routes[a.route])) return null;
  if (!nextCheck(routes, c.asks, c.route === null ? 'main' : 'single')) return null;
  return { subject: c.subject, route: c.route, to: `/foundation/check/${c.subject}${c.route === null ? '' : `?route=${encodeURIComponent(c.route)}`}`, at: c.asks.length + 1 };
}
