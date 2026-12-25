/** f.chem.mole 莫耳、質量與粒子數。粒子數一律問「幾 ×10^23」，前面的數字就是答案。 */
import { exprTex } from '../../expr';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDiv, qEq, qMul, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { MASS, atomsOf, dec, massExpr, massNote, massOf, tex, val } from './util';

const SKILL = sid('f.chem.mole');
const FORMULA = sid('f.chem.formula');
const RATIO = sid('f.math.ratio');
const NA = '6.02';
const NA_TEX = '$6.02\\times10^{23}$';
const GMOL = '\\mathrm{g/mol}';
const m = (f: string): Q => toQ(String(massOf(f)));

const SIMPLE = ['H2O', 'CO2', 'NH3', 'CH4', 'O2', 'N2', 'H2', 'CO', 'SO2', 'SO3', 'NO2', 'H2S', 'HCl', 'NaCl', 'CaO', 'MgO', 'NaOH', 'C2H6', 'C2H4', 'C3H8', 'CuO', 'KCl', 'H2O2', 'C2H2', 'CS2', 'N2O', 'NO', 'HF', 'CaCl2', 'MgCl2', 'Na2O', 'Al2O3', 'Fe2O3', 'C6H6'] as const;
const LONG = ['Ca(OH)2', 'Mg(OH)2', 'Al(OH)3', 'Ca(NO3)2', 'Mg(NO3)2', '(NH4)2SO4', 'Al2(SO4)3', 'Fe2(SO4)3', 'CO(NH2)2', 'Ca3(PO4)2', 'H2SO4', 'HNO3', 'C6H12O6', 'CaCO3', 'Na2CO3', 'NaHCO3', 'KNO3', 'AgNO3', 'CuSO4', 'C2H5OH', 'CH3COOH', 'NH4NO3', 'Na2SO4', 'K2CO3', 'BaSO4'].filter((f) => Object.keys(atomsOf(f)).every((e) => MASS[e] !== undefined));
interface Molar {
  /** 化學式；第 3 級裡的 M 是未知金屬。 */
  f: string;
  k: number;
  /** 未知金屬的原子量（第 3 級才有）。 */
  metal: number;
}
const METALS = [7, 23, 24, 27, 39, 40, 52, 55, 56, 59, 64, 65, 88, 108, 112, 137] as const;
const FRAMES = ['MCl2', 'M2O3', 'MSO4', 'M2SO4', 'M(OH)2', 'MCO3', 'M(NO3)2', 'M2(SO4)3', 'MO', 'MCl3', 'M(OH)3', 'M2CO3', 'MCl', 'M2O'] as const;
/** 金屬的價數和化學式要搭得起來。 */
const VALENCE: Readonly<Record<number, readonly number[]>> = { 7: [1], 23: [1], 24: [2], 27: [3], 39: [1], 40: [2], 52: [3], 55: [2], 56: [2, 3], 59: [2], 64: [2], 65: [2], 88: [2], 108: [1], 112: [2], 137: [2] };
const FRAME_Q: Readonly<Record<string, number>> = { MCl2: 2, M2O3: 3, MSO4: 2, M2SO4: 1, 'M(OH)2': 2, MCO3: 2, 'M(NO3)2': 2, 'M2(SO4)3': 3, MO: 2, MCl3: 3, 'M(OH)3': 3, M2CO3: 1, MCl: 1, M2O: 1 };
const restOf = (f: string): Record<string, number> => Object.fromEntries(Object.entries(atomsOf(f)).filter(([e]) => e !== 'M'));
const restMass = (f: string): number => Object.entries(restOf(f)).reduce((s, [e, n]) => s + MASS[e]! * n, 0);
const molar = defineGenerator<Molar>({
  skill: SKILL,
  family: 'molar-mass',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level < 3) return { f: r.pick(level === 1 ? SIMPLE : LONG), k: level === 1 ? r.int(1, 4) : r.pick([1, 2, 3, 0.5, 0.1, 0.2, 5, 1.5]), metal: 0 };
    const f = r.pick(FRAMES);
    return { f, k: 1, metal: r.pick(METALS.filter((x) => VALENCE[x]!.includes(FRAME_Q[f]!))) };
  },
  fallback: (level) => (level === 1 ? { f: 'CO2', k: 1, metal: 0 } : level === 2 ? { f: 'Ca(OH)2', k: 2, metal: 0 } : { f: 'M2O3', k: 1, metal: 27 }),
  build(p) {
    if (p.metal > 0) {
      const n = atomsOf(p.f)['M']!;
      const rest = restMass(p.f);
      const total = rest + n * p.metal;
      const list = Object.entries(restOf(p.f));
      return {
        kind: 'number',
        stem: `某金屬 $\\mathrm{M}$ 的化合物 ${tex(p.f)}，莫耳質量是 $${total}\\ ${GMOL}$。$\\mathrm{M}$ 的原子量是多少？（原子量：${list.map(([e]) => `$\\mathrm{${e}}=${MASS[e]}$`).join('、')}）`,
        answer: String(p.metal),
        traps: numberTraps(q(p.metal), [
          { v: n > 1 ? toQ(String(total - rest)) : null, note: `這是 $${n}$ 個 $\\mathrm{M}$ 的總和，還要除以 $${n}$。`, mistake: 'careless' },
          { v: qDiv(toQ(String(total - list.reduce((s, [e]) => s + MASS[e]!, 0))), q(n)), note: '其他元素的個數沒有乘進去。右下角的數字和括號外的數字都要算。', mistake: 'concept', skill: FORMULA },
          { v: toQ(String(rest)), note: '這是其他元素的總和，還沒有從莫耳質量裡扣掉。', mistake: 'misread' },
        ]),
        hints: ['先看化學式裡除了 $\\mathrm{M}$ 還有哪些原子、各幾個。', '莫耳質量是每個原子的原子量全部加起來；把知道的部分扣掉，剩下的就是 $\\mathrm{M}$。', `其他元素合起來是 $${rest}$，從 $${total}$ 裡扣掉${n > 1 ? `，再看化學式裡有幾個 $\\mathrm{M}$` : ''}。`],
        steps: [
          { do: '先算 $\\mathrm{M}$ 以外的部分', ...(list.length > 1 || list[0]![1] > 1 ? { show: val(list.map(([e, x]) => (x === 1 ? String(MASS[e]) : `${MASS[e]}*${x}`)).join('+'), String(rest)) } : {}), why: `${list.map(([e, x]) => `$\\mathrm{${e}}$ 有 $${x}$ 個`).join('、')}。`, skill: FORMULA },
          { do: '從莫耳質量裡扣掉', show: val(`${total}-${rest}`, String(total - rest)), why: '剩下的全部是 $\\mathrm{M}$ 的。' },
          { do: `除以 $\\mathrm{M}$ 的個數，得到 $${p.metal}$`, show: val(`${total - rest}/${n}`, String(p.metal)), why: `化學式裡有 $${n}$ 個 $\\mathrm{M}$。` },
        ],
        seconds: 80,
      };
    }
    const one = m(p.f);
    const ans = qMul(one, toQ(p.k));
    const flat = toQ(String(Object.keys(atomsOf(p.f)).reduce((s, e) => s + MASS[e]!, 0)));
    return {
      kind: 'number',
      stem: `$${p.k}$ 莫耳的 ${tex(p.f)} 有幾公克？${massNote(p.f)}`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: p.k === 1 ? null : one, note: `這是 $1$ 莫耳的質量，題目問 $${p.k}$ 莫耳。`, mistake: 'misread' },
        { v: qMul(flat, toQ(p.k)), note: '每種元素只加了一次。右下角的數字是個數，要乘進去。', mistake: 'concept', skill: FORMULA },
        { v: p.k === 1 ? null : qDiv(one, toQ(p.k)), note: '用除的了。莫耳數變多，質量也要變多，所以是乘。', mistake: 'concept', skill: RATIO },
      ]),
      hints: ['先數化學式裡每種原子有幾個。', '每種元素的原子量乘個數，全部加起來，就是 $1$ 莫耳的質量。', p.k === 1 ? `算式是 $${exprTex(massExpr(p.f))}$，只差把它算完。` : `$1$ 莫耳是 $${dec(one)}$ 公克，再換成 $${p.k}$ 莫耳。`],
      steps: [
        { do: '原子量乘個數，全部加起來', show: val(massExpr(p.f), dec(one), GMOL), why: `${Object.entries(atomsOf(p.f)).map(([e, n]) => `$\\mathrm{${e}}$ 有 $${n}$ 個`).join('、')}。`, skill: FORMULA },
        { do: p.k === 1 ? '題目就是 $1$ 莫耳，不用再換' : `乘莫耳數 $${p.k}$`, show: val(`${p.k}*${dec(one)}`, dec(ans), '\\mathrm{g}'), why: '$1$ 莫耳的質量乘有幾莫耳。' },
      ],
      seconds: 45,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate);
    if (!v) return false;
    // 第 3 級：把候選值當 M 的原子量，重算莫耳質量。其他：把質量平均分回每一莫耳，再逐一扣掉原子。
    if (p.metal > 0) return qEq(qAdd(qMul(v.value, q(atomsOf(p.f)['M']!)), toQ(String(restMass(p.f)))), toQ(String(restMass(p.f) + atomsOf(p.f)['M']! * p.metal)));
    let left = qDiv(v.value, toQ(p.k));
    for (const [e, n] of Object.entries(atomsOf(p.f))) for (let i = 0; i < n; i++) left = qAdd(left, toQ(String(-MASS[e]!)));
    return left.n === 0n;
  },
});

type Mode = 'mol-n' | 'n-mol' | 'g-n' | 'g-atoms';
interface Conv {
  mode: Mode;
  f: string;
  /** 莫耳數。 */
  n: string;
  e: string;
}
const NS = ['0.1', '0.2', '0.25', '0.3', '0.4', '0.5', '0.6', '0.75', '0.8', '1.5', '2', '2.5', '3', '4', '5'] as const;
const MOLS = SIMPLE.filter((f) => !['NaCl', 'CaO', 'MgO', 'NaOH', 'CuO', 'KCl', 'CaCl2', 'MgCl2', 'Na2O', 'Al2O3', 'Fe2O3', 'HF'].includes(f));
/** 質量 ↔ 莫耳。第 1 級題目直接給莫耳質量；第 2 級自己算；第 3 級換成另一種物質。 */
interface Mass {
  f: string;
  n: string;
  /** 第 3 級：同樣莫耳數的另一種物質。 */
  g: string;
}
const flatMass = (f: string): Q => toQ(String(Object.keys(atomsOf(f)).reduce((s, e) => s + MASS[e]!, 0)));
const convert = defineGenerator<Mass>({
  skill: SKILL,
  family: 'convert',
  version: 2,
  source: 'calc',
  draw(r, level) {
    const n = r.pick(NS);
    if (level === 1) return { f: r.pick(MOLS), n, g: '' };
    if (level === 2) return { f: r.pick([...SIMPLE, ...LONG]), n, g: '' };
    const [f, g] = [r.pick(MOLS), r.pick(MOLS)];
    return massOf(f) === massOf(g) ? null : { f, n, g };
  },
  fallback: (level) => (level === 1 ? { f: 'CO2', n: '0.5', g: '' } : level === 2 ? { f: 'NaOH', n: '0.25', g: '' } : { f: 'H2O', n: '2', g: 'CO2' }),
  build(p, level) {
    const n = toQ(p.n);
    const M = m(p.f);
    const g = qMul(n, M);
    const M1 = dec(M);
    const molarStep: Step = { do: `${tex(p.f)} 的莫耳質量`, show: val(massExpr(p.f), M1, GMOL), why: '原子量乘個數再相加。', skill: FORMULA };
    const divide: Step = { do: `質量除以莫耳質量，得到 $${p.n}$ 莫耳`, show: val(`${dec(g)}/${M1}`, p.n, '\\mathrm{mol}'), why: '看這些公克裡有幾份「$1$ 莫耳的質量」。', skill: RATIO };
    if (level < 3)
      return {
        kind: 'number',
        stem: level === 1 ? `${tex(p.f)} 的莫耳質量是 $${M1}\\ ${GMOL}$。$${dec(g)}$ 公克的 ${tex(p.f)} 是幾莫耳？` : `$${dec(g)}$ 公克的 ${tex(p.f)} 是幾莫耳？${massNote(p.f)}`,
        answer: p.n,
        traps: numberTraps(n, [
          { v: qDiv(M, g), note: '除反了。要用手上的質量除以 $1$ 莫耳的質量。', mistake: 'concept', skill: RATIO },
          { v: qMul(g, M), note: '用乘的了。問「有幾份」要用除的。', mistake: 'concept' },
          { v: level === 1 ? null : qDiv(g, flatMass(p.f)), note: '莫耳質量算錯：右下角的數字沒有乘進去。', mistake: 'concept', skill: FORMULA },
        ]),
        hints: [level === 1 ? '莫耳質量就是「一莫耳有多重」。' : `先算 ${tex(p.f)} 一莫耳有多重。`, '看手上的質量裡有幾份「一莫耳的質量」。', `莫耳質量是 $${M1}$，手上有 $${dec(g)}$ 公克，只差一步除法。`],
        steps: level === 1 ? [divide] : [molarStep, divide],
        seconds: level === 1 ? 35 : 55,
      };
    const M2 = m(p.g);
    const ans = qMul(n, M2);
    return {
      kind: 'number',
      stem: `$${dec(g)}$ 公克的 ${tex(p.f)} 和多少公克的 ${tex(p.g)}，含有**一樣多**的分子？（莫耳質量：${tex(p.f)} 是 $${M1}\\ ${GMOL}$，${tex(p.g)} 是 $${dec(M2)}\\ ${GMOL}$）`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: g, note: '質量一樣，分子不會一樣多，因為每個分子的輕重不同。', mistake: 'concept' },
        { v: n, note: '這是莫耳數，還要換成公克。', mistake: 'careless' },
        { v: M2, note: '這是 $1$ 莫耳的質量。先看第一種有幾莫耳。', mistake: 'misread' },
      ]),
      hints: ['分子一樣多，就是什麼一樣多？', '莫耳數一樣，分子就一樣多。所以先把第一種的質量換成莫耳。', `第一種是 $${p.n}$ 莫耳，再看 $${p.n}$ 莫耳的 ${tex(p.g)} 有多重。`],
      steps: [divide, { do: `分子一樣多，所以也是 $${p.n}$ 莫耳；乘 ${tex(p.g)} 的莫耳質量，得到 $${dec(ans)}$ 公克`, show: val(`${p.n}*${dec(M2)}`, dec(ans), '\\mathrm{g}'), why: '$1$ 莫耳的任何分子，個數都相同。' }],
      seconds: 75,
    };
  },
  // 用「質量比＝莫耳質量比」檢查，不經過莫耳數。
  judge(p, candidate, level) {
    const v = parseNumber(candidate);
    if (!v) return false;
    const grams = qMul(toQ(p.n), m(p.f));
    return level < 3 ? qEq(qMul(v.value, m(p.f)), grams) : qEq(qMul(v.value, m(p.f)), qMul(grams, m(p.g)));
  },
});
const E23 = '\\times10^{23}';
const particles = defineGenerator<Conv>({
  skill: SKILL,
  family: 'particles',
  version: 2,
  source: 'calc',
  draw(r, level) {
    const n = r.pick(NS);
    if (level === 1) return { mode: 'mol-n', f: r.pick(MOLS), n, e: '' };
    if (level === 2) return { mode: r.pick(['n-mol', 'g-n'] as const), f: r.pick(MOLS), n, e: '' };
    const f = r.pick([...MOLS, 'C2H5OH', 'C6H12O6', 'CO(NH2)2'].filter((x) => Object.values(atomsOf(x)).some((k) => k > 1)));
    return { mode: 'g-atoms', f, n, e: r.pick(Object.entries(atomsOf(f)).filter(([, k]) => k > 1).map(([e]) => e)) };
  },
  fallback: (level) => (level === 1 ? { mode: 'mol-n', f: 'H2O', n: '2', e: '' } : level === 2 ? { mode: 'g-n', f: 'CO2', n: '0.5', e: '' } : { mode: 'g-atoms', f: 'CO2', n: '0.5', e: 'O' }),
  build(p, level) {
    const n = toQ(p.n);
    const M = m(p.f);
    const g = qMul(n, M);
    const N = qMul(n, toQ(NA));
    const M1 = dec(M);
    const toMol: Step[] = [
      { do: `${tex(p.f)} 的莫耳質量`, show: val(massExpr(p.f), M1, GMOL), why: '原子量乘個數再相加。', skill: FORMULA },
      { do: '質量除以莫耳質量，得到莫耳數', show: val(`${dec(g)}/${M1}`, p.n, '\\mathrm{mol}'), why: '看這些公克裡有幾份「$1$ 莫耳的質量」。', skill: RATIO },
    ];
    const base = { kind: 'number' as const, seconds: level === 1 ? 45 : level === 2 ? 60 : 90 };
    if (p.mode === 'mol-n' || p.mode === 'g-n') {
      const grams = p.mode === 'g-n';
      return {
        ...base,
        stem: `${grams ? `$${dec(g)}$ 公克` : `$${p.n}$ 莫耳`}的 ${tex(p.f)} 大約有多少個分子？寫成 $\\square${E23}$ 個，$\\square$ 是多少？（$1$ 莫耳有 ${NA_TEX} 個${grams ? `；${massNote(p.f).slice(1)}` : '）'}`,
        answer: dec(N),
        traps: numberTraps(N, [
          { v: n, note: '這是莫耳數，還沒乘 $1$ 莫耳的粒子數。', mistake: 'careless' },
          { v: grams ? qMul(g, toQ(NA)) : null, note: '直接用公克數去乘了。要先把質量換成莫耳。', mistake: 'concept' },
          { v: qMul(N, q(Object.values(atomsOf(p.f)).reduce((a, b) => a + b, 0))), note: '這是原子的個數。題目問的是分子。', mistake: 'misread' },
          { v: qEq(n, q(1)) ? null : qDiv(toQ(NA), n), note: '用除的了。莫耳數越多，分子越多，所以用乘的。', mistake: 'concept' },
        ]),
        hints: ['先看題目給的是質量還是莫耳數，要的是分子還是原子。', grams ? '質量不能直接變成個數，中間要先經過莫耳。' : '莫耳就像「打」：一打有 $12$ 個，一莫耳有 $6.02\\times10^{23}$ 個。', `莫耳數是 $${p.n}$，再乘上每一莫耳的個數。`],
        steps: [...(grams ? toMol : []), { do: `莫耳數乘 $6.02$，所以是 $${dec(N)}${E23}$ 個`, show: val(`${p.n}*${NA}`, dec(N)), why: '$10^{23}$ 留在後面，只算前面的數字。', skill: sid('f.math.exponents') }],
      };
    }
    if (p.mode === 'n-mol')
      return {
        ...base,
        stem: `某容器裡有 $${dec(N)}${E23}$ 個 ${tex(p.f)} 分子，是幾莫耳？（$1$ 莫耳有 ${NA_TEX} 個）`,
        answer: p.n,
        traps: numberTraps(n, [
          { v: qMul(N, toQ(NA)), note: '用乘的了。問「有幾份 $6.02\\times10^{23}$」要用除的。', mistake: 'concept' },
          { v: qDiv(toQ(NA), N), note: '除反了。要用題目給的個數除以 $1$ 莫耳的個數。', mistake: 'concept' },
          { v: N, note: '這只是前面的數字，還沒除以 $6.02$。', mistake: 'careless' },
        ]),
        hints: ['先看題目給的是個數還是莫耳數。', '一莫耳有 $6.02\\times10^{23}$ 個，看題目的個數裡有幾份。', `兩邊的 $10^{23}$ 可以消掉，只剩 $${dec(N)}$ 和 $6.02$。`],
        steps: [{ do: `個數除以每莫耳的個數，$10^{23}$ 上下消掉，得到 $${p.n}$ 莫耳`, show: val(`${dec(N)}/${NA}`, p.n, '\\mathrm{mol}'), why: '看有幾份 $6.02\\times10^{23}$。', skill: sid('f.math.exponents') }],
      };
    const k = atomsOf(p.f)[p.e]!;
    const A = qMul(N, q(k));
    return {
      ...base,
      stem: `$${dec(g)}$ 公克的 ${tex(p.f)} 裡，大約有多少個 $\\mathrm{${p.e}}$ 原子？寫成 $\\square${E23}$ 個，$\\square$ 是多少？（$1$ 莫耳有 ${NA_TEX} 個；${massNote(p.f).slice(1)}`,
      answer: dec(A),
      traps: numberTraps(A, [
        { v: N, note: `這是分子的個數。一個分子裡有 $${k}$ 個 $\\mathrm{${p.e}}$，還要再乘。`, mistake: 'misread', skill: FORMULA },
        { v: qMul(n, q(k)), note: `這是 $\\mathrm{${p.e}}$ 原子的莫耳數，還沒換成個數。`, mistake: 'careless' },
        { v: qMul(N, q(Object.values(atomsOf(p.f)).reduce((a, b) => a + b, 0))), note: `這是所有原子的個數，題目只問 $\\mathrm{${p.e}}$。`, mistake: 'misread' },
        { v: qMul(qMul(g, toQ(NA)), q(k)), note: '直接用公克數去乘了。要先把質量換成莫耳。', mistake: 'concept' },
      ]),
      hints: [`題目給質量，問的是 $\\mathrm{${p.e}}$ 原子，不是分子。`, '路線是：質量 → 分子的莫耳數 → 原子的莫耳數 → 原子的個數。', `分子是 $${p.n}$ 莫耳，每個分子有 $${k}$ 個 $\\mathrm{${p.e}}$。`],
      steps: [...toMol, { do: `一個分子有 $${k}$ 個 $\\mathrm{${p.e}}$，所以乘 $${k}$`, show: val(`${p.n}*${k}`, dec(qMul(n, q(k))), '\\mathrm{mol}'), why: `看化學式裡 $\\mathrm{${p.e}}$ 右下角的數字，有好幾處就要加起來。`, skill: FORMULA }, { do: `乘 $6.02$ 換成個數，是 $${dec(A)}${E23}$ 個`, show: val(`${dec(qMul(n, q(k)))}*${NA}`, dec(A)), why: '$1$ 莫耳有 $6.02\\times10^{23}$ 個。' }],
    };
  },
  // 兩邊都換成「每 1 個分子」再比：不走 build 的路線。
  judge(p, candidate) {
    const v = parseNumber(candidate);
    if (!v) return false;
    const grams = qMul(toQ(p.n), m(p.f));
    if (p.mode === 'n-mol') return qEq(qDiv(grams, m(p.f)), v.value) && qEq(qMul(v.value, m(p.f)), grams);
    const perGram = qDiv(toQ(NA), m(p.f));
    return qEq(v.value, qMul(qMul(grams, perGram), q(p.mode === 'g-atoms' ? atomsOf(p.f)[p.e]! : 1)));
  },
});
export const MOLE: readonly GeneratorSpec[] = [molar, convert, particles];
