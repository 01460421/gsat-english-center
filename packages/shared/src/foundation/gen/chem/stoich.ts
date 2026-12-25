/** f.chem.stoich 用反應式計算用量與限量試劑。judge 把候選量放回反應式，檢查質量與原子有沒有對上。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qCmp, qDecimal, qDiv, qEq, qMul, qSub, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { solveBalance } from './balance';
import { dec, eqTex, massExpr, massNote, massOf, tex, val, type Side } from './util';

const SKILL = sid('f.chem.stoich');
const MOLE = sid('f.chem.mole');
const BAL = sid('f.chem.balance');
const RATIO = sid('f.math.ratio');
const MOL = '\\mathrm{mol}';
interface Eq {
  l: Side[];
  r: Side[];
}
const S = (s: string): Side[] => s.split(' + ').map((x) => { const m = /^(\d*)(.+)$/.exec(x)!; return { k: Number(m[1] || 1), f: m[2]! }; });
const E = (l: string, r: string): Eq => ({ l: S(l), r: S(r) });
/** 只收單向、會進行到底的反應；原子量都在 util 的表裡。 */
const EQS: readonly Eq[] = [
  E('2H2 + O2', '2H2O'), E('CH4 + 2O2', 'CO2 + 2H2O'), E('C3H8 + 5O2', '3CO2 + 4H2O'), E('2Mg + O2', '2MgO'), E('4Al + 3O2', '2Al2O3'), E('2Al + 3Cl2', '2AlCl3'), E('Fe2O3 + 3CO', '2Fe + 3CO2'), E('2CO + O2', '2CO2'),
  E('CaCO3 + 2HCl', 'CaCl2 + CO2 + H2O'), E('Mg + 2HCl', 'MgCl2 + H2'), E('2Al + 6HCl', '2AlCl3 + 3H2'), E('2C2H6 + 7O2', '4CO2 + 6H2O'), E('4NH3 + 5O2', '4NO + 6H2O'), E('C2H5OH + 3O2', '2CO2 + 3H2O'), E('Fe2O3 + 2Al', '2Fe + Al2O3'), E('2H2S + 3O2', '2SO2 + 2H2O'), E('CuO + H2', 'Cu + H2O'), E('Zn + 2HCl', 'ZnCl2 + H2'),
];
const M = (f: string): Q => toQ(String(massOf(f)));
const NS = ['0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.8', '1', '1.2', '1.5', '2', '2.4', '3', '4', '5', '6'] as const;

interface Ratio {
  eq: number;
  /** 已知與要求的物質在 [...l, ...r] 裡的位置。 */
  from: number;
  to: number;
  n: string;
  mode: 'mol' | 'gram' | 'yield';
  /** 產率（百分之幾）。 */
  pct: number;
}
const list = (e: Eq): Side[] => [...e.l, ...e.r];
const ratio = defineGenerator<Ratio>({
  skill: SKILL,
  family: 'mole-ratio',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const eq = r.int(0, EQS.length - 1);
    const e = EQS[eq]!;
    const all = list(e);
    const from = r.int(0, level === 3 ? e.l.length - 1 : all.length - 1);
    const to = level === 3 ? r.int(e.l.length, all.length - 1) : r.int(0, all.length - 1);
    const n = r.pick(NS);
    const x = qDiv(qMul(toQ(n), q(all[to]!.k)), q(all[from]!.k));
    if (from === to || qDecimal(x, 2) === null) return null;
    if (level === 1) return all[from]!.k === all[to]!.k ? null : { eq, from, to, n, mode: 'mol', pct: 100 };
    const pct = level === 3 ? r.pick([50, 60, 75, 80, 90]) : 100;
    const g = qMul(qMul(x, M(all[to]!.f)), q(pct, 100));
    return qDecimal(g, 2) === null || qCmp(g, q(500)) > 0 ? null : { eq, from, to, n, mode: level === 2 ? 'gram' : 'yield', pct };
  },
  fallback: (level) => (level === 1 ? { eq: 1, from: 0, to: 1, n: '0.5', mode: 'mol', pct: 100 } : { eq: 1, from: 0, to: 2, n: '0.5', mode: level === 2 ? 'gram' : 'yield', pct: level === 2 ? 100 : 80 }),
  build(p, level) {
    const e = EQS[p.eq]!;
    const A = list(e)[p.from]!;
    const B = list(e)[p.to]!;
    const n = toQ(p.n);
    const x = qDiv(qMul(n, q(B.k)), q(A.k));
    const flip = qDiv(qMul(n, q(A.k)), q(B.k));
    const gA = qMul(n, M(A.f));
    const gB = qMul(x, M(B.f));
    const used = p.from < e.l.length;
    const made = p.to >= e.l.length;
    const verb = made ? '生成' : '用掉';
    const given = used ? '完全反應' : '生成';
    const ratioStep: Step = { do: `看係數比：${tex(A.f)} 和 ${tex(B.f)} 是 $${A.k}:${B.k}$`, show: val(`${p.n}*${B.k}/${A.k}`, dec(x), MOL), why: '係數比就是莫耳數的比，不是公克數的比。', skill: BAL };
    const eq = eqTex(e.l, e.r);
    if (p.mode === 'mol')
      return {
        kind: 'number',
        stem: `反應式：${eq}\n\n${used ? `$${p.n}$ 莫耳的 ${tex(A.f)} ${given}` : `要${given} $${p.n}$ 莫耳的 ${tex(A.f)}`}，會${verb}幾莫耳的 ${tex(B.f)}？${made || !used ? '' : '（其他反應物都夠用）'}`,
        answer: dec(x),
        traps: numberTraps(x, [
          { v: flip, note: `係數比用反了。${tex(B.f)} 的係數是 $${B.k}$，要放在上面。`, mistake: 'concept', skill: RATIO },
          { v: n, note: '直接當成一樣多。兩種物質的係數不同，莫耳數就不同。', mistake: 'concept' },
          { v: qMul(n, q(B.k)), note: `只乘了 ${tex(B.f)} 的係數，還要除以 ${tex(A.f)} 的係數 $${A.k}$。`, mistake: 'careless' },
        ]),
        hints: [`先在反應式裡找到 ${tex(A.f)} 和 ${tex(B.f)}，看它們的係數。`, '反應式的係數比，就是反應時莫耳數的比。', `每 $${A.k}$ 莫耳的 ${tex(A.f)} 對應 $${B.k}$ 莫耳的 ${tex(B.f)}；現在有 $${p.n}$ 莫耳。`],
        steps: [{ do: `反應式的係數：${tex(A.f)} 是 $${A.k}$，${tex(B.f)} 是 $${B.k}$`, why: '沒寫的係數是 $1$。' }, ratioStep],
        seconds: 45,
      };
    const real = qMul(gB, q(p.pct, 100));
    const steps: Step[] = [
      { do: `把 ${tex(A.f)} 的質量換成莫耳`, show: val(`${dec(gA)}/(${massExpr(A.f)})`, p.n, MOL), why: `莫耳質量是 $${dec(M(A.f))}$。反應式只認莫耳，所以先換。`, skill: MOLE },
      ratioStep,
      { do: `再換回 ${tex(B.f)} 的質量`, show: val(`${dec(x)}*(${massExpr(B.f)})`, dec(gB), '\\mathrm{g}'), why: `莫耳數乘莫耳質量 $${dec(M(B.f))}$。`, skill: MOLE },
    ];
    if (p.mode === 'yield') steps.push({ do: `產率 $${p.pct}\\%$，實際只拿到其中的一部分`, show: val(`${dec(gB)}*${p.pct}/100`, dec(real), '\\mathrm{g}'), why: '前面算的是理論上最多能得到的量，實際得到的比較少。', skill: RATIO });
    return {
      kind: 'number',
      stem: `反應式：${eq}\n\n${used ? `$${dec(gA)}$ 公克的 ${tex(A.f)} ${given}` : `要${given} $${dec(gA)}$ 公克的 ${tex(A.f)}`}${p.mode === 'yield' ? `，產率是 $${p.pct}\\%$，實際得到` : `，會${verb}`}幾公克的 ${tex(B.f)}？${!made && used ? '（其他反應物都夠用）' : ''}${massNote(A.f, B.f)}`,
      answer: dec(real),
      traps: numberTraps(real, [
        { v: p.mode === 'yield' ? gB : null, note: '這是理論產量，還沒乘產率。', mistake: 'misread' },
        { v: p.mode === 'yield' ? qDiv(gB, q(p.pct, 100)) : null, note: '產率用除的了。實際得到的一定比理論上少。', mistake: 'concept', skill: RATIO },
        { v: qMul(qDiv(qMul(gA, q(B.k)), q(A.k)), q(p.pct, 100)), note: '直接拿公克數去乘係數比了。係數比是莫耳數的比，要先把質量換成莫耳。', mistake: 'concept', skill: MOLE },
        { v: qMul(qMul(n, M(B.f)), q(p.pct, 100)), note: '沒有乘係數比，把兩種物質當成莫耳數一樣多。', mistake: 'concept', skill: BAL },
        { v: qMul(qMul(flip, M(B.f)), q(p.pct, 100)), note: '係數比用反了。', mistake: 'concept', skill: RATIO },
        { v: x, note: '這是莫耳數，題目問公克。', mistake: 'misread' },
      ]),
      hints: ['題目給公克、問公克，但反應式只認莫耳。', `三步：${tex(A.f)} 的公克 → ${tex(A.f)} 的莫耳 → ${tex(B.f)} 的莫耳 → ${tex(B.f)} 的公克。`, `${tex(A.f)} 是 $${p.n}$ 莫耳，${tex(B.f)} 是 $${dec(x)}$ 莫耳，再換成公克${p.mode === 'yield' ? '，最後乘產率' : ''}。`],
      steps,
      seconds: level === 2 ? 90 : 120,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate);
    const e = EQS[p.eq]!;
    const k = solveBalance(e.l.map((x) => x.f), e.r.map((x) => x.f));
    if (!v || !k) return false;
    // 用「反應了幾份」比：兩邊的份數要一樣。
    const f = list(e)[p.to]!.f;
    const mol = p.mode === 'mol' ? v.value : qDiv(qDiv(qMul(v.value, q(100)), q(p.pct)), M(f));
    return qEq(qDiv(mol, q(k[p.to]!)), qDiv(toQ(p.n), q(k[p.from]!)));
  },
});

interface Limit {
  eq: number;
  a: string;
  b: string;
  ask: 'product' | 'left' | 'gram';
  /** 生成物在 r 裡的位置。 */
  to: number;
}
/** 剛好兩種反應物的反應。 */
const PAIRS = EQS.map((e, i) => ({ e, i })).filter(({ e }) => e.l.length === 2);
const batches = (e: Eq, a: Q, b: Q): [Q, Q] => [qDiv(a, q(e.l[0]!.k)), qDiv(b, q(e.l[1]!.k))];
const limiting = defineGenerator<Limit>({
  skill: SKILL,
  family: 'limiting',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const { e, i } = r.pick(PAIRS);
    const [a, b] = [r.pick(NS), r.pick(NS)];
    const [ta, tb] = batches(e, toQ(a), toQ(b));
    const c = qCmp(ta, tb);
    const t = c < 0 ? ta : tb;
    const to = r.int(0, e.r.length - 1);
    const lost = c < 0 ? qSub(toQ(b), qMul(t, q(e.l[1]!.k))) : qSub(toQ(a), qMul(t, q(e.l[0]!.k)));
    const out = qMul(t, q(e.r[to]!.k));
    if (c === 0 || qDecimal(out, 2) === null || qDecimal(lost, 2) === null || qDecimal(t, 2) === null) return null;
    // 第 2 級起，莫耳數少的不一定先用完：優先出「比較多的反而先用完」的題。
    const tricky = (qCmp(toQ(a), toQ(b)) < 0) !== c < 0;
    if (level > 1 && !tricky && r.next() < 0.7) return null;
    if (level === 3 && (qDecimal(qMul(out, M(e.r[to]!.f)), 2) === null || qDecimal(qMul(toQ(a), M(e.l[0]!.f)), 2) === null || qDecimal(qMul(toQ(b), M(e.l[1]!.f)), 2) === null)) return null;
    return { eq: i, a, b, ask: level === 1 ? 'product' : level === 2 ? 'left' : 'gram', to };
  },
  fallback: (level) => ({ eq: 1, a: '1', b: '1', ask: level === 1 ? 'product' : level === 2 ? 'left' : 'gram', to: 0 }),
  build(p, level) {
    const e = EQS[p.eq]!;
    const [A, B] = [e.l[0]!, e.l[1]!];
    const C = e.r[p.to]!;
    const [a, b] = [toQ(p.a), toQ(p.b)];
    const [ta, tb] = batches(e, a, b);
    const first = qCmp(ta, tb) < 0;
    const [lim, exc] = first ? [A, B] : [B, A];
    const [t, wrongT] = first ? [ta, tb] : [tb, ta];
    const excHas = first ? b : a;
    const usedExc = qMul(t, q(exc.k));
    const out = qMul(t, q(C.k));
    const frac = (x: Side, n: string): string => `${n}/${x.k}`;
    const [ln, en] = first ? [p.a, p.b] : [p.b, p.a];
    const steps: Step[] = [];
    if (p.ask === 'gram') steps.push({ do: `${tex(A.f)} 換成莫耳`, show: val(`${dec(qMul(a, M(A.f)))}/${dec(M(A.f))}`, p.a, MOL), why: '反應式只認莫耳。', skill: MOLE }, { do: `${tex(B.f)} 換成莫耳`, show: val(`${dec(qMul(b, M(B.f)))}/${dec(M(B.f))}`, p.b, MOL), why: '兩種反應物都要換。', skill: MOLE });
    steps.push({ do: `莫耳數除以自己的係數，${tex(lim.f)} 比較小，先用完`, show: { l: frac(lim, ln), op: '<', r: frac(exc, en) }, why: '除以係數，就是「夠反應幾份」。份數少的先用完，叫做限量試劑。', skill: BAL });
    if (p.ask === 'left') {
      steps.push({ do: `用 ${tex(lim.f)} 算出會用掉多少 ${tex(exc.f)}`, show: val(`${ln}*${exc.k}/${lim.k}`, dec(usedExc), MOL), why: '用量由先用完的那一個決定。' });
      steps.push({ do: '原有的減用掉的', show: val(`${en}-${dec(usedExc)}`, dec(qSub(excHas, usedExc)), MOL), why: '剩下的就是沒有反應的。' });
    } else {
      steps.push({ do: `用 ${tex(lim.f)} 算 ${tex(C.f)}`, show: val(`${ln}*${C.k}/${lim.k}`, dec(out), MOL), why: '生成量由先用完的那一個決定。' });
      if (p.ask === 'gram') steps.push({ do: `換成公克`, show: val(`${dec(out)}*(${massExpr(C.f)})`, dec(qMul(out, M(C.f))), '\\mathrm{g}'), why: `乘莫耳質量 $${dec(M(C.f))}$。`, skill: MOLE });
    }
    const eq = eqTex(e.l, e.r);
    const have = p.ask === 'gram' ? `$${dec(qMul(a, M(A.f)))}$ 公克的 ${tex(A.f)} 和 $${dec(qMul(b, M(B.f)))}$ 公克的 ${tex(B.f)}` : `$${p.a}$ 莫耳的 ${tex(A.f)} 和 $${p.b}$ 莫耳的 ${tex(B.f)}`;
    const ans = p.ask === 'left' ? qSub(excHas, usedExc) : p.ask === 'gram' ? qMul(out, M(C.f)) : out;
    const scale = p.ask === 'gram' ? M(C.f) : q(1);
    const diff = qSub(excHas, first ? a : b);
    return {
      kind: 'number',
      stem: `反應式：${eq}\n\n把 ${have} 放在一起，反應到其中一種用完。${p.ask === 'left' ? `沒用完的 ${tex(exc.f)} 還剩幾莫耳？` : `最多生成幾${p.ask === 'gram' ? '公克' : '莫耳'}的 ${tex(C.f)}？`}${p.ask === 'gram' ? massNote(A.f, B.f, C.f) : ''}`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        ...(p.ask === 'left'
          ? [{ v: diff.n > 0n ? diff : null, note: '直接把兩個莫耳數相減了。要先用係數比算出用掉多少。', mistake: 'concept' as const, skill: BAL }, { v: usedExc, note: '這是用掉的量，題目問剩下的。', mistake: 'misread' as const }]
          : [{ v: qMul(qMul(wrongT, q(C.k)), scale), note: `用 ${tex(exc.f)} 算了，但它沒有用完。要用先用完的 ${tex(lim.f)} 算。`, mistake: 'concept' as const }, { v: qMul(first ? a : b, scale), note: '沒有乘係數比。', mistake: 'concept' as const, skill: BAL }]),
        { v: p.ask === 'gram' ? out : null, note: '這是莫耳數，題目問公克。', mistake: 'misread' },
      ]),
      hints: ['題目給了兩種反應物的量，先判斷哪一種會先用完。', '各自的莫耳數除以自己的係數，商比較小的先用完。', `${p.ask === 'gram' ? `${tex(A.f)} 是 $${p.a}$ 莫耳，${tex(B.f)} 是 $${p.b}$ 莫耳。` : ''}先用完的是 ${tex(lim.f)}，接下來只用它的量來算。`],
      steps,
      seconds: level === 1 ? 70 : level === 2 ? 90 : 150,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate);
    const e = EQS[p.eq]!;
    if (!v) return false;
    // 一份一份反應：反應 t 份之後兩種反應物都不能是負的，而且至少一種剛好是 0。
    const [a, b] = [toQ(p.a), toQ(p.b)];
    const ok = (t: Q): boolean => {
      const [x, y] = [qSub(a, qMul(t, q(e.l[0]!.k))), qSub(b, qMul(t, q(e.l[1]!.k)))];
      return t.n > 0n && x.n >= 0n && y.n >= 0n && (x.n === 0n || y.n === 0n);
    };
    if (p.ask !== 'left') return ok(qDiv(p.ask === 'gram' ? qDiv(v.value, M(e.r[p.to]!.f)) : v.value, q(e.r[p.to]!.k)));
    return [0, 1].some((i) => {
      const t = qDiv(qSub(i === 0 ? a : b, v.value), q(e.l[i]!.k));
      return v.value.n > 0n && ok(t);
    });
  },
});
export const STOICH: readonly GeneratorSpec[] = [ratio, limiting];
