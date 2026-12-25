/** f.chem.solubility 溶解度與結晶。溶解度都用題目給的假設值；judge 用「飽和時溶質比水」相等來檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qDiv, qEq, qMul, qSub, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { dec, val } from './util';

const SKILL = sid('f.chem.solubility');
const RATIO = sid('f.math.ratio');
const G = '\\mathrm{g}';
const NAMES = ['甲', '乙', '丙', '丁', '戊'] as const;
const neat = (...v: Q[]): boolean => v.every((x) => x.n > 0n && qDecimal(x, 1) !== null);

interface Sat {
  who: string;
  /** 每 100 公克水最多溶幾公克。 */
  s: number;
  w: number;
  /** 放進去的量（left）或飽和溶液的質量（solution）。 */
  x: number;
  temp: number;
  mode: 'max' | 'left' | 'solution';
}
const saturated = defineGenerator<Sat>({
  skill: SKILL,
  family: 'saturated',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const who = r.pick(NAMES);
    const temp = r.int(1, 7) * 10;
    const s = r.int(4, 45) * 2;
    const w = r.pick([20, 25, 40, 50, 60, 75, 150, 200, 250, 300, 400]);
    const max = q(s * w, 100);
    if (level === 1) return neat(max) ? { who, s, w, x: 0, temp, mode: 'max' } : null;
    if (level === 2) {
      const x = Number(max.n / max.d) + r.int(3, 30);
      return max.d === 1n ? { who, s, w, x, temp, mode: 'left' } : null;
    }
    const k = r.pick([1, 2, 3, 4, 5, 6, 0.5, 1.5, 2.5]);
    const total = (100 + s) * k;
    return Number.isInteger(total) && neat(toQ(String(s * k))) && k !== 1 ? { who, s, w: 100 * k, x: total, temp, mode: 'solution' } : null;
  },
  fallback: (level) => (level === 1 ? { who: '甲', s: 36, w: 50, x: 0, temp: 20, mode: 'max' } : level === 2 ? { who: '甲', s: 36, w: 50, x: 25, temp: 20, mode: 'left' } : { who: '甲', s: 50, w: 200, x: 300, temp: 20, mode: 'solution' }),
  build(p, level) {
    const max = q(p.s * p.w, 100);
    const intro = `固體${p.who}在 $${p.temp}^\\circ\\mathrm{C}$ 的溶解度是每 $100$ 公克水溶 $${p.s}$ 公克。`;
    if (p.mode === 'solution')
      return {
        kind: 'number',
        stem: `${intro}在這個溫度下，$${p.x}$ 公克的飽和溶液裡，有幾公克的${p.who}？`,
        answer: dec(max),
        traps: numberTraps(max, [
          { v: q(p.x * p.s, 100), note: '把溶液的質量當成水了。溶解度說的是每 $100$ 公克「水」，溶液還包含溶質。', mistake: 'concept' },
          { v: q(p.w), note: '這是水的質量，題目問溶質。', mistake: 'misread' },
          { v: q(p.s), note: `這是 $100$ 公克水能溶的量，題目給的是 $${p.x}$ 公克的溶液。`, mistake: 'misread' },
        ]),
        hints: ['先看題目給的是水的質量，還是溶液的質量。', `$100$ 公克水配成的飽和溶液，總質量是 $100+${p.s}$ 公克。`, `每 $${100 + p.s}$ 公克飽和溶液有 $${p.s}$ 公克溶質，看 $${p.x}$ 公克是幾倍。`],
        steps: [
          { do: '$100$ 公克水配成的飽和溶液有多重', show: val(`100+${p.s}`, String(100 + p.s), G), why: '溶液的質量是水加溶質。' },
          { do: '題目的溶液是它的幾倍', show: val(`${p.x}/${100 + p.s}`, dec(q(p.x, 100 + p.s))), why: '同溫度的飽和溶液，成分比例都一樣。', skill: RATIO },
          { do: '溶質也是同樣的倍數', show: val(`${p.s}*${dec(q(p.x, 100 + p.s))}`, dec(max), G), why: '溶液變幾倍，裡面的溶質就變幾倍。' },
        ],
        seconds: 90,
      };
    const left = qSub(q(p.x), max);
    const step = { do: `$${p.w}$ 公克的水最多能溶多少`, show: val(`${p.s}*${p.w}/100`, dec(max), G), why: '水變幾倍，能溶的量就變幾倍。', skill: RATIO };
    const isMax = p.mode === 'max';
    const ans = isMax ? max : left;
    return {
      kind: 'number',
      stem: isMax ? `${intro}在這個溫度下，$${p.w}$ 公克的水最多能溶解幾公克的${p.who}？` : `${intro}在這個溫度下，把 $${p.x}$ 公克的${p.who}放進 $${p.w}$ 公克的水裡，充分攪拌後，杯底還有幾公克沒有溶解？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: isMax ? qDiv(q(p.s * 100), q(p.w)) : max, note: isMax ? '比例放反了。水越多能溶的越多。' : '這是溶解的量，題目問沒有溶解的。', mistake: isMax ? 'concept' : 'misread' },
        { v: isMax ? q(p.s) : p.x > p.s ? q(p.x - p.s) : null, note: `溶解度的 $${p.s}$ 公克是給 $100$ 公克水的，這裡的水是 $${p.w}$ 公克。`, mistake: 'misread' },
        { v: isMax && qDecimal(q(p.s * p.w, 100 + p.s), 4) !== null ? q(p.s * p.w, 100 + p.s) : null, note: '把水當成溶液了。題目給的就是水的質量，不用再加溶質。', mistake: 'concept' },
      ]),
      hints: [`溶解度是「每 $100$ 公克水」的量，先看這裡有幾公克的水。`, '水的質量和最多能溶的量成正比。', isMax ? `$${p.w}$ 公克的水是 $100$ 公克的 $${dec(q(p.w, 100))}$ 倍。` : `這些水最多溶 $${dec(max)}$ 公克，和放進去的 $${p.x}$ 公克比一比。`],
      steps: isMax ? [step] : [step, { do: '放進去的減掉溶解的', show: val(`${p.x}-${dec(max)}`, dec(left), G), why: '超過上限的部分會留在杯底。' }],
      seconds: level === 1 ? 35 : 55,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const rate = q(p.s, 100);
    if (p.mode === 'max') return qEq(qDiv(v, q(p.w)), rate);
    if (p.mode === 'left') return qEq(qDiv(qSub(q(p.x), v), q(p.w)), rate);
    return v.n < q(p.x).n * v.d && qEq(qDiv(v, qSub(q(p.x), v)), rate);
  },
});

interface Cool {
  who: string;
  hot: number;
  cold: number;
  s1: number;
  s2: number;
  w: number;
  /** 先蒸發掉的水（第 3 級一半的題）。 */
  dry: number;
  mode: 'water' | 'solution' | 'dry';
}
const crystallize = defineGenerator<Cool>({
  skill: SKILL,
  family: 'crystallize',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const who = r.pick(NAMES);
    const cold = r.int(1, 3) * 10;
    const hot = cold + r.int(3, 6) * 10;
    const s2 = r.int(5, 40);
    const s1 = s2 + r.int(8, 70);
    if (level === 1) return { who, hot, cold, s1, s2, w: 100, dry: 0, mode: 'water' };
    const w = r.pick([20, 40, 50, 60, 80, 150, 200, 250, 300]);
    const base = { who, hot, cold, s1, s2, w };
    if (!neat(q((s1 - s2) * w, 100), q(s1 * w, 100))) return null;
    if (level === 2) return { ...base, dry: 0, mode: 'water' };
    const dry = r.int(1, 9) * 10;
    if (r.next() < 0.5) return dry < w && neat(q(s2 * (w - dry), 100)) ? { ...base, dry, mode: 'dry' } : null;
    return Number.isInteger(((100 + s1) * w) / 100) ? { ...base, dry: 0, mode: 'solution' } : null;
  },
  fallback: (level) => (level === 1 ? { who: '甲', hot: 60, cold: 20, s1: 110, s2: 32, w: 100, dry: 0, mode: 'water' } : { who: '甲', hot: 60, cold: 20, s1: 80, s2: 30, w: 200, dry: 0, mode: level === 2 ? 'water' : 'solution' }),
  build(p, level) {
    const had = q(p.s1 * p.w, 100);
    const rest = p.w - p.dry;
    const keep = q(p.s2 * rest, 100);
    const ans = qSub(had, keep);
    const C = (t: number): string => `$${t}^\\circ\\mathrm{C}$`;
    const total = ((100 + p.s1) * p.w) / 100;
    const intro = `固體${p.who}的溶解度（每 $100$ 公克水）：${C(p.hot)} 是 $${p.s1}$ 公克，${C(p.cold)} 是 $${p.s2}$ 公克。`;
    const what = p.mode === 'solution' ? `把 ${C(p.hot)} 的飽和溶液 $${total}$ 公克` : `用 $${p.w}$ 公克的水配成 ${C(p.hot)} 的飽和溶液，`;
    const sol = p.mode === 'solution';
    return {
      kind: 'number',
      stem: `${intro}${what}${p.mode === 'dry' ? `先蒸發掉 $${p.dry}$ 公克的水，再` : ''}冷卻到 ${C(p.cold)}，會析出幾公克的${p.who}？（析出的固體不含水）`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: q(p.s1 - p.s2), note: `這是 $100$ 公克水的差，這裡的水不是 $100$ 公克。`, mistake: 'misread' },
        { v: sol ? q((p.s1 - p.s2) * total, 100) : null, note: '把溶液的質量當成水了。要先算出溶液裡有多少水。', mistake: 'concept' },
        { v: p.mode === 'dry' ? qSub(had, q(p.s2 * p.w, 100)) : null, note: '沒有把蒸發掉的水扣掉。水變少，留得住的溶質也變少。', mistake: 'misread' },
        { v: p.mode === 'dry' ? q((p.s1 - p.s2) * rest, 100) : null, note: '原來溶解的量要用原來的水算，那時候水還沒蒸發。', mistake: 'concept' },
        { v: keep, note: '這是冷卻後還留在水裡的量，題目問析出的。', mistake: 'misread' },
        { v: had, note: '這是原來溶在水裡的全部，冷卻後還有一部分溶著。', mistake: 'misread' },
      ]),
      hints: ['先想冷卻之後，什麼沒變、什麼變少了。', sol ? '先把溶液拆成水和溶質；冷卻時水的質量不變。' : p.mode === 'dry' ? '析出的量＝原來溶的量，減掉剩下的水在低溫能留住的量。' : '水沒有變，但低溫能溶的量變少，多出來的就會析出。', `原來溶了 $${dec(had)}$ 公克${sol ? `，水有 $${p.w}$ 公克` : ''}；再算 $${rest}$ 公克的水在 ${C(p.cold)} 能留住多少。`],
      steps: [
        ...(sol ? [{ do: '先算溶液裡有多少水', show: val(`${total}*100/(100+${p.s1})`, String(p.w), G), why: `每 $${100 + p.s1}$ 公克的飽和溶液裡有 $100$ 公克的水。`, skill: RATIO }] : []),
        { do: `${C(p.hot)} 時溶了多少`, show: val(`${p.s1}*${p.w}/100`, dec(had), G), why: '飽和代表溶到上限。', skill: RATIO },
        ...(p.mode === 'dry' ? [{ do: '蒸發後剩下的水', show: val(`${p.w}-${p.dry}`, String(rest), G), why: '蒸發掉的只有水。' }] : []),
        { do: `${C(p.cold)} 時還能留住多少`, show: val(`${p.s2}*${rest}/100`, dec(keep), G), why: '溫度降低後的上限。', skill: RATIO },
        { do: '兩個相減，就是析出的量', show: val(`${dec(had)}-${dec(keep)}`, dec(ans), G), why: '留不住的部分變成固體。' },
      ],
      seconds: level === 1 ? 45 : level === 2 ? 75 : 110,
    };
  },
  // 析出之後，剩下的溶質比剩下的水，要剛好等於低溫的溶解度。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const water = p.mode === 'solution' ? qSub(q(((100 + p.s1) * p.w) / 100), q(p.s1 * p.w, 100)) : q(p.w);
    const solute = qMul(water, q(p.s1, 100));
    return qEq(qDiv(qSub(solute, v), qAdd(water, q(-p.dry))), q(p.s2, 100));
  },
});
export const SOLUBILITY: readonly GeneratorSpec[] = [saturated, crystallize];
