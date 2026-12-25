/** f.chem.formula 由離子寫化學式、從化學式數原子。judge：窮舉離子個數找電中性；把化學式攤平成一個一個原子來數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { ANIONS, CATIONS, SALTS, atomsOf, ionText, isPoly, joinIons, neutral, par, rawTex, saltName, tex, textTraps, val, type Ion } from './util';

const SKILL = sid('f.chem.formula');
const VAL = sid('f.chem.valence');

interface Salt {
  c: number;
  a: number;
  named: boolean;
}
const pick = (p: Salt): { c: Ion; a: Ion } => ({ c: CATIONS[p.c]!, a: ANIONS[p.a]! });
const writeIonic = defineGenerator<Salt>({
  skill: SKILL,
  family: 'write-ionic',
  version: 1,
  source: 'calc',
  draw(r, level) {
    // 純文字的 NaNO3 會被檢查當成程式錯誤值 NaN，這一個不出。
    const s = r.pick(SALTS.filter((x) => x.f !== 'NaNO3'));
    const poly = isPoly(s.c.f) || isPoly(s.a.f);
    const bracket = s.f.includes('(');
    if (level === 1 ? poly : level === 2 ? !poly || r.next() < (bracket ? 0 : 0.5) : !bracket && s.c.q < 2) return null;
    return { c: CATIONS.indexOf(s.c), a: ANIONS.indexOf(s.a), named: level === 3 };
  },
  fallback: (level) => (level === 1 ? { c: 11, a: 4, named: false } : { c: 11, a: 8, named: level === 3 }),
  build(p) {
    const { c, a } = pick(p);
    const { m, n, f } = neutral(c, a);
    const [cq, aq] = [c.q, -a.q];
    const many = [...(m > 1 && isPoly(c.f) ? [c] : []), ...(n > 1 && isPoly(a.f) ? [a] : [])];
    const steps: Step[] = [
      { do: `寫出兩種離子：${tex(ionText(c))} 和 ${tex(ionText(a))}`, why: `${c.name}帶 $+${cq}$，${a.name}帶 $${a.q}$。`, skill: VAL },
      { do: `找最小的個數，讓正負電抵消：陽離子 $${m}$ 個、陰離子 $${n}$ 個`, show: val(`${m}*${cq}+${n}*${par(a.q)}`, '0'), why: '化合物整個不帶電，正電總和要等於負電總和。' },
      { do: `把個數寫在右下角，$1$ 不寫：**${tex(f)}**，打字時寫 ${f}`, why: many.length > 0 ? `${many.map((x) => tex(x.f)).join('、')} 是一整團原子，超過 $1$ 個時要用括號包起來。` : '個數寫在元素符號的右下角，電荷不寫進化學式。' },
    ];
    return {
      kind: 'text',
      stem: `${p.named ? `寫出**${saltName(c, a)}**的化學式` : `${c.name} ${tex(ionText(c))} 和${a.name} ${tex(ionText(a))} 結合成化合物，寫出它的化學式`}。（數字直接打在後面，例如 H2O、Ca(OH)2）`,
      case_sensitive: true,
      accepted: [f, ...(a.f === 'CH3COO' ? [joinIons(c, { ...a, f: 'C2H3O2' }, m, n), joinIons(c, { ...a, f: 'CH3CO2' }, m, n)] : [])],
      traps: textTraps([f], [
        ...(c.q !== -a.q ? [{ v: joinIons(c, a, n, m), note: `兩個個數寫反了。這樣正電是 $${n * cq}$、負電是 $${m * aq}$，沒有抵消。`, mistake: 'concept' as const }] : []),
        ...(cq > 1 && cq === aq ? [{ v: joinIons(c, a, aq, cq), note: '電荷有抵消，但沒有化成最小的整數比。離子化合物的化學式要寫最簡單的比。', mistake: 'careless' as const }] : []),
        ...(many.length > 0 ? [{ v: f.replace(/[()]/g, ''), note: '少了括號。沒有括號時，右下角的數字只管到前面那一個元素。', mistake: 'concept' as const }] : []),
        ...(m * n > 1 ? [{ v: joinIons(c, a, 1, 1), note: `只各寫一個時，正電 $${cq}$、負電 $${aq}$，沒有抵消。`, mistake: 'concept' as const, skill: VAL }] : []),
      ]),
      hints: [p.named ? '名稱前半是陰離子，後半是陽離子；化學式的順序通常相反。' : '先看兩種離子各帶多少電荷。', '化合物不帶電：正電的總和要等於負電的總和。', `正電一次給 $${cq}$、負電一次給 $${aq}$，找兩個數最小的公倍數。`],
      steps,
      seconds: p.named ? 60 : 40,
    };
  },
  judge(p, candidate) {
    const { c, a } = pick(p);
    // 由少到多窮舉個數，第一組電中性的就是最簡整數比。
    for (let total = 2; total <= 12; total++)
      for (let m = 1; m < total; m++) {
        const n = total - m;
        if (m * c.q + n * a.q !== 0) continue;
        const want: Record<string, number> = {};
        for (const [ion, k] of [[c, m], [a, n]] as const) for (const [e, x] of Object.entries(atomsOf(ion.f))) want[e] = (want[e] ?? 0) + x * k;
        const got = atomsOf(candidate);
        const keys = new Set([...Object.keys(want), ...Object.keys(got)]);
        return [...keys].every((e) => want[e] === got[e]);
      }
    return false;
  },
});

const MOLECULES = ['H2O', 'CO2', 'NH3', 'CH4', 'H2O2', 'N2O4', 'SO3', 'P4O10', 'HNO3', 'H2SO4', 'H3PO4', 'C2H6', 'C3H8', 'C2H5OH', 'CH3COOH', 'C6H12O6', 'C12H22O11', 'CO(NH2)2', 'KMnO4', 'K2Cr2O7', 'NaHCO3', 'Na2S2O3', 'H2CO3', 'N2H4', 'C6H6'] as const;
const HYDRATES = ['CuSO4.5H2O', 'Na2CO3.10H2O', 'FeCl3.6H2O', 'Na2SO4.10H2O', 'ZnSO4.7H2O', 'MgCl2.6H2O', 'CaSO4.2H2O', 'MgSO4.7H2O', 'FeSO4.7H2O', 'CoCl2.6H2O', 'BaCl2.2H2O', 'H2C2O4.2H2O', 'Na2S2O3.5H2O'] as const;
interface Count {
  f: string;
  /** 元素；空字串是問全部原子。 */
  e: string;
  k: number;
}
/** 把化學式攤平：Ca(OH)2 → Ca O H O H，再一個一個數。 */
function flat(f: string): string[] {
  let s = f
    .split('.')
    .map((p) => p.replace(/^(\d+)(.*)$/, '($2)$1'))
    .join('');
  while (s.includes('(')) s = s.replace(/\(([^()]*)\)(\d*)/, (_, inner: string, n: string) => inner.replace(/([A-Z][a-z]?)(?!\d|[a-z])/g, '$11').repeat(Number(n || 1)));
  return [...s.matchAll(/([A-Z][a-z]?)(\d*)/g)].flatMap((m) => Array.from({ length: Number(m[2] || 1) }, () => m[1]!));
}
const countAtoms = defineGenerator<Count>({
  skill: SKILL,
  family: 'count-atoms',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const f = level === 3 ? r.pick(HYDRATES) : level === 1 ? r.pick([...MOLECULES.filter((x) => !x.includes('(')), ...SALTS.map((s) => s.f).filter((x) => !x.includes('('))]) : r.pick([...SALTS.map((s) => s.f).filter((x) => x.includes('(')), 'CO(NH2)2', ...MOLECULES.filter((x) => Object.keys(atomsOf(x)).length > 2)]);
    const els = Object.keys(atomsOf(f));
    const e = r.pick([...els, '']);
    const k = level === 1 ? 1 : r.int(level === 2 ? 1 : 2, level === 2 ? 4 : 5);
    if (level === 2 && k === 1 && !f.includes('(')) return null;
    return { f, e, k };
  },
  fallback: (level) => (level === 1 ? { f: 'C6H12O6', e: 'H', k: 1 } : level === 2 ? { f: 'Al2(SO4)3', e: 'O', k: 2 } : { f: 'CuSO4.5H2O', e: 'O', k: 2 }),
  build(p, level) {
    const at = atomsOf(p.f);
    const one = p.e === '' ? Object.values(at).reduce((x, y) => x + y, 0) : at[p.e]!;
    const ans = one * p.k;
    const what = p.e === '' ? '原子' : `$\\mathrm{${p.e}}$ 原子`;
    const [salt, water] = p.f.split('.') as [string, string?];
    const waters = water === undefined ? 0 : Number(/^\d+/.exec(water)?.[0] ?? 1);
    const inWater = p.e === '' ? 3 : p.e === 'H' ? 2 : p.e === 'O' ? 1 : 0;
    const dry = one - waters * inWater;
    const group = /\((\w+)\)(\d+)/.exec(salt);
    // 這個元素在化學式裡一處一處的個數。
    const spots = [...p.f.matchAll(/([A-Z][a-z]?)(\d*)/g)].filter((m) => m[1] === p.e).map((m) => Number(m[2] || 1));
    const steps: Step[] = [];
    if (p.e === '') steps.push({ do: '每種元素的個數加起來', show: val(Object.values(at).join('+'), String(one)), why: `${Object.entries(at).map(([e, n]) => `$\\mathrm{${e}}$ 有 $${n}$ 個`).join('、')}。` });
    else if (water !== undefined && inWater > 0) steps.push({ do: '中間點的前面和後面分開數，再加起來', show: val(`${dry}+${waters}*${inWater}`, String(one)), why: `$${waters}$ 個水分子都算在裡面，水前面的 $${waters}$ 管整個 $\\mathrm{H_2O}$。` });
    else if (group && atomsOf(group[1]!)[p.e]) {
      const inside = atomsOf(group[1]!)[p.e]!;
      const outside = one - inside * Number(group[2]);
      steps.push({ do: '括號裡的個數乘括號外的數字', show: val(`${inside}*${group[2]}${outside > 0 ? `+${outside}` : ''}`, String(one)), why: `括號外的 $${group[2]}$ 管括號裡每一個原子。` });
    } else steps.push({ do: `${tex(p.f)} 裡，$\\mathrm{${p.e}}$ 出現的次數加起來是 $${one}$`, ...(spots.length > 1 && { show: val(spots.join('+'), String(one)) }), why: '符號右下角的數字是個數；沒寫就是 $1$ 個。' });
    steps.push(p.k > 1 ? { do: `有 $${p.k}$ 個 ${tex(p.f)}，再乘 $${p.k}$`, show: val(`${one}*${p.k}`, String(ans)), why: '前面的數字管整個化學式。' } : { do: `題目問 $1$ 個 ${tex(p.f)}，所以一共有 $${ans}$ 個`, show: val(`1*${one}`, String(ans)), why: '再數一次，確認沒有漏掉沒寫數字的原子。' });
    const noGroup = group ? Object.entries(atomsOf(salt.replace(/[()]/g, '').replace(new RegExp(`${group[1]}${group[2]}`), group[1]!))).reduce((x, [e, n]) => x + (p.e === '' || e === p.e ? n : 0), 0) : null;
    return {
      kind: 'number',
      stem: `$${p.k}$ 個 ${tex(p.f)} 裡，一共有幾個${p.e === '' ? '' : ' '}${what}？`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: p.k > 1 ? q(one) : null, note: `這是 $1$ 個 ${tex(p.f)} 裡的數目，題目問 $${p.k}$ 個。`, mistake: 'misread' },
        { v: noGroup === null ? null : q((noGroup + (one - dry)) * p.k), note: '括號外的數字沒有乘進去，它管括號裡的每一個原子。', mistake: 'concept' },
        { v: water === undefined || inWater === 0 ? null : q(dry * p.k), note: '漏掉結晶水。中間點後面的水也是化學式的一部分。', mistake: 'misread' },
        { v: water === undefined || inWater === 0 || waters === 1 ? null : q((dry + inWater) * p.k), note: `水只算了 $1$ 個，前面的 $${waters}$ 要乘進去。`, mistake: 'concept' },
        { v: p.e === '' ? q(Object.keys(at).length) : null, note: '這是元素的種類數，不是原子的個數。', mistake: 'misread' },
        { v: p.e !== '' ? q(Object.values(at).reduce((x, y) => x + y, 0) * p.k) : null, note: `這是全部原子的數目，題目只問 $\\mathrm{${p.e}}$。`, mistake: 'misread' },
      ]),
      hints: [p.e === '' ? '先看化學式裡有哪幾種元素，一種一種數。' : `先把化學式裡每一個 $\\mathrm{${p.e}}$ 圈起來${p.e.length === 1 ? '，別和其他開頭相同的符號弄混' : ''}。`, water !== undefined ? '中間的點代表兩部分合在一起；水前面的數字管整個水分子。' : '右下角的數字只管緊鄰的那個符號；如果前面是括號，就管整個括號。', p.k > 1 ? `先算 $1$ 個 $\\mathrm{${rawTex(p.f)}}$ 的，再乘 $${p.k}$。` : '沒寫數字的就是 $1$ 個，也要算進去。'],
      steps,
      seconds: level === 1 ? 25 : level === 2 ? 40 : 60,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate);
    const list = flat(p.f).filter((x) => p.e === '' || x === p.e);
    return v !== null && v.value.d === 1n && Number(v.value.n) === list.length * p.k;
  },
});
export const FORMULA: readonly GeneratorSpec[] = [writeIonic, countAtoms];
