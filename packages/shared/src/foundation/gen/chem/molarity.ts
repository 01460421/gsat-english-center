/** f.chem.molarity 體積莫耳濃度、配製、稀釋與離子濃度。judge 用溶質的毫莫耳數前後相等來檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qCmp, qDecimal, qDiv, qEq, qMul, qSub, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { atomsOf, dec, massExpr, massNote, massOf, rawTex, tex, val } from './util';

const SKILL = sid('f.chem.molarity');
const MOLE = sid('f.chem.mole');
const PCT = sid('f.chem.mass-percent');
const MOL = '\\mathrm{mol}';
const CM = '\\mathrm{M}';
const neat = (...v: Q[]): boolean => v.every((x) => x.n > 0n && qDecimal(x, 3) !== null);
const VOLS = [50, 100, 125, 200, 250, 400, 500, 800, 1000, 2000] as const;
const SOLUTES = ['NaOH', 'NaCl', 'KNO3', 'CuSO4', 'HNO3', 'H2SO4', 'C6H12O6', 'AgNO3', 'CaCl2', 'KOH', 'Na2CO3', 'HCl'] as const;
/** 接近真實的市售或實驗室溶液：重量百分率、密度。 */
const STOCK = [['H2SO4', '98', '1.84'], ['H2SO4', '49', '1.4'], ['H2SO4', '24.5', '1.2'], ['H2SO4', '9.8', '1.1'], ['HCl', '36.5', '1.18'], ['HCl', '18.25', '1.1'], ['HNO3', '63', '1.38'], ['HNO3', '31.5', '1.2'], ['HNO3', '12.6', '1.1'], ['NaOH', '20', '1.2'], ['NaOH', '10', '1.1'], ['NaOH', '40', '1.4'], ['KOH', '28', '1.25'], ['CH3COOH', '30', '1.04']] as const;

interface Prep {
  f: string;
  mode: 'mol' | 'gram' | 'weigh' | 'stock';
  /** 莫耳濃度與體積（mL）。 */
  c: string;
  v: number;
  pct: string;
  d: string;
}
const prepare = defineGenerator<Prep>({
  skill: SKILL,
  family: 'prepare',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 3) {
      const [f, pct, d] = r.pick(STOCK);
      const c = qDiv(qMul(q(10), qMul(toQ(pct), toQ(d))), toQ(String(massOf(f))));
      const v = r.pick([5, 10, 20, 25, 40, 50, 100, 200, 250, 1000]);
      return qDecimal(c, 2) === null ? null : { f, mode: 'stock', c: dec(c), v, pct, d };
    }
    const f = r.pick(SOLUTES);
    const v = r.pick(VOLS);
    const c = r.pick(['0.1', '0.2', '0.25', '0.4', '0.5', '0.8', '1', '1.5', '2', '3']);
    const n = qDiv(qMul(toQ(c), q(v)), q(1000));
    if (v === 1000 || !neat(n) || (level === 2 && !neat(qMul(n, toQ(String(massOf(f))))))) return null;
    return { f, mode: level === 1 ? 'mol' : r.pick(['gram', 'weigh'] as const), c, v, pct: '', d: '' };
  },
  fallback: (level) => (level === 3 ? { f: 'H2SO4', mode: 'stock', c: '18.4', v: 50, pct: '98', d: '1.84' } : { f: 'NaOH', mode: level === 1 ? 'mol' : 'gram', c: '0.5', v: 200, pct: '', d: '' }),
  build(p, level) {
    const c = toQ(p.c);
    const L = q(p.v, 1000);
    const n = qMul(c, L);
    const M = toQ(String(massOf(p.f)));
    const g = qMul(n, M);
    const toL = { do: '毫升換成公升', show: val(`${p.v}/1000`, dec(L), '\\mathrm{L}'), why: '$1\\ \\mathrm{M}$ 是每公升有 $1$ 莫耳，所以體積要用公升。', skill: sid('f.phy.units') };
    if (p.mode === 'stock') {
      const per = qMul(toQ(p.d), q(1000));
      const sol = qDiv(qMul(per, toQ(p.pct)), q(100));
      const whole = p.v === 1000;
      const ans = whole ? c : n;
      return {
        kind: 'number',
        stem: `某瓶 ${tex(p.f)} 溶液，質量百分濃度是 $${p.pct}\\%$，密度是 $${p.d}\\ \\mathrm{g/mL}$。${whole ? '它的體積莫耳濃度是多少 $\\mathrm{M}$？' : `取出 $${p.v}$ 毫升，裡面有幾莫耳的 ${tex(p.f)}？`}${massNote(p.f)}`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: qDiv(ans, toQ(p.d)), note: '沒有用到密度，等於把 $1$ 毫升溶液當成 $1$ 公克。', mistake: 'concept' },
          { v: qDiv(qMul(ans, q(100)), toQ(p.pct)), note: '沒有乘百分率。溶液的質量不全是溶質。', mistake: 'concept', skill: PCT },
          { v: qMul(ans, M), note: '這是溶質的公克數，還沒換成莫耳。', mistake: 'careless', skill: MOLE },
          { v: whole ? null : c, note: `這是整瓶的濃度，題目問 $${p.v}$ 毫升裡有幾莫耳。`, mistake: 'misread' },
        ]),
        hints: ['先假裝手上有 $1$ 公升的溶液，一步一步換。', '體積乘密度得到溶液質量，再乘百分率得到溶質質量，最後換成莫耳。', `$1$ 公升的溶液重 $${dec(per)}$ 公克，溶質占 $${p.pct}\\%$。`],
        steps: [
          { do: '$1$ 公升溶液的質量', show: val(`1000*${p.d}`, dec(per), '\\mathrm{g}'), why: '密度告訴我們每 $1$ 毫升有幾公克。', skill: sid('f.phy.density-pressure') },
          { do: '其中溶質的質量', show: val(`${dec(per)}*${p.pct}/100`, dec(sol), '\\mathrm{g}'), why: '百分率是溶質占溶液的部分。', skill: PCT },
          { do: `換成莫耳，就是 $1$ 公升裡的莫耳數，濃度 $${p.c}\\ ${CM}$`, show: val(`${dec(sol)}/(${massExpr(p.f)})`, p.c, CM), why: `莫耳質量是 $${dec(M)}$。`, skill: MOLE },
          ...(whole ? [] : [{ do: `取出 $${p.v}$ 毫升，乘公升數`, show: val(`${p.c}*${p.v}/1000`, dec(n), MOL), why: '濃度乘體積等於莫耳數；體積用公升。' }]),
        ],
        seconds: 120,
      };
    }
    if (p.mode === 'weigh')
      return {
        kind: 'number',
        stem: `要配製 $${p.v}$ 毫升、$${p.c}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，需要幾公克的 ${tex(p.f)}？${massNote(p.f)}`,
        answer: dec(g),
        traps: numberTraps(g, [
          { v: qMul(qMul(c, q(p.v)), M), note: '毫升沒有換成公升，多了 $1000$ 倍。', mistake: 'careless', skill: sid('f.phy.units') },
          { v: qMul(c, M), note: '這是配 $1$ 公升要用的量，體積還沒算進去。', mistake: 'misread' },
          { v: n, note: '這是莫耳數，題目問公克。', mistake: 'misread', skill: MOLE },
        ]),
        hints: ['先算這杯溶液裡要有幾莫耳的溶質。', '莫耳數＝濃度乘公升數；質量＝莫耳數乘莫耳質量。', `要有 $${dec(n)}$ 莫耳，莫耳質量是 $${dec(M)}$。`],
        steps: [toL, { do: '濃度乘體積，得到莫耳數', show: val(`${p.c}*${dec(L)}`, dec(n), MOL), why: '每公升有幾莫耳，乘有幾公升。' }, { do: '乘莫耳質量', show: val(`${dec(n)}*(${massExpr(p.f)})`, dec(g), '\\mathrm{g}'), why: `莫耳質量是 $${dec(M)}$。`, skill: MOLE }],
        seconds: 75,
      };
    const grams = p.mode === 'gram';
    return {
      kind: 'number',
      stem: `把 $${grams ? dec(g) : dec(n)}$ ${grams ? '公克' : '莫耳'}的 ${tex(p.f)} 溶在水裡，配成 $${p.v}$ 毫升的溶液。體積莫耳濃度是多少 $${CM}$？${grams ? massNote(p.f) : ''}`,
      answer: p.c,
      traps: numberTraps(c, [
        { v: grams ? qDiv(g, L) : null, note: '用公克去除了。濃度要用莫耳數，先除以莫耳質量。', mistake: 'concept', skill: MOLE },
        { v: qDiv(n, q(p.v)), note: '毫升沒有換成公升。', mistake: 'careless', skill: sid('f.phy.units') },
        { v: n, note: `這是莫耳數，還沒除以體積。`, mistake: 'careless' },
        { v: qMul(n, L), note: '用乘的了。濃度是每公升有幾莫耳，要用除的。', mistake: 'concept' },
      ]),
      hints: ['先看體積的單位是毫升還是公升。', '體積莫耳濃度＝溶質的莫耳數除以溶液的公升數。', `溶質是 $${dec(n)}$ 莫耳，溶液是 $${dec(L)}$ 公升，只差一步除法。`],
      steps: [...(grams ? [{ do: '質量換成莫耳', show: val(`${dec(g)}/(${massExpr(p.f)})`, dec(n), MOL), why: `莫耳質量是 $${dec(M)}$。`, skill: MOLE }] : []), toL, { do: '莫耳數除以公升數', show: val(`${dec(n)}/${dec(L)}`, p.c, CM), why: '算出來就是每 $1$ 公升裡有幾莫耳。' }],
      seconds: level === 1 ? 45 : 75,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const M = toQ(String(massOf(p.f)));
    const mmol = qMul(toQ(p.c), q(p.v));
    if (p.mode === 'weigh') return qEq(qDiv(qMul(v, q(1000)), M), mmol);
    // 濃溶液：把莫耳數換回溶液質量，除以體積要等於密度。
    if (p.mode === 'stock') return qEq(qDiv(qDiv(qMul(qMul(v, M), q(100)), toQ(p.pct)), q(p.v)), toQ(p.d));
    return qEq(qMul(v, q(p.v)), mmol);
  },
});

interface Dil {
  mode: 'after' | 'volume' | 'mix' | 'ion';
  f: string;
  g: string;
  c1: string;
  v1: number;
  c2: string;
  v2: number;
  ion: string;
}
/** 有共同離子、混合不會沉澱的組合。 */
const COMMON = [['NaCl', 'CaCl2', 'Cl'], ['KCl', 'MgCl2', 'Cl'], ['NaCl', 'Na2SO4', 'Na'], ['KNO3', 'K2SO4', 'K'], ['MgCl2', 'AlCl3', 'Cl'], ['NaCl', 'Na2CO3', 'Na'], ['KBr', 'K2SO4', 'K']] as const;
const dilute = defineGenerator<Dil>({
  skill: SKILL,
  family: 'dilute',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const cs = ['0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.8', '1', '1.2', '1.5', '2', '3', '4', '6'];
    const vs = [10, 20, 25, 30, 40, 50, 60, 75, 100, 120, 150, 200, 250, 300];
    const f = r.pick(SOLUTES);
    const [c1, v1, c2, v2] = [r.pick(cs), r.pick(vs), r.pick(cs), r.pick(vs)];
    if (level === 1) {
      const V = r.pick([100, 200, 250, 400, 500, 1000]);
      const c = qDiv(qMul(toQ(c1), q(v1)), q(V));
      return V > v1 && neat(c) ? { mode: 'after', f, g: '', c1, v1, c2: dec(c), v2: V, ion: '' } : null;
    }
    if (level === 2 && r.next() < 0.5) {
      const v = qDiv(qMul(toQ(c2), q(v2)), toQ(c1));
      return qCmp(toQ(c1), toQ(c2)) > 0 && v.d === 1n && Number(v.n) >= 5 ? { mode: 'volume', f, g: '', c1, v1: Number(v.n), c2, v2, ion: '' } : null;
    }
    const [a, b, ion] = r.pick(COMMON);
    const [ka, kb] = level === 2 ? [1, 1] : [atomsOf(a)[ion]!, atomsOf(b)[ion]!];
    const mm = qAdd(qMul(qMul(toQ(c1), q(v1)), q(ka)), qMul(qMul(toQ(c2), q(v2)), q(kb)));
    if (c1 === c2 || !neat(qDiv(mm, q(v1 + v2)))) return null;
    return level === 2 ? { mode: 'mix', f, g: f, c1, v1, c2, v2, ion: '' } : { mode: 'ion', f: a, g: b, c1, v1, c2, v2, ion };
  },
  fallback: (level) => (level === 1 ? { mode: 'after', f: 'NaCl', g: '', c1: '2', v1: 50, c2: '0.4', v2: 250, ion: '' } : level === 2 ? { mode: 'mix', f: 'NaCl', g: 'NaCl', c1: '1', v1: 100, c2: '2', v2: 100, ion: '' } : { mode: 'ion', f: 'NaCl', g: 'CaCl2', c1: '1', v1: 100, c2: '2', v2: 100, ion: 'Cl' }),
  build(p, level) {
    const [c1, c2] = [toQ(p.c1), toQ(p.c2)];
    const m1 = qMul(c1, q(p.v1));
    const m2 = qMul(c2, q(p.v2));
    const mmol = '\\mathrm{mmol}';
    if (p.mode === 'after')
      return {
        kind: 'number',
        stem: `取 $${p.v1}$ 毫升、$${p.c1}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，加水到總體積 $${p.v2}$ 毫升。稀釋後的濃度是多少 $${CM}$？`,
        answer: p.c2,
        traps: numberTraps(c2, [
          { v: qDiv(m1, q(p.v2 - p.v1)), note: '除以加進去的水了。「加水到」說的是最後的總體積。', mistake: 'misread' },
          { v: qDiv(m1, q(p.v1 + p.v2)), note: '又把原來的體積加了一次。「加水到」已經是總體積。', mistake: 'misread' },
          { v: qDiv(qMul(c1, q(p.v2)), q(p.v1)), note: '體積比放反了。加水之後濃度要變小。', mistake: 'concept' },
        ]),
        hints: ['先想加水之後，溶質的莫耳數有沒有變。', '溶質不變，所以稀釋前後「濃度乘體積」相等。', `溶質有 $${p.c1}\\times${p.v1}$ 毫莫耳，現在分散在 $${p.v2}$ 毫升裡。`],
        steps: [
          { do: '算出溶質有多少毫莫耳', show: val(`${p.c1}*${p.v1}`, dec(m1), mmol), why: '濃度乘毫升，得到毫莫耳；加水不會改變它。' },
          { do: '除以稀釋後的總體積', show: val(`${dec(m1)}/${p.v2}`, p.c2, CM), why: '毫莫耳除以毫升，單位還是 $\\mathrm{M}$。' },
        ],
        seconds: 45,
      };
    if (p.mode === 'volume')
      return {
        kind: 'number',
        stem: `要用 $${p.c1}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，加水配成 $${p.v2}$ 毫升、$${p.c2}\\ ${CM}$ 的溶液。需要取幾毫升的濃溶液？`,
        answer: String(p.v1),
        traps: numberTraps(q(p.v1), [
          { v: q(p.v2 - p.v1), note: '這是大約要加的水，題目問取多少濃溶液。', mistake: 'misread' },
          { v: qDiv(qMul(c1, q(p.v2)), c2), note: '濃度比放反了。取的濃溶液要比最後的體積少。', mistake: 'concept' },
          { v: m2, note: '這是溶質的毫莫耳數，還沒除以濃溶液的濃度。', mistake: 'careless' },
        ]),
        hints: ['先算最後那杯溶液裡要有多少溶質。', '這些溶質全部來自濃溶液，所以兩邊的「濃度乘體積」相等。', `需要 $${dec(m2)}$ 毫莫耳的溶質，濃溶液每毫升有 $${p.c1}$ 毫莫耳。`],
        steps: [
          { do: '最後的溶液需要多少溶質', show: val(`${p.c2}*${p.v2}`, dec(m2), mmol), why: '濃度乘毫升，得到毫莫耳。' },
          { do: '除以濃溶液的濃度，得到要取的體積', show: val(`${dec(m2)}/${p.c1}`, String(p.v1), '\\mathrm{mL}'), why: '溶質全部從濃溶液來，加的只是水。' },
        ],
        seconds: 60,
      };
    const ionMode = p.mode === 'ion';
    const [ka, kb] = ionMode ? [atomsOf(p.f)[p.ion]!, atomsOf(p.g)[p.ion]!] : [1, 1];
    const [a, b] = [qMul(m1, q(ka)), qMul(m2, q(kb))];
    const V = q(p.v1 + p.v2);
    const ans = qDiv(qAdd(a, b), V);
    const what = ionMode ? `$\\mathrm{${rawTex(`${p.ion}^${p.ion === 'Cl' ? '-' : '+'}`)}}$` : '溶質';
    return {
      kind: 'number',
      stem: `把 $${p.v1}$ 毫升、$${p.c1}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，和 $${p.v2}$ 毫升、$${p.c2}\\ ${CM}$ 的 ${tex(p.g)} 水溶液混合。假設體積可以相加，混合後${ionMode ? `的 ${what} 濃度` : '的濃度'}是多少 $${CM}$？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: ionMode ? qDiv(qAdd(m1, m2), V) : null, note: `沒有看化學式裡有幾個 $\\mathrm{${p.ion}}$。例如 $1$ 莫耳的 ${tex(kb > 1 ? p.g : p.f)} 溶解後會放出 $${Math.max(ka, kb)}$ 莫耳的 ${what}。`, mistake: 'concept', skill: sid('f.chem.formula') },
        { v: qDiv(qAdd(qMul(c1, q(ka)), qMul(c2, q(kb))), q(2)), note: '把兩個濃度平均了。兩杯體積不同時不能直接平均。', mistake: 'concept' },
        { v: qAdd(qMul(c1, q(ka)), qMul(c2, q(kb))), note: '濃度不能直接相加，因為混合後體積也變大了。', mistake: 'concept' },
        { v: qSub(ans, qDiv(b, V)), note: '只算了第一杯，第二杯裡也有。', mistake: 'misread' },
      ]),
      hints: [ionMode ? `兩杯都含有 ${what}，都要算進去。` : '濃度不能直接加，先想什麼可以加。', '先各自算出毫莫耳數，相加，再除以總體積。', `${what}${ionMode ? ' ' : ''}一共有 $${dec(a)}+${dec(b)}$ 毫莫耳，總體積是 $${p.v1 + p.v2}$ 毫升。`],
      steps: [
        { do: `第一杯的${ionMode ? ' ' : ''}${what}`, show: val(`${p.c1}*${p.v1}${ka > 1 ? `*${ka}` : ''}`, dec(a), mmol), why: ionMode ? `$1$ 個 ${tex(p.f)} 有 $${ka}$ 個 $\\mathrm{${p.ion}}$。` : '濃度乘毫升，得到毫莫耳。' },
        { do: `第二杯的${ionMode ? ' ' : ''}${what}`, show: val(`${p.c2}*${p.v2}${kb > 1 ? `*${kb}` : ''}`, dec(b), mmol), why: ionMode ? `$1$ 個 ${tex(p.g)} 有 $${kb}$ 個 $\\mathrm{${p.ion}}$。` : '同樣的算法。' },
        { do: '總量除以總體積', show: val(`(${dec(a)}+${dec(b)})/(${p.v1}+${p.v2})`, dec(ans), CM), why: '混合後，粒子的總數不變，分散在兩杯加起來的體積裡。' },
      ],
      seconds: level === 2 ? 75 : 100,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const [m1, m2] = [qMul(toQ(p.c1), q(p.v1)), qMul(toQ(p.c2), q(p.v2))];
    if (p.mode === 'after') return qEq(qMul(v, q(p.v2)), m1);
    if (p.mode === 'volume') return qEq(qMul(v, toQ(p.c1)), m2);
    const k = (f: string): Q => q(p.mode === 'ion' ? atomsOf(f)[p.ion]! : 1);
    // 從混合後的總量扣掉第一杯，要剛好等於第二杯。
    return qEq(qSub(qMul(v, q(p.v1 + p.v2)), qMul(m1, k(p.f))), qMul(m2, k(p.g)));
  },
});
export const MOLARITY: readonly GeneratorSpec[] = [prepare, dilute];
