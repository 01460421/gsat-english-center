/** f.math.sequence 等差、等比與求和。judge 一項一項寫出來、一項一項加，不用公式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qMul, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, exprTex, hints, linear, par } from './kit-a';

const SKILL = sid('f.math.sequence');
interface Ar {
  a: number;
  d: number;
  n: number;
  /** 第 2、3 級已知的兩項是第 i、j 項。 */
  i: number;
  j: number;
}
const arithmetic = defineGenerator<Ar>({
  skill: SKILL,
  family: 'arithmetic',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ar = { a: r.int(-20, 30), d: r.nonzero(-9, 9), n: r.int(8, 30), i: r.int(2, 6), j: r.int(7, 14) };
    if (p.a === 0 || p.n === p.j) return null;
    if (level === 3 && p.n > 20) return null;
    return p;
  },
  fallback: () => ({ a: 5, d: 3, n: 12, i: 3, j: 8 }),
  build(p, level) {
    const at = (k: number): number => p.a + (k - 1) * p.d;
    const an = at(p.n);
    const [u, v] = [at(p.i), at(p.j)];
    if (level === 1)
      return {
        kind: 'number',
        stem: `等差數列的首項是 $${p.a}$，公差是 $${p.d}$，第 $${p.n}$ 項是多少？`,
        answer: `${an}`,
        traps: numberTraps(q(an), [
          T(an + p.d, `從第 $1$ 項走到第 $${p.n}$ 項，只走了 $${p.n - 1}$ 步，不是 $${p.n}$ 步。`),
          T(p.a - (p.n - 1) * p.d, '公差的正負號看反了。', 'calculation', 'integers'),
          T((p.n - 1) * p.d, `忘了加上首項 $${p.a}$。`, 'careless'),
          T((p.a + p.d) * (p.n - 1), '先乘再加。公差要先乘走的步數，再加首項。', 'concept', 'order-ops'),
        ]),
        hints: hints(`${an}`, '等差數列每走一步，就加一次公差。', `從第 $1$ 項走到第 $${p.n}$ 項，要走幾步？`, `走 $${p.n - 1}$ 步，一共加了 $${(p.n - 1) * p.d}$，再加上首項。`, '用步數乘公差，再加上首項。'),
        steps: [S(`走 $${p.n - 1}$ 步，每步加 $${p.d}$`, eq(`${p.n - 1}*${par(p.d)}`, `${(p.n - 1) * p.d}`), '第 $1$ 項不用走，所以步數比項數少 $1$。', 'integers'), S(`加上首項，第 $${p.n}$ 項是 $${an}$`, eq(`${p.a}+${par((p.n - 1) * p.d)}`, `${an}`), '從首項出發，把走過的都加上去。', 'integers')],
        seconds: 40,
      };
    const s1 = S(`從第 $${p.i}$ 項到第 $${p.j}$ 項走了 $${p.j - p.i}$ 步，先求公差`, eq(`(${v}-${par(u)})/${p.j - p.i}`, `${p.d}`), '兩項的差，是公差乘上走的步數。', 'integers');
    if (level === 2)
      return {
        kind: 'number',
        stem: `等差數列的第 $${p.i}$ 項是 $${u}$，第 $${p.j}$ 項是 $${v}$，第 $${p.n}$ 項是多少？`,
        answer: `${an}`,
        traps: numberTraps(q(an), [
          T(qAdd(q(u), qMul(q(p.n - p.i), q(v - u, p.j))), `公差要除以走的步數 $${p.j - p.i}$，不是除以 $${p.j}$。`),
          T(u + p.n * p.d, `從第 $${p.i}$ 項出發，只要走 $${p.n - p.i}$ 步。`),
          T(p.d, '這是公差，還要再走到題目問的那一項。', 'misread'),
          T(v - p.d * (p.n - p.i), '走的方向或起點弄錯了。', 'careless'),
        ]),
        hints: hints(`${an}`, '先用已知的兩項求公差。', `從第 $${p.i}$ 項到第 $${p.j}$ 項，走了 $${p.j - p.i}$ 步。`, `公差是 $${p.d}$，再從第 $${p.i}$ 項走 $${p.n - p.i}$ 步。`, '求出公差後，從已知的一項走過去。'),
        steps: [s1, S(`從第 $${p.i}$ 項再走 $${p.n - p.i}$ 步，得到 $${an}$`, eq(`${u}+${p.n - p.i}*${par(p.d)}`, `${an}`), '不用先求首項，從哪一項出發都可以。', 'order-ops')],
        seconds: 65,
      };
    const sn = (p.n * (p.a + an)) / 2;
    return {
      kind: 'number',
      stem: `等差數列的第 $${p.i}$ 項是 $${u}$，第 $${p.j}$ 項是 $${v}$，前 $${p.n}$ 項的和是多少？`,
      answer: `${sn}`,
      traps: numberTraps(q(sn), [
        T(p.n * (p.a + an), '首項加末項再乘項數，算的是兩倍的和，還要除以 $2$。', 'careless'),
        T(q(p.n * (u + v), 2), `要用第 $1$ 項和第 $${p.n}$ 項相加，不是題目給的那兩項。`),
        T(an, `這是第 $${p.n}$ 項，題目問的是前 $${p.n}$ 項的和。`, 'misread'),
        T(q(2 * sn + p.n * p.d, 2), `第 $${p.n}$ 項多走了一步。步數比項數少 $1$。`),
      ]),
      hints: hints(`${sn}`, '求和需要首項、末項和項數。先求公差。', '頭尾配對：第一項加最後一項，和第二項加倒數第二項一樣大。', `首項是 $${p.a}$，第 $${p.n}$ 項是 $${an}$，套用「(首項＋末項)×項數÷2」。`, '求出首項和末項，再用頭尾配對的方法加總。'),
      steps: [
        s1,
        S(`往回走 $${p.i - 1}$ 步，首項是 $${p.a}$`, eq(`${u}-${p.i - 1}*${par(p.d)}`, `${p.a}`), '往回走，就是減去公差。', 'order-ops'),
        S(`第 $${p.n}$ 項是 $${an}$`, eq(`${p.a}+${p.n - 1}*${par(p.d)}`, `${an}`), `從第 $1$ 項走 $${p.n - 1}$ 步。`, 'order-ops'),
        S(`頭尾配對求和，得到 $${sn}$`, eq(`${p.n}*(${p.a}+${par(an)})/2`, `${sn}`), '每一對的和都一樣，一共有項數的一半對。'),
      ],
      seconds: 110,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const list: number[] = [p.a];
    while (list.length < p.n) list.push(list.at(-1)! + p.d);
    return qEq(v, q(level === 3 ? list.reduce((x, y) => x + y, 0) : list.at(-1)!));
  },
});

interface Ge {
  a: number;
  r: number;
  n: number;
  i: number;
  j: number;
}
const geometric = defineGenerator<Ge>({
  skill: SKILL,
  family: 'geometric',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ge = { a: r.nonzero(-12, 12), r: r.nonzero(-5, 6, [1, -1]), n: r.int(4, 7), i: r.int(1, 3), j: 0 };
    p.j = p.i + (level === 2 ? r.pick([2, 3]) : 1);
    if (level === 2 && p.j - p.i === 2 && p.r < 0) return null;
    if (level === 2) p.n = p.j + r.int(1, 2);
    const top = Math.abs(p.a * p.r ** (level === 3 ? p.n : p.n - 1));
    return top > 20000 || (level === 3 && p.a === p.r) ? null : p;
  },
  fallback: () => ({ a: 3, r: 2, n: 5, i: 2, j: 4 }),
  build(p, level) {
    const at = (k: number): number => p.a * p.r ** (k - 1);
    const an = at(p.n);
    if (level === 1)
      return {
        kind: 'number',
        stem: `等比數列的首項是 $${p.a}$，公比是 $${p.r}$，第 $${p.n}$ 項是多少？`,
        answer: `${an}`,
        traps: numberTraps(q(an), [
          T(at(p.n + 1), `只要乘 $${p.n - 1}$ 次公比，不是 $${p.n}$ 次。首項不用乘。`),
          T(p.a + (p.n - 1) * p.r, '這是等差數列的算法。等比數列每一步是「乘」公比。'),
          T(p.r < 0 ? -an : null, '負數乘的次數決定正負號：偶數次是正的，奇數次是負的。', 'calculation', 'exponents'),
          T(p.a * p.r * (p.n - 1), '次方是連乘，不是把底數乘以次數。', 'concept', 'exponents'),
          T((p.a * p.r) ** (p.n - 1), '只有公比要連乘，首項只乘一次。', 'concept', 'exponents'),
        ]),
        hints: hints(`${an}`, '等比數列每走一步，就乘一次公比。', `從第 $1$ 項到第 $${p.n}$ 項要走幾步？`, p.a === 1 ? `首項是 $1$，只要把公比連乘 $${p.n - 1}$ 次。` : `公比連乘 $${p.n - 1}$ 次是 $${p.r ** (p.n - 1)}$，再乘上首項。`, '先算公比連乘的結果，再乘上首項。'),
        steps: [S(`公比連乘 $${p.n - 1}$ 次`, eq(`${par(p.r)}^${p.n - 1}`, `${p.r ** (p.n - 1)}`), '第 $1$ 項還沒有乘，所以次數比項數少 $1$。', 'exponents'), S(`乘上首項，第 $${p.n}$ 項是 $${an}$`, eq(`${p.a}*${par(p.r ** (p.n - 1))}`, `${an}`), '首項只乘一次。', 'integers')],
        seconds: 40,
      };
    if (level === 2) {
      const g = p.j - p.i;
      const [u, v] = [at(p.i), at(p.j)];
      const more = p.n - p.j;
      return {
        kind: 'number',
        stem: `公比是${p.r > 0 ? '正' : '負'}數的等比數列，第 $${p.i}$ 項是 $${u}$，第 $${p.j}$ 項是 $${v}$，第 $${p.n}$ 項是多少？`,
        answer: `${an}`,
        traps: numberTraps(q(an), [
          T(q(v * v ** more, u ** more), `$${p.i}$ 到 $${p.j}$ 走了 $${g}$ 步，相除得到的是公比的 $${g}$ 次方，還要開回來。`, 'concept', 'exponents'),
          T(q(v * (v / u) ** more, g ** more), `公比的 $${g}$ 次方，不是公比的 $${g}$ 倍，不能用除的。`, 'concept', 'exponents'),
          T(p.r, '這是公比，還要再乘到題目問的那一項。', 'misread'),
          T(q(v * g + more * (v - u), g), '這是等差數列的算法。等比數列每一步是「乘」公比。'),
        ]),
        hints: hints(`${an}`, `從第 $${p.i}$ 項到第 $${p.j}$ 項，乘了幾次公比？`, '兩項相除，得到的是公比的次方。', `相除得到 $${v / u}$，它是公比的 $${g}$ 次方。`, '求出公比之後，再繼續乘下去。'),
        steps: [
          S(`兩項相除，得到公比的 $${g}$ 次方`, eq(`${v}/${par(u)}`, `${v / u}`), `走 $${g}$ 步，就是乘了 $${g}$ 次公比。`, 'integers'),
          S(`題目說公比是${p.r > 0 ? '正' : '負'}數，所以公比是 $${p.r}$`, eq(`${par(p.r)}^${g}`, `${v / u}`), `找哪一個數連乘 $${g}$ 次會得到它。`, 'exponents'),
          S(`再乘 $${more}$ 次，得到 $${an}$`, eq(`${v}*${par(p.r)}${more > 1 ? `^${more}` : ''}`, `${an}`), `從第 $${p.j}$ 項繼續走到第 $${p.n}$ 項。`, 'integers'),
        ],
        seconds: 75,
      };
    }
    const sn = (p.a * (p.r ** p.n - 1)) / (p.r - 1);
    return {
      kind: 'number',
      stem: `等比數列的首項是 $${p.a}$，公比是 $${p.r}$，前 $${p.n}$ 項的和是多少？`,
      answer: `${sn}`,
      traps: numberTraps(q(sn), [
        T(q(p.a * (p.r ** (p.n - 1) - 1), p.r - 1), `公式裡的次方是項數 $${p.n}$，不是 $${p.n - 1}$。這樣會少加一項。`),
        T(an, `這是第 $${p.n}$ 項，題目問的是全部加起來。`, 'misread'),
        T(q(p.n * (p.a + an), 2), '頭尾配對只能用在等差數列。等比數列每一對的和不一樣。'),
        T(p.a * (p.r ** p.n - 1), `還要除以 $${p.r - 1}$，也就是公比減 $1$。`, 'careless'),
        T(at(p.n + 1), `這是第 $${p.n + 1}$ 項，不是和。`, 'misread'),
      ]),
      hints: hints(`${sn}`, '把整個和乘上公比，再和原來的和相減，中間會全部消掉。', '公式是 $\\dfrac{a(r^n-1)}{r-1}$，$n$ 是項數。', `$r^n$ 是 $${p.r ** p.n}$，代進公式。`, '先算公比的次方，再代進公式。'),
      steps: [S(`公比的 $${p.n}$ 次方`, eq(`${par(p.r)}^${p.n}`, `${p.r ** p.n}`), '和的公式用的是項數。', 'exponents'), S(`代入求和公式，得到 $${sn}$`, eq(`${p.a}*(${p.r ** p.n}-1)/(${p.r}-1)`, `${sn}`), '公式來自「和乘公比，再減去和」，中間每一項都抵消。', 'order-ops')],
      seconds: 80,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const list: number[] = [p.a];
    while (list.length < p.n) list.push(list.at(-1)! * p.r);
    return qEq(v, q(level === 3 ? list.reduce((x, y) => x + y, 0) : list.at(-1)!));
  },
});

interface Si {
  a: number;
  b: number;
  lo: number;
  n: number;
}
const sigma = defineGenerator<Si>({
  skill: SKILL,
  family: 'sigma',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Si = { a: level === 1 ? r.int(2, 9) : r.nonzero(-6, 6, [1, -1]), b: level === 1 ? 0 : r.nonzero(-9, 9), lo: level === 3 ? r.int(3, 9) : 1, n: r.int(5, 20) };
    if (level === 1) p.n = r.int(4, 30);
    if (level === 3) p.n = p.lo + r.int(4, 14);
    return p.a * p.lo + p.b === 0 || p.a * (p.lo + p.n) + 2 * p.b === 0 ? null : p;
  },
  fallback: (level) => ({ a: 3, b: level === 1 ? 0 : -1, lo: level === 3 ? 4 : 1, n: 12 }),
  build(p, level) {
    const f = (k: number): number => p.a * k + p.b;
    const src = linear(q(p.a), q(p.b), 'k');
    const cnt = p.n - p.lo + 1;
    const s = (cnt * (f(p.lo) + f(p.n))) / 2;
    const body = p.b === 0 ? exprTex(src) : `(${exprTex(src)})`;
    return {
      kind: 'number',
      stem: `$\\displaystyle\\sum_{k=${p.lo}}^{${p.n}}${body}$ 的值是多少？`,
      answer: `${s}`,
      traps: numberTraps(q(s), [
        T(level === 3 ? q((cnt - 1) * (f(p.lo) + f(p.n)), 2) : f(p.n), level === 3 ? `從 $${p.lo}$ 到 $${p.n}$ 一共有 $${cnt}$ 項，相減之後要加 $1$。` : '這只是最後一項，$\\sum$ 要把每一項都加起來。', level === 3 ? 'careless' : 'concept', 'integers'),
        T(p.b === 0 ? (p.n * (p.n + 1)) / 2 : (p.a * (cnt * (p.lo + p.n))) / 2 + p.b, p.b === 0 ? `前面的 $${p.a}$ 忘了乘。` : `常數 $${p.b}$ 每一項都有，要加 $${cnt}$ 次，不是一次。`, p.b === 0 ? 'careless' : 'concept'),
        T(cnt * (f(p.lo) + f(p.n)), '頭尾配對之後，還要除以 $2$。', 'careless'),
        T(level === 3 ? (p.n * (f(1) + f(p.n))) / 2 : null, `這是從 $1$ 加起。題目是從 $k=${p.lo}$ 開始。`, 'misread'),
      ]),
      hints: hints(`${s}`, `$\\sum$ 是「全部加起來」：$k$ 從 $${p.lo}$ 開始，每次加 $1$，到 $${p.n}$ 為止。`, `先寫出第一項、第二項和最後一項，看它是什麼數列。`, `第一項是 $${f(p.lo)}$，最後一項是 $${f(p.n)}$，一共 $${cnt}$ 項，用頭尾配對。`, '找出首項、末項和項數，再用頭尾配對。'),
      steps: [
        S(`$k=${p.lo}$ 時是第一項`, eq(src, `${f(p.lo)}`, { k: p.lo }), `每次 $k$ 加 $1$，值就多 $${p.a}$，所以是等差數列。`, 'order-ops'),
        S(`$k=${p.n}$ 時是最後一項`, eq(src, `${f(p.n)}`, { k: p.n }), `從 $${p.lo}$ 數到 $${p.n}$，一共 $${cnt}$ 項。`, 'order-ops'),
        S(`頭尾配對，和是 $${s}$`, eq(`${cnt}*(${f(p.lo)}+${par(f(p.n))})/2`, `${s}`), '(首項＋末項)×項數÷2。'),
      ],
      seconds: 45 + 15 * level,
    };
  },
  judge(p, c) {
    const v = cand(c);
    let s: Q = q(0);
    for (let k = p.lo; k <= p.n; k++) s = qAdd(s, q(p.a * k + p.b));
    return v !== null && qEq(v, s);
  },
});
export const SEQUENCE: readonly GeneratorSpec[] = [arithmetic, geometric, sigma];
