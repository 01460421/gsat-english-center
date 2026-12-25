/** 數學後半（三角、對數、向量、空間、計數、機率、統計、矩陣、變化率與面積）產生器共用的小工具。 */
import { evalExpr, exprTex, type Claim } from '../../expr';
import { q, qDecimal, qRound, qText, type Q } from '../../rational';

export const val = (l: string, r: string, extra: Omit<Partial<Claim>, 'l' | 'r'> = {}): Claim => ({ l, op: '=', r, ...extra });
/** 運算式裡的負數要加括號。 */
export const pn = (v: number): string => (v < 0 ? `(${v})` : String(v));
export const tex = (expr: string): string => `$${exprTex(expr)}$`;
/** 分數的精確值 → 算式與它的小數（除不盡就寫約等於），給「最後一步」用。 */
export function ratioClaim(n: number, d: number): Claim {
  const v = q(n, d);
  const raw = `${pn(n)}/${d}`;
  if (qText(v) !== `${n}/${d}`) return val(raw, qText(v));
  const dec = qDecimal(v, 4);
  return dec === null ? { l: raw, op: '~=', r: qRound(v, 3), tol: '0.0005' } : val(raw, dec);
}

/**
 * 選項文字（$…$ 裡的 LaTeX）→ 數值；給 judge 用，所以不看題目怎麼算出它。
 * 收整數、小數、\dfrac、\sqrt、負號與省略的乘號；看不懂回 null。
 */
export function texNum(text: string): number | null {
  let s = text.replace(/\$/g, '').replace(/\\times/g, '*').replace(/\\left|\\right|\s/g, '');
  for (let i = 0; i < 6 && s.includes('\\'); i++) s = s.replace(/\\sqrt\{([^{}\\]*)\}/g, 'sqrt($1)').replace(/\\d?frac\{([^{}\\]*)\}\{([^{}\\]*)\}/g, '(($1)/($2))');
  s = s.replace(/(\d|\))(?=sqrt|\()/g, '$1*').replace(/sqrt\*\(/g, 'sqrt(');
  try {
    const v = evalExpr(s);
    return typeof v === 'number' ? v : Number(v.n) / Number(v.d);
  } catch {
    return null;
  }
}
export const close = (a: number | null, b: number): boolean => a !== null && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

/** 直角三角形的整數邊長（短、長、斜）。 */
export const TRIPLES = [
  [3, 4, 5],
  [5, 12, 13],
  [8, 15, 17],
  [7, 24, 25],
  [20, 21, 29],
  [9, 40, 41],
  [12, 35, 37],
] as const;

export type Pair = readonly [number, number];
export const pairText = (p: Pair): string => `$(${p[0]},\\ ${p[1]})$`;
export function readPair(text: string): Pair | null {
  const m = /^\$\((-?\d+),\\ (-?\d+)\)\$$/.exec(text);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
/** k√r（k 是分數）的算式。 */
export function rootExpr(k: Q, r: number): string {
  if (r === 1) return qText(k);
  const top = k.n === 1n ? `sqrt(${r})` : k.n === -1n ? `-sqrt(${r})` : `${k.n}*sqrt(${r})`;
  return k.d === 1n ? top : `${top}/${k.d}`;
}
export const range = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);
export const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));
/** n 個取 k 個排成一列：n(n-1)…，算式與值。 */
export const fallExpr = (n: number, k: number): string => range(k).map((i) => n - i).join('*');
export const perm = (n: number, k: number): number => range(k).reduce((a, i) => a * (n - i), 1);
export const comb = (n: number, k: number): number => (k < 0 || k > n ? 0 : perm(n, k) / factorial(k));
export const combExpr = (n: number, k: number): string => (k === 1 ? String(n) : `${fallExpr(n, k)}/(${fallExpr(k, k)})`);
/** 不管順序，從 items 取 k 個的所有取法；只給 judge 用。 */
export function subsets<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  return items.flatMap((x, i) => subsets(items.slice(i + 1), k - 1).map((s) => [x, ...s]));
}
/** 取 k 個排成一列的所有排法；只給 judge 用。 */
export function lineups<T>(items: readonly T[], k = items.length): T[][] {
  if (k === 0) return [[]];
  return items.flatMap((x, i) => lineups([...items.slice(0, i), ...items.slice(i + 1)], k - 1).map((s) => [x, ...s]));
}
