/**
 * f.earth.atmosphere 大氣分層、氣壓與水氣。
 * 降溫率與飽和水氣量都由題目給定；飽和水氣量的表是假設的整數，題幹會寫明。
 */
import type { GeneratorSpec, Rand } from '../../generator';
import { q, qDiv, qEq, qMul, qSub } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, say, val } from './kit';

const SKILL = sid('f.earth.atmosphere');
const RATIO = sid('f.math.ratio');
const C = '^\\circ\\mathrm{C}';
const G = '\\mathrm{g/m^3}';
const HILLS = ['某山', '某高山步道', '某山區的山屋', '某處高原'] as const;
interface L { t: number; lo: number; hi: number; who: string; k: number }
const drawL = (r: Rand): L => {
  const lo = r.int(0, 8) * 100;
  return { t: r.int(12, 32), lo, hi: lo + r.int(2, 24) * 100, who: r.pick(HILLS), k: r.pick([0.6, 0.65, 0.5]) };
};
const lBase: L = { t: 25, lo: 0, hi: 1000, who: HILLS[0], k: 0.6 };
/** 一次爬 100 公尺，慢慢降溫。 */
const climb = (t: number, m: number, k: number): ReturnType<typeof q> => {
  let x = q(t);
  for (let i = 0; i < m / 100; i++) x = qSub(x, q(Math.round(k * 100), 100));
  return x;
};
const lapse = numFamily({
  skill: SKILL,
  family: 'lapse-rate',
  version: 1,
  levels: [
    level<L>({
      draw: (r) => ({ ...drawL(r), lo: 0 }),
      fallback: lBase,
      ans: (p) => `${p.hi}/100*${p.k}`,
      stem: (p) => `在對流層裡，假設每上升 $100$ 公尺，氣溫下降 $${p.k}\\,${C}$。從海平面上升到 $${p.hi}$ 公尺，氣溫一共下降幾度？`,
      hints: (p) => ['先看高度裡有幾個 100 公尺。', '每一個 100 公尺，都下降同樣的度數。', `$${p.hi}$ 公尺裡有 $${p.hi / 100}$ 個 100 公尺。`],
      steps: (p) => [calc('有幾個 100 公尺', `${p.hi}/100`, '題目給的是每 100 公尺的變化。'), calc('每一個都下降同樣的度數', `${p.hi / 100}*${p.k}`, '重複幾次就乘幾。', C)],
      traps: (p) => [[`${p.hi}*${p.k}`, '忘了先除以 100。', 'careless'], [`${p.hi}/1000*${p.k}`, '題目說每 100 公尺，不是每 1000 公尺。', 'misread']],
      check: (p, x) => qEq(climb(0, p.hi, p.k), qSub(q(0), x)),
      seconds: 35,
    }),
    level<L>({
      draw: drawL,
      fallback: lBase,
      ans: (p) => `${p.t}-(${p.hi}-${p.lo})/100*${p.k}`,
      stem: (p) => `海拔 $${p.lo}$ 公尺的登山口氣溫是 $${p.t}\\,${C}$。假設每上升 $100$ 公尺下降 $${p.k}\\,${C}$，${p.who}海拔 $${p.hi}$ 公尺，氣溫大約是幾度？`,
      hints: () => ['先算兩地的高度差。', '高度差裡有幾個 100 公尺？', '算出下降幾度以後，從登山口的氣溫往下減。'],
      steps: (p) => [calc('高度差', `${p.hi}-${p.lo}`, '下降的度數由高度差決定，不是由海拔決定。', '\\text{公尺}'), calc('下降幾度', `${p.hi - p.lo}/100*${p.k}`, '每 100 公尺下降同樣的度數。', C), calc('從登山口的氣溫減掉', `${p.t}-${num(val(`${p.hi - p.lo}/100*${p.k}`))}`, '對流層裡越高越冷。', C)],
      traps: (p) => [[`${p.t}+(${p.hi}-${p.lo})/100*${p.k}`, '在對流層往上是變冷，要用減的。', 'concept'], [`${p.t}-${p.hi}/100*${p.k}`, '要用兩地的高度差，不是直接用海拔。', 'misread'], [`(${p.hi}-${p.lo})/100*${p.k}`, '這是下降的度數，還沒有算出當地的氣溫。', 'misread']],
      check: (p, x) => qEq(climb(p.t, p.hi - p.lo, p.k), x),
      seconds: 55,
    }),
    level<L>({
      draw: (r) => {
        const p = drawL(r);
        return p.hi - p.lo < 500 ? null : p;
      },
      fallback: { ...lBase, hi: 1500 },
      ans: (p) => `${p.lo}+(${p.t}-(${num(climb(p.t, p.hi - p.lo, p.k))}))/${p.k}*100`,
      stem: (p) => `海拔 $${p.lo}$ 公尺處氣溫 $${p.t}\\,${C}$，同一時間${p.who}的氣溫是 $${num(climb(p.t, p.hi - p.lo, p.k))}\\,${C}$。假設每上升 $100$ 公尺下降 $${p.k}\\,${C}$，${p.who}的海拔大約是幾公尺？`,
      hints: () => ['先算兩地的氣溫差幾度。', '每差一個固定的度數，就是 100 公尺。', '算出高度差以後，還要加上低處的海拔。'],
      steps: (p) => {
        const low = num(climb(p.t, p.hi - p.lo, p.k));
        const dt = num(val(`${p.t}-(${low})`));
        return [calc('氣溫差', `${p.t}-(${low})`, '越高越冷，差幾度就看出上升了多少。', C), calc('換成高度差', `${dt}/${p.k}*100`, `每差 $${p.k}\\,${C}$ 就是 100 公尺。`, '\\text{公尺}', RATIO), calc('加上低處的海拔', `${p.lo}+${p.hi - p.lo}`, '高度差是從低處開始算的。', '\\text{公尺}')];
      },
      traps: (p) => [[`${p.hi}-${p.lo}`, '這是高度差，還要加上低處的海拔。', 'misread'], [`${p.lo}+(${p.t}-(${num(climb(p.t, p.hi - p.lo, p.k))}))/${p.k}`, '忘了乘 100。', 'careless']],
      check: (p, x) => x.d === 1n && Number(x.n) >= p.lo && (Number(x.n) - p.lo) % 100 === 0 && Number(x.n) < 20000 && qEq(climb(p.t, Number(x.n) - p.lo, p.k), climb(p.t, p.hi - p.lo, p.k)),
      seconds: 80,
    }),
  ],
});

/** 假設的飽和水氣量（g/m³），由 0–30 度的飽和水氣密度四捨五入到整數，題幹會列出。 */
const SAT: Readonly<Record<number, number>> = { 0: 5, 5: 7, 10: 9, 15: 13, 20: 17, 25: 23, 30: 30 };
const TEMPS = [0, 5, 10, 15, 20, 25, 30] as const;
interface V { sat: number; has: number; t: number; t2: number }
const tableText = `飽和水氣量（取整數的近似值）：${TEMPS.map((t) => `$${t}\\,${C}$ 是 $${SAT[t]}$`).join('、')}，單位 $${G}$。`;
const humidity = numFamily({
  skill: SKILL,
  family: 'humidity',
  version: 1,
  levels: [
    level<V>({
      draw: (r) => {
        const sat = r.pick([10, 16, 20, 25, 30, 32, 40, 50]);
        return { sat, has: r.int(2, sat - 1), t: 0, t2: 0 };
      },
      fallback: { sat: 20, has: 12, t: 0, t2: 0 },
      ans: (p) => `${p.has}/${p.sat}*100`,
      stem: (p) => `某溫度下，空氣最多可以含水氣 $${p.sat}\\ ${G}$，現在實際含有 $${p.has}\\ ${G}$。相對溼度是百分之幾？`,
      hints: (p) => ['相對溼度是「現在有的」占「最多能裝的」多少。', '實際的量當分子，最多的量當分母。', `把 $\\dfrac{${p.has}}{${p.sat}}$ 換成百分率。`],
      steps: (p) => [calc('實際的水氣除以最多能含的水氣，再換成百分率', `${p.has}/${p.sat}*100`, '就像杯子裡的水占了幾成。', '\\%', RATIO)],
      traps: (p) => [[`${p.has}`, '這是水氣的量，不是百分率。', 'misread'], [`100-${p.has}/${p.sat}*100`, '這是還沒裝滿的部分。', 'misread'], [`${p.sat}-${p.has}`, '這是還能再裝多少，不是百分率。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(p.sat)), q(p.has * 100)),
      seconds: 35,
    }),
    level<V>({
      draw: (r) => {
        const i = r.int(2, 6);
        const t = TEMPS[i]!;
        const t2 = TEMPS[r.int(0, i - 1)]!;
        const has = r.int(SAT[t2]! + 1, SAT[t]!);
        return { sat: 0, has, t, t2 };
      },
      fallback: { sat: 0, has: 20, t: 25, t2: 10 },
      ans: (p) => `${p.has}-${SAT[p.t2]}`,
      stem: (p) => `${tableText}\n\n$${p.t}\\,${C}$ 的空氣，每立方公尺含水氣 $${p.has}$ 公克。冷卻到 $${p.t2}\\,${C}$ 時，每立方公尺會凝結出幾公克的水？`,
      hints: (p) => ['先查冷卻之後，最多能含多少水氣。', '超過的部分裝不下，就變成水滴。', `在表裡找 $${p.t2}\\,${C}$ 那一格，和現有的 $${p.has}$ 比。`],
      steps: (p) => [say(`查表：$${p.t2}\\,${C}$ 時最多含 $${SAT[p.t2]}$ 公克`, '溫度越低，能含的水氣越少。'), calc('多出來的凝結成水', `${p.has}-${SAT[p.t2]}`, '裝不下的部分變成水滴。', '\\text{公克}')],
      traps: (p) => [[`${SAT[p.t]}-${SAT[p.t2]}`, '用了原來溫度的最大量。空氣裡實際只有題目給的那麼多。', 'misread'], [`${SAT[p.t2]}`, '這是留在空氣裡的，不是凝結出來的。', 'misread'], [`${SAT[p.t]}-${p.has}`, '這是冷卻前還能再裝多少。', 'misread']],
      check: (p, x) => x.n > 0n && qEq(qSub(q(p.has), x), q(SAT[p.t2]!)),
      seconds: 55,
    }),
    level<V>({
      draw: (r) => {
        const i = r.int(2, 6);
        const t = TEMPS[i]!;
        const t2 = TEMPS[r.int(0, i - 1)]!;
        const pct = r.int(15, 98);
        const has = (SAT[t]! * pct) / 100;
        // 冷卻後一定要超過飽和，而且實際水氣量最多兩位小數。
        return has <= SAT[t2]! ? null : { sat: pct, has, t, t2 };
      },
      fallback: { sat: 80, has: 24, t: 30, t2: 20 },
      ans: (p) => `${SAT[p.t]}*${p.sat}/100-${SAT[p.t2]}`,
      stem: (p) => `${tableText}\n\n$${p.t}\\,${C}$、相對溼度 $${p.sat}\\%$ 的空氣，冷卻到 $${p.t2}\\,${C}$。每立方公尺會凝結出幾公克的水？`,
      hints: () => ['先算現在每立方公尺真的有多少水氣。', '實際的水氣 ＝ 飽和量 × 相對溼度。', '再查冷卻後最多能含多少，多出來的就凝結。'],
      steps: (p) => [calc('現在有多少水氣', `${SAT[p.t]}*${p.sat}/100`, `$${p.t}\\,${C}$ 的飽和量乘上相對溼度。`, '\\text{公克}', RATIO), say(`查表：$${p.t2}\\,${C}$ 時最多含 $${SAT[p.t2]}$ 公克`, '溫度越低，能含的水氣越少。'), calc('多出來的凝結成水', `${num(val(`${SAT[p.t]}*${p.sat}/100`))}-${SAT[p.t2]}`, '裝不下的部分變成水滴。', '\\text{公克}')],
      traps: (p) => [[`${SAT[p.t]}-${SAT[p.t2]}`, '把空氣當成已經飽和了，要先乘上相對溼度。', 'misread'], [`${SAT[p.t]}*${p.sat}/100`, '這是原來的水氣量，還要減掉留在空氣裡的。', 'misread'], [`(${SAT[p.t]}-${SAT[p.t2]})*${p.sat}/100`, '相對溼度只用在冷卻前，冷卻後空氣已經飽和。', 'concept']],
      // 反推：冷卻後留下的加上凝結的，占原來飽和量的百分率應該等於題目的溼度。
      check: (p, x) => x.n > 0n && qEq(qDiv(qMul(q(Number(x.n) + SAT[p.t2]! * Number(x.d), Number(x.d)), q(100)), q(SAT[p.t]!)), q(p.sat)),
      seconds: 90,
    }),
  ],
});
export const ATMOSPHERE: readonly GeneratorSpec[] = [lapse, humidity];
