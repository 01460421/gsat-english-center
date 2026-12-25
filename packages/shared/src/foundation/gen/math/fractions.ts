/** f.math.fractions 分數與小數運算。judge 把候選答案乘回分母，只比整數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDecimal, qDiv, qEq, qMul, qNeg, qSub, qText, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, gcd, hints, joinTerms, lcm, m, mq } from './kit-a';

const SKILL = sid('f.math.fractions');
type F = [number, number];
const ft = ([n, d]: F): string => (d === 1 ? `${n}` : `${n}/${d}`);
const reducedF = ([n, d]: F): boolean => gcd(n, d) === 1;
const join = (fs: readonly F[]): string => joinTerms(fs.map(ft));

/** 公分母從哪裡來：從最大的分母開始，一倍一倍試。 */
function whyLcm(ds: readonly number[], L: number): string {
  const big = Math.max(...ds);
  const rest = [...new Set(ds.filter((d) => d !== big))].map((d) => `$${d}$`).join('、');
  if (L === big) return `$${L}$ 剛好能被 ${rest} 整除，直接用它。`;
  const tries = Array.from({ length: Math.min(4, L / big) }, (_, i) => big * (i + 1));
  return `從大的分母 $${big}$ 開始試倍數：${tries.map((x) => `$${x}$`).join('、')}${tries.at(-1) === L ? '' : `……一直到 $${L}$`}，試到能被 ${rest} 整除為止。`;
}
const addSub = defineGenerator<{ fs: F[] }>({
  skill: SKILL,
  family: 'add-sub',
  version: 2,
  source: 'calc',
  draw(r, level) {
    const one = (d: number): F => [r.nonzero(-(d - 1 || 1), d - 1 || 1), d];
    let fs: F[];
    if (level === 1) {
      const d = r.int(2, 9);
      const k = r.int(2, 4);
      fs = r.next() < 0.5 ? [one(d), one(d * k)] : [one(d * k), one(d)];
      fs[0] = [Math.abs(fs[0]![0]), fs[0]![1]];
    } else if (level === 2) fs = [one(r.int(3, 12)), one(r.int(3, 12))];
    else fs = [[r.nonzero(-5, 5), 1], one(r.int(2, 9)), one(r.int(3, 9))];
    if (!fs.every(reducedF)) return null;
    const ds = fs.map((f) => f[1]).filter((d) => d > 1);
    const L = ds.reduce(lcm);
    if (L > 60 || (level > 1 && (ds[0] === ds[1] || L === ds[0] || L === ds[1]))) return null;
    const total = fs.reduce((s, [n, d]) => qAdd(s, q(n, d)), q(0));
    return total.n === 0n ? null : { fs };
  },
  fallback: (level) => ({ fs: level === 1 ? [[1, 3], [1, 6]] : level === 2 ? [[3, 4], [-5, 6]] : [[2, 1], [-3, 4], [-1, 6]] }),
  build(p) {
    const src = join(p.fs);
    const L = p.fs.map((f) => f[1]).reduce(lcm);
    const up = p.fs.map(([n, d]): F => [(n * L) / d, L]);
    const top = up.reduce((s, f) => s + f[0], 0);
    const ans = q(top, L);
    const steps: Step[] = [
      S(`分母的最小公倍數是 $${L}$，每個分數都換成分母 $${L}$`, eq(src, join(up)), `${whyLcm(p.fs.map((f) => f[1]).filter((d) => d > 1), L)}分子和分母同乘一個數，大小不變。`),
      S('分母不動，分子相加減', eq(join(up), `${top}/${L}`), `每一份都是 $${L}$ 分之一，只要數有幾份。`, 'integers'),
    ];
    if (gcd(top, L) > 1) steps.push(S(`約分：分子分母同除以 $${gcd(top, L)}$，得到 ${mq(ans)}`, eq(`${top}/${L}`, qText(ans)), '題目要最簡分數，約到沒有公因數為止。'));
    const nSum = p.fs.reduce((s, f) => s + f[0], 0);
    const dSum = p.fs.reduce((s, f) => s + f[1], 0);
    return {
      kind: 'number',
      reduced: true,
      stem: `計算 ${m(src)}，答案寫成最簡分數（或整數）。`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(q(nSum, dSum), '分子加分子、分母加分母了。分母是「每一份多大」，不能相加，要先通分。'),
        T(q(nSum, L), `分母改成 $${L}$，分子卻沒有跟著乘。`),
        T(q(up.reduce((s, f) => s + Math.abs(f[0]), 0), L), '通分是對的，但負號不見了。', 'careless', 'integers'),
        T(qNeg(ans), '數字的大小對，正負號反了。', 'calculation', 'integers'),
      ]),
      hints: hints(qText(ans), '先看每個分數的分母一不一樣。', '分母不同就先通分：找一個大家都能整除的數。', `通分後是 ${m(join(up))}，接著只算分子。`, '通分後分母不動，只算分子。'),
      steps,
      seconds: 30 + 20 * p.fs.length,
    };
  },
  judge(p, c) {
    const v = cand(c);
    if (!v) return false;
    const all = p.fs.reduce((s, f) => s * f[1], 1);
    const want = p.fs.reduce((s, [n], i) => s + n * p.fs.reduce((t, g, j) => (j === i ? t : t * g[1]), 1), 0);
    return qEq(qMul(v, q(all)), q(want));
  },
});

interface MD {
  a: F;
  b: F;
  c: F;
}
const mulDiv = defineGenerator<MD>({
  skill: SKILL,
  family: 'mul-div',
  version: 2,
  source: 'calc',
  draw(r, level) {
    const f = (neg: boolean): F => [r.nonzero(neg ? -9 : 1, 9), r.int(2, 12)];
    const p: MD = { a: f(level > 1), b: f(false), c: level === 3 ? f(true) : [1, 1] };
    if (![p.a, p.b].every(reducedF) || (level === 3 && (!reducedF(p.c) || Math.abs(p.c[0]) === p.c[1]))) return null;
    // 至少有一個地方可以約分，不然只是乘大數字。
    if (level === 1 && gcd(p.a[0], p.b[1]) * gcd(p.b[0], p.a[1]) === 1) return null;
    if (level === 2 && gcd(p.a[0], p.b[0]) * gcd(p.a[1], p.b[1]) === 1) return null;
    if (level === 3) {
      if (p.a[1] === p.b[1] || lcm(p.a[1], p.b[1]) > 36) return null;
      const s = qSub(q(...p.a), q(...p.b));
      const v = s.n === 0n ? null : qDiv(s, q(...p.c));
      if (!v || v.d > 60n || v.n > 99n || v.n < -99n) return null;
    }
    return p;
  },
  fallback: (level) => (level === 1 ? { a: [3, 4], b: [2, 9], c: [1, 1] } : level === 2 ? { a: [-3, 4], b: [9, 10], c: [1, 1] } : { a: [1, 2], b: [2, 3], c: [5, 6] }),
  build(p, level) {
    const [a, b] = [q(...p.a), q(...p.b)];
    if (level === 1) {
      const ans = qMul(a, b);
      const n = p.a[0] * p.b[0];
      const d = p.a[1] * p.b[1];
      const g = gcd(n, d);
      return {
        kind: 'number',
        reduced: true,
        stem: `計算 $${m(ft(p.a)).slice(1, -1)}\\times ${m(ft(p.b)).slice(1, -1)}$，答案寫成最簡分數（或整數）。`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          T(qDiv(a, b), '這是除法的作法。乘法不用把第二個分數上下顛倒。'),
          T(q(p.a[0] * p.b[0], lcm(p.a[1], p.b[1])), '乘法不用通分，分母是直接相乘。'),
          T(q(p.a[0] + p.b[0], p.a[1] + p.b[1]), '這是把分子、分母分別相加。題目是乘法。', 'misread'),
          T(qAdd(a, b), '算成加法了。', 'misread'),
        ]),
        hints: ['乘法不需要通分。', '分子乘分子，分母乘分母；乘之前先找可以約掉的數。', `分子與分母可以同除以 $${g}$。`],
        steps: [
          S('分子乘分子、分母乘分母', eq(`${ft(p.a)}*(${ft(p.b)})`, `${n}/${d}`), `先切成 $${p.a[1]}$ 份，再把每一份切成 $${p.b[1]}$ 份，一共是 $${d}$ 份。`),
          S(`分子分母同除以 $${g}$，得到 ${mq(ans)}`, eq(`${n}/${d}`, qText(ans)), '上下同除一個數，大小不變。先約再乘也可以，數字會比較小。'),
        ],
        seconds: 40,
      };
    }
    const flip = (f: F): F => (f[0] < 0 ? [-f[1], -f[0]] : [f[1], f[0]]);
    const top = level === 2 ? a : qSub(a, b);
    const den = level === 2 ? p.b : p.c;
    const ans = qDiv(top, q(...den));
    const inv = flip(den);
    const invT = inv[0] < 0 ? `(${ft(inv)})` : `(${ft(inv)})`;
    const shown = level === 2 ? `${m(ft(p.a)).slice(1, -1)}\\div ${m(ft(p.b)).slice(1, -1)}` : `\\left(${m(`${ft(p.a)}-${ft(p.b)}`).slice(1, -1)}\\right)\\div ${den[0] < 0 ? `\\left(${m(ft(den)).slice(1, -1)}\\right)` : m(ft(den)).slice(1, -1)}`;
    const steps: Step[] = [];
    if (level === 3) steps.push(S('先算括號裡面：通分再相減', eq(`${ft(p.a)}-${ft(p.b)}`, qText(top)), '括號先算。', 'order-ops'));
    // 不寫成「分數除以分數」的繁分數：題目用 ÷，步驟也照著寫。
    steps.push({ do: `除號後面的 ${mq(q(...den))} 上下對調，變成 ${mq(q(...inv))}，$\\div$ 改成 $\\times$`, why: `除以一個分數，等於乘它的倒數。只換除號後面那一個，前面的 ${mq(top)} 不動。` });
    steps.push(S(`相乘並約分，得到 ${mq(ans)}`, eq(`${top.n < 0n ? `(${qText(top)})` : qText(top)}*${invT}`, qText(ans)), '分子乘分子、分母乘分母，再約到最簡。'));
    return {
      kind: 'number',
      reduced: true,
      stem: `計算 $${shown}$，答案寫成最簡分數（或整數）。`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(qMul(top, q(...den)), '除法直接用乘的，忘了把後面的分數上下顛倒。'),
        T(qDiv(q(...den), top), '顛倒的是前面那個分數。要顛倒的是除號**後面**的。'),
        T(level === 3 ? qSub(a, qDiv(b, q(...den))) : null, '括號沒有先算，只有第二個分數被除到。', 'concept', 'order-ops'),
        T(level === 3 && p.a[1] !== p.b[1] ? qDiv(q(p.a[0] - p.b[0], p.a[1] - p.b[1]), q(...den)) : null, '括號裡的減法沒有通分，直接上減上、下減下了。'),
        T(qNeg(ans), '數字的大小對，正負號反了。', 'calculation', 'integers'),
      ]),
      hints: hints(qText(ans), level === 3 ? '先看括號，括號裡要先算。' : '先看除號後面是哪一個分數。', '除以一個分數，等於乘以它的倒數。', `除號後面的分數顛倒之後是 ${mq(q(...inv))}。`, '顛倒之後就是分數的乘法，能約先約。'),
      steps,
      seconds: level === 2 ? 45 : 80,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return qEq(qMul(v, q(p.a[1] * p.b[1])), q(p.a[0] * p.b[0]));
    // 商 × 除數 要等於被除數。
    const den = level === 2 ? p.b : p.c;
    const back = qMul(v, q(...den));
    return level === 2 ? qEq(back, q(...p.a)) : qEq(qAdd(back, q(...p.b)), q(...p.a));
  },
});

interface Dec {
  x: string;
  y: string;
}
const dec = (v: Q): string => qDecimal(v, 6) ?? qText(v);
const decimal = defineGenerator<Dec>({
  skill: SKILL,
  family: 'decimal',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const digits = r.pick([1, 2, 2, 2, 3]);
      const n = r.int(2, digits === 3 ? 999 : 10 ** digits * 2 - 1);
      const s = 10 ** digits;
      return n % 10 === 0 || gcd(n, s) === 1 ? null : { x: dec(q(n, s)), y: '1' };
    }
    if (level === 2) {
      const a = r.int(2, 99);
      const b = r.int(2, 25);
      return a % 10 === 0 || b % 10 === 0 ? null : { x: dec(q(a, r.pick([10, 100]))), y: dec(q(b, r.pick([10, 100]))) };
    }
    const b = r.int(2, 25);
    const k = r.int(2, 60);
    const s = r.pick([100, 1000]);
    if (b % 10 === 0 || b === 1) return null;
    const t = r.pick([1, 10]);
    const x = q(b * k * t, s);
    return x.d === 1n || dec(x).length > 6 ? null : { x: dec(x), y: dec(q(b, s)) };
  },
  fallback: (level) => (level === 1 ? { x: '0.35', y: '1' } : level === 2 ? { x: '0.6', y: '0.35' } : { x: '3.6', y: '0.04' }),
  build(p, level) {
    const [x, y] = [toQ(p.x), toQ(p.y)];
    const places = (s: string): number => (s.split('.')[1] ?? '').length;
    if (level === 1) {
      const s = 10 ** places(p.x);
      const n = Number(qMul(x, q(s)).n);
      const g = gcd(n, s);
      return {
        kind: 'number',
        reduced: true,
        stem: `把 $${p.x}$ 化成最簡分數。`,
        answer: qText(x),
        traps: numberTraps(x, [
          T(q(n, s * 10), '分母多了一個 $0$。小數點後有幾位，分母就有幾個 $0$。', 'calculation'),
          T(q(n, s / 10), '分母少了一個 $0$。小數點後有幾位，分母就有幾個 $0$。', 'calculation'),
          T(q(s, n), '分子和分母放反了。小數點後的位數決定的是分母。', 'careless'),
        ]),
        hints: ['先數小數點後面有幾位。', '一位是十分之幾，兩位是百分之幾，三位是千分之幾。', `先寫成分母是 $${s}$ 的分數，再上下同除以 $${g}$。`],
        steps: [S(`小數點後有 $${places(p.x)}$ 位，分母寫 $${s}$`, eq(p.x, `${n}/${s}`), `最後一位的一格是 $${s}$ 分之一。`), S(`分子分母同除以 $${g}$，得到 ${mq(x)}`, eq(`${n}/${s}`, qText(x)), '約到沒有公因數為止。')],
        seconds: 30,
      };
    }
    if (level === 2) {
      const [px, py] = [places(p.x), places(p.y)];
      const [nx, ny] = [Number(qMul(x, q(10 ** px)).n), Number(qMul(y, q(10 ** py)).n)];
      const ans = qMul(x, y);
      return {
        kind: 'number',
        stem: `計算 $${p.x}\\times ${p.y}$。`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          T(qMul(ans, q(10)), `小數點少移一位。兩個數的小數位數合起來是 $${px + py}$ 位。`, 'calculation'),
          T(qDiv(ans, q(10)), `小數點多移一位。兩個數的小數位數合起來是 $${px + py}$ 位。`, 'calculation'),
          T(q(nx * ny), '只算了整數相乘，小數點還沒有放回去。', 'careless'),
          T(qAdd(x, y), '算成加法了。', 'misread'),
        ]),
        hints: ['先不看小數點，當成整數相乘。', '兩個數的小數位數加起來，就是答案的小數位數（最後的 $0$ 可以省略）。', `$${nx}\\times ${ny}$ 算好之後，小數點往左移 $${px + py}$ 位。`],
        steps: [
          S('先當成整數相乘', eq(`${nx}*${ny}`, `${nx * ny}`), `$${p.x}$ 是 $${nx}$ 的 $${10 ** px}$ 分之一，$${p.y}$ 是 $${ny}$ 的 $${10 ** py}$ 分之一。`),
          S(`小數位數合起來 $${px + py}$ 位，得到 $${dec(ans)}$`, eq(`${nx * ny}/${10 ** (px + py)}`, dec(ans)), '前面把小數當成整數來乘，等於放大了，最後要除回來。'),
        ],
        seconds: 45,
      };
    }
    const k = 10 ** places(p.y);
    const [xx, yy] = [qMul(x, q(k)), qMul(y, q(k))];
    const ans = qDiv(x, y);
    return {
      kind: 'number',
      stem: `計算 $${p.x}\\div ${p.y}$。`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(qDiv(ans, q(10)), '小數點少移一位。被除數和除數要移一樣多。', 'calculation'),
        T(qDiv(ans, q(k)), '只把除數變成整數，被除數忘了一起乘。'),
        T(qMul(ans, q(10)), '小數點多移一位。被除數和除數要移一樣多。', 'calculation'),
        T(qMul(x, y), '算成乘法了。除以比 $1$ 小的數，答案應該變大。', 'misread'),
      ]),
      hints: hints(qText(ans), '先讓除號後面變成整數。', '被除數和除數同乘一個數，商不會變。', `同乘 $${k}$ 之後，變成 $${qText(xx)}\\div ${qText(yy)}$。`, `兩個數同乘 $${k}$，再做整數的除法。`),
      steps: [S(`兩個數同乘 $${k}$，除數變成整數`, eq(`${p.x}/${p.y}`, `${dec(xx)}/${qText(yy)}`), '上下同乘一個數，分數的大小不變。'), S(`相除，得到 $${qText(ans)}$`, eq(`${dec(xx)}/${qText(yy)}`, qText(ans)), '除以比 $1$ 小的數，答案會比原來大，可以用來檢查。')],
      seconds: 55,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 2) return qEq(qDiv(v, toQ(p.y)), toQ(p.x));
    return qEq(qMul(v, toQ(p.y)), toQ(p.x));
  },
});
export const FRACTIONS: readonly GeneratorSpec[] = [addSub, mulDiv, decimal];
