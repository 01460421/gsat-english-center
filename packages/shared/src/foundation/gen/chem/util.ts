/** 化學產生器共用：化學式的拆解與排版、原子量、可驗算的算式。 */
import type { Claim } from '../../expr';
import { qDecimal, qText, type Q } from '../../rational';
import type { MistakeKind } from '../../types';
import type { SkillId } from '../../ids';

export type Atoms = Record<string, number>;
/** 拆出每種原子的個數。收括號與結晶水（CuSO4.5H2O），不看電荷。 */
export function atomsOf(formula: string): Atoms {
  const out: Atoms = {};
  for (const part of formula.split('^')[0]!.split('.')) {
    const lead = /^\d+/.exec(part)?.[0] ?? '';
    const times = lead === '' ? 1 : Number(lead);
    const stack: Atoms[] = [{}];
    const re = /([A-Z][a-z]?)(\d*)|(\()|\)(\d*)/g;
    re.lastIndex = lead.length;
    for (let m = re.exec(part); m; m = re.exec(part)) {
      if (m[1]) stack.at(-1)![m[1]] = (stack.at(-1)![m[1]] ?? 0) + Number(m[2] || 1);
      else if (m[3]) stack.push({});
      else {
        const inner = stack.pop()!;
        for (const [k, v] of Object.entries(inner)) stack.at(-1)![k] = (stack.at(-1)![k] ?? 0) + v * Number(m[4] || 1);
      }
    }
    for (const [k, v] of Object.entries(stack[0]!)) out[k] = (out[k] ?? 0) + v * times;
  }
  return out;
}
/** 不含 $ 的 LaTeX：Al2(SO4)3、SO4^2-、CuSO4.5H2O。NaN 三個字母中間加括號，免得被當成程式的錯誤值。 */
export function rawTex(formula: string): string {
  const [body, charge] = formula.split('^') as [string, string?];
  const s = body
    .replace(/([A-Za-z)])(\d+)/g, (_, a: string, n: string) => `${a}_${n.length > 1 ? `{${n}}` : n}`)
    .replace('.', '\\cdot ')
    .replace(/NaN/g, 'Na{N}');
  return charge === undefined ? s : `${s}^{${charge}}`;
}
export const tex = (formula: string): string => `$\\mathrm{${rawTex(formula)}}$`;
/** tex 的反向：把選項文字變回 SO4^2- 這種寫法。 */
export const untex = (s: string): string => s.replace(/\$|\\mathrm|[{}_]/g, '').replace(/\\cdot\s*/g, '.').trim();
export const coefTex = (k: number, formula: string): string => `${k === 1 ? '' : k}${rawTex(formula)}`;

export interface Side {
  k: number;
  f: string;
}
export const eqTex = (l: readonly Side[], r: readonly Side[]): string => `$\\mathrm{${l.map((x) => coefTex(x.k, x.f)).join('+')}\\rightarrow ${r.map((x) => coefTex(x.k, x.f)).join('+')}}$`;
/** 沒有係數的反應式。 */
export const bareTex = (l: readonly { f: string }[], r: readonly { f: string }[]): string => `$\\mathrm{${l.map((x) => rawTex(x.f)).join('+')}\\rightarrow ${r.map((x) => rawTex(x.f)).join('+')}}$`;

/** 題目用的概略原子量；用到的都會寫在題幹。 */
export const MASS: Readonly<Record<string, number>> = { H: 1, C: 12, N: 14, O: 16, F: 19, Na: 23, Mg: 24, Al: 27, S: 32, Cl: 35.5, K: 39, Ca: 40, Fe: 56, Cu: 64, Zn: 65, Ag: 108 };
export const massOf = (formula: string): number => Object.entries(atomsOf(formula)).reduce((sum, [e, n]) => sum + MASS[e]! * n, 0);
export const massNote = (...formulas: string[]): string => {
  const all = [...new Set(formulas.flatMap((f) => Object.keys(atomsOf(f))))];
  return `（原子量：${all.map((e) => `$\\mathrm{${e}}=${MASS[e]}$`).join('、')}）`;
};
/** 式量的算式：27*2+16*3。 */
export const massExpr = (formula: string): string => Object.entries(atomsOf(formula)).map(([e, n]) => (n === 1 ? `${MASS[e]}` : `${MASS[e]}*${n}`)).join('+');

export const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);
export const val = (l: string, r: string, unit?: string): Claim => ({ l, op: '=', r, ...(unit !== undefined && { unit }) });
export const signed = (v: number): string => (v > 0 ? `+${v}` : String(v));
/** 算式裡的負數加括號。 */
export const par = (v: number): string => (v < 0 ? `(${v})` : String(v));
export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** 文字題的錯法：和答案相同、互相重複的拿掉。 */
export function textTraps(accepted: readonly string[], list: ReadonlyArray<{ v: string; note: string; mistake: MistakeKind; skill?: SkillId }>): Array<{ value: string; note: string; mistake: MistakeKind; skill?: SkillId }> {
  const out: Array<{ value: string; note: string; mistake: MistakeKind; skill?: SkillId }> = [];
  for (const { v, ...rest } of list) if (v !== '' && !accepted.includes(v) && !out.some((t) => t.value === v)) out.push({ value: v, ...rest });
  return out;
}

// ───────── 離子與離子化合物 ─────────

export interface Ion {
  f: string;
  name: string;
  q: number;
  /** 化合物名稱裡的寫法：氯化、硫酸。陽離子就是名稱。 */
  salt: string;
}
const ion = (f: string, name: string, q: number, salt = name): Ion => ({ f, name, q, salt });
export const CATIONS: readonly Ion[] = [
  ion('Li', '鋰離子', 1, '鋰'), ion('Na', '鈉離子', 1, '鈉'), ion('K', '鉀離子', 1, '鉀'), ion('Ag', '銀離子', 1, '銀'), ion('NH4', '銨根離子', 1, '銨'),
  ion('Mg', '鎂離子', 2, '鎂'), ion('Ca', '鈣離子', 2, '鈣'), ion('Ba', '鋇離子', 2, '鋇'), ion('Zn', '鋅離子', 2, '鋅'), ion('Cu', '銅(II)離子', 2, '銅(II)'), ion('Fe', '亞鐵離子（鐵(II)離子）', 2, '鐵(II)'),
  ion('Al', '鋁離子', 3, '鋁'), ion('Fe', '鐵(III)離子', 3, '鐵(III)'),
];
export const ANIONS: readonly Ion[] = [
  ion('F', '氟離子', -1, '氟化'), ion('Cl', '氯離子', -1, '氯化'), ion('Br', '溴離子', -1, '溴化'), ion('I', '碘離子', -1, '碘化'), ion('O', '氧離子', -2, '氧化'), ion('S', '硫離子', -2, '硫化'),
  ion('OH', '氫氧根離子', -1, '氫氧化'), ion('NO3', '硝酸根離子', -1, '硝酸'), ion('SO4', '硫酸根離子', -2, '硫酸'), ion('CO3', '碳酸根離子', -2, '碳酸'), ion('PO4', '磷酸根離子', -3, '磷酸'), ion('CH3COO', '醋酸根離子', -1, '醋酸'),
];
/** 不穩定、不存在或寫法有爭議的組合不出題。 */
const NOT_REAL = new Set(['NH4|O', 'Ag|OH', 'Al|CO3', 'Fe3|CO3', 'Cu2|CO3', 'Al|S', 'Fe3|S', 'Fe3|I', 'Cu2|I', 'NH4|OH', 'Ag|CH3COO', 'Fe3|CH3COO', 'Al|CH3COO', 'Fe2|CH3COO', 'Ba|S', 'NH4|S', 'Mg|S']);
export const isReal = (c: Ion, a: Ion): boolean => !NOT_REAL.has(`${c.f}|${a.f}`) && !NOT_REAL.has(`${c.f}${c.q}|${a.f}`);
export const isPoly = (f: string): boolean => f.replace(/[^A-Z]/g, '').length > 1;
export const ionText = (i: Ion): string => `${i.f}^${Math.abs(i.q) === 1 ? '' : Math.abs(i.q)}${i.q > 0 ? '+' : '-'}`;
const unit = (f: string, n: number): string => (n === 1 ? f : isPoly(f) ? `(${f})${n}` : `${f}${n}`);
/** 陽離子 m 個、陰離子 n 個；醋酸鹽照習慣把陰離子寫前面。 */
export const joinIons = (c: Ion, a: Ion, m: number, n: number): string => (a.f === 'CH3COO' ? unit(a.f, n) + unit(c.f, m) : unit(c.f, m) + unit(a.f, n));
export function neutral(c: Ion, a: Ion): { m: number; n: number; f: string } {
  const g = gcd(c.q, a.q);
  const m = -a.q / g;
  const n = c.q / g;
  return { m, n, f: joinIons(c, a, m, n) };
}
export const saltName = (c: Ion, a: Ion): string => `${a.salt}${c.salt}`;
/** 全部的（陽離子, 陰離子）組合。 */
export const SALTS: readonly { c: Ion; a: Ion; f: string }[] = CATIONS.flatMap((c) => ANIONS.filter((a) => isReal(c, a)).map((a) => ({ c, a, f: neutral(c, a).f })));
