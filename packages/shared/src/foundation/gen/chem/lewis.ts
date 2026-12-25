/** f.chem.lewis 價電子與路易斯結構。build 用資料表的電子對數；judge 由族與八隅體重算。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import type { TableRow } from '../../types';
import { numberTraps, sid } from '../util';
import { atomsOf, tex, val } from './util';

const SKILL = sid('f.chem.lewis');
const PER = sid('f.chem.periodic');
interface LewisRow extends TableRow {
  f: string;
  name: string;
  tier: number;
  star: string;
  v: number;
  bond: number;
  lone: number;
  center: number | null;
}
/** 主族的價電子數。 */
const VE: Readonly<Record<string, number>> = { H: 1, B: 3, C: 4, N: 5, O: 6, F: 7, P: 5, S: 6, Cl: 7 };
const chargeOf = (f: string): number => {
  const c = /\^(\d*)([+-])$/.exec(f);
  return c ? Number(c[1] || 1) * (c[2] === '+' ? 1 : -1) : 0;
};
const label = (x: LewisRow): string => `${x.name} ${tex(x.f)}`;
const sumExpr = (f: string): string => Object.entries(atomsOf(f)).map(([e, n]) => (n === 1 ? `${VE[e]}` : `${VE[e]}*${n}`)).join('+');
const each = (f: string): string => Object.keys(atomsOf(f)).map((e) => `$\\mathrm{${e}}$ 有 $${VE[e]}$ 個`).join('、');
const octet = (f: string): { v: number; bond: number; lone: number } => {
  const at = Object.entries(atomsOf(f));
  const v = at.reduce((s, [e, n]) => s + VE[e]! * n, 0) - chargeOf(f);
  const need = at.reduce((s, [e, n]) => s + (e === 'H' ? 2 : 8) * n, 0);
  return { v, bond: (need - v) / 2, lone: (v - (need - v)) / 2 };
};

const total = defineGenerator<{ x: LewisRow }, LewisRow>({
  skill: SKILL,
  family: 'valence-total',
  version: 1,
  source: 'table',
  table: 'lewis',
  draw: (r, level, rows) => ({ x: r.pick(rows.filter((x) => x.tier === level)) }),
  fallback: (level, rows) => ({ x: rows.find((x) => x.tier === level)! }),
  build({ x }, level) {
    const c = chargeOf(x.f);
    const plain = x.v + c;
    const at = atomsOf(x.f);
    const Z: Readonly<Record<string, number>> = { H: 1, B: 5, C: 6, N: 7, O: 8, F: 9, P: 15, S: 16, Cl: 17 };
    return {
      kind: 'number',
      stem: `畫${label(x)} 的路易斯結構時，一共要排多少個**價電子**？`,
      answer: String(x.v),
      traps: numberTraps(q(x.v), [
        { v: c !== 0 ? q(plain) : null, note: `忘了電荷。帶${c > 0 ? '正電，電子要少' : '負電，電子要多'} $${Math.abs(c)}$ 個。`, mistake: 'careless' },
        { v: c !== 0 ? q(plain + c) : null, note: `加減反了。帶${c > 0 ? '正電是少了電子' : '負電是多了電子'}。`, mistake: 'concept' },
        { v: q(Object.entries(at).reduce((s, [e, n]) => s + Z[e]! * n, 0) - c), note: '這是全部的電子。內層電子不參與，路易斯結構只排最外層的。', mistake: 'concept' },
        { v: q(Object.keys(at).reduce((s, e) => s + VE[e]!, 0)), note: '每種原子只算了一個，沒有乘上個數。', mistake: 'careless' },
        { v: q(x.v / 2), note: '這是電子「對」的數目，題目問幾個電子。', mistake: 'misread' },
      ]),
      hints: ['價電子就是最外層的電子。主族元素的價電子數，看它在第幾族。', `${each(x.f)}價電子。`, c === 0 ? '乘上各自的個數，全部加起來。' : `乘上個數加起來，再因為電荷${c > 0 ? '減掉' : '加上'} $${Math.abs(c)}$ 個。`],
      steps: [
        { do: `查價電子：${each(x.f)}`, why: '第 $13$ 到 $17$ 族的價電子數，是族數減 $10$；氫是 $1$。', skill: PER },
        ...(c !== 0 ? [{ do: '所有原子的價電子加起來', show: val(sumExpr(x.f), String(plain)), why: '每種原子都要乘上個數。' }, { do: `帶${c > 0 ? '正電，減' : '負電，加'} $${Math.abs(c)}$ 個`, show: val(`${plain}${c > 0 ? '-' : '+'}${Math.abs(c)}`, String(x.v)), why: c > 0 ? '正電代表少了電子。' : '負電代表多了電子。' }] : [{ do: '乘上個數，加起來', show: val(sumExpr(x.f), String(x.v)), why: '分子不帶電，不用再加減。' }]),
      ],
      seconds: level === 3 ? 45 : 35,
    };
  },
  judge: ({ x }, candidate) => {
    const v = parseNumber(candidate)?.value;
    return !!v && v.d === 1n && Number(v.n) === octet(x.f).v;
  },
});

type Ask = 'bond' | 'lone' | 'center';
const pairs = defineGenerator<{ x: LewisRow; ask: Ask }, LewisRow>({
  skill: SKILL,
  family: 'lone-pairs',
  version: 1,
  source: 'table',
  table: 'lewis',
  draw(r, level, rows) {
    const x = r.pick(rows.filter((y) => y.tier === level));
    return { x, ask: r.pick(x.center === null ? (['bond', 'lone'] as const) : (['bond', 'lone', 'center'] as const)) };
  },
  fallback: (level, rows) => ({ x: rows.find((x) => x.tier === level)!, ask: 'lone' }),
  build({ x, ask }, level) {
    const q1 = { bond: '一共有幾對**共用電子對**？（雙鍵算 $2$ 對，參鍵算 $3$ 對）', lone: '一共有幾對**孤對電子**？（所有原子合計）', center: `中心原子 $\\mathrm{${x.star}}$ 上有幾對**孤對電子**？` }[ask];
    const ans = ask === 'bond' ? x.bond : ask === 'lone' ? x.lone : x.center!;
    const need = Object.entries(atomsOf(x.f)).map(([e, n]) => (n === 1 ? `${e === 'H' ? 2 : 8}` : `${e === 'H' ? 2 : 8}*${n}`)).join('+');
    const all = x.v + 2 * x.bond;
    return {
      kind: 'number',
      stem: `${label(x)} 的路易斯結構裡，每個原子都符合八隅體（氫是 $2$ 個電子）。${q1}`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: ask === 'bond' ? q(x.lone) : q(x.bond), note: ask === 'bond' ? '這是孤對電子，題目問兩個原子共用的。' : '這是共用電子對，題目問沒有共用的。', mistake: 'misread' },
        { v: ask === 'center' ? q(x.lone) : null, note: '這是整個粒子的孤對電子，題目只問中心原子。', mistake: 'misread' },
        { v: ask === 'lone' ? q(x.lone * 2) : null, note: '這是電子的個數。兩個電子是一對。', mistake: 'careless' },
        { v: ask === 'lone' && x.center !== null ? q(x.center) : null, note: '只數了中心原子，旁邊的原子也有孤對電子。', mistake: 'careless' },
        { v: q(x.v / 2), note: '這是全部的電子對。要再分成共用的和沒有共用的。', mistake: 'careless' },
      ]),
      hints: [`先算價電子總數：一共有 $${x.v}$ 個，也就是 $${x.v / 2}$ 對。`, '用「需要的電子」減「實際有的電子」，差額就要靠共用來補。', `每個原子都要滿的話，一共需要 $${all}$ 個電子，實際只有 $${x.v}$ 個。`],
      steps: [
        { do: '每個原子都滿足時，一共需要幾個電子', show: val(need, String(all)), why: '氫要 $2$ 個，其他原子要 $8$ 個。' },
        { do: '不夠的部分靠共用，每共用一對補 $2$ 個', show: val(`(${all}-${x.v})/2`, String(x.bond)), why: `價電子一共 $${x.v}$ 個。這就是共用電子對的數目。` },
        ...(ask === 'lone' ? [{ do: '全部的電子對，扣掉共用的', show: val(`${x.v}/2-${x.bond}`, String(x.lone)), why: '剩下的就是孤對電子。' }] : []),
        ...(ask === 'center' ? [{ do: `每一對共用電子都接在 $\\mathrm{${x.star}}$ 上。它要 $4$ 對，扣掉共用的`, show: val(`4-${x.bond}`, String(ans)), why: '中心原子周圍的八個電子就是四對。' }] : []),
      ],
      seconds: level === 1 ? 50 : 70,
    };
  },
  judge({ x, ask }, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v || v.d !== 1n) return false;
    const o = octet(x.f);
    // 每個原子的孤對：中心接了全部的鍵。
    return Number(v.n) === (ask === 'bond' ? o.bond : ask === 'lone' ? o.lone : 4 - o.bond);
  },
});
export const LEWIS: readonly GeneratorSpec[] = [total, pairs];
