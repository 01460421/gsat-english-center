/** f.math.data-summary 平均、中位數與百分位數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDecimal, qEq, qMul, qText, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { range, val } from './kit-b';

const SKILL = sid('f.math.data-summary');
const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const sorted = (xs: readonly number[]): number[] => xs.slice().sort((a, b) => a - b);
const medianOf = (xs: readonly number[]): Q => {
  const s = sorted(xs);
  const h = s.length >> 1;
  return s.length % 2 ? q(s[h]!) : q(s[h - 1]! + s[h]!, 2);
};
const show = (xs: readonly number[]): string => xs.map((x) => `$${x}$`).join('、');
const plus = (xs: readonly number[]): string => xs.join('+');

const WHAT = [
  { name: '數學小考的分數', unit: '分', lo: 40, hi: 99 },
  { name: '每天走路的時間', unit: '分鐘', lo: 10, hi: 60 },
  { name: '每天的最高氣溫', unit: '度', lo: 18, hi: 36 },
  { name: '每次投球的時速', unit: '公里', lo: 90, hi: 130 },
] as const;
interface Center {
  xs: number[];
  ctx: number;
  ask: 'mean' | 'median' | 'missing' | 'wrong' | 'merge';
  /** missing：平均；wrong：抄錯的值與正確的值；merge：第二群的人數與平均。 */
  a?: number;
  b?: number;
  n?: number;
}
const center = defineGenerator<Center>({
  skill: SKILL,
  family: 'center',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const ctx = r.int(0, WHAT.length - 1);
    const { lo, hi } = WHAT[ctx]!;
    const make = (n: number): number[] => range(n).map(() => r.int(lo, hi));
    if (level === 1) {
      const xs = make(r.int(5, 6));
      const ask = r.pick(['mean', 'median'] as const);
      // 已經排好的資料看不出會不會先排序。
      if (new Set(xs).size < 4 || xs.every((x, i) => i === 0 || xs[i - 1]! <= x)) return null;
      return ask === 'mean' && sum(xs) % xs.length !== 0 ? null : { xs, ctx, ask };
    }
    if (level === 2) {
      const xs = make(r.int(4, 5));
      const a = r.int(lo, hi);
      const miss = a * (xs.length + 1) - sum(xs);
      return miss < lo || miss > hi || miss === a ? null : { xs, ctx, ask: 'missing', a };
    }
    if (r.next() < 0.5) {
      // 抄錯一個數後更正平均。
      const n = r.pick([10, 20, 25, 40, 50]);
      const wrong = r.int(lo, hi);
      const right = r.int(lo, hi);
      return wrong === right || qDecimal(q(right - wrong, n), 2) === null ? null : { xs: [r.int(lo + 5, hi - 5)], ctx, ask: 'wrong', a: wrong, b: right, n };
    }
    const n1 = r.int(2, 8) * 5;
    const n2 = r.int(2, 8) * 5;
    const [m1, m2] = [r.int(lo, hi), r.int(lo, hi)];
    return n1 === n2 || Math.abs(m1 - m2) < 3 || qDecimal(q(n1 * m1 + n2 * m2, n1 + n2), 1) === null ? null : { xs: [m1, m2], ctx: 0, ask: 'merge', a: n1, b: n2 };
  },
  fallback: (level) => (level === 1 ? { xs: [70, 60, 90, 80, 75], ctx: 0, ask: 'median' } : level === 2 ? { xs: [70, 60, 90, 80], ctx: 0, ask: 'missing', a: 76 } : { xs: [70, 80], ctx: 0, ask: 'merge', a: 10, b: 30 }),
  build(p, level) {
    const w = WHAT[p.ctx]!;
    if (level === 1) {
      const n = p.xs.length;
      const s = sorted(p.xs);
      const med = medianOf(p.xs);
      const mean = q(sum(p.xs), n);
      const mid = q(p.xs[n >> 1]!);
      const unsorted = n % 2 ? mid : q(p.xs[(n >> 1) - 1]! + p.xs[n >> 1]!, 2);
      if (p.ask === 'median')
        return {
          kind: 'number',
          stem: `小光記錄了 $${n}$ 筆${w.name}（單位：${w.unit}），依序是 ${show(p.xs)}。這組資料的中位數是多少？`,
          answer: dec(med),
          traps: numberTraps(med, [
            { v: unsorted, note: '沒有先排順序，直接拿寫在中間的數了。', mistake: 'concept' },
            { v: mean, note: '這是平均數。中位數看的是排在正中間的那一個。', mistake: 'misread' },
            { v: n % 2 ? null : q(s[n / 2 - 1]!), note: '個數是偶數時，中間有兩個數，要取它們的平均。', mistake: 'concept' },
            { v: n % 2 ? null : q(s[n / 2]!), note: '個數是偶數時，中間有兩個數，要取它們的平均。', mistake: 'concept' },
          ]),
          hints: ['中位數和資料寫的先後無關。先做哪一件事？', '先由小到大排好，再找正中間的位置。', n % 2 ? `排好之後，正中間是第 $${(n + 1) / 2}$ 個。` : `排好之後，中間有兩個：第 $${n / 2}$ 個和第 $${n / 2 + 1}$ 個。`],
          steps: [
            { do: `由小到大排好：${show(s)}`, why: '中位數是「排在正中間」的數，要先排好。' },
            n % 2
              ? { do: `正中間是第 $${(n + 1) / 2}$ 個，中位數是 $${dec(med)}$`, show: val(`(${n}+1)/2`, String((n + 1) / 2)), why: `它的前面和後面各有 $${(n - 1) / 2}$ 個數。` }
              : { do: `中間兩個數取平均，中位數是 $${dec(med)}$`, show: val(`(${s[n / 2 - 1]!}+${s[n / 2]!})/2`, dec(med)), why: '個數是偶數，正中間落在兩個數之間。' },
          ],
          seconds: 40,
        };
      return {
        kind: 'number',
        stem: `小光記錄了 $${n}$ 筆${w.name}（單位：${w.unit}），依序是 ${show(p.xs)}。這組資料的平均數是多少？`,
        answer: dec(mean),
        traps: numberTraps(mean, [
          { v: med, note: '這是中位數。平均數要把全部加起來，再除以個數。', mistake: 'misread' },
          { v: q(s[0]! + s[n - 1]!, 2), note: '只取了最大和最小的平均。每一筆都要算進去。', mistake: 'concept' },
          { v: q(sum(p.xs), n - 1), note: `除錯個數了。一共有 $${n}$ 筆。`, mistake: 'careless' },
        ]),
        hints: ['平均數是「全部平分之後，每一筆有多少」。', '全部加起來，再除以個數。', `一共有 $${n}$ 筆，總和是 $${sum(p.xs)}$。`],
        steps: [
          { do: '全部加起來', show: val(plus(p.xs), String(sum(p.xs))), why: '每一筆都要算進去。' },
          { do: `除以個數，平均數是 $${dec(mean)}$`, show: val(`${sum(p.xs)}/${n}`, dec(mean)), why: '把總和平分給每一筆。' },
        ],
        seconds: 45,
      };
    }
    if (p.ask === 'missing') {
      const n = p.xs.length + 1;
      const need = p.a! * n;
      const ans = need - sum(p.xs);
      return {
        kind: 'number',
        stem: `小光記錄了 $${n}$ 筆${w.name}（單位：${w.unit}），平均是 $${p.a!}$。其中 $${n - 1}$ 筆是 ${show(p.xs)}。剩下的那一筆是多少？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(p.a! * (n - 1) - sum(p.xs)), note: `總和要用全部 $${n}$ 筆來算，不是已知的 $${n - 1}$ 筆。`, mistake: 'concept' },
          { v: q(2 * p.a! * (n - 1) - sum(p.xs), n - 1), note: '不能拿平均數和其他幾筆的平均來平衡，因為兩邊的筆數不同。', mistake: 'concept' },
          { v: q(p.a!), note: '平均是這個數，不代表剩下的那一筆也是。', mistake: 'concept' },
        ]),
        hints: ['知道平均和筆數，就能知道什麼？', '平均乘以筆數，就是全部的總和。', `全部的總和是 $${p.a!}\\times${n}$，再減掉已知的幾筆。`],
        steps: [
          { do: '由平均求總和', show: val(`${p.a!}*${n}`, String(need)), why: '平均是總和除以筆數，反過來就是乘。' },
          { do: '已知的幾筆加起來', show: val(plus(p.xs), String(sum(p.xs))), why: '先合起來，減一次就好。' },
          { do: `相減，剩下的那一筆是 $${ans}$`, show: val(`${need}-${sum(p.xs)}`, String(ans)), why: '全部的總和減掉已知的，就是剩下的。' },
        ],
        seconds: 55,
      };
    }
    if (p.ask === 'wrong') {
      const [m, a, b, n] = [p.xs[0]!, p.a!, p.b!, p.n!];
      const ans = q(m * n + b - a, n);
      const steps: Step[] = [
        { do: '看總和差多少', show: val(`${b}-${a}`, String(b - a)), why: '只有這一筆不同，總和就只差這麼多。' },
        { do: '把差距平分給每一筆', show: val(`${b - a < 0 ? `(${b - a})` : b - a}/${n}`, dec(q(b - a, n))), why: `總和差 $${b - a}$，平均就差這個數除以 $${n}$。` },
        { do: `正確的平均是 $${dec(ans)}$`, show: val(b > a ? `${m}+${dec(q(b - a, n))}` : `${m}-${dec(q(a - b, n))}`, dec(ans)), why: '從原來的平均調整過來就好，不用重算。' },
      ];
      return {
        kind: 'number',
        stem: `小光記錄了 $${n}$ 筆${w.name}（單位：${w.unit}），算出平均是 $${m}$。後來發現有一筆 $${b}$ 被抄成 $${a}$，其他都正確。正確的平均是多少？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: q(m * n + a - b, n), note: '調整的方向反了。正確的數比抄錯的大，平均就要變大；比較小，平均就要變小。', mistake: 'logic' },
          { v: q(m + b - a), note: `把差距整個加到平均上了。這個差距要由 $${n}$ 筆平分。`, mistake: 'concept' },
          { v: q(m), note: '改了一筆，總和就變了，平均也會跟著變。', mistake: 'concept' },
        ]),
        hints: ['只改了一筆。先想總和變了多少。', '總和的差距，由全部的筆數平分，就是平均的差距。', `總和差 $${b - a}$，要除以 $${n}$。`],
        steps,
        seconds: 75,
      };
    }
    const [m1, m2] = [p.xs[0]!, p.xs[1]!];
    const [n1, n2] = [p.a!, p.b!];
    const all = n1 * m1 + n2 * m2;
    const ans = q(all, n1 + n2);
    return {
      kind: 'number',
      stem: `甲班有 $${n1}$ 人，數學平均 $${m1}$ 分；乙班有 $${n2}$ 人，數學平均 $${m2}$ 分。兩班合起來的平均是多少分？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: q(m1 + m2, 2), note: '把兩個平均直接再平均了。兩班人數不同，人多的班要算得比較重。', mistake: 'concept' },
        { v: q(n1 * m2 + n2 * m1, n1 + n2), note: '人數和平均配錯班了。', mistake: 'careless' },
        { v: q(all), note: '這是全部的總分，還要除以總人數。', mistake: 'careless' },
      ]),
      hints: ['先分別求兩班的總分。', '全部的總分除以全部的人數，不能只把兩個平均再平均。', `甲班的總分是 $${n1}\\times${m1}=${n1 * m1}$。乙班也一樣算。`],
      steps: [
        { do: '兩班的總分加起來', show: val(`${n1}*${m1}+${n2}*${m2}`, String(all)), why: '總分等於人數乘以平均。' },
        { do: `除以總人數，平均是 $${dec(ans)}$ 分`, show: val(`${all}/(${n1}+${n2})`, dec(ans)), why: '平均一定是全部的總和除以全部的人數。' },
      ],
      seconds: 65,
    };
  },
  // 平均：每筆與平均的差加起來是 0。中位數：把資料一次去掉最大和最小，直到剩一或兩個。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const x = Number(v.n) / Number(v.d);
    const zero = (d: number): boolean => Math.abs(d) < 1e-6;
    if (p.ask === 'mean') return zero(p.xs.reduce((a, y) => a + (y - x), 0));
    if (p.ask === 'median') {
      const left = p.xs.slice();
      while (left.length > 2) {
        left.splice(left.indexOf(Math.max(...left)), 1);
        left.splice(left.indexOf(Math.min(...left)), 1);
      }
      return left.length === 1 ? x === left[0] : zero(left[0]! - x + (left[1]! - x));
    }
    if (p.ask === 'missing') return zero([...p.xs, x].reduce((a, y) => a + (y - p.a!), 0));
    if (p.ask === 'wrong') return zero((x - p.xs[0]!) * p.n! - (p.b! - p.a!));
    return zero(p.a! * (p.xs[0]! - x) + p.b! * (p.xs[1]! - x));
  },
});

interface Rank {
  xs: number[];
  k: number;
}
const NAMES: Readonly<Record<number, string>> = { 25: '（也就是第 1 四分位數）', 50: '（也就是中位數）', 75: '（也就是第 3 四分位數）' };
const percentile = defineGenerator<Rank>({
  skill: SKILL,
  family: 'percentile',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const n = level === 1 ? r.pick([9, 10, 11, 13, 14, 15]) : level === 2 ? r.pick([8, 10, 12, 16, 20]) : r.pick([11, 12, 13, 15, 16, 18, 20]);
    const k = level === 1 ? r.pick([25, 30, 40, 60, 75, 80, 90]) : level === 2 ? r.pick([25, 50, 75, 20, 40, 60]) : r.pick([10, 20, 25, 35, 45, 65, 70, 75, 85]);
    const whole = (n * k) % 100 === 0;
    // 第 1 級先練「不是整數，往上進一位」；第 2 級練剛好整除；第 3 級兩種都有、而且沒有排好。
    if ((level === 1 && whole) || (level === 2 && !whole)) return null;
    const pool = r.shuffle(range(60, 40)).slice(0, n);
    const xs = level === 3 ? pool : sorted(pool);
    return level === 3 && xs.every((x, i) => i === 0 || xs[i - 1]! <= x) ? null : { xs, k };
  },
  fallback: (level) => ({ xs: level === 2 ? [41, 45, 52, 58, 60, 66, 71, 80] : [41, 45, 52, 58, 60, 66, 71, 80, 90], k: 25 }),
  build(p, level) {
    const n = p.xs.length;
    const s = sorted(p.xs);
    const pos = q(n * p.k, 100);
    const whole = pos.d === 1n;
    const i = whole ? Number(pos.n) : Math.ceil((n * p.k) / 100);
    const ans = whole ? q(s[i - 1]! + s[i]!, 2) : q(s[i - 1]!);
    const rounded = Math.round((n * p.k) / 100);
    const base = level === 3 ? `某次測驗 $${n}$ 位同學的分數是 ${show(p.xs)}。` : `某次測驗 $${n}$ 位同學的分數，由小到大是 ${show(p.xs)}。`;
    const steps: Step[] = [
      ...(level === 3 ? [{ do: `由小到大排好：${show(s)}`, why: '百分位數看的是排名，要先排好。' }] : []),
      { do: '算出位置', show: val(`${n}*${p.k}/100`, dec(pos)), why: `把 $${n}$ 筆資料看成 $100\\%$，找出 $${p.k}\\%$ 在哪裡。` },
      whole
        ? { do: `剛好是整數，取第 $${i}$ 個和第 $${i + 1}$ 個的平均，得到 $${dec(ans)}$`, show: val(`(${s[i - 1]!}+${s[i]!})/2`, dec(ans)), why: `分界剛好落在這兩筆之間。` }
        : { do: `不是整數，往上進到第 $${i}$ 個，得到 $${dec(ans)}$`, why: `第 $${i}$ 個才滿足「至少有 $${p.k}\\%$ 的資料小於或等於它」。` },
    ];
    return {
      kind: 'number',
      stem: `${base}第 $${p.k}$ 百分位數${NAMES[p.k] ?? ''}是多少分？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: level === 3 ? q(p.xs[i - 1]!) : null, note: '沒有先由小到大排好。', mistake: 'careless' },
        { v: whole ? q(s[i - 1]!) : i >= 2 ? q(s[i - 2]!) : null, note: whole ? `位置剛好是整數時，要取第 $${i}$ 個和第 $${i + 1}$ 個的平均。` : `位置不是整數時要往上進，不是捨去。`, mistake: 'concept' },
        { v: whole ? q(s[i]!) : rounded >= 1 && rounded < i ? q(s[rounded - 1]!) : i < n ? q(s[i]!) : null, note: whole ? `只取了後面那一個，還要和第 $${i}$ 個平均。` : `位置是 $${dec(pos)}$，直接進到第 $${i}$ 個就好。`, mistake: 'concept' },
        { v: q(p.k), note: '百分位數是資料裡的分數，不是百分比本身。', mistake: 'concept' },
        { v: q(s[n - i]!), note: '從大的那一端數起了。要從最小的開始數。', mistake: 'misread' },
      ]),
      hints: [level === 3 ? '先把資料由小到大排好。' : '先算這個百分位數排在第幾個位置。', `位置是筆數乘以百分比：$${n}\\times\\dfrac{${p.k}}{100}$。`, whole ? `位置剛好是 $${dec(pos)}$，是整數，要看第 $${i}$ 個和它的下一個。` : `位置是 $${dec(pos)}$，不是整數，往上進一位。`],
      steps,
      seconds: level === 3 ? 90 : 50,
    };
  },
  // 用定義：至少 k% 的資料 ≤ 它、至少 (100-k)% 的資料 ≥ 它；符合的範圍取正中間。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const n = p.xs.length;
    const ok = (x: number): boolean => p.xs.filter((y) => y <= x).length * 100 >= n * p.k && p.xs.filter((y) => y >= x).length * 100 >= n * (100 - p.k);
    const fits = p.xs.filter(ok);
    return qEq(qMul(v, q(2)), toQ(String(Math.min(...fits) + Math.max(...fits))));
  },
});

export const DATA_SUMMARY: readonly GeneratorSpec[] = [center, percentile];
