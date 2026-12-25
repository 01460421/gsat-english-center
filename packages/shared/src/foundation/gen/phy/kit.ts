/**
 * 物理產生器的共同寫法：一個家族＝三級，每一級寫「抽參數、題幹、答案的算式、步驟、錯法、驗算」。
 * 算式都是 expr.ts 的字串，用分數精確計算。verify 是 judge：把候選答案當成 x 代回題目的關係式，
 * 不可以和 ans 寫成同一條式子。
 */
import { checkClaim, evalExpr, type Claim } from '../../expr';
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { SkillId } from '../../ids';
import { parseNumber, q, qDecimal, qText, type Q } from '../../rational';
import type { MistakeKind, Step } from '../../types';
import { numberTraps, sid } from '../util';

export const U = {
  m: '\\mathrm{m}',
  s: '\\mathrm{s}',
  ms: '\\mathrm{m/s}',
  mss: '\\mathrm{m/s^2}',
  kg: '\\mathrm{kg}',
  N: '\\mathrm{N}',
  J: '\\mathrm{J}',
  W: '\\mathrm{W}',
  Hz: '\\mathrm{Hz}',
  Pa: '\\mathrm{Pa}',
  V: '\\mathrm{V}',
  A: '\\mathrm{A}',
  ohm: '\\Omega',
  eV: '\\mathrm{eV}',
  nm: '\\mathrm{nm}',
  p: '\\mathrm{kg\\cdot m/s}',
} as const;
export const PHY = {
  units: sid('f.phy.units'),
  motion: sid('f.phy.motion'),
  forces: sid('f.phy.forces'),
  components: sid('f.phy.components'),
  newton: sid('f.phy.newton'),
  waves: sid('f.phy.waves'),
  linear: sid('f.math.linear-eq'),
  integers: sid('f.math.integers'),
  exponents: sid('f.math.exponents'),
  ratio: sid('f.math.ratio'),
  pythagoras: sid('f.math.pythagoras'),
} as const;

/** 算式的值（只有四則與整數次方時）；算不出精確值回 null。 */
export function exact(expr: string): Q | null {
  try {
    const v = evalExpr(expr);
    return typeof v === 'number' ? null : v;
  } catch {
    return null;
  }
}
/** 有限小數就寫小數，否則寫最簡分數。 */
export const show = (v: Q): string => qDecimal(v, 6) ?? qText(v);
/** 算式裡的負數要加括號。 */
export const neg = (v: number): string => (v < 0 ? `(${v})` : String(v));
/** 一步計算：右邊由左邊算出來。 */
export function calc(does: string, expr: string, unit: string, why: string, skill?: SkillId): Step {
  const v = exact(expr);
  if (!v) throw new RangeError(`算不出來：${expr}`);
  const claim: Claim = { l: expr, op: '=', r: show(v), ...(unit && { unit }) };
  return { do: does, show: claim, why, ...(skill && { skill }) };
}
export const say = (does: string, why: string, skill?: SkillId): Step => ({ do: does, why, ...(skill && { skill }) });

export type TrapDraft = readonly [expr: string, note: string, mistake: MistakeKind, skill?: SkillId];
export interface NumLevel<P> {
  draw(r: Rand): P | null;
  fallback: P;
  /** 答案最多幾位小數（預設 2）；超過就重抽。 */
  digits?: number;
  ans(p: P): string;
  stem(p: P): string;
  hints(p: P): [string, string, string];
  steps(p: P): Step[];
  traps(p: P): TrapDraft[];
  /** 用未知數 x 寫出題目的關係：左邊＝右邊時，x 就是答案。 */
  verify(p: P): [l: string, r: string];
  seconds: number;
}
/** 每一級的參數型別不同，登記時收成同一種。 */
export const lv = <P>(l: NumLevel<P>): NumLevel<unknown> => l as unknown as NumLevel<unknown>;

export function numberFamily(skill: SkillId, family: string, levels: Record<1 | 2 | 3, NumLevel<unknown>>, version = 1): GeneratorSpec {
  return defineGenerator<unknown>({
    skill,
    family,
    version,
    source: 'calc',
    draw(r, level) {
      const l = levels[level];
      const p = l.draw(r);
      if (p === null) return null;
      const v = exact(l.ans(p));
      return v && qDecimal(v, l.digits ?? 2) !== null ? p : null;
    },
    fallback: (level) => levels[level].fallback,
    build(p, level) {
      const l = levels[level];
      const answer = exact(l.ans(p))!;
      return {
        kind: 'number',
        stem: l.stem(p),
        answer: show(answer),
        traps: numberTraps(answer, l.traps(p).map(([e, note, mistake, k]) => ({ v: finite(exact(e)), note, mistake, ...(k && { skill: k }) }))),
        hints: l.hints(p),
        steps: l.steps(p),
        seconds: l.seconds,
      };
    },
    judge(p, candidate, level) {
      if (!parseNumber(candidate)) return false;
      const [l, r] = levels[level].verify(p);
      return checkClaim({ l, op: '=', r, at: { x: candidate } }) === null;
    },
  });
}
/** 錯法的值寫不成乾淨的數（學生也不會這樣填），就不列。 */
const finite = (v: Q | null): Q | null => (v && qDecimal(v, 4) !== null ? v : null);
/** a/10^k 寫成小數字串，不經過浮點數。 */
export const dec = (a: number, k = 1): string => qDecimal(q(a, 10 ** k), k)!;
/** 帶單位的數值，用在選項。 */
export const tag = (value: string, unit: string): string => `$${value}\\ ${unit}$`;
