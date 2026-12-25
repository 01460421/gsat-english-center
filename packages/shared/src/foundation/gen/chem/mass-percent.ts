/** f.chem.mass-percent 質量百分濃度與稀釋。judge 用「溶質不變」與交叉相乘檢查，不重算濃度。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qDiv, qEq, qMul, qSub, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { dec, val } from './util';

const SKILL = sid('f.chem.mass-percent');
const RATIO = sid('f.math.ratio');
const G = '\\mathrm{g}';
const THINGS = ['食鹽', '蔗糖', '氯化鈣', '葡萄糖'] as const;
const pct = (a: Q, b: Q): Q => qDiv(qMul(a, q(100)), b);
const neat = (...v: Q[]): boolean => v.every((x) => x.n > 0n && qDecimal(x, 1) !== null);

interface Percent {
  what: string;
  mode: 'percent' | 'solute' | 'water' | 'mix';
  /** 濃度都不超過 25%，室溫下真的溶得掉。溶質與溶液的公克數；mix 時還有第二杯。 */
  s: string;
  t: string;
  s2: string;
  t2: string;
}
const percent = defineGenerator<Percent>({
  skill: SKILL,
  family: 'percent',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const what = r.pick(THINGS);
    const t = r.int(4, 40) * (level === 3 ? 10 : 5) * 2;
    const p = r.int(2, 25);
    const s = q(t * p, 100);
    if (level === 1) return s.d === 1n && neat(s) ? { what, mode: 'percent', s: dec(s), t: String(t), s2: '0', t2: '0' } : null;
    if (level === 2) return neat(s) ? { what, mode: r.pick(['solute', 'water'] as const), s: dec(s), t: String(t), s2: '0', t2: '0' } : null;
    const t2 = r.int(4, 40) * 10;
    const p2 = r.int(2, 25);
    const s2 = q(t2 * p2, 100);
    const total = pct(qAdd(s, s2), q(t + t2));
    return p === p2 || t === t2 || !neat(s, s2, total) ? null : { what, mode: 'mix', s: dec(s), t: String(t), s2: dec(s2), t2: String(t2) };
  },
  fallback: (level) => (level === 1 ? { what: '食鹽', mode: 'percent', s: '20', t: '200', s2: '0', t2: '0' } : level === 2 ? { what: '食鹽', mode: 'solute', s: '30', t: '200', s2: '0', t2: '0' } : { what: '食鹽', mode: 'mix', s: '10', t: '100', s2: '60', t2: '300' }),
  build(p, level) {
    const [s, t, s2, t2] = [p.s, p.t, p.s2, p.t2].map(toQ) as [Q, Q, Q, Q];
    const water = qSub(t, s);
    const P = pct(s, t);
    if (p.mode === 'percent')
      return {
        kind: 'number',
        stem: `把 $${p.s}$ 公克的${p.what}完全溶在 $${dec(water)}$ 公克的水裡，質量百分濃度是百分之幾？`,
        answer: dec(P),
        traps: numberTraps(P, [
          { v: pct(s, water), note: '除以水的質量了。分母是整杯溶液：溶質加水。', mistake: 'concept' },
          { v: qDiv(s, t), note: '還沒換成百分率，要再乘 $100$。', mistake: 'careless', skill: RATIO },
          { v: pct(water, t), note: '這是水占的百分率，題目問溶質。', mistake: 'misread' },
        ]),
        hints: [`先分清楚哪個是溶質、哪個是水。`, '分母是整杯溶液的質量，不是只有水。', `整杯溶液是 $${p.s}+${dec(water)}$ 公克；再看${p.what}占其中的幾分之幾。`],
        steps: [
          { do: '溶液的質量＝溶質＋水', show: val(`${p.s}+${dec(water)}`, p.t, G), why: '溶解之後，溶質還在杯子裡，質量要一起算。' },
          { do: '溶質除以溶液，再乘 $100$', show: val(`${p.s}/${p.t}*100`, dec(P)), why: '百分濃度是「每 $100$ 公克溶液裡有幾公克溶質」。', skill: RATIO },
        ],
        seconds: 45,
      };
    if (p.mode === 'mix') {
      const all = qAdd(t, t2);
      const sum = qAdd(s, s2);
      const ans = pct(sum, all);
      const P2 = pct(s2, t2);
      return {
        kind: 'number',
        stem: `把 $${p.t}$ 公克、$${dec(P)}\\%$ 的${p.what}水，和 $${p.t2}$ 公克、$${dec(P2)}\\%$ 的${p.what}水混合均勻，沒有沉澱。混合後的質量百分濃度是百分之幾？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: qDiv(qAdd(P, P2), q(2)), note: '把兩個百分率平均了。兩杯的質量不同，比較多的那杯影響比較大。', mistake: 'concept' },
          { v: qAdd(P, P2), note: '百分率不能直接相加。能相加的是溶質的公克數和溶液的公克數。', mistake: 'concept' },
          { v: sum, note: '這是溶質的公克數，還沒除以溶液總質量。', mistake: 'careless' },
        ]),
        hints: ['百分率不能直接加或平均，先想什麼東西可以加。', '兩杯的溶質可以加、兩杯的溶液質量也可以加。', `溶質一共 $${dec(sum)}$ 公克，溶液一共 $${dec(all)}$ 公克。`],
        steps: [
          { do: '第一杯的溶質', show: val(`${p.t}*${dec(P)}/100`, p.s, G), why: '溶液質量乘百分率。', skill: RATIO },
          { do: '第二杯的溶質', show: val(`${p.t2}*${dec(P2)}/100`, p.s2, G), why: '同樣的算法。', skill: RATIO },
          { do: '溶質總量除以溶液總量，再乘 $100$', show: val(`(${p.s}+${p.s2})/(${p.t}+${p.t2})*100`, dec(ans)), why: '混合前後，溶質沒有變多也沒有變少。' },
        ],
        seconds: 100,
      };
    }
    const wantS = p.mode === 'solute';
    const ans = wantS ? s : water;
    return {
      kind: 'number',
      stem: `要配製 $${p.t}$ 公克、$${dec(P)}\\%$ 的${p.what}水，需要幾公克的${wantS ? p.what : '水'}？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: wantS ? water : s, note: wantS ? '這是水的質量。' : `這是${p.what}的質量，還要用溶液的質量去減。`, mistake: 'misread' },
        { v: wantS ? null : t, note: `這是整杯溶液的質量，裡面有一部分是${p.what}。`, mistake: 'concept' },
        { v: P, note: '百分率不是公克數。它是每 $100$ 公克溶液裡的公克數。', mistake: 'concept', skill: RATIO },
        { v: qDiv(qMul(t, q(100)), P), note: '用除的了。溶質只占溶液的一部分，會比溶液少。', mistake: 'concept', skill: RATIO },
      ]),
      hints: [`$${p.t}$ 公克是整杯溶液，不是水。`, '溶質的質量＝溶液的質量乘百分率。', wantS ? `算 $${p.t}$ 的 $${dec(P)}\\%$。` : `溶質是 $${p.s}$ 公克，其餘的都是水。`],
      steps: [{ do: '溶液質量乘百分率，得到溶質', show: val(`${p.t}*${dec(P)}/100`, p.s, G), why: '百分率是溶質占整杯溶液的部分。', skill: RATIO }, ...(wantS ? [] : ([{ do: '溶液減溶質，得到水', show: val(`${p.t}-${p.s}`, dec(water), G), why: '整杯溶液只有溶質和水兩部分。' }] as Step[]))],
      seconds: level === 2 ? 50 : 90,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const [s, t, s2, t2] = [p.s, p.t, p.s2, p.t2].map(toQ) as [Q, Q, Q, Q];
    if (p.mode === 'percent') return qEq(qMul(v, t), qMul(s, q(100)));
    if (p.mode === 'mix') return qEq(qMul(v, qAdd(t, t2)), qMul(qAdd(s, s2), q(100)));
    // 溶質比溶液＝百分率比 100，水就是剩下的。
    const P = qDiv(s, t);
    return p.mode === 'solute' ? qEq(qDiv(v, t), P) : qEq(qDiv(qSub(t, v), t), P);
  },
});

interface Dilute {
  what: string;
  mode: 'add' | 'need' | 'evaporate';
  /** 原來的溶液、百分率；後來的溶液、百分率。 */
  t: string;
  p: string;
  T: string;
  P: string;
}
const dilute = defineGenerator<Dilute>({
  skill: SKILL,
  family: 'dilute',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const what = r.pick(THINGS);
    const t = r.int(2, 30) * 20;
    const p = r.int(4, level === 3 ? 20 : 25);
    if (level === 3) {
      // 蒸發掉水再變濃，最多 30%，不會析出。
      const w = r.int(1, 20) * 10;
      const P = q(t * p, t - w > 0 ? t - w : 1);
      return t - w > 0 && neat(P) && Number(P.n) / Number(P.d) <= 25 ? { what, mode: 'evaporate', t: String(t), p: String(p), T: String(t - w), P: dec(P) } : null;
    }
    const w = r.int(2, 40) * 10;
    const P = q(t * p, t + w);
    return neat(P) ? { what, mode: level === 1 ? 'add' : 'need', t: String(t), p: String(p), T: String(t + w), P: dec(P) } : null;
  },
  fallback: (level) => (level === 3 ? { what: '食鹽', mode: 'evaporate', t: '200', p: '10', T: '100', P: '20' } : { what: '食鹽', mode: level === 1 ? 'add' : 'need', t: '100', p: '20', T: '200', P: '10' }),
  build(p, level) {
    const [t, c, T, C] = [p.t, p.p, p.T, p.P].map(toQ) as [Q, Q, Q, Q];
    const s = qDiv(qMul(t, c), q(100));
    const w = p.mode === 'evaporate' ? qSub(t, T) : qSub(T, t);
    const first: Step = { do: `算出${p.what}有幾公克`, show: val(`${p.t}*${p.p}/100`, dec(s), G), why: p.mode === 'evaporate' ? '蒸發只會少掉水，溶質都還在。' : '加水不會改變溶質的量，所以先把它算出來。', skill: RATIO };
    if (p.mode === 'add')
      return {
        kind: 'number',
        stem: `$${p.t}$ 公克、$${p.p}\\%$ 的${p.what}水，加入 $${dec(w)}$ 公克的水攪拌均勻。稀釋後的質量百分濃度是百分之幾？`,
        answer: p.P,
        traps: numberTraps(C, [
          { v: pct(s, w), note: '只除以加進去的水。分母是稀釋後的整杯溶液。', mistake: 'concept' },
          { v: pct(s, qAdd(T, s)), note: '溶質重複加了一次。原來的溶液質量已經包含溶質。', mistake: 'concept' },
          { v: s, note: '這是溶質的公克數，還沒除以溶液的質量。', mistake: 'careless' },
        ]),
        hints: ['先想加水之後，什麼變了、什麼沒變。', '溶質的公克數不變，溶液的總質量變大。', `溶質是 $${dec(s)}$ 公克，稀釋後的溶液是 $${p.t}+${dec(w)}$ 公克。`],
        steps: [first, { do: '算出稀釋後的溶液質量', show: val(`${p.t}+${dec(w)}`, p.T, G), why: '加進去的水也是溶液的一部分。' }, { do: '溶質除以新的溶液質量，再乘 $100$', show: val(`${dec(s)}/${p.T}*100`, p.P), why: '同樣的溶質分散在比較多的溶液裡，濃度變小。' }],
        seconds: 60,
      };
    const need = p.mode === 'need';
    const total: Step = { do: `要變成 $${p.P}\\%$，溶液的總質量要是`, show: val(`${dec(s)}/${p.P}*100`, p.T, G), why: `$${dec(s)}$ 公克的溶質剛好占 $${p.P}\\%$，反過來推整杯有多重。`, skill: RATIO };
    return {
      kind: 'number',
      stem: need ? `要把 $${p.t}$ 公克、$${p.p}\\%$ 的${p.what}水稀釋成 $${p.P}\\%$，需要加入幾公克的水？` : `把 $${p.t}$ 公克、$${p.p}\\%$ 的${p.what}水加熱，蒸發掉一部分的水，濃度變成 $${p.P}\\%$，沒有固體析出。蒸發掉幾公克的水？`,
      answer: dec(w),
      traps: numberTraps(w, [
        { v: T, note: need ? '這是稀釋後整杯的質量，還要減掉原來的溶液。' : '這是剩下的溶液質量，題目問蒸發掉多少。', mistake: 'misread' },
        { v: need ? null : qSub(t, s), note: '這是原來全部的水，沒有全部蒸發掉。', mistake: 'misread' },
        { v: need ? qSub(T, s) : null, note: '這是稀釋後全部的水，其中一部分原本就在裡面。', mistake: 'misread' },
        { v: need ? t : null, note: '加一樣多的水，濃度會剛好減半；題目要的不是一半。', mistake: 'concept' },
      ]),
      hints: ['溶質的公克數從頭到尾沒有變。', need ? '先求溶質，再反推稀釋後整杯要多重。' : '先求溶質，再反推剩下的溶液有多重。', `溶質是 $${dec(s)}$ 公克，它要占 $${p.P}\\%$；算出整杯的質量後，再和 $${p.t}$ 公克比。`],
      steps: [first, total, { do: need ? '減掉原來的溶液，就是要加的水' : '原來的減剩下的，就是蒸發掉的水', show: val(need ? `${p.T}-${p.t}` : `${p.t}-${p.T}`, dec(w), G), why: '前後質量的差全部是水。' }],
      seconds: level === 2 ? 80 : 90,
    };
  },
  // 溶質前後相等：t·p＝T·P，候選值放進 T 或 P。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const [t, c, T, C] = [p.t, p.p, p.T, p.P].map(toQ) as [Q, Q, Q, Q];
    const solute = qMul(t, c);
    if (p.mode === 'add') return qEq(qMul(T, v), solute);
    return qEq(qMul(p.mode === 'need' ? qAdd(t, v) : qSub(t, v), C), solute);
  },
});
export const MASS_PERCENT: readonly GeneratorSpec[] = [percent, dilute];
