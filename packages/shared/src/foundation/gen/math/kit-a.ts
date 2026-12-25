/** 數學產生器共用的小工具：多項式的寫法、步驟的簡寫，以及把選項的 LaTeX 讀回來代數字（judge 用）。 */
import { evalExpr, exprTex, linear, type Claim, type ClaimOp } from '../../expr';
import type { DraftOption, ItemDraft } from '../../generator';
import { parseNumber, q, qEq, qNum, qText, type Q } from '../../rational';
import type { MistakeKind, Step } from '../../types';
import { joinTerms, sid } from '../util';

export type Num = number | Q;
export const toq = (v: Num): Q => (typeof v === 'number' ? q(v) : v);
export const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
export const lcm = (a: number, b: number): number => Math.abs(a * b) / gcd(a, b);
/** 數字 → 算式字串；負數加括號，可以接在運算符號後面。 */
export const par = (v: Num): string => (toq(v).n < 0n ? `(${qText(toq(v))})` : qText(toq(v)));
/** 算式 → $…$。 */
export const m = (src: string): string => `$${exprTex(src)}$`;
/** 等式 → $左=右$（右邊可以是任何算式）。 */
export const me = (l: string, r: string | number, op = '='): string => `$${exprTex(l)}${op}${exprTex(String(r))}$`;
/** 一項 → $…$；係數是 0 時寫 $0$。 */
export const mt = (c: Num, v: string): string => m(mono(c, v) || '0');
/** 數字 → $…$。 */
export const mq = (v: Num): string => m(qText(toq(v)));

/** 數字 → $…$；負數帶著括號（「把 x 換成 (−2)」）。 */
export const mp = (v: Num): string => (toq(v).n < 0n ? `$(${mq(v).slice(1, -1)})$` : mq(v));

/** 一項 c·v（v 是 'x'、'x^2'…；空字串是常數）。 */
export function mono(c: Num, v: string): string {
  const a = toq(c);
  if (a.n === 0n) return '';
  const neg = a.n < 0n;
  const n = neg ? -a.n : a.n;
  const body = v === '' ? (a.d === 1n ? `${n}` : `${n}/${a.d}`) : `${n === 1n ? '' : `${n}*`}${v}${a.d === 1n ? '' : `/${a.d}`}`;
  return `${neg ? '-' : ''}${body}`;
}
/** 係數由高次到常數。 */
export function poly(cs: readonly Num[], x = 'x'): string {
  const top = cs.length - 1;
  return joinTerms(cs.map((c, i) => mono(c, i === top ? '' : i === top - 1 ? x : `${x}^${top - i}`)));
}
/** (x+h)；h＝0 時就是 x。 */
export const shift = (h: Num, x = 'x'): string => (toq(h).n === 0n ? x : `(${poly([1, h], x)})`);

export const S = (d: string, show?: Claim, why?: string, skill?: string): Step => ({ do: d, ...(show && { show }), ...(why !== undefined && { why }), ...(skill !== undefined && { skill: sid(`f.math.${skill}`) }) });
export const eq = (l: string, r: string, at?: Record<string, Num>): Claim => ({ l, op: '=', r, ...(at && { at: Object.fromEntries(Object.entries(at).map(([k, v]) => [k, qText(toq(v))])) }) });
/** 對所有值都成立的等式。 */
export const same = (l: string, r: string): Claim => ({ l, op: '=', r, identity: true });
/** 和上一步等價的一步。 */
export const thenEq = (prev: Claim, l: string, r: string, op: ClaimOp = '=', at = prev.at): Claim => ({ l, op, r, ...(at && { at }), iff: { l: prev.l, op: prev.op, r: prev.r } });

export const W = (text: string, note: string, mistake: MistakeKind = 'concept', skill?: string): DraftOption => ({ text, note, mistake, ...(skill !== undefined && { skill: sid(`f.math.${skill}`) }) });
export const T = (v: Num | null, note: string, mistake: MistakeKind = 'concept', skill?: string): { v: Q | null; note: string; mistake: MistakeKind; skill?: ReturnType<typeof sid> } => ({ v: v === null ? null : toq(v), note, mistake, ...(skill !== undefined && { skill: sid(`f.math.${skill}`) }) });

/** 數字題的提示剛好寫出「＝答案」時換成備用的說法。 */
export function hints(answer: string, a: string, b: string, c: string, spare: string): [string, string, string] {
  const bad = new RegExp(`=\\s*${answer.replace(/[/-]/g, '\\$&')}(?![\\d./a-z])`);
  return [a, b, bad.test(c) ? spare : c];
}
/** 選項不到 3 個不同的錯法時不能出題：build 前先數。 */
export const draftOk = (d: ItemDraft): boolean => d.kind !== 'single' || new Set(d.wrong.map((w) => w.text).filter((t) => t !== d.correct.text)).size >= 3;

/** 選項的 LaTeX → 算式字串。只認這裡的產生器會寫的樣子。 */
export function texExpr(tex: string): string {
  let s = tex.replace(/\$/g, '').replace(/\\left|\\right|\\,|\\ /g, '');
  for (let i = 0; i < 6; i++) {
    s = s
      .replace(/\\sqrt\{([^{}]*)\}/g, 'S($1)')
      .replace(/\\dfrac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))')
      .replace(/\^\{([^{}]*)\}/g, '^($1)');
  }
  s = s.replace(/\\times\s*/g, '*').replace(/\s+/g, '');
  if (/[\\{}]/.test(s)) throw new SyntaxError(`選項看不懂：${tex}`);
  s = s.replace(/(\d|[a-z)])(?=[a-zS(])/g, '$1*').replace(/\)(?=\d)/g, ')*');
  return s.replace(/S\(/g, 'sqrt(');
}
/** 兩個值相等（分數精確比，根號比到 1e-9）。 */
export function near(a: ReturnType<typeof evalExpr>, b: ReturnType<typeof evalExpr>): boolean {
  if (typeof a !== 'number' && typeof b !== 'number') return qEq(a, b);
  const x = typeof a === 'number' ? a : qNum(a);
  const y = typeof b === 'number' ? b : qNum(b);
  return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
}
const POINTS: readonly Q[] = [q(3, 17), q(-5, 19), q(41, 23), q(-61, 29), q(101), q(-103)];
/** 選項和原式是不是同一個式子：代 6 組不整齊的數字進去比（judge 用，不經過解題的公式）。 */
export function sameExpr(tex: string, src: string, vars: readonly string[] = ['x']): boolean {
  const mine = texExpr(tex);
  return POINTS.every((_, i) => {
    const at = Object.fromEntries(vars.map((v, j) => [v, POINTS[(i + 2 * j) % POINTS.length]!]));
    return near(evalExpr(mine, at), evalExpr(src, at));
  });
}
/** 數字題的 judge：把候選答案變成分數；看不懂就不對。 */
export const cand = (s: string): Q | null => parseNumber(s)?.value ?? null;
export const isValue = (s: string, src: string, at: Record<string, Q> = {}): boolean => {
  const v = cand(s);
  return v !== null && near(v, evalExpr(src, at));
};
export const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);
export { evalExpr, exprTex, joinTerms, linear };
