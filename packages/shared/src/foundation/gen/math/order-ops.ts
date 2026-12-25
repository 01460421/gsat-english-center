/** f.math.order-ops 運算順序與代入求值。build 一步一步用整數算；judge 用算式剖析器重算原式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, eq, hints, isValue, m, mp, mq, par, poly } from './kit-a';

const SKILL = sid('f.math.order-ops');

interface Ev {
  a: number;
  b: number;
  c: number;
  d: number;
  /** a 後面的符號。 */
  s: 1 | -1;
}
const evText = (p: Ev, level: number): string => {
  const sg = p.s > 0 ? '+' : '-';
  return level === 1 ? `${p.a}${sg}${p.b}*${par(p.c)}` : `${p.a}${sg}${p.b}*(${p.c}-${par(p.d)})${level === 3 ? '^2' : ''}`;
};
const evaluate = defineGenerator<Ev>({
  skill: SKILL,
  family: 'evaluate',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ev = { a: r.nonzero(level === 1 ? -20 : -30, 30, [1, -1]), b: r.int(2, level === 3 ? 5 : 9), c: r.nonzero(-9, 9, [1, -1]), d: r.nonzero(-9, 9), s: r.pick([1, -1] as const) };
    const t = p.c - p.d;
    if (level > 1 && (t === 0 || Math.abs(t) === 1 || Math.abs(t) > (level === 3 ? 7 : 12))) return null;
    if (level === 3 && r.next() < 0.6 && t > 0) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 10, b: 3, c: 4, d: 0, s: -1 } : level === 2 ? { a: 10, b: 3, c: 4, d: 6, s: -1 } : { a: 20, b: 2, c: 3, d: 6, s: -1 }),
  build(p, level) {
    const src = evText(p, level);
    const sg = p.s > 0 ? '+' : '-';
    const inner = level === 1 ? p.c : p.c - p.d;
    const pow = level === 3 ? inner * inner : inner;
    const prod = p.b * pow;
    const ans = p.a + p.s * prod;
    const steps: Step[] = [];
    if (level > 1) steps.push(S('先算括號裡面', eq(`${p.c}-${par(p.d)}`, `${inner}`), '括號的意思是「這一塊先算」。', 'integers'));
    if (level === 3) steps.push(S('再算次方', eq(`${par(inner)}^2`, `${pow}`), inner < 0 ? '負數整個平方，兩個負號相乘變成正的。' : '次方比乘除先算。'));
    steps.push(S(level === 1 ? '先算乘法' : '接著算乘法', eq(`${p.b}*${par(pow)}`, `${prod}`), '乘除比加減先算。'));
    steps.push(S(`最後算加減，得到 ${mq(ans)}`, eq(`${p.a}${sg}${par(prod)}`, `${ans}`), prod < 0 ? '減去負數是加，加上負數是減。' : '剩下的由左到右算。', 'integers'));
    const left = p.a + p.s * p.b;
    return {
      kind: 'number',
      stem: `計算 ${m(src)}。`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(left * pow, '由左到右一路算下去了。乘法要比加減先算。'),
        T(level === 3 ? p.a - p.s * prod : null, inner < 0 ? '負數平方之後是正的，不會留下負號。' : '次方算完之後，前面的加減號看反了。', 'calculation', 'integers'),
        T(level === 3 ? p.a + p.s * (p.b * inner) ** 2 : null, `次方只管括號那一塊，前面的 $${p.b}$ 沒有被平方。要先平方，再乘 $${p.b}$。`),
        T(level === 3 ? p.a + p.s * p.b * inner * 2 : null, '平方是自己乘自己，不是乘 $2$。'),
        T(level === 2 ? p.a + p.s * (p.b * p.c - p.d) : null, `$${p.b}$ 只乘了括號裡的第一個數。括號整塊算完才乘，或是每一項都要乘。`, 'concept', 'algebra-expr'),
        T(p.a - p.s * prod, '乘法算對了，但最後一步的加減號看反。', 'calculation', 'integers'),
        T(-ans, '數字的大小對，正負號反了。', 'calculation', 'integers'),
      ]),
      hints: hints(`${ans}`, '先圈出這個算式裡有哪些運算：括號、次方、乘除、加減。', '順序是括號 → 次方 → 乘除 → 加減。', `做到 ${m(`${p.a}${sg}${par(prod)}`)}，只差最後一步。`, '乘法算完之後，只剩一個加減。'),
      steps,
      seconds: 25 + 15 * level,
    };
  },
  judge: (p, c, level) => isValue(c, evText(p, level)),
});

interface Sub {
  a: number;
  b: number;
  c: number;
  x: number;
}
const substitute = defineGenerator<Sub>({
  skill: SKILL,
  family: 'substitute',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { a: r.nonzero(-9, 9, [1, -1]), b: r.nonzero(-12, 12), c: 0, x: r.nonzero(-9, 9, [1]) };
    if (level === 2) {
      const p = { a: r.nonzero(-4, 5), b: r.nonzero(-9, 9), c: r.nonzero(-9, 9), x: -r.int(2, 6) };
      return p;
    }
    // b²−4ac
    return { a: r.nonzero(-6, 6), b: r.nonzero(-9, 9), c: r.nonzero(-9, 9), x: 0 };
  },
  fallback: (level) => (level === 1 ? { a: 3, b: 5, c: 0, x: -4 } : level === 2 ? { a: 2, b: -3, c: 1, x: -2 } : { a: 2, b: -3, c: -5, x: 0 }),
  build(p, level) {
    if (level === 3) {
      const ans = p.b * p.b - 4 * p.a * p.c;
      const ac = 4 * p.a * p.c;
      return {
        kind: 'number',
        stem: `$a=${p.a}$、$b=${p.b}$、$c=${p.c}$ 時，$b^2-4ac$ 的值是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(p.b * p.b + ac, `$4ac$ 是 ${mq(ac)}，前面還有一個減號。兩個符號要一起看。`, 'concept', 'integers'),
          T(p.b < 0 ? -p.b * p.b - ac : null, '$b$ 是負數，平方時要整個放進括號，結果是正的。'),
          T(2 * p.b - ac, '$b^2$ 是 $b$ 乘以 $b$，不是 $2b$。'),
          T((p.b * p.b - 4) * p.a * p.c, '先做了減法。$4ac$ 整塊是乘法，要先算完再減。'),
        ]),
        hints: hints(`${ans}`, '每個字母換成數字時，負數先加上括號。', `$4ac$ 的意思是 $4\\times a\\times c$，先看它是正的還是負的。`, `算出 $b^2$ 是 $${p.b * p.b}$、$4ac$ 是 $${ac}$，再相減。`, '兩塊都算好之後相減；減去負數是加。'),
        steps: [
          S('把數字放進去，負數加括號', eq(`${par(p.b)}^2-4*${par(p.a)}*${par(p.c)}`, `${p.b * p.b}-${par(ac)}`), '次方和乘法先算，減法留到最後。'),
          S(`相減，得到 ${mq(ans)}`, eq(`${p.b * p.b}-${par(ac)}`, `${ans}`), ac < 0 ? '減去負數等於加上它的相反數。' : '兩塊都算好了才相減。', 'integers'),
        ],
        seconds: 60,
      };
    }
    const src = level === 1 ? poly([p.a, p.b]) : poly([p.a, p.b, p.c]);
    const X = par(p.x);
    const sq = p.x * p.x;
    const parts = level === 1 ? [p.a * p.x, p.b] : [p.a * sq, p.b * p.x, p.c];
    const ans = parts.reduce((s, v) => s + v, 0);
    const put = level === 1 ? `${p.a}*${X}+${par(p.b)}` : `${par(p.a)}*${X}^2+${par(p.b)}*${X}+${par(p.c)}`;
    const flat = parts.map((v, i) => (i > 0 && v >= 0 ? `+${v}` : `${v}`)).join('');
    return {
      kind: 'number',
      stem: `$x=${p.x}$ 時，${m(src)} 的值是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(level === 1 ? p.a * Math.abs(p.x) + p.b : null, '代入時 $x$ 的負號不見了。負數代進去先加括號。', 'careless', 'integers'),
        T(level === 2 ? -p.a * sq + p.b * p.x + p.c : null, `$x^2$ 要把 $${p.x}$ 整個平方，結果是正的 $${sq}$。`),
        T(level === 2 ? p.a * sq - p.b * p.x + p.c : null, '一次項的正負號反了。再看一次係數和 $x$ 各是正還是負。', 'calculation', 'integers'),
        T(level === 2 ? (p.a * p.x) ** 2 + p.b * p.x + p.c : null, `平方只管 $x$，不管前面的係數。要先平方，再乘 $${p.a}$。`),
        T(level === 1 ? p.a + p.x + p.b : null, `$${p.a}x$ 是 $${p.a}$ 乘以 $x$，不是相加。`),
        T(level === 1 ? p.a * (p.x + p.b) : null, '先加了常數才乘。乘法要先算。'),
      ]),
      hints: hints(`${ans}`, `把每一個 $x$ 都換成 ${mp(p.x)}，括號一起寫。`, level === 1 ? '數字和字母寫在一起是相乘。先乘，再加減。' : '先算平方，再算乘法，最後加減。', `每一塊算好會是 ${m(flat)}。`, '每一塊先算好，最後才加減。'),
      steps: [
        S(`把 $x$ 換成 ${mp(p.x)}，先算乘法${level === 2 ? '與平方' : ''}`, eq(put, flat), level === 1 ? '字母旁邊的數字是乘的，乘法先算。' : `$x^2$ 是 ${mp(p.x)} 乘以 ${mp(p.x)}，等於 $${sq}$，負數的平方是正的。`),
        S(`再加減，得到 ${mq(ans)}`, eq(flat, `${ans}`), '每一塊都帶著自己的正負號。', 'integers'),
      ],
      seconds: level === 1 ? 30 : 55,
    };
  },
  judge: (p, c, level) => (level === 3 ? isValue(c, 'b*b-4*a*c', { a: q(p.a), b: q(p.b), c: q(p.c) }) : isValue(c, level === 1 ? 'a*x+b' : '(a*x+b)*x+c', { a: q(p.a), b: q(p.b), c: q(p.c), x: q(p.x) })),
});
export const ORDER_OPS: readonly GeneratorSpec[] = [evaluate, substitute];
