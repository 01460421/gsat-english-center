/** 化學查表型題目共用：從資料表挑干擾選項、由原子序推電子排列。 */
import type { DraftOption, Rand } from '../../generator';
import type { TableRow } from '../../types';
import { tex } from './util';

export interface ElementRow extends TableRow {
  sym: string;
  name: string;
  z: number;
  group: number;
  period: number;
  en: string;
  latin?: string;
  kind: 'metal' | 'nonmetal' | 'noble' | 'metalloid';
  tier: number;
  mix: string[];
}
/** 前 82 號元素的符號，位置就是原子序；judge 用它檢查，不看資料表的符號。 */
export const Z_ORDER = ' H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb'.split(' ');
export const NOBLE = [0, 2, 10, 18, 36, 54, 86] as const;
/** 前 20 號元素各層的電子數。 */
export function shells(z: number): number[] {
  const out: number[] = [];
  let left = z;
  for (const cap of z <= 18 ? [2, 8, 8] : [2, 8, 8, 2]) {
    if (left <= 0) break;
    out.push(Math.min(cap, left));
    left -= cap;
  }
  return out;
}
/** 不和 avoid 重複地抽幾個。 */
export function some<T>(r: Rand, items: readonly T[], n: number, avoid: readonly T[] = []): T[] {
  return r.shuffle(items.filter((x) => !avoid.includes(x))).slice(0, n);
}
export const wrongs = (list: readonly (readonly [text: string, note: string, mistake: DraftOption['mistake']])[]): DraftOption[] => list.map(([text, note, mistake]) => ({ text, note, mistake }));
/** 反應式一邊：2H2 + O2 → [係數, 化學式]。(g)、(s) 留在 state。 */
export const sideOf = (s: string): { k: number; f: string; state: string }[] =>
  s.split(' + ').map((x) => {
    const m = /^(\d*)([^(]*(?:\([A-Z][^)]*\)\d*[A-Za-z0-9]*)*)(\([a-z]+\))?$/.exec(x)!;
    return { k: Number(m[1] || 1), f: m[2]!, state: m[3] ?? '' };
  });
export const rxTex = (l: string, r: string, arrow = '\\rightarrow'): string => {
  const one = (s: string): string => sideOf(s).map((x) => `${x.k === 1 ? '' : x.k}${tex(x.f).slice(9, -2)}${x.state}`).join('+');
  return `$\\mathrm{${one(l)}${arrow} ${one(r)}}$`;
};
