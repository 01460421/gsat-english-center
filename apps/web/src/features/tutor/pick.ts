/**
 * 選題（docs/design/tutor.md §4.2）：沒做過的優先 → 難度最接近 → 和上一題不同技能 →（要短的時候）要讀的字少；同一段資料最多 2 題。
 * 純函式，同樣的輸入選到同一題。
 */
import type { Tier, TutorItem, TutorRef } from '@gsat/shared';

const TIER_INDEX: Readonly<Record<Tier, number>> = { basic: 0, advanced: 1, top: 2 };
export const GROUP_MAX = 2;
/** 可以自動批改的題。 */
export const autoItems = (items: readonly TutorItem[]): TutorItem[] => items.filter((i) => i.mode !== 'self');

export interface PickWish {
  tier: Tier;
  /** 這一堂已經出過的，不再出。 */
  used: ReadonlySet<TutorRef>;
  /** 以前做過的；沒有新題時才出。 */
  seen?: ReadonlySet<TutorRef>;
  /** 想要這個技能（剛看過答案、複習換題）；沒有時退回一般規則。 */
  skill?: string | null;
  /** 盡量不要這些技能（上一題的）。 */
  avoid?: readonly string[];
  /** 不出比 tier 更難的（起步的學生）。 */
  noHarder?: boolean;
  /** 先出要讀的字少的：先試的題與起步的學生，不要一開始就是兩篇長文。 */
  brief?: boolean;
}

/** 這一題要讀多少（選文、題幹、選項的字元數）。 */
export const readingLength = (i: Pick<TutorItem, 'passage' | 'stem' | 'options'>): number => (i.passage?.length ?? 0) + i.stem.length + i.options.reduce((n, o) => n + o.text.length, 0);
const LENGTH_STEPS = [250, 600, 1200, 2000] as const;
/** 0–4：一句話是 0，兩篇長文是 4。 */
const lengthCost = (i: TutorItem): number => LENGTH_STEPS.filter((n) => readingLength(i) > n).length;

export function pickItem(items: readonly TutorItem[], w: PickWish): TutorItem | null {
  const groups = new Map<string, number>();
  for (const i of items) if (i.group !== null && w.used.has(i.ref)) groups.set(i.group, (groups.get(i.group) ?? 0) + 1);
  const at = TIER_INDEX[w.tier];
  const cost = (i: TutorItem): number =>
    (w.skill && !i.skills.includes(w.skill) ? 1000 : 0) +
    // 模擬卷的題留到其他沒看過的都出完，但比看過的先出。
    (w.seen?.has(i.ref) ? 200 : i.mock ? 100 : 0) +
    Math.abs(TIER_INDEX[i.tier] - at) * 20 +
    // 難度一樣遠時拿簡單的那一題。
    (TIER_INDEX[i.tier] > at ? 10 : 0) +
    (w.brief ? lengthCost(i) : 0) +
    (w.avoid?.some((s) => i.skills.includes(s)) ? 5 : 0);
  let best: TutorItem | null = null;
  let bestCost = Infinity;
  for (const i of autoItems(items)) {
    if (w.used.has(i.ref) || (i.group !== null && (groups.get(i.group) ?? 0) >= GROUP_MAX)) continue;
    if (w.noHarder && TIER_INDEX[i.tier] > at) continue;
    const c = cost(i);
    if (c < bestCost) {
      best = i;
      bestCost = c;
    }
  }
  return best;
}
export const findItem = (items: readonly TutorItem[], ref: TutorRef | null): TutorItem | null => (ref === null ? null : (items.find((i) => i.ref === ref) ?? null));
