/**
 * f.earth.geo-time 地層先後與地質年代。半衰期都由題目給定。
 * build 用公式；judge 一次一次減半、或逐條檢查先後關係。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import { q, qDiv, qEq, qMul, qSub, type Q } from '../../rational';
import type { Step } from '../../types';
import { sid } from '../util';
import { calc, level, numFamily, say } from './kit';

const SKILL = sid('f.earth.geo-time');
const FRAC = sid('f.math.fractions');
const EXP = sid('f.math.exponents');
interface H { T: number; unit: string; n: number; m0: number; mode: number }
const drawH = (r: Rand, lo: number, hi: number): H => {
  const n = r.int(lo, hi);
  // 用億年時，總年代不可以超過地球的年齡（約 46 億年）。
  const [unit, T] = r.pick([['萬年', r.int(1, 40)], ['百萬年', r.int(2, 60)], ['億年', r.int(1, Math.max(1, Math.floor(45 / n)))]] as const);
  return { T, unit, n, m0: r.int(1, 12), mode: r.int(0, 1) };
};
const hBase: H = { T: 10, unit: '萬年', n: 2, m0: 5, mode: 0 };
/** 模擬：從 1 開始每過一個半衰期剩一半。 */
const left = (n: number): Q => Array.from({ length: n }).reduce<Q>((a) => qDiv(a, q(2)), q(1));
/** 某個剩餘比例要幾次減半；對不上回 -1。 */
const halvings = (rest: Q): number => {
  for (let i = 0; i <= 20; i++) if (qEq(left(i), rest)) return i;
  return -1;
};
const u = (h: H): string => `\\text{${h.unit}}`;
const halfLife = numFamily({
  skill: SKILL,
  family: 'half-life',
  version: 1,
  levels: [
    level<H>({
      fraction: true,
      draw: (r) => drawH(r, 1, 5),
      fallback: hBase,
      ans: (h) => `1/2^${h.n}`,
      stem: (h) => `某放射性元素的半衰期是 $${h.T}$ ${h.unit}。經過 $${h.T * h.n}$ ${h.unit}後，剩下的量是原來的幾分之幾？`,
      hints: (h) => ['先算經過了幾個半衰期。', '每過一個半衰期，剩下「現在的一半」，不是「原來的一半」。', `總時間是半衰期的 $${h.n}$ 倍，就減半 $${h.n}$ 次。`],
      steps: (h) => [calc('經過幾個半衰期', `${h.T * h.n}/${h.T}`, '用總時間除以一個半衰期。'), { do: '每個半衰期乘一次二分之一', show: { l: `(1/2)^${h.n}`, op: '=', r: `1/${2 ** h.n}` }, why: '每次都是剩下的一半，所以連續相乘。', skill: FRAC }],
      traps: (h) => [[`1/(2*${h.n})`, '把 2 乘上次數了。應該是連續乘二分之一。', 'concept'], [`1-1/2^${h.n}`, '這是已經衰變掉的，題目問剩下的。', 'misread'], [`1/${h.n}`, '不是平均分成幾份，是每次減半。', 'concept']],
      check: (h, x) => qEq(x, left(h.n)),
      seconds: 35,
    }),
    level<H>({
      draw: (r) => drawH(r, 2, 5),
      fallback: hBase,
      ans: (h) => `${h.T}*${h.n}`,
      stem: (h) => (h.mode === 0 ? `某放射性元素的半衰期是 $${h.T}$ ${h.unit}。岩石中這種元素只剩原來的 $\\dfrac{1}{${2 ** h.n}}$。岩石的年代大約是幾${h.unit}？` : `某放射性元素的半衰期是 $${h.T}$ ${h.unit}。岩石形成時含有 $${h.m0 * 2 ** h.n}$ 毫克，現在剩下 $${h.m0}$ 毫克。岩石的年代大約是幾${h.unit}？`),
      hints: (h) => ['先算減半了幾次。', h.mode === 0 ? '從 1 開始，一次一次除以 2，數到題目給的分數為止。' : `從 $${h.m0 * 2 ** h.n}$ 開始，一次一次除以 2，數到 $${h.m0}$ 為止。`, '一次減半就是一個半衰期，再換成時間。'],
      steps: (h) => [
        h.mode === 0 ? { do: `減半 $${h.n}$ 次`, show: { l: `(1/2)^${h.n}`, op: '=', r: `1/${2 ** h.n}` }, why: `分母 $${2 ** h.n}$ 是 $${h.n}$ 個 2 相乘。`, skill: EXP } : { do: '剩下的占原來的幾分之幾', show: { l: `${h.m0}/${h.m0 * 2 ** h.n}`, op: '=', r: `1/${2 ** h.n}` }, why: `分母 $${2 ** h.n}$ 是 $${h.n}$ 個 2 相乘，所以減半 $${h.n}$ 次。`, skill: FRAC },
        calc(`$${h.n}$ 個半衰期`, `${h.T}*${h.n}`, '每減半一次，就過了一個半衰期。', u(h)),
      ],
      traps: (h) => [[`${h.T}*${2 ** h.n}`, '乘到分母了。要乘「減半的次數」。', 'concept'], [`${h.T}`, '這只是一個半衰期。', 'misread'], [`${h.T}*${h.n + 1}`, '多數了一次。還沒減半時是第 0 次。', 'careless']],
      check: (h, x) => {
        const k = qDiv(x, q(h.T));
        return k.d === 1n && halvings(qDiv(q(h.m0), q(h.m0 * 2 ** h.n))) === Number(k.n);
      },
      seconds: 55,
    }),
    level<H>({
      draw: (r) => drawH(r, 2, 5),
      fallback: hBase,
      ans: (h) => `${h.T}*${h.n}`,
      stem: (h) => `母元素衰變後全部變成子元素，岩石形成時沒有子元素，之後兩者都沒有流失。現在岩石裡「母元素：子元素 ＝ $1:${2 ** h.n - 1}$」，母元素的半衰期是 $${h.T}$ ${h.unit}。岩石的年代大約是幾${h.unit}？`,
      hints: (h) => ['子元素是由母元素變來的，所以原來的母元素有多少？', '原來的量 ＝ 現在的母元素 ＋ 子元素。', `現在的母元素占全部的 $1$ 份，全部有 $1+${2 ** h.n - 1}$ 份。`],
      steps: (h) => [calc('原來的母元素有幾份', `1+${2 ** h.n - 1}`, '子元素都是由母元素變來的，要加回去。', '\\text{份}'), { do: `剩下 $\\dfrac{1}{${2 ** h.n}}$，表示減半 $${h.n}$ 次`, show: { l: `(1/2)^${h.n}`, op: '=', r: `1/${2 ** h.n}` }, why: '一次一次除以 2 去數。', skill: EXP }, calc(`$${h.n}$ 個半衰期`, `${h.T}*${h.n}`, '每減半一次，就過了一個半衰期。', u(h))],
      traps: (h) => [[`${h.T}*${2 ** h.n - 1}`, '把比例的數字直接乘上去了，要先換成減半的次數。', 'concept'], [`${h.T}*${2 ** h.n}`, '乘到總份數了。要乘「減半的次數」。', 'concept'], [`${h.T}`, '這只是一個半衰期。', 'misread']],
      check: (h, x) => {
        const k = qDiv(x, q(h.T));
        if (k.d !== 1n || k.n < 0n || k.n > 20n) return false;
        const rest = left(Number(k.n));
        return qEq(qDiv(qSub(q(1), rest), rest), q(2 ** h.n - 1));
      },
      seconds: 80,
    }),
  ],
});

interface R { thick: number; rate: number; t0: number; up: number }
const drawR = (r: Rand): R => {
  const rate = r.pick([2, 4, 5, 8, 10, 20, 25]);
  return { rate, thick: rate * r.int(2, 40), t0: r.int(1, 30) * 10, up: r.int(1, 9) };
};
const rBase: R = { thick: 200, rate: 20, t0: 100, up: 4 };
const deposit = numFamily({
  skill: SKILL,
  family: 'deposit-rate',
  version: 1,
  levels: [
    level<R>({
      draw: drawR,
      fallback: rBase,
      ans: (p) => `${p.thick}/${p.rate}`,
      stem: (p) => `某湖底每一萬年平均堆積 $${p.rate}$ 公分的泥。一層厚 $${p.thick}$ 公分的泥，大約花了幾萬年堆成？（假設速率不變，也沒有被侵蝕）`,
      hints: (p) => ['每一萬年多出一段固定的厚度。', '看總厚度裡有幾段。', `每段是 $${p.rate}$ 公分，把 $${p.thick}$ 公分分成一段一段。`],
      steps: (p) => [calc('總厚度除以每一萬年的厚度', `${p.thick}/${p.rate}`, '有幾段，就是幾個一萬年。', '\\text{萬年}')],
      traps: (p) => [[`${p.thick}*${p.rate}`, '用乘的了。要看總厚度裡有幾段。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(p.rate)), q(p.thick)),
      seconds: 30,
    }),
    level<R>({
      draw: (r) => {
        const p = drawR(r);
        return p.thick / p.rate < 4 ? null : p;
      },
      fallback: rBase,
      ans: (p) => `${p.t0}+${p.thick}/${p.rate}`,
      stem: (p) => `某地層夾著一層火山灰，定年是 $${p.t0}$ 萬年前。火山灰**下面** $${p.thick}$ 公分處有一顆化石。這裡每一萬年平均堆積 $${p.rate}$ 公分，速率不變、沒有侵蝕，地層也沒有翻轉。化石大約是幾萬年前的？`,
      hints: (p) => ['化石在火山灰的下面，比較老還是比較年輕？', '先算這段厚度花了多少時間堆成。', `下面的比較早堆，所以要從 $${p.t0}$ 萬年前再往更早的方向算。`],
      steps: (p) => [calc('這段厚度花的時間', `${p.thick}/${p.rate}`, '每一萬年堆一段固定的厚度。', '\\text{萬年}'), calc('下面的比較老，所以再加上去', `${p.t0}+${p.thick / p.rate}`, '沒有翻轉的地層，越下面越早形成。', '\\text{萬年前}')],
      traps: (p) => [[`${p.t0}-${p.thick}/${p.rate}`, '方向反了。下面的地層比較老，數字要變大。', 'concept'], [`${p.thick}/${p.rate}`, '這只是火山灰和化石相差的時間。', 'misread']],
      check: (p, x) => qEq(qMul(qSub(x, q(p.t0)), q(p.rate)), q(p.thick)),
      seconds: 55,
    }),
    // 兩層火山灰中間的化石：用比例內插。
    level<{ top: number; gap: number; parts: number; k: number; cm: number }>({
      draw: (r) => {
        const parts = r.pick([4, 5, 10]);
        return { top: r.int(1, 40) * 10, gap: parts * r.int(2, 20), parts, k: r.int(1, parts - 1), cm: r.int(5, 40) };
      },
      fallback: { top: 100, gap: 50, parts: 5, k: 2, cm: 20 },
      ans: (p) => `${p.top}+${p.gap}*${p.k}/${p.parts}`,
      stem: (p) => `沒有翻轉的地層中有兩層火山灰：上層定年 $${p.top}$ 萬年前，下層定年 $${p.top + p.gap}$ 萬年前，兩層相距 $${p.cm * p.parts}$ 公分。一顆化石在上層火山灰**下面** $${p.cm * p.k}$ 公分處。假設堆積速率不變、沒有侵蝕，化石大約是幾萬年前的？`,
      hints: (p) => ['先看化石在兩層火山灰之間的哪個位置。', '速率不變，厚度占幾分之幾，時間就占幾分之幾。', `兩層火山灰相差 $${p.gap}$ 萬年，從上層往下數。`],
      steps: (p) => [calc('兩層火山灰相差的時間', `${p.top + p.gap}-${p.top}`, '中間的泥沙就是在這段時間堆成的。', '\\text{萬年}'), calc('化石的深度占全部的幾分之幾，時間就占幾分之幾', `${p.gap}*${p.cm * p.k}/${p.cm * p.parts}`, '速率不變，厚度和時間成正比。', '\\text{萬年}', FRAC), calc('從上層往下，越來越老', `${p.top}+${(p.gap * p.k) / p.parts}`, '沒有翻轉的地層，下面比較老。', '\\text{萬年前}')],
      traps: (p) => [[`${p.top + p.gap}-${p.gap}*${p.k}/${p.parts}`, '這是從下層往上量的。題目說的是上層火山灰下面。', 'misread'], [`${p.gap}*${p.k}/${p.parts}`, '這只是和上層火山灰相差的時間。', 'misread'], [`${p.top}-${p.gap}*${p.k}/${p.parts}`, '往下是變老，數字要變大。', 'concept']],
      check: (p, x) => {
        // 速率（公分／萬年）由兩層火山灰求出，再看候選年代離上層幾公分。
        const rate = q(p.cm * p.parts, p.gap);
        return qEq(qMul(qSub(x, q(p.top)), rate), q(p.cm * p.k));
      },
      seconds: 90,
    }),
  ],
});

/** 地層先後：隨機安排「堆積、斷層、岩脈、侵蝕」，用文字描述切穿關係。 */
interface O { events: string[]; rules: Array<[number, number]>; text: string[]; why: string[] }
const order = defineGenerator<O>({
  skill: SKILL,
  family: 'event-order',
  version: 1,
  source: 'calc',
  draw(r, l) {
    const tag = r.shuffle(['甲', '乙', '丙', '丁', '戊', '己']);
    const rock = r.pick(['砂岩', '頁岩', '石灰岩'] as const);
    const cut = r.pick(['斷層', '岩脈'] as const);
    const low = l === 1 ? 2 : r.pick([2, 3]);
    const top = l === 1 ? 0 : 1;
    const layers = tag.slice(0, low);
    const name = (t: string): string => `${t}層堆積`;
    const cutter = `${cut}切穿`;
    const events = [...layers.map(name)];
    const text = [`地層由下到上依序是${layers.join('、')}${top ? `、${tag[low]}` : ''}，沒有翻轉`];
    const why = layers.slice(1).map((t, i) => `${t}在${layers[i]}上面，所以比較晚堆積。`);
    const where = r.pick([0, 1]);
    if (l === 1) {
      events.push(cutter);
      text.push(`一條${cut}切穿${layers.join('、')}`);
      why.push(`${cut}切穿了它們，所以${cut}比較晚。`);
    } else if (l === 2) {
      events.push(cutter, name(tag[low]!));
      text.push(`一條${cut}切穿${layers.join('、')}，但是沒有切到${tag[low]}`);
      why.push(`${cut}切穿下面的地層，所以比它們晚。`, `${cut}沒有切到${tag[low]}，所以${tag[low]}是後來才蓋上去的。`);
    } else {
      // 第 3 級：多一個侵蝕面，或兩個互相切穿的構造。
      const lows = layers.slice(0, 2);
      events.splice(0, events.length, ...lows.map(name));
      text[0] = `地層由下到上依序是${lows.join('、')}、${tag[low]}，沒有翻轉`;
      why.splice(0, why.length, `${lows[1]}在${lows[0]}上面，所以比較晚堆積。`);
      if (where === 0) {
        events.push(cutter, '地表受侵蝕', name(tag[low]!));
        text.push(`一條${cut}切穿${lows.join('、')}，並且在侵蝕面被截斷`, `${tag[low]}蓋在侵蝕面上，裡面有${lows[1]}的碎塊`);
        why.push(`${cut}切穿下面的地層，所以比它們晚。`, `侵蝕面把${cut}截斷，所以侵蝕比${cut}晚。`, `${tag[low]}蓋在侵蝕面上，又含有${lows[1]}的碎塊，所以最晚。`);
      } else {
        events.push('岩脈侵入', '斷層錯動', name(tag[low]!));
        text.push(`岩脈切穿${lows.join('、')}，斷層又把岩脈切斷`, `斷層和岩脈都沒有切到${tag[low]}`);
        why.push('岩脈切穿下面的地層，所以比它們晚。', '斷層把岩脈切斷，所以斷層比岩脈晚。', `兩者都沒有切到${tag[low]}，所以${tag[low]}最晚。`);
      }
    }
    if (l === 1) text.push(`${layers[0]}是${rock}`);
    return { events, rules: events.slice(1).map((_, i) => [i, i + 1]), text, why };
  },
  fallback: () => ({ events: ['甲層堆積', '乙層堆積', '斷層切穿'], rules: [[0, 1], [1, 2]], text: ['地層由下到上依序是甲、乙，沒有翻轉', '一條斷層切穿甲、乙'], why: ['乙在甲上面，所以比較晚堆積。', '斷層切穿了它們，所以斷層比較晚。'] }),
  build(p, l) {
    const steps: Step[] = [...p.why.map((w, i) => say(`${p.events[i]}在前，${p.events[i + 1]}在後`, w)), { do: '檢查關係夠不夠', show: { l: `${p.events.length}-1`, op: '=', r: String(p.events.length - 1), unit: '\\text{個先後關係}' }, why: `$${p.events.length}$ 件事排成一列，相鄰的每兩件都要說得出理由。` }, say(`由早到晚：${p.events.join(' → ')}`)];
    return {
      kind: 'order',
      stem: `某處的剖面有這些特徵：\n\n${p.text.map((t) => `- ${t}`).join('\n')}\n\n把事件由**早到晚**排列。`,
      entries: p.events,
      hints: ['先排沒有翻轉的地層：越下面越早。', '切穿別人的，比被切穿的晚。', l === 1 ? '最後看那條切穿全部的構造該放在哪裡。' : '沒有被切到的地層，是切穿之後才蓋上去的。'],
      steps,
      seconds: [30, 50, 75][l - 1]!,
    };
  },
  judge(p, candidate) {
    const list = candidate.split('|');
    return new Set(list).size === p.events.length && p.rules.every(([a, b]) => list.indexOf(p.events[a]!) >= 0 && list.indexOf(p.events[a]!) < list.indexOf(p.events[b]!));
  },
});
export const GEO_TIME: readonly GeneratorSpec[] = [halfLife, deposit, order];
