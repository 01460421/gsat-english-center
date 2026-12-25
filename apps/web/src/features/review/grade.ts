/**
 * 整份作答的批改：對錯用共用的 gradeTutorItem（packages/shared），這裡只換成 Quiz 的形狀並算多選的分數。
 * 多選照學測的部分給分：n 個選項錯 k 個得 (n − 2k)／n，低於零或整題沒選是 0。非選擇題不自動批改，由學生自己對照。
 */
import { gradeTutorItem, missedOptions, type TutorAnswerMode, type TutorResult } from '@gsat/shared';
import type { UnitItem } from '../../data/units';

export { matchesShort, normalizeShort } from '@gsat/shared';

/** 一題的作答：選的選項、選填每一格、短答或非選的文字（放第 0 個）。 */
export type Answer = readonly string[];
export type Outcome = 'right' | 'partial' | 'wrong' | 'blank' | 'self';
export interface Grade {
  outcome: Outcome;
  /** 0–1；自評題是 0，不列入分數。 */
  score: number;
  /** 多選錯了幾個選項。 */
  off: number;
}

export function isAnswered(item: Pick<UnitItem, 'type' | 'fill'>, answer: Answer | undefined): boolean {
  if (!answer) return false;
  if (item.type === 'fill') return (item.fill?.cells ?? []).every((_, i) => (answer[i] ?? '') !== '');
  return answer.some((a) => a.trim() !== '');
}

const MODES: Readonly<Record<UnitItem['type'], TutorAnswerMode>> = { single: 'single', multi: 'multi', fill: 'cells', short: 'short', constructed: 'self' };
const OUTCOMES: Readonly<Record<TutorResult, Outcome>> = { correct: 'right', partial: 'partial', wrong: 'wrong', unanswered: 'blank' };

export function gradeItem(item: UnitItem, answer: Answer | undefined): Grade {
  const given = [...(answer ?? [])];
  if (item.type === 'constructed') return { outcome: 'self', score: 0, off: 0 };
  const key = item.type === 'fill' ? (item.fill?.cells ?? []) : item.type === 'short' ? (item.accepted ?? []) : (item.answer ?? []);
  const q = { mode: MODES[item.type], stem: item.stem, options: item.options ?? [], answer: item.type === 'single' ? (key[0] ?? '') : key };
  const outcome = OUTCOMES[gradeTutorItem(q, item.type === 'single' || item.type === 'short' ? (given[0] ?? null) : given)];
  if (item.type !== 'multi' || outcome === 'blank') return { outcome, score: outcome === 'right' ? 1 : 0, off: 0 };
  const n = q.options.length;
  const off = missedOptions(q, given).length;
  return { outcome, score: Math.max(0, (n - 2 * off) / n), off };
}

/** 選填的標準答案排回算式。 */
export function fillWith(template: string, cells: readonly string[]): string {
  let i = 0;
  return template.replace(/\\square/g, () => `{${(cells[i++] ?? '\\square').replace('±', '\\pm ')}}`);
}
/** 換成選填元件要的寫法：\square → [[1]]、[[2]]…。 */
export function numberedTemplate(template: string, no: number): string {
  let i = 0;
  return template.replace(/\\square/g, () => `[[${no}-${++i}]]`);
}
