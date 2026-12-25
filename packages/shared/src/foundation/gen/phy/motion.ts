/**
 * f.phy.motion 位移、速度與加速度。示範自然科：帶單位的填數字題、由錯法算出來的單選誘答。
 * 向東（向右）為正；數字都先選答案再倒推。
 */
import type { Claim } from '../../expr';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDecimal, qDiv, qEq, qMul, qTex, qText, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';

const SKILL = sid('f.phy.motion');
const UNITS = sid('f.phy.units');
const MS = '\\mathrm{m/s}';
const MSS = '\\mathrm{m/s^2}';
const dec = (v: Q): string => qDecimal(v, 3) ?? qText(v);
/** 運算式裡的負數要加括號。 */
const n = (v: number): string => (v < 0 ? `(${v})` : String(v));
const val = (l: string, r: string, unit?: string): Claim => ({ l, op: '=', r, ...(unit && { unit }) });

/** 每一種東西合理的平均速率（公尺每秒，最慢到最快）。 */
const THINGS = [
  { who: '一輛腳踏車', lo: 2, hi: 9 },
  { who: '一位跑步的學生', lo: 2, hi: 6 },
  { who: '一輛電動滑板車', lo: 2, hi: 7 },
  { who: '一輛公車', lo: 4, hi: 20 },
  { who: '一艘小船', lo: 2, hi: 10 },
] as const;

interface Speed {
  who: string;
  /** 每一段：公尺、秒。 */
  legs: Array<{ m: number; s: number }>;
  /** 題目用公里與分鐘給（第 2 級）。 */
  km: boolean;
  ans: string;
}
const avgSpeed = defineGenerator<Speed>({
  skill: SKILL,
  family: 'avg-speed',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const { who, lo, hi } = r.pick(THINGS);
    if (level === 1) {
      const v = r.int(lo, hi);
      const s = r.int(4, 60);
      return { who, legs: [{ m: v * s, s }], km: false, ans: String(v) };
    }
    if (level === 2) {
      // 公里、分鐘：距離是 0.1 公里的倍數，時間是整數分鐘。
      const min = r.int(2, 20);
      const v = r.int(lo * 2, hi * 2) / 2;
      const m = v * min * 60;
      return m % 100 === 0 && m % 1000 !== 0 ? { who, legs: [{ m, s: min * 60 }], km: true, ans: String(v) } : null;
    }
    const [v1, v2] = [r.int(lo, hi), r.int(lo, hi)];
    const [s1, s2] = [r.int(1, 12) * 10, r.int(1, 12) * 10];
    const total = q(v1 * s1 + v2 * s2, s1 + s2);
    // 兩段一樣快、一樣久時，錯的方法也會算對，就不考。
    if (v1 === v2 || s1 === s2 || qDecimal(total, 1) === null) return null;
    return { who, legs: [{ m: v1 * s1, s: s1 }, { m: v2 * s2, s: s2 }], km: false, ans: dec(total) };
  },
  fallback: (level) =>
    level === 1
      ? { who: THINGS[0].who, legs: [{ m: 60, s: 12 }], km: false, ans: '5' }
      : level === 2
        ? { who: THINGS[0].who, legs: [{ m: 2400, s: 480 }], km: true, ans: '5' }
        : { who: THINGS[0].who, legs: [{ m: 60, s: 10 }, { m: 60, s: 30 }], km: false, ans: '3' },
  build(p, level) {
    const M = p.legs.reduce((a, l) => a + l.m, 0);
    const S = p.legs.reduce((a, l) => a + l.s, 0);
    const ans = toQ(p.ans);
    const [one, two] = p.legs as [{ m: number; s: number }, { m: number; s: number }?];
    const km = dec(q(M, 1000));
    const stem = p.km
      ? `${p.who}沿直線前進，$${km}$ 公里花了 $${S / 60}$ 分鐘。平均速率是多少 $${MS}$？`
      : two
        ? `${p.who}沿直線前進，先用 $${one.s}$ 秒走了 $${one.m}$ 公尺，方向不變，再用 $${two.s}$ 秒走了 $${two.m}$ 公尺。整段路的平均速率是多少 $${MS}$？`
        : `${p.who}沿直線前進，$${S}$ 秒走了 $${M}$ 公尺。平均速率是多少 $${MS}$？`;
    const steps: Step[] = [];
    if (p.km) {
      steps.push({ do: '把公里換成公尺', show: val(`${km}*1000`, String(M), '\\mathrm{m}'), why: '答案要用公尺和秒，所以先換單位。', skill: UNITS });
      steps.push({ do: '把分鐘換成秒', show: val(`${S / 60}*60`, String(S), '\\mathrm{s}'), why: '1 分鐘是 60 秒。', skill: UNITS });
    }
    if (two) {
      steps.push({ do: '先加出全部的路程', show: val(`${one.m}+${two.m}`, String(M), '\\mathrm{m}'), why: '平均速率看的是整段路，不是其中一段。' });
      steps.push({ do: '再加出全部的時間', show: val(`${one.s}+${two.s}`, String(S), '\\mathrm{s}'), why: '時間也要用全部的時間。' });
    }
    steps.push({ do: '用總路程除以總時間', show: val(`${M}/${S}`, p.ans, MS), why: '平均速率就是「平均每一秒走幾公尺」。' });
    return {
      kind: 'number',
      stem,
      answer: p.ans,
      traps: numberTraps(ans, [
        ...(two ? [{ v: q(one.m * two.s + two.m * one.s, 2 * one.s * two.s), note: '把兩段的速率相加除以 2 了。兩段花的時間不同，慢的那段如果比較久，影響就比較大，要用總路程除以總時間。', mistake: 'concept' as const }] : []),
        ...(p.km ? [{ v: q(M, 1000 * (S / 60)), note: '直接用公里除以分鐘，沒有換成公尺和秒。', mistake: 'misread' as const, skill: UNITS }, { v: q(M, S / 60), note: '公里換了公尺，但分鐘還沒換成秒。', mistake: 'careless' as const, skill: UNITS }] : []),
        { v: q(S, M), note: '除反了：速率是路程除以時間。', mistake: 'concept' },
      ]),
      hints: [
        p.km ? '先看題目給的單位，和答案要的單位一不一樣。' : '先圈出題目給的路程和時間。',
        two ? '平均速率要用「全部的路程」和「全部的時間」。' : '速率說的是每一秒走幾公尺，所以是路程除以時間。',
        `路程是 $${M}$ 公尺，時間是 $${S}$ 秒，只差最後一步除法。`,
      ],
      steps,
      seconds: level === 1 ? 30 : 60,
    };
  },
  // 用速率乘回時間，看路程對不對；不重做除法。
  judge(p, candidate) {
    const v = parseNumber(candidate);
    const sum = (k: 'm' | 's'): Q => q(p.legs.reduce((a, l) => a + l[k], 0));
    return v !== null && qEq(qMul(v.value, sum('s')), sum('m'));
  },
});

interface Accel {
  v0: number;
  v: number;
  t: number;
}
const text = (a: Q): string => `$${qDecimal(a, 3) ?? qTex(a)}\\ ${MSS}$`;
/** 分數的錯項排後面：前面的夠用就不會出現，學生不能靠「長得怪」刪掉它。 */
const neatFirst = <T extends { text: string }>(list: T[]): T[] => [...list.filter((x) => !x.text.includes('frac')), ...list.filter((x) => x.text.includes('frac'))];
const dir = (v: number): string => (v > 0 ? '向東' : '向西');
const accel = defineGenerator<Accel>({
  skill: SKILL,
  family: 'accel',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const a2 = r.nonzero(-10, 10);
    const t = r.int(2, 9);
    const v0 = level === 3 ? r.nonzero(-20, 20) : r.int(level === 2 ? 5 : 0, 20);
    const v = v0 + (a2 * t) / 2;
    if (!Number.isInteger(v) || v === 0 || Math.abs(v) > 30) return null;
    // 1：同方向變快；2：同方向變慢；3：方向相反（要看正負號）。
    const ok = level === 1 ? v > v0 : level === 2 ? v > 0 && v < v0 : v * v0 < 0;
    return ok ? { v0, v, t } : null;
  },
  fallback: (level) => (level === 1 ? { v0: 4, v: 16, t: 6 } : level === 2 ? { v0: 15, v: 5, t: 4 } : { v0: 8, v: -4, t: 6 }),
  build(p, level) {
    const a = qDiv(q(p.v - p.v0), q(p.t));
    const say = (v: number): string => (v === 0 ? '從靜止開始' : `${dir(v)} $${Math.abs(v)}\\ ${MS}$`);
    const start = p.v0 === 0 ? '一輛車從靜止開始沿東西向的直線前進' : `一輛車沿東西向的直線前進，原本的速度是${say(p.v0)}`;
    return {
      kind: 'single',
      stem: `${start}，經過 $${p.t}$ 秒後，速度變成${say(p.v)}。以向東為正，這段時間的平均加速度是多少？`,
      correct: { text: text(a), note: `末速減初速，再除以時間：每一秒速度改變 $${dec(a)}\\ ${MS}$。${a.n < 0n ? '負號代表加速度向西。' : ''}` },
      wrong: neatFirst([
        { text: text(qDiv(q(p.v0 - p.v), q(p.t))), note: '初速減末速，順序反了。改變量是「後來的減原來的」。', mistake: 'concept' },
        ...(level === 3 ? [{ text: text(qDiv(q(Math.abs(p.v) - Math.abs(p.v0)), q(p.t))), note: '只比較快慢，沒有把方向放進去。向西的速度要寫成負的。', mistake: 'misread' as const }] : []),
        { text: text(qDiv(q(p.v), q(p.t))), note: '只用末速除以時間，忘了減掉原本就有的速度。', mistake: 'concept' },
        { text: text(q(p.v - p.v0)), note: '只算了速度改變多少，還沒除以時間。', mistake: 'careless' },
        { text: text(qDiv(q(p.v + p.v0), q(2))), note: '這是初速和末速的平均，不是加速度。', mistake: 'concept' },
        { text: text(qMul(q(p.v - p.v0), q(p.t))), note: '乘了時間。加速度是「每一秒」改變多少，要除以時間。', mistake: 'concept' },
      ]),
      hints: [
        level === 3 ? '先看兩個速度的方向：以向東為正，向西的速度要怎麼寫？' : '先找出原來的速度、後來的速度和經過的時間。',
        '加速度＝速度的改變量除以時間；改變量是後來的減原來的。',
        `式子是 $\\dfrac{${p.v}-${n(p.v0)}}{${p.t}}$，先算分子，注意正負號。`,
      ],
      steps: [
        { do: `把速度寫成有正負的數：原來 $${p.v0}$，後來 $${p.v}$（單位 $${MS}$）`, why: '以向東為正，向西就是負的。' },
        { do: '算速度改變多少', show: val(`${n(p.v)}-${n(p.v0)}`, String(p.v - p.v0), MS), why: '改變量是後來的減原來的。', skill: sid('f.math.integers') },
        { do: `除以經過的時間，得到 ${text(a)}`, show: val(`${n(p.v - p.v0)}/${p.t}`, dec(a), MSS), why: '加速度是每一秒速度改變多少。' },
      ],
      seconds: level === 3 ? 60 : 40,
    };
  },
  // 從初速開始，照候選的加速度走 t 秒，看會不會變成末速。
  judge(p, candidate) {
    const m = /^\$(-?)(?:\\d?frac\{(\d+)\}\{(\d+)\}|([\d.]+))\\ /.exec(candidate);
    const v = m && parseNumber(`${m[1]}${m[4] ?? `${m[2]}/${m[3]}`}`);
    return !!v && qEq(qMul(v.value, q(p.t)), q(p.v - p.v0));
  },
});

export const MOTION: readonly GeneratorSpec[] = [avgSpeed, accel];
