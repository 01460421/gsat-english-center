/** f.chem.redox 氧化數與氧化還原。build 用寫好的氧化數；judge 用「總和等於電荷」檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDecimal, qDiv, qEq, qMul, qSub, toQ } from '../../rational';
import { numberTraps, sid } from '../util';
import { SALTS, atomsOf, dec, isPoly, par, signed, tex, val } from './util';

const SKILL = sid('f.chem.redox');
const FORMULA = sid('f.chem.formula');
const INT = sid('f.math.integers');

interface Sp {
  f: string;
  /** 每種元素的氧化數。 */
  x: Record<string, number>;
}
const sp = (f: string, x: Record<string, number>): Sp => ({ f, x });
/** 常見酸根中間那個原子和它的氧化數。 */
const CENTRE: Readonly<Record<string, readonly [string, number]>> = { SO4: ['S', 6], NO3: ['N', 5], CO3: ['C', 4], PO4: ['P', 5] };
/** 1：單質與兩種元素；2：不帶電、三種元素或氧化數不常見；3：帶電的離子、過氧化物與氫化物。 */
const SPECIES: Readonly<Record<1 | 2 | 3, readonly Sp[]>> = {
  1: [
    ...['O2', 'N2', 'H2', 'Cl2', 'Na', 'Fe', 'Cu', 'S8', 'P4', 'Zn'].map((f) => sp(f, { [Object.keys(atomsOf(f))[0]!]: 0 })),
    sp('H2O', { H: 1, O: -2 }), sp('CO2', { C: 4, O: -2 }), sp('CO', { C: 2, O: -2 }), sp('SO2', { S: 4, O: -2 }), sp('SO3', { S: 6, O: -2 }), sp('NO', { N: 2, O: -2 }), sp('NO2', { N: 4, O: -2 }), sp('N2O', { N: 1, O: -2 }), sp('NH3', { N: -3, H: 1 }), sp('H2S', { H: 1, S: -2 }), sp('HCl', { H: 1, Cl: -1 }), sp('CH4', { C: -4, H: 1 }), sp('MnO2', { Mn: 4, O: -2 }), sp('SiO2', { Si: 4, O: -2 }), sp('P4O10', { P: 5, O: -2 }), sp('N2O5', { N: 5, O: -2 }), sp('CrO3', { Cr: 6, O: -2 }), sp('PbO2', { Pb: 4, O: -2 }), sp('Cu2O', { Cu: 1, O: -2 }), sp('SnCl4', { Sn: 4, Cl: -1 }),
    ...SALTS.filter((s) => !isPoly(s.c.f) && !isPoly(s.a.f) && s.f !== 'Li2S').map((s) => sp(s.f, { [s.c.f]: s.c.q, [s.a.f]: s.a.q })),
  ],
  2: [
    sp('KMnO4', { K: 1, Mn: 7, O: -2 }), sp('K2MnO4', { K: 1, Mn: 6, O: -2 }), sp('K2Cr2O7', { K: 1, Cr: 6, O: -2 }), sp('K2CrO4', { K: 1, Cr: 6, O: -2 }), sp('HNO3', { H: 1, N: 5, O: -2 }), sp('HNO2', { H: 1, N: 3, O: -2 }), sp('H2SO4', { H: 1, S: 6, O: -2 }), sp('H2SO3', { H: 1, S: 4, O: -2 }), sp('Na2SO3', { Na: 1, S: 4, O: -2 }), sp('H3PO4', { H: 1, P: 5, O: -2 }), sp('H3PO3', { H: 1, P: 3, O: -2 }), sp('HClO', { H: 1, Cl: 1, O: -2 }), sp('HClO4', { H: 1, Cl: 7, O: -2 }), sp('KClO3', { K: 1, Cl: 5, O: -2 }), sp('KClO4', { K: 1, Cl: 7, O: -2 }), sp('NaClO', { Na: 1, Cl: 1, O: -2 }), sp('HClO2', { H: 1, Cl: 3, O: -2 }), sp('HIO3', { H: 1, I: 5, O: -2 }), sp('KBrO3', { K: 1, Br: 5, O: -2 }), sp('KNO2', { K: 1, N: 3, O: -2 }), sp('K2SO3', { K: 1, S: 4, O: -2 }), sp('NaClO2', { Na: 1, Cl: 3, O: -2 }), sp('CaCO3', { Ca: 2, C: 4, O: -2 }), sp('NaHCO3', { Na: 1, H: 1, C: 4, O: -2 }), sp('H2C2O4', { H: 1, C: 3, O: -2 }), sp('Na2S2O3', { Na: 1, S: 2, O: -2 }), sp('KIO3', { K: 1, I: 5, O: -2 }), sp('NaNO2', { Na: 1, N: 3, O: -2 }), sp('CaSO4', { Ca: 2, S: 6, O: -2 }), sp('N2H4', { N: -2, H: 1 }), sp('C2H6', { C: -3, H: 1 }), sp('C2H4', { C: -2, H: 1 }),
    ...SALTS.filter((s) => s.c.f !== 'NH4' && CENTRE[s.a.f] !== undefined && !['CaCO3', 'CaSO4'].includes(s.f)).map((s) => sp(s.f, { [s.c.f]: s.c.q, [CENTRE[s.a.f]![0]]: CENTRE[s.a.f]![1], O: -2 })),
  ],
  3: [
    sp('MnO4^-', { Mn: 7, O: -2 }), sp('MnO4^2-', { Mn: 6, O: -2 }), sp('Cr2O7^2-', { Cr: 6, O: -2 }), sp('CrO4^2-', { Cr: 6, O: -2 }), sp('SO4^2-', { S: 6, O: -2 }), sp('SO3^2-', { S: 4, O: -2 }), sp('S2O3^2-', { S: 2, O: -2 }), sp('NO3^-', { N: 5, O: -2 }), sp('NO2^-', { N: 3, O: -2 }), sp('NH4^+', { N: -3, H: 1 }), sp('CO3^2-', { C: 4, O: -2 }), sp('C2O4^2-', { C: 3, O: -2 }), sp('PO4^3-', { P: 5, O: -2 }), sp('ClO^-', { Cl: 1, O: -2 }), sp('ClO2^-', { Cl: 3, O: -2 }), sp('ClO3^-', { Cl: 5, O: -2 }), sp('ClO4^-', { Cl: 7, O: -2 }), sp('IO3^-', { I: 5, O: -2 }), sp('HCO3^-', { H: 1, C: 4, O: -2 }), sp('HSO4^-', { H: 1, S: 6, O: -2 }), sp('HPO4^2-', { H: 1, P: 5, O: -2 }), sp('BrO3^-', { Br: 5, O: -2 }), sp('VO2^+', { V: 5, O: -2 }), sp('VO^2+', { V: 4, O: -2 }), 
    sp('H2O2', { H: 1, O: -1 }), sp('Na2O2', { Na: 1, O: -1 }), sp('BaO2', { Ba: 2, O: -1 }), sp('OF2', { O: 2, F: -1 }), sp('NaH', { Na: 1, H: -1 }), sp('CaH2', { Ca: 2, H: -1 }), sp('LiAlH4', { Li: 1, Al: 3, H: -1 }), sp('O2^2-', { O: -1 }),
  ],
};
const chargeOf = (f: string): number => {
  const c = /\^(\d*)([+-])$/.exec(f);
  return c ? Number(c[1] || 1) * (c[2] === '+' ? 1 : -1) : 0;
};
const RULE: Readonly<Record<string, string>> = { O: '$\\mathrm{O}$ 平常是 $-2$', H: '$\\mathrm{H}$ 和非金屬在一起時是 $+1$', F: '$\\mathrm{F}$ 在化合物裡一定是 $-1$', Na: '$\\mathrm{Na}$ 是第 $1$ 族，$+1$', K: '$\\mathrm{K}$ 是第 $1$ 族，$+1$', Li: '$\\mathrm{Li}$ 是第 $1$ 族，$+1$', Ca: '$\\mathrm{Ca}$ 是第 $2$ 族，$+2$', Ba: '$\\mathrm{Ba}$ 是第 $2$ 族，$+2$', Mg: '$\\mathrm{Mg}$ 是第 $2$ 族，$+2$', Al: '$\\mathrm{Al}$ 是 $+3$' };
const rule = (s: Sp, e: string): string => (e === 'H' && s.x[e] === -1 ? '$\\mathrm{H}$ 和活性大的金屬在一起時是 $-1$' : (e === 'O' && s.x[e] !== -2) || !RULE[e] ? `$\\mathrm{${e}}$ 是 $${signed(s.x[e]!)}$` : RULE[e]!);

interface Num {
  f: string;
  e: string;
  x: Record<string, number>;
}
const number = defineGenerator<Num>({
  skill: SKILL,
  family: 'ox-number',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const s = r.pick(SPECIES[level]);
    const els = Object.keys(s.x);
    // 第 2 級起不問只靠背的 O、H 與第 1、2 族；過氧化物、氫化物與 OF2 就是要問它。
    const odd = els.filter((e) => (e === 'O' && s.x[e] !== -2) || (e === 'H' && s.x[e] === -1));
    const ok = odd.length > 0 ? odd : level === 1 ? els : els.filter((e) => !RULE[e] && (level === 3 || !['Fe', 'Cu', 'Zn', 'Ag'].includes(e)));
    return { f: s.f, x: s.x, e: r.pick(ok) };
  },
  fallback: (level) => (level === 1 ? { ...sp('CO2', { C: 4, O: -2 }), e: 'C' } : level === 2 ? { ...sp('KMnO4', { K: 1, Mn: 7, O: -2 }), e: 'Mn' } : { ...sp('Cr2O7^2-', { Cr: 6, O: -2 }), e: 'Cr' }),
  build(p, level) {
    const at = atomsOf(p.f);
    const c = chargeOf(p.f);
    const n = at[p.e]!;
    const x = p.x[p.e]!;
    const others = Object.keys(at).filter((e) => e !== p.e);
    const single = others.length === 0;
    const sum = others.reduce((s, e) => s + p.x[e]! * at[e]!, 0);
    const expr = others.map((e) => `${par(p.x[e]!)}*${at[e]}`).join('+');
    const s: Sp = { f: p.f, x: p.x };
    return {
      kind: 'number',
      stem: `${tex(p.f)} 裡，$\\mathrm{${p.e}}$ 的氧化數是多少？（負的要寫負號）`,
      answer: String(x),
      traps: numberTraps(q(x), [
        { v: q(-x), note: '數字對，正負號相反。全部加起來要等於整個粒子的電荷，再代回去看看。', mistake: 'calculation', skill: INT },
        { v: n > 1 && !single ? q(c - sum) : null, note: `這是 $${n}$ 個 $\\mathrm{${p.e}}$ 合起來的，還要除以 $${n}$。`, mistake: 'careless' },
        { v: c !== 0 && !single ? q(-sum, n) : null, note: '總和設成 $0$ 了。離子的總和要等於它帶的電荷。', mistake: 'concept' },
        { v: !single && others.some((e) => at[e]! > 1) ? q(c - others.reduce((t, e) => t + p.x[e]!, 0), n) : null, note: '其他原子的個數沒有乘進去。', mistake: 'careless', skill: FORMULA },
        { v: p.e === 'O' && x === -1 ? q(-2) : null, note: '過氧化物裡有 $\\mathrm{O-O}$ 鍵，$\\mathrm{O}$ 是例外。用總和檢查就會發現不是 $-2$。', mistake: 'concept' },
      ]),
      hints: [single && c === 0 ? '這裡只有一種元素，而且不帶電。' : c === 0 ? '先看這個粒子帶不帶電。不帶電時，全部氧化數加起來是 $0$。' : `先看右上角：這個離子的電荷是 $${signed(c)}$，全部氧化數加起來就是它。`, single ? '同一種原子平分整個粒子的電荷。' : `先寫下比較確定的：${others.map((e) => rule(s, e)).join('；')}。`, single ? `把電荷 $${c}$ 平分給 $${n}$ 個原子。` : `其他原子合起來是 $${sum}$，$${n}$ 個 $\\mathrm{${p.e}}$ 要補到 $${c}$。`],
      steps: single
        ? [{ do: `$${n}$ 個一樣的原子平分電荷 $${c}$，每個是 $${x}$`, show: val(`${par(c)}/${n}`, String(x)), why: c === 0 ? '單質裡沒有誰搶走誰的電子，所以是 $0$。' : '每個原子的情況一樣。' }]
        : [
            { do: `先寫確定的：${others.map((e) => rule(s, e)).join('；')}`, show: val(expr, String(sum)), why: '乘上各自的個數，再加起來。', skill: FORMULA },
            { do: `全部加起來要等於 $${c}$，算出 $\\mathrm{${p.e}}$ 的部分`, show: val(`${par(c)}-${par(sum)}`, String(c - sum)), why: c === 0 ? '這個粒子不帶電。' : '離子的總和等於它帶的電荷。', skill: INT },
            { do: `除以 $${n}$ 個，$\\mathrm{${p.e}}$ 的氧化數是 $${signed(x)}$`.replace('+0', '0'), show: val(`${par(c - sum)}/${n}`, String(x)), why: '同一種原子平均分。' },
          ],
      seconds: level === 1 ? 35 : level === 2 ? 50 : 60,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    // 候選值放回去，每個原子一個一個加，總和要等於電荷。
    let left = q(chargeOf(p.f));
    for (const [e, n] of Object.entries(atomsOf(p.f))) for (let i = 0; i < n; i++) left = qSub(left, e === p.e ? v : q(p.x[e]!));
    return left.n === 0n;
  },
});

/** 同一種元素、氧化數不同的常見形式。1 簡單；2、3 含氧酸根與離子。 */
const FORMS: readonly { e: string; level: 1 | 2; list: readonly (readonly [string, number])[] }[] = [
  { e: 'N', level: 1, list: [['N2', 0], ['NH3', -3], ['NO', 2], ['NO2', 4]] }, { e: 'S', level: 1, list: [['S8', 0], ['H2S', -2], ['SO2', 4], ['SO3', 6]] }, { e: 'C', level: 1, list: [['CO', 2], ['CO2', 4], ['CH4', -4]] }, { e: 'Fe', level: 1, list: [['Fe', 0], ['Fe^2+', 2], ['Fe^3+', 3]] }, { e: 'Cu', level: 1, list: [['Cu', 0], ['Cu2O', 1], ['Cu^2+', 2]] }, { e: 'Cl', level: 1, list: [['Cl2', 0], ['Cl^-', -1]] }, { e: 'Zn', level: 1, list: [['Zn', 0], ['Zn^2+', 2]] }, { e: 'Al', level: 1, list: [['Al', 0], ['Al^3+', 3], ['Al2O3', 3]] }, { e: 'Mg', level: 1, list: [['Mg', 0], ['MgO', 2]] }, { e: 'O', level: 1, list: [['O2', 0], ['H2O', -2]] }, { e: 'Ag', level: 1, list: [['Ag', 0], ['Ag^+', 1]] }, { e: 'H', level: 1, list: [['H2', 0], ['H^+', 1], ['H2O', 1]] }, { e: 'I', level: 1, list: [['I2', 0], ['I^-', -1]] }, { e: 'Br', level: 1, list: [['Br2', 0], ['Br^-', -1]] }, { e: 'Na', level: 1, list: [['Na', 0], ['NaCl', 1]] },
  { e: 'Mn', level: 2, list: [['MnO4^-', 7], ['MnO4^2-', 6], ['MnO2', 4], ['Mn^2+', 2]] }, { e: 'Cr', level: 2, list: [['Cr2O7^2-', 6], ['CrO4^2-', 6], ['Cr^3+', 3]] }, { e: 'N', level: 2, list: [['NO3^-', 5], ['HNO3', 5], ['NO2^-', 3], ['NO2', 4], ['NO', 2], ['N2', 0], ['NH4^+', -3], ['N2H4', -2]] }, { e: 'S', level: 2, list: [['SO4^2-', 6], ['H2SO4', 6], ['SO3^2-', 4], ['S2O3^2-', 2], ['SO2', 4], ['S8', 0], ['H2S', -2]] }, { e: 'Cl', level: 2, list: [['ClO^-', 1], ['ClO3^-', 5], ['ClO4^-', 7], ['Cl2', 0], ['Cl^-', -1]] }, { e: 'C', level: 2, list: [['C2O4^2-', 3], ['H2C2O4', 3], ['CO2', 4], ['CO', 2]] }, { e: 'O', level: 2, list: [['H2O2', -1], ['O2', 0], ['H2O', -2]] }, { e: 'I', level: 2, list: [['IO3^-', 5], ['I2', 0], ['I^-', -1]] },
];
/** 前後兩種形式的每一種搭配各占一份。 */
const PAIRS = FORMS.flatMap((g) => g.list.flatMap((from) => g.list.filter((to) => to[1] !== from[1]).map((to) => ({ e: g.e, level: g.level, from, to }))));
interface Change {
  e: string;
  from: string;
  to: string;
  a: number;
  b: number;
  /** 第 3 級：莫耳數，求電子的莫耳數。 */
  n: string;
}
const change = defineGenerator<Change>({
  skill: SKILL,
  family: 'electron-change',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const { e, from, to } = r.pick(PAIRS.filter((x) => x.level === (level === 1 ? 1 : 2)));
    const n = level === 3 ? r.pick(['0.1', '0.2', '0.25', '0.5', '0.4', '2', '3', '1.5']) : '1';
    return { e, from: from[0], to: to[0], a: from[1], b: to[1], n };
  },
  fallback: (level) => (level === 1 ? { e: 'Fe', from: 'Fe', to: 'Fe^3+', a: 0, b: 3, n: '1' } : { e: 'Cr', from: 'Cr2O7^2-', to: 'Cr^3+', a: 6, b: 3, n: level === 3 ? '0.1' : '1' }),
  build(p, level) {
    const up = p.b > p.a;
    const d = Math.abs(p.b - p.a);
    const k = atomsOf(p.from)[p.e]!;
    const say = (v: number): string => (v === 0 ? '0' : signed(v));
    const first = { do: `$\\mathrm{${p.e}}$ 的氧化數：${tex(p.from)} 裡是 $${say(p.a)}$，${tex(p.to)} 裡是 $${say(p.b)}$`, why: '用「全部加起來等於電荷」各算一次。' };
    const second = { do: `氧化數${up ? '變大' : '變小'}，差多少就是電子的數目`, show: val(up ? `${p.b}-${par(p.a)}` : `${p.a}-${par(p.b)}`, String(d)), why: up ? '電子帶負電，少了電子，氧化數才會變大。' : '電子帶負電，多了電子，氧化數才會變小。', skill: INT };
    if (level === 3) {
      const per = d * k;
      const ans = qMul(toQ(p.n), q(per));
      return {
        kind: 'number',
        stem: `某反應裡，$${p.n}$ 莫耳的 ${tex(p.from)} 全部變成 ${tex(p.to)}，只有 $\\mathrm{${p.e}}$ 的氧化數改變。一共${up ? '失去' : '得到'}幾莫耳的電子？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: k > 1 ? qMul(toQ(p.n), q(d)) : null, note: `一個 ${tex(p.from)} 裡有 $${k}$ 個 $\\mathrm{${p.e}}$，每個都要算。`, mistake: 'misread', skill: FORMULA },
          { v: q(per), note: `這是 $1$ 莫耳的量，題目是 $${p.n}$ 莫耳。`, mistake: 'misread' },
          { v: qMul(toQ(p.n), q(Math.abs(p.a) * k)), note: '直接用了原來的氧化數。要用前後的差。', mistake: 'concept' },
          { v: qDecimal(qDiv(toQ(p.n), q(per)), 3) === null ? null : qDiv(toQ(p.n), q(per)), note: '用除的了。每一個粒子轉移好幾個電子，電子的莫耳數比較多。', mistake: 'concept' },
        ]),
        hints: [`先求 $\\mathrm{${p.e}}$ 反應前、後的氧化數。`, '氧化數差多少，每個原子就轉移幾個電子；再看一個粒子裡有幾個這種原子。', `氧化數從 $${say(p.a)}$ 變成 $${say(p.b)}$，每個 ${tex(p.from)} 有 $${k}$ 個 $\\mathrm{${p.e}}$。`],
        steps: [first, second, { do: '乘原子的個數，再乘莫耳數', show: val(`${d}*${k}*${p.n}`, dec(ans), '\\mathrm{mol}'), why: `每個 ${tex(p.from)} 有 $${k}$ 個 $\\mathrm{${p.e}}$。`, skill: FORMULA }],
        seconds: 80,
      };
    }
    const T = (ox: boolean, lose: boolean, m: number): string => `$\\mathrm{${p.e}}$ ${ox ? '被氧化' : '被還原'}，每個原子${lose ? '失去' : '得到'} $${m}$ 個電子`;
    const other = Math.abs(p.a + p.b) !== d && p.a + p.b !== 0 ? Math.abs(p.a + p.b) : d + 1;
    return {
      kind: 'single',
      stem: `某反應裡，${tex(p.from)} 變成 ${tex(p.to)}。關於 $\\mathrm{${p.e}}$，哪一個說法正確？`,
      correct: { text: T(up, up, d), note: `氧化數從 $${say(p.a)}$ 變成 $${say(p.b)}$，${up ? '變大是失去電子，叫做氧化' : '變小是得到電子，叫做還原'}。` },
      wrong: [
        { text: T(!up, !up, d), note: `方向反了。氧化數${up ? '變大是氧化' : '變小是還原'}。`, mistake: 'concept' },
        { text: T(up, !up, d), note: `${up ? '氧化是失去電子，不是得到' : '還原是得到電子，不是失去'}。`, mistake: 'concept' },
        { text: T(up, up, other), note: '方向對，但數目不對。電子數是氧化數前後的差，注意負數要相減。', mistake: 'calculation', skill: INT },
      ],
      hints: [`先求 $\\mathrm{${p.e}}$ 在兩種物質裡的氧化數。`, '電子帶負電：失去電子，氧化數變大；得到電子，氧化數變小。', `氧化數從 $${say(p.a)}$ 變成 $${say(p.b)}$，看是變大還是變小、差多少。`],
      steps: [first, second, { do: `所以 ${T(up, up, d)}`, why: up ? '失去電子叫做氧化。' : '得到電子叫做還原。' }],
      seconds: level === 1 ? 45 : 60,
    };
  },
  judge(p, candidate) {
    // 由化學式與電荷重算氧化數，不用表裡寫的數字。
    const ox = (f: string): number => {
      const at = atomsOf(f);
      const rest = Object.entries(at).filter(([e]) => e !== p.e);
      const known: Record<string, number> = { O: -2, H: 1, Cl: -1 };
      return (chargeOf(f) - rest.reduce((s, [e, n]) => s + known[e]! * n, 0)) / at[p.e]!;
    };
    const move = ox(p.to) - ox(p.from);
    const v = parseNumber(candidate);
    if (v) return qEq(v.value, qMul(toQ(p.n), q(Math.abs(move) * atomsOf(p.from)[p.e]!)));
    const m = /被(氧化|還原)，每個原子(失去|得到) \$(\d+)\$/.exec(candidate);
    return !!m && (m[1] === '氧化') === move > 0 && (m[2] === '失去') === move > 0 && Number(m[3]) === Math.abs(move);
  },
});
export const REDOX: readonly GeneratorSpec[] = [number, change];
