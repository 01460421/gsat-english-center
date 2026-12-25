/** f.chem.rate 平均反應速率與係數比。judge 用速率乘時間回推濃度變化。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDecimal, qDiv, qEq, qMul, qSub, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { solveBalance } from './balance';
import { dec, eqTex, tex, val, type Side } from './util';

const SKILL = sid('f.chem.rate');
const BAL = sid('f.chem.balance');
const UNITS = sid('f.phy.units');
const RATIO = sid('f.math.ratio');
const CM = '\\mathrm{M}';
const MS = '\\mathrm{M/s}';
const neat = (v: Q, digits = 4): boolean => v.n > 0n && qDecimal(v, digits) !== null;
const S = (s: string): Side[] => s.split(' + ').map((x) => { const m = /^(\d*)(.+)$/.exec(x)!; return { k: Number(m[1] || 1), f: m[2]! }; });
/** 全部是氣相反應，濃度才能直接用。 */
const EQS = [['2N2O5', '4NO2 + O2'], ['2NO2', '2NO + O2'], ['N2 + 3H2', '2NH3'], ['2SO2 + O2', '2SO3'], ['H2 + I2', '2HI'], ['2NO + O2', '2NO2'], ['2O3', '3O2'], ['4NH3 + 5O2', '4NO + 6H2O'], ['2N2O', '2N2 + O2'], ['2NO + 2H2', 'N2 + 2H2O'], ['4HBr + O2', '2H2O + 2Br2'], ['2NH3', 'N2 + 3H2']].map(([l, r]) => ({ l: S(l!), r: S(r!) }));

interface Avg {
  f: string;
  /** 題目表格的時間（秒）與濃度。 */
  t: number[];
  c: string[];
  /** 用第幾個到第幾個。 */
  i: number;
  j: number;
  mode: 'two' | 'table' | 'mol';
  /** mol：容器體積（公升）。 */
  L: number;
}
const avg = defineGenerator<Avg>({
  skill: SKILL,
  family: 'avg-rate',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const f = r.pick(['N2O5', 'H2O2', 'NO2', 'O3', 'HI', 'SO2Cl2', 'NH3']);
    if (level === 1 || level === 3) {
      const min = level === 3;
      const t = min ? r.pick([60, 120, 180, 240, 300]) : r.pick([5, 10, 20, 25, 40, 50, 80, 100, 200]);
      const L = min ? r.pick([2, 4, 5, 10]) : 1;
      const a = r.int(4, 40);
      const b = r.int(1, a - 1);
      const [x, y] = [q(a, min ? 10 : 20), q(b, min ? 10 : 20)];
      return neat(qDiv(qSub(x, y), q(t * L)), min ? 5 : 4) && !(min && qDecimal(qDiv(qSub(x, y), q(t * L)), 4) === null) ? { f, t: [0, t], c: [dec(x), dec(y)], i: 0, j: 1, mode: min ? 'mol' : 'two', L } : null;
    }
    const step = r.pick([10, 20, 50, 100]);
    const k = r.int(16, 40);
    const drops = [r.int(6, 9), r.int(3, 5), r.int(1, 2)];
    const c = [k, k - drops[0]!, k - drops[0]! - drops[1]!, k - drops[0]! - drops[1]! - drops[2]!].map((x) => q(x, 20));
    const i = r.int(0, 2);
    const j = r.int(i + 1, 3);
    return i === 0 && j === 3 ? null : neat(qDiv(qSub(c[i]!, c[j]!), q(step * (j - i)))) ? { f, t: [0, 1, 2, 3].map((x) => x * step), c: c.map(dec), i, j, mode: 'table', L: 1 } : null;
  },
  fallback: (level) => (level === 2 ? { f: 'N2O5', t: [0, 10, 20, 30], c: ['1', '0.6', '0.4', '0.3'], i: 1, j: 2, mode: 'table', L: 1 } : { f: 'N2O5', t: [0, level === 1 ? 10 : 60], c: level === 1 ? ['1', '0.6'] : ['2.4', '1.2'], i: 0, j: 1, mode: level === 1 ? 'two' : 'mol', L: level === 1 ? 1 : 2 }),
  build(p, level) {
    const [a, b] = [toQ(p.c[p.i]!), toQ(p.c[p.j]!)];
    const [t0, t1] = [p.t[p.i]!, p.t[p.j]!];
    const dt = t1 - t0;
    const mol = p.mode === 'mol';
    const drop = qSub(a, b);
    const ans = qDiv(drop, q(dt * p.L));
    const X = tex(p.f);
    const conc = `$[\\mathrm{${X.slice(9, -2)}}]$`;
    const stem =
      p.mode === 'two'
        ? `某反應開始時 ${conc} 是 $${p.c[0]}\\ ${CM}$，$${t1}$ 秒後變成 $${p.c[1]}\\ ${CM}$。這段時間 ${X} 的平均消耗速率是多少 $${MS}$？`
        : mol
          ? `在 $${p.L}$ 公升的密閉容器裡，${X} 從 $${p.c[0]}$ 莫耳分解到剩 $${p.c[1]}$ 莫耳，花了 $${dt / 60}$ 分鐘。這段時間 ${X} 的平均消耗速率是多少 $${MS}$？`
          : `某反應的 ${conc} 隨時間變化：${p.t.map((x, k) => `第 $${x}$ 秒 $${p.c[k]}\\ ${CM}$`).join('、')}。從第 $${t0}$ 秒到第 $${t1}$ 秒，${X} 的平均消耗速率是多少 $${MS}$？`;
    return {
      kind: 'number',
      stem,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: mol ? qDiv(drop, q(dt)) : null, note: '用莫耳數直接除了。速率看的是濃度的變化，要先除以容器的體積。', mistake: 'concept', skill: sid('f.chem.molarity') },
        { v: mol ? qDiv(drop, q((dt / 60) * p.L)) : null, note: '分鐘還沒換成秒。', mistake: 'careless', skill: UNITS },
        { v: p.mode === 'table' && t0 > 0 ? qDiv(b, q(t1)) : null, note: '用後來的濃度直接除以時間了。要用這一段的「變化量」除以這一段的時間。', mistake: 'concept' },
        { v: p.mode === 'table' && t0 > 0 ? qDiv(drop, q(t1)) : null, note: `時間從第 $${t0}$ 秒算起，不是從 $0$ 開始。`, mistake: 'misread' },
        { v: p.mode === 'two' ? qDiv(b, q(t1)) : null, note: '用剩下的濃度去除了。要用減少了多少。', mistake: 'concept' },
        { v: p.mode === 'two' ? qDiv(a, q(t1)) : null, note: '用一開始的濃度去除了，但它沒有全部用完。', mistake: 'concept' },
        { v: drop, note: mol ? '這是用掉的莫耳數，還沒除以體積和時間。' : '這是濃度的變化，還沒除以時間。', mistake: 'careless' },
      ]),
      hints: [mol ? '題目給莫耳數和分鐘，答案要的是每秒的濃度變化。' : '先圈出這段時間的開始和結束，各讀出濃度。', '平均速率＝濃度的變化量除以經過的時間。', mol ? `用掉 $${dec(drop)}$ 莫耳，除以 $${p.L}$ 公升，再除以 $${dt}$ 秒。` : `濃度少了 $${dec(drop)}\\ ${CM}$，時間經過 $${dt}$ 秒。`],
      steps: [
        { do: mol ? '用掉幾莫耳' : '濃度減少多少', show: val(`${p.c[p.i]}-${p.c[p.j]}`, dec(drop), mol ? '\\mathrm{mol}' : CM), why: '反應物會變少，消耗速率取正的數。' },
        ...(mol ? [{ do: '除以體積，變成濃度的變化', show: val(`${dec(drop)}/${p.L}`, dec(qDiv(drop, q(p.L))), CM), why: '速率講的是濃度，不是莫耳數。' }, { do: '分鐘換成秒', show: val(`${dt / 60}*60`, String(dt), '\\mathrm{s}'), why: '答案的單位是每秒。', skill: UNITS }] : p.mode === 'table' ? [{ do: '這一段經過多久', show: val(`${t1}-${t0}`, String(dt), '\\mathrm{s}'), why: '用結束的時間減開始的時間。' }] : []),
        { do: '除以經過的時間', show: val(`${dec(qDiv(drop, q(p.L)))}/${dt}`, dec(ans), MS), why: '算出來就是平均每一秒少多少濃度。' },
      ],
      seconds: level === 1 ? 40 : level === 2 ? 50 : 80,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    // 從結束的時候倒著加回去，要剛好回到開始的量。
    return !!v && qEq(qMul(v, q((p.t[p.j]! - p.t[p.i]!) * p.L)), qSub(toQ(p.c[p.i]!), toQ(p.c[p.j]!)));
  },
});

interface Ratio {
  eq: number;
  from: number;
  to: number;
  /** 已知物質的速率或濃度變化。 */
  r: string;
  mode: 'rate' | 'amount' | 'left';
  /** left：目標反應物一開始的濃度、經過幾秒。 */
  start: string;
  t: number;
}
const rateRatio = defineGenerator<Ratio>({
  skill: SKILL,
  family: 'rate-ratio',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const eq = r.int(0, EQS.length - 1);
    const e = EQS[eq]!;
    const all = [...e.l, ...e.r];
    const from = r.int(0, all.length - 1);
    const to = level === 3 ? r.int(0, e.l.length - 1) : r.int(0, all.length - 1);
    if (from === to || all[from]!.k === all[to]!.k) return null;
    const rate = level === 1 ? r.pick(['0.01', '0.02', '0.03', '0.04', '0.06', '0.08', '0.1', '0.12', '0.2', '0.24', '0.3', '0.6']) : level === 2 ? r.pick(['0.1', '0.2', '0.3', '0.4', '0.6', '0.8', '1.2', '1.5', '2.4']) : r.pick(['0.01', '0.02', '0.03', '0.04', '0.06']);
    const x = qDiv(qMul(toQ(rate), q(all[to]!.k)), q(all[from]!.k));
    if (!neat(x)) return null;
    const base = { eq, from, to, r: rate, start: '', t: 0 };
    if (level < 3) return { ...base, mode: level === 1 ? 'rate' : 'amount' };
    const t = r.pick([5, 10, 20, 25, 50]);
    const used = qMul(x, q(t));
    const start = qDiv(q(r.int(4, 40)), q(10));
    return neat(qSub(start, used), 3) ? { ...base, mode: 'left', start: dec(start), t } : null;
  },
  fallback: (level) => ({ eq: 0, from: level === 3 ? 2 : 0, to: level === 3 ? 0 : 1, r: '0.02', mode: level === 1 ? 'rate' : level === 2 ? 'amount' : 'left', start: level === 3 ? '2' : '', t: level === 3 ? 10 : 0 }),
  build(p, level) {
    const e = EQS[p.eq]!;
    const all = [...e.l, ...e.r];
    const [A, B] = [all[p.from]!, all[p.to]!];
    const v = toQ(p.r);
    const x = qDiv(qMul(v, q(B.k)), q(A.k));
    const flip = qDiv(qMul(v, q(A.k)), q(B.k));
    const act = (i: number): string => (i < e.l.length ? '消耗' : '生成');
    const eq = `反應式：${eqTex(e.l, e.r)}（都是氣體，容器體積不變）\n\n`;
    const step = { do: `用係數比把 ${tex(A.f)} 換成 ${tex(B.f)}`, show: val(`${p.r}*${B.k}/${A.k}`, dec(x), p.mode === 'amount' ? CM : MS), why: `每 $${A.k}$ 份 ${tex(A.f)} ${act(p.from)}，就有 $${B.k}$ 份 ${tex(B.f)} ${act(p.to)}。`, skill: BAL };
    if (p.mode === 'left') {
      const used = qMul(x, q(p.t));
      const ans = qSub(toQ(p.start), used);
      return {
        kind: 'number',
        stem: `${eq}${tex(B.f)} 一開始是 $${p.start}\\ ${CM}$。反應開始後的 $${p.t}$ 秒內，${tex(A.f)} 的平均${act(p.from)}速率是 $${p.r}\\ ${MS}$。這時 ${tex(B.f)} 還剩多少 $${CM}$？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: used, note: '這是用掉的濃度，題目問剩下的。', mistake: 'misread' },
          { v: neat(qSub(toQ(p.start), qMul(v, q(p.t)))) ? qSub(toQ(p.start), qMul(v, q(p.t))) : null, note: `直接用了 ${tex(A.f)} 的速率，沒有換成 ${tex(B.f)} 的。`, mistake: 'concept', skill: BAL },
          { v: neat(qSub(toQ(p.start), qMul(flip, q(p.t)))) ? qSub(toQ(p.start), qMul(flip, q(p.t))) : null, note: '係數比用反了。', mistake: 'concept', skill: RATIO },
          { v: neat(qSub(toQ(p.start), x)) ? qSub(toQ(p.start), x) : null, note: `只扣了 $1$ 秒的量，題目是 $${p.t}$ 秒。`, mistake: 'careless' },
        ]),
        hints: [`題目給的是 ${tex(A.f)} 的速率，問的是 ${tex(B.f)}。`, '先用係數比換成同一種物質的速率，再乘時間，最後從一開始的濃度扣掉。', `${tex(B.f)} 每秒用掉 $${dec(x)}\\ ${CM}$，一共 $${p.t}$ 秒。`],
        steps: [step, { do: `$${p.t}$ 秒一共用掉多少`, show: val(`${dec(x)}*${p.t}`, dec(used), CM), why: '速率是每一秒的變化，乘時間就是全部的變化。' }, { do: '從一開始的濃度扣掉', show: val(`${p.start}-${dec(used)}`, dec(ans), CM), why: `${tex(B.f)} 是反應物，會越來越少。` }],
        seconds: 90,
      };
    }
    const rate = p.mode === 'rate';
    return {
      kind: 'number',
      stem: rate ? `${eq}某段時間 ${tex(A.f)} 的平均${act(p.from)}速率是 $${p.r}\\ ${MS}$。同一段時間 ${tex(B.f)} 的平均${act(p.to)}速率是多少 $${MS}$？` : `${eq}某段時間內，${tex(A.f)} 的濃度${p.from < e.l.length ? '減少' : '增加'} $${p.r}\\ ${CM}$。同一段時間 ${tex(B.f)} 的濃度${p.to < e.l.length ? '減少' : '增加'}多少 $${CM}$？`,
      answer: dec(x),
      traps: numberTraps(x, [
        { v: flip, note: `係數比用反了。${tex(B.f)} 的係數是 $${B.k}$，要放在上面。`, mistake: 'concept', skill: RATIO },
        { v, note: '兩種物質的係數不同，變化的快慢就不同。', mistake: 'concept', skill: BAL },
        { v: qMul(v, q(B.k)), note: `只乘了 ${tex(B.f)} 的係數，還要除以 ${tex(A.f)} 的係數 $${A.k}$。`, mistake: 'careless' },
      ]),
      hints: [`在反應式裡找到 ${tex(A.f)} 和 ${tex(B.f)} 的係數。`, '同一段時間、同一個容器裡，濃度變化的比等於係數比。', `係數比是 $${A.k}:${B.k}$，已知的是 $${A.k}$ 份那一邊。`],
      steps: [{ do: `讀出係數：${tex(A.f)} 是 $${A.k}$，${tex(B.f)} 是 $${B.k}$`, why: '沒寫的係數是 $1$。' }, step],
      seconds: level === 1 ? 40 : 50,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    const e = EQS[p.eq]!;
    const k = solveBalance(e.l.map((x) => x.f), e.r.map((x) => x.f));
    if (!v || !k) return false;
    const share = p.mode === 'left' ? qDiv(qSub(toQ(p.start), v), q(p.t)) : v;
    return qEq(qDiv(share, q(k[p.to]!)), qDiv(toQ(p.r), q(k[p.from]!)));
  },
});
export const RATE: readonly GeneratorSpec[] = [avg, rateRatio];
