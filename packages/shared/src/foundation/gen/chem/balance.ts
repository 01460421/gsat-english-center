/** f.chem.balance 平衡反應式。build 用寫好的係數；judge 自己解原子守恆的聯立方程式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDiv, qEq, qMul, qSub, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { atomsOf, bareTex, eqTex, gcd, tex, val, type Side } from './util';

const SKILL = sid('f.chem.balance');
const FORMULA = sid('f.chem.formula');

/** 每種物質寫成「係數 化學式」；level 是哪一級用。 */
const R = (level: 1 | 2 | 3, l: string, r: string): { level: 1 | 2 | 3; l: Side[]; r: Side[] } => {
  const side = (s: string): Side[] => s.split(' + ').map((x) => { const m = /^(\d*)(.+)$/.exec(x)!; return { k: Number(m[1] || 1), f: m[2]! }; });
  return { level, l: side(l), r: side(r) };
};
export const REACTIONS = [
  R(1, '2H2 + O2', '2H2O'), R(1, 'N2 + 3H2', '2NH3'), R(1, '2Mg + O2', '2MgO'), R(1, '2Na + Cl2', '2NaCl'), R(1, '2H2O2', '2H2O + O2'), R(1, '2KClO3', '2KCl + 3O2'), R(1, '2Al + 3Cl2', '2AlCl3'), R(1, '4Al + 3O2', '2Al2O3'), R(1, '2SO2 + O2', '2SO3'), R(1, '2NO + O2', '2NO2'),
  R(1, 'Zn + 2HCl', 'ZnCl2 + H2'), R(1, '2Ag2O', '4Ag + O2'), R(1, 'P4 + 5O2', 'P4O10'), R(1, '3Mg + N2', 'Mg3N2'), R(1, '2Fe + 3Cl2', '2FeCl3'), R(1, 'H2 + Cl2', '2HCl'), R(1, '2CO + O2', '2CO2'), R(1, '4Li + O2', '2Li2O'), R(1, '2Cu + O2', '2CuO'), R(1, '2K + Br2', '2KBr'), R(1, '2HgO', '2Hg + O2'), R(1, '2Na + S', 'Na2S'), R(1, '2C + O2', '2CO'), R(1, 'H2 + I2', '2HI'),
  R(2, '2Na + 2H2O', '2NaOH + H2'), R(2, 'Ca + 2H2O', 'Ca(OH)2 + H2'), R(2, '2Al + 6HCl', '2AlCl3 + 3H2'), R(2, 'Ca(OH)2 + 2HCl', 'CaCl2 + 2H2O'), R(2, '2NaOH + H2SO4', 'Na2SO4 + 2H2O'), R(2, 'CaCO3 + 2HCl', 'CaCl2 + CO2 + H2O'), R(2, 'Fe2O3 + 3CO', '2Fe + 3CO2'), R(2, '2NaHCO3', 'Na2CO3 + CO2 + H2O'), R(2, 'Fe2O3 + 2Al', '2Fe + Al2O3'),
  R(2, '4NH3 + 5O2', '4NO + 6H2O'), R(2, '4NH3 + 3O2', '2N2 + 6H2O'), R(2, '2H2S + 3O2', '2SO2 + 2H2O'), R(2, '3NO2 + H2O', '2HNO3 + NO'), R(2, 'Al2O3 + 6HCl', '2AlCl3 + 3H2O'), R(2, '2AgNO3 + CaCl2', '2AgCl + Ca(NO3)2'), R(2, 'Pb(NO3)2 + 2KI', 'PbI2 + 2KNO3'), R(2, 'Mg3N2 + 6H2O', '3Mg(OH)2 + 2NH3'), R(2, 'P4O10 + 6H2O', '4H3PO4'),
  R(3, '2Al(OH)3 + 3H2SO4', 'Al2(SO4)3 + 6H2O'), R(3, '4FeS2 + 11O2', '2Fe2O3 + 8SO2'), R(3, 'Ca3(PO4)2 + 3H2SO4', '3CaSO4 + 2H3PO4'), R(3, '3Ca(OH)2 + 2H3PO4', 'Ca3(PO4)2 + 6H2O'), R(3, 'MnO2 + 4HCl', 'MnCl2 + Cl2 + 2H2O'), R(3, '2Pb(NO3)2', '2PbO + 4NO2 + O2'), R(3, '3Cu + 8HNO3', '3Cu(NO3)2 + 2NO + 4H2O'), R(3, 'Cu + 4HNO3', 'Cu(NO3)2 + 2NO2 + 2H2O'), R(3, '2KMnO4 + 16HCl', '2KCl + 2MnCl2 + 5Cl2 + 8H2O'), R(3, 'Fe2(SO4)3 + 6NaOH', '2Fe(OH)3 + 3Na2SO4'), R(3, 'Al4C3 + 12H2O', '4Al(OH)3 + 3CH4'), R(3, '2Ca3(PO4)2 + 6SiO2 + 10C', '6CaSiO3 + P4 + 10CO'), R(3, 'K2Cr2O7 + 14HCl', '2KCl + 2CrCl3 + 3Cl2 + 7H2O'), R(3, 'Fe3O4 + 4CO', '3Fe + 4CO2'),
] as const;

/** 解原子守恆：第一個物質先當 1，消去法求其他，再化成最小整數。不唯一或無解回 null。 */
const memo = new Map<string, number[] | null>();
export function solveBalance(left: readonly string[], right: readonly string[]): number[] | null {
  const key = `${left.join('+')}=${right.join('+')}`;
  if (memo.has(key)) return memo.get(key)!;
  const all = [...left, ...right];
  const els = [...new Set(all.flatMap((f) => Object.keys(atomsOf(f))))];
  const n = all.length;
  const rows: Q[][] = els.map((e) => [...all.slice(1).map((f, i) => q((atomsOf(f)[e] ?? 0) * (i + 1 < left.length ? 1 : -1))), q(-(atomsOf(all[0]!)[e] ?? 0))]);
  let top = 0;
  for (let c = 0; c < n - 1; c++) {
    const p = rows.findIndex((r, i) => i >= top && r[c]!.n !== 0n);
    if (p < 0) return memo.set(key, null), null;
    [rows[top], rows[p]] = [rows[p]!, rows[top]!];
    const lead = rows[top]![c]!;
    rows[top] = rows[top]!.map((x) => qDiv(x, lead));
    rows.forEach((r, i) => { if (i !== top && r[c]!.n !== 0n) { const k = r[c]!; rows[i] = r.map((x, j) => qSub(x, qMul(k, rows[top]![j]!))); } });
    top++;
  }
  const bad = rows.slice(top).some((r) => r[n - 1]!.n !== 0n);
  const x = [q(1), ...rows.slice(0, n - 1).map((r) => r[n - 1]!)];
  const lcm = x.reduce((m, v) => (m / BigInt(gcd(Number(m), Number(v.d)))) * v.d, 1n);
  const ints = x.map((v) => Number(v.n * (lcm / v.d)));
  const g = ints.reduce(gcd, 0);
  const out = bad ? null : ints.map((v) => v / g);
  memo.set(key, out);
  return out;
}

/** 原子守恆的檢查式：找係數最花力氣的那個元素（出現在最多種物質裡）。 */
function balanceSteps(l: readonly Side[], r: readonly Side[]): Step[] {
  const count = (s: readonly Side[], e: string): string => s.filter((x) => atomsOf(x.f)[e]).map((x) => `${x.k}*${atomsOf(x.f)[e]}`).join('+');
  const total = (s: readonly Side[], e: string): number => s.reduce((m, x) => m + x.k * (atomsOf(x.f)[e] ?? 0), 0);
  const els = [...new Set(l.flatMap((x) => Object.keys(atomsOf(x.f))))];
  // 出現的物質少的元素先處理，最多的（常是 O 或 H）留到最後驗算。
  const spread = (e: string): number => [...l, ...r].filter((x) => atomsOf(x.f)[e]).length * 10 + ([...l, ...r].some((x) => Object.keys(atomsOf(x.f)).length === 1 && atomsOf(x.f)[e]) ? 5 : 0);
  els.sort((a, b) => spread(a) - spread(b));
  return els.map((e, i) => ({
    do: `${i === 0 ? '先看' : i === els.length - 1 ? '最後用' : '再看'} $\\mathrm{${e}}$${i > 0 && i === els.length - 1 ? ' 檢查' : ''}，左右都要是 $${total(l, e)}$ 個`,
    show: val(count(l, e), count(r, e)),
    why: i === 0 ? '從出現在最少種物質裡的元素開始，一次只牽動一個係數。' : i === els.length - 1 ? '出現在最多地方、或單獨存在的元素留到最後，前面的係數就不用重改。' : '前面定好的係數帶進來，補上還沒定的那一個。',
  }));
}

interface Coef {
  l: Side[];
  r: Side[];
  /** 第幾個物質；-1 是全部係數的和。 */
  at: number;
  fuel?: string;
}
const answerOf = (p: Coef): number => (p.at < 0 ? [...p.l, ...p.r].reduce((s, x) => s + x.k, 0) : [...p.l, ...p.r][p.at]!.k);
const judge = (p: Coef, candidate: string): boolean => {
  const v = parseNumber(candidate);
  const k = solveBalance(p.l.map((x) => x.f), p.r.map((x) => x.f));
  return v !== null && k !== null && qEq(v.value, q(p.at < 0 ? k.reduce((a, b) => a + b, 0) : k[p.at]!));
};
function build(p: Coef, level: number): Extract<ReturnType<GeneratorSpec['build']>, { kind: 'number' }> {
  const all = [...p.l, ...p.r];
  const ans = answerOf(p);
  const target = p.at < 0 ? null : all[p.at]!;
  const eq = p.fuel === undefined ? bareTex(p.l, p.r) : `化合物 ${tex(p.fuel)} 完全燃燒：${bareTex(p.l, p.r)}`;
  // 只看單一元素就停下來的人會得到的係數：物質裡第一個元素的個數。
  const subs = target ? Object.values(atomsOf(target.f)) : [];
  return {
    kind: 'number',
    stem: `把下面的反應式平衡成最簡單的整數係數（係數 $1$ 也算）。${p.at < 0 ? '所有係數加起來是多少？' : `${tex(target!.f)} 的係數是多少？`}\n\n${eq}`,
    answer: String(ans),
    traps: numberTraps(q(ans), [
      ...(p.at < 0
        ? [{ v: q(ans - all.filter((x) => x.k === 1).length), note: '係數是 $1$ 的物質沒有加進去。沒寫數字就是 $1$，不是 $0$。', mistake: 'careless' as const }, { v: q(all.length), note: '這是物質的種類數，等於把每個係數都當成 $1$。', mistake: 'misread' as const }]
        : [{ v: ans === 1 ? null : q(1), note: '還沒平衡。每種原子左右都要數一次，數目不同就要調係數。', mistake: 'concept' as const }, { v: qDiv(q(ans), q(2)), note: '係數要全部是最簡單的整數。出現分數時，整條反應式一起乘 $2$。', mistake: 'careless' as const }, { v: q(ans * 2), note: '左右有平衡，但還可以再約分，題目要最簡單的整數。', mistake: 'careless' as const }, { v: subs[0] !== undefined && subs[0] > 1 ? q(subs[0]) : null, note: '這是化學式裡右下角的數字。右下角的數字不能改，也不是係數。', mistake: 'concept' as const, skill: FORMULA }]),
    ]),
    hints: ['一種元素一種元素來，數一數左右各有幾個原子。', '只能調化學式前面的係數，右下角的數字不能動。單獨存在的元素留到最後。', p.fuel !== undefined ? '先由 $\\mathrm{C}$ 定出二氧化碳，再由 $\\mathrm{H}$ 定出水，最後才數 $\\mathrm{O}$。出現一半時，全部乘 $2$。' : `先把 ${tex([...p.l, ...p.r].reduce((a, b) => (Object.values(atomsOf(b.f)).reduce((x, y) => x + y, 0) > Object.values(atomsOf(a.f)).reduce((x, y) => x + y, 0) ? b : a)).f)} 的係數當成 $1$ 開始推，出現分數再整條乘開。`],
    steps: [
      ...balanceSteps(p.l, p.r),
      { do: `平衡好的反應式：${eqTex(p.l, p.r)}`, why: '每一種原子左右都一樣多，而且係數不能再約分。' },
      p.at < 0 ? { do: '把所有係數加起來，沒寫的當作 $1$', show: val(all.map((x) => x.k).join('+'), String(ans)), why: '題目問的是係數的總和。' } : { do: `所以 ${tex(target!.f)} 的係數是 $${ans}$`, why: ans === 1 ? '係數 $1$ 平常省略不寫。' : '係數寫在化學式的正前方，管整個化學式。' },
    ],
    seconds: level === 1 ? 45 : level === 2 ? 75 : 110,
  };
}
const coefficient = defineGenerator<Coef>({
  skill: SKILL,
  family: 'coefficient',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const x = r.pick(REACTIONS.filter((y) => y.level === level));
    const n = x.l.length + x.r.length;
    return { l: x.l, r: x.r, at: r.next() < 0.2 ? -1 : r.int(0, n - 1) };
  },
  fallback: (level) => ({ l: REACTIONS.find((x) => x.level === level)!.l, r: REACTIONS.find((x) => x.level === level)!.r, at: 0 }),
  build,
  judge,
});

const hill = (c: number, h: number, o: number): string => `C${c === 1 ? '' : c}H${h}${o === 0 ? '' : `O${o === 1 ? '' : o}`}`;
/** 完全燃燒：CxHyOz + O2 → CO2 + H2O。 */
function burn(c: number, h: number, o: number): Coef | null {
  // 氧原子：2c + h/2 − o，再除以 2 是 O2 的係數；要乘到整數。
  const twice = 4 * c + h - 2 * o;
  const m = twice % 4 === 0 ? 1 : 2;
  const o2 = (twice * m) / 4;
  if (!Number.isInteger(o2) || o2 <= 0 || (h * m) % 2 !== 0) return null;
  const f = hill(c, h, o);
  return { fuel: f, l: [{ k: m, f }, { k: o2, f: 'O2' }], r: [{ k: c * m, f: 'CO2' }, { k: (h * m) / 2, f: 'H2O' }], at: 1 };
}
const combustion = defineGenerator<Coef>({
  skill: SKILL,
  family: 'combustion',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const c = r.int(1, level === 3 ? 10 : 14);
    const h = r.int(Math.max(1, Math.ceil(c / 2)), c + 1) * 2;
    const o = level === 3 ? r.int(1, Math.min(6, c + 1)) : 0;
    const p = burn(c, h, o);
    // 第 1 級不必乘 2；第 2 級一定會出現一半；第 3 級分子裡有氧。
    if (!p || (level === 1 && p.l[0]!.k !== 1) || (level === 2 && p.l[0]!.k !== 2)) return null;
    const coefs = [...p.l, ...p.r].map((x) => x.k);
    if (coefs.reduce(gcd, 0) !== 1) return null;
    return { ...p, at: r.pick(level === 1 ? [1, 1, 2, 3, -1] : [1, 1, 0, 3, -1]) };
  },
  fallback: (level) => burn(level === 1 ? 3 : 2, level === 1 ? 8 : 6, level === 3 ? 1 : 0)!,
  build,
  judge,
});
export const BALANCE: readonly GeneratorSpec[] = [coefficient, combustion];
