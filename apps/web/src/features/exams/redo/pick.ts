/** 從各科的卷子挑出要重寫的題，和這次成績的摘要。 */
import { autoAnswers, autoWrong } from '../../study/pastPaper';
import type { AttemptState } from '../attempt';
import type { Finished } from './history';

type Outcomes = Parameters<typeof autoAnswers>[0];

export const finishedOf = (score: { earned: number; autoMax: number }, outcomes: Outcomes, s: Pick<AttemptState, 'mode' | 'answers' | 'revealed'>): Finished => ({
  earned: score.earned,
  max: score.autoMax,
  wrong: autoWrong(outcomes, s),
});
export const countRight = (outcomes: Outcomes): number => autoAnswers(outcomes).filter((a) => a.ok).length;

/** 只留這幾題；沒有題目的題組、大題整個拿掉，題組的選文與圖照留。 */
export function pickItems<I extends { label: string }, G extends { items: I[] }, S extends { groups: G[] }>(sections: readonly S[], labels: readonly string[]): S[] {
  const keep = new Set(labels);
  return sections.flatMap((s) => {
    const groups = s.groups.flatMap((g) => {
      const items = g.items.filter((i) => keep.has(i.label));
      return items.length > 0 ? [{ ...g, items }] : [];
    });
    return groups.length > 0 ? [{ ...s, groups }] : [];
  });
}
