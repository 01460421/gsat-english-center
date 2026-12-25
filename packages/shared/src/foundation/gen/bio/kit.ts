/**
 * 生物與地科「填數字」家族的共同寫法。每一級給：抽參數、答案的算式、題幹、提示、步驟、錯法、驗算。
 * check 是 judge：拿候選答案用另一條路（反推、模擬、窮舉）檢查，不可以用 ans 的算式。
 */
import { evalExpr } from '../../expr';
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { ItemLevel, SkillId } from '../../ids';
import { parseNumber, qDecimal, qText, type Q } from '../../rational';
import type { MistakeKind, Step } from '../../types';
import { numberTraps } from '../util';

/** 算式的值（只有四則與整數次方）。 */
export function val(expr: string): Q {
  const v = evalExpr(expr);
  if (typeof v === 'number') throw new RangeError(`不是精確值：${expr}`);
  return v;
}
/** 有限小數寫小數，其他寫最簡分數。 */
export const num = (v: Q): string => qDecimal(v, 6) ?? qText(v);
export const say = (does: string, why?: string, skill?: SkillId): Step => ({ do: does, ...(why && { why }), ...(skill && { skill }) });
/** 一步計算：右邊由程式算出來。 */
export const calc = (does: string, expr: string, why: string, unit?: string, skill?: SkillId): Step => ({ do: does, show: { l: expr, op: '=', r: num(val(expr)), ...(unit && { unit }) }, why, ...(skill && { skill }) });

export interface NumLevel<P> {
  draw(r: Rand): P | null;
  fallback: P;
  ans(p: P): string;
  /** 答案可以是分數（機率題）；沒寫就要在小數兩位以內。 */
  fraction?: true;
  stem(p: P): string;
  hints(p: P): [string, string, string];
  steps(p: P): Step[];
  traps(p: P): Array<readonly [expr: string, note: string, mistake: MistakeKind]>;
  check(p: P, x: Q): boolean;
  seconds: number;
}
type AnyLevel = NumLevel<never>;
/** 讓每一級保有自己的參數型別。 */
export const level = <P>(l: NumLevel<P>): AnyLevel => l as unknown as AnyLevel;

export function numFamily(spec: { skill: SkillId; family: string; version: number; /** 剛好三級，依序。 */ levels: readonly AnyLevel[] }): GeneratorSpec {
  const at = (l: ItemLevel): NumLevel<unknown> => spec.levels[l - 1] as unknown as NumLevel<unknown>;
  const neat = (l: NumLevel<unknown>, p: unknown): boolean => l.fraction === true || qDecimal(val(l.ans(p)), 2) !== null;
  return defineGenerator<unknown>({
    skill: spec.skill,
    family: spec.family,
    version: spec.version,
    source: 'calc',
    draw(r, l) {
      const p = at(l).draw(r);
      return p !== null && neat(at(l), p) ? p : null;
    },
    fallback: (l) => at(l).fallback,
    build(p, l) {
      const v = at(l);
      const ans = val(v.ans(p));
      const answer = v.fraction ? qText(ans) : num(ans);
      return {
        kind: 'number',
        stem: v.stem(p),
        answer,
        traps: numberTraps(ans, v.traps(p).map(([e, note, mistake]) => ({ v: val(e), note, mistake }))),
        hints: v.hints(p),
        steps: v.steps(p),
        seconds: v.seconds,
      };
    },
    judge(p, candidate, l) {
      const x = parseNumber(candidate);
      return x !== null && at(l).check(p, x.value);
    },
  });
}
