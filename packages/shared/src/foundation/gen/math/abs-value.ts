/** f.math.abs-value 絕對值與數線上的距離。judge 代回原式或在端點兩側取點，不用分段的公式。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, gcd, hints, linear, m, me, mq, thenEq } from './kit-a';

const SKILL = sid('f.math.abs-value');
interface Eq {
  a: number;
  b: number;
  c: number;
  /** 1＝問較大的解，-1＝問較小的解。 */
  big: 1 | -1;
}
const eqL = (p: Eq, level: number): string => (level === 3 ? `abs(${linear(q(1), q(-p.a))})+abs(${linear(q(1), q(-p.b))})` : `abs(${linear(q(p.a), q(p.b))})`);
const rootsOf = (p: Eq, level: number): [Q, Q] => {
  if (level === 3) return [q(p.a + p.b - p.c, 2), q(p.a + p.b + p.c, 2)];
  const r = [q(p.c - p.b, p.a), q(-p.c - p.b, p.a)].sort((x, y) => Number(x.n * y.d - y.n * x.d)) as [Q, Q];
  return r;
};
const equation = defineGenerator<Eq>({
  skill: SKILL,
  family: 'equation',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const big = r.pick([1, -1] as const);
    if (level === 1) return { a: 1, b: r.nonzero(-15, 15), c: r.int(2, 15), big };
    if (level === 2) {
      const a = r.nonzero(-6, 6, [1, -1]);
      const x = r.nonzero(-9, 9);
      const b = r.nonzero(-15, 15);
      const c = Math.abs(a * x + b);
      return c === 0 || c === Math.abs(b) || gcd(gcd(a, b), c) > 1 ? null : { a, b, c, big };
    }
    const a = r.int(-9, 6);
    const b = a + r.int(2, 9);
    const c = b - a + 2 * r.int(1, 7);
    return a === 0 || b === 0 ? null : { a, b, c, big };
  },
  fallback: (level) => (level === 3 ? { a: 1, b: 4, c: 7, big: 1 } : { a: level === 1 ? 1 : 2, b: -3, c: 7, big: 1 }),
  build(p, level) {
    const src = eqL(p, level);
    const [lo, hi] = rootsOf(p, level);
    const ans = p.big > 0 ? hi : lo;
    const other = p.big > 0 ? lo : hi;
    const word = p.big > 0 ? '較大' : '較小';
    const at = { x: ans };
    if (level === 3) {
      const far = q(p.big > 0 ? p.b : p.a);
      const gap = p.b - p.a;
      const over = (p.c - gap) / 2;
      return {
        kind: 'number',
        stem: `方程式 ${me(src, p.c)} 有兩個解，${word}的解是多少？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          T(other, `這是另一個解，題目問${word}的。`, 'misread'),
          T(qAdd(far, q(p.big * (p.c - gap))), '多出來的長度是去程加回程，走到外面的距離只有它的一半。'),
          T(qAdd(far, q(p.big * p.c)), `$${p.c}$ 是到**兩個**點的距離加起來，不是只到一個點的距離。`),
          T(far, '走到這一點時，距離和還不夠，要再往外走。', 'logic'),
        ]),
        hints: hints(qText(ans), `$|x-a|$ 是數線上 $x$ 到 $a$ 的距離。先標出 $${p.a}$ 和 $${p.b}$。`, `兩點相距 $${gap}$，比 $${p.c}$ 小，所以 $x$ 一定在兩點的外側。`, `從端點再往外走 $d$，距離和會多出 $2d$，也就是 $${p.c}-${gap}$。`, '想一想要從端點往外走多遠。'),
        steps: [
          S(`距離和超過兩點間距離的部分`, eq(`${p.c}-${gap}`, `${p.c - gap}`), `$x$ 在兩點之間時，距離和固定是 $${gap}$；走到外側，才會變大。`),
          S(`往外走的距離是它的一半`, eq(`${p.c - gap}/2`, `${over}`), '多走的一段，到兩個點都各多了一次。'),
          S(`${word}的解在 ${mq(far)} 的${p.big > 0 ? '右' : '左'}邊 $${over}$，得到 ${mq(ans)}`, eq(src, `${p.c}`, at), '代回去檢查，兩個距離加起來剛好對。'),
        ],
        seconds: 90,
      };
    }
    const inner = linear(q(p.a), q(p.b));
    // 較大的解對應哪一個正負號
    const sg = p.a * p.big > 0 ? 1 : -1;
    const first = eq(inner, `${sg * p.c}`, at);
    return {
      kind: 'number',
      stem: `方程式 ${me(src, p.c)} 有兩個解，${word}的解是多少？`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(other, `這是另一個解，題目問${word}的。兩個都求出來再比大小。`, 'misread'),
        T(level === 1 ? sg * p.c + p.b : q(sg * p.c + p.b, p.a), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
        T(level === 2 ? sg * p.c - p.b : null, `還沒除以 $x$ 的係數 $${p.a}$。`, 'careless', 'linear-eq'),
        T(p.c, '絕對值裡面不是只有 $x$，要先把裡面整塊當成一個數。'),
      ]),
      hints: hints(qText(ans), `絕對值等於 $${p.c}$，裡面那一塊可以是哪兩個數？`, `到 $0$ 的距離是 $${p.c}$ 的數有兩個，一正一負。`, `分成 ${me(inner, p.c)} 和 ${me(inner, -p.c)}，各解一次。`, '分成兩個一次方程式，各解一次再比大小。'),
      steps: [
        S(`裡面那一塊等於 $${p.c}$ 或 $${-p.c}$；${word}的解來自這一個`, first, '絕對值是到 $0$ 的距離，距離一樣的數有兩個。'),
        S(`解出 ${me('x', qText(ans))}，另一個解是 ${mq(other)}`, thenEq(first, 'x', qText(ans)), `兩個解比大小，${word}的是 ${mq(ans)}。`, 'linear-eq'),
      ],
      seconds: level === 1 ? 40 : 60,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const f = (x: Q): Q => evalExpr(eqL(p, level), { x }) as Q;
    if (!qEq(f(v), q(p.c))) return false;
    // 另一個解在哪一側：往問的方向走，值只會變大，不會再碰到 c。
    return [q(1, 9), q(1), q(5), q(40), q(200)].every((d) => Number(f(qAdd(v, p.big > 0 ? d : q(-d.n, d.d))).n) / Number(f(qAdd(v, p.big > 0 ? d : q(-d.n, d.d))).d) > p.c);
  },
});

type Op = '<' | '<=' | '>' | '>=';
const TEX: Record<Op, string> = { '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ' };
interface Iq {
  a: number;
  b: number;
  c: number;
  op: Op;
  /** 第 3 級問 a 還是 b。 */
  ask: 'a' | 'b';
}
const bare = (v: Q): string => mq(v).slice(1, -1);
const range = (lo: Q, hi: Q, op: Op): string => (op === '<' || op === '<=' ? `$${bare(lo)}${TEX[op]}x${TEX[op]}${bare(hi)}$` : `$x${TEX[op === '>' ? '<' : '<=']}${bare(lo)}$ 或 $x${TEX[op]}${bare(hi)}$`);
const inequality = defineGenerator<Iq>({
  skill: SKILL,
  family: 'inequality',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const op = r.pick(['<', '<=', '>', '>='] as const);
    const ask = r.pick(['a', 'b'] as const);
    if (level === 3) {
      const lo = r.nonzero(-20, 15);
      const hi = lo + r.int(3, 24);
      return lo + hi === 0 || hi === 0 ? null : { a: lo, b: hi, c: 0, op: r.pick(['<', '<=', '>', '>='] as const), ask };
    }
    const a = level === 1 ? 1 : r.int(2, 6);
    const x = r.nonzero(-9, 9);
    const b = r.nonzero(-12, 12);
    const c = Math.abs(a * x + b);
    return c < 2 || c === Math.abs(b) || (level === 2 && gcd(gcd(a, b), c) > 1) ? null : { a, b, c, op, ask };
  },
  fallback: (level) => (level === 3 ? { a: -3, b: 7, c: 0, op: '<=', ask: 'a' } : { a: level === 1 ? 1 : 2, b: -3, c: 5, op: '<', ask: 'a' }),
  build(p, level) {
    if (level === 3) {
      const [mid, rad] = [q(p.a + p.b, 2), q(p.b - p.a, 2)];
      const ans = p.ask === 'a' ? mid : rad;
      return {
        kind: 'number',
        stem: `不等式 $|x-a|${TEX[p.op]}b$ 的解是 ${range(q(p.a), q(p.b), p.op)}，$${p.ask}$ 是多少？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          T(p.ask === 'a' ? rad : mid, `這是 $${p.ask === 'a' ? 'b' : 'a'}$。$a$ 是中心的位置，$b$ 是中心到端點的距離。`, 'misread'),
          T(p.ask === 'a' ? p.a + p.b : p.b - p.a, p.ask === 'a' ? '兩個端點相加之後，還要除以 $2$ 才是正中間。' : '這是兩個端點之間的距離，$b$ 只有它的一半。', 'careless'),
          T(p.ask === 'a' ? q(-(p.a + p.b), 2) : null, '$|x-a|$ 裡面是**減** $a$，中心就是 $a$，不用變號。'),
          T(p.ask === 'b' ? q(p.a + p.b) : p.a, p.ask === 'b' ? '求長度要用相減，不是相加。' : '這是左邊的端點，題目問的是正中間。', 'misread'),
        ]),
        hints: hints(qText(ans), `把 $${p.a}$ 和 $${p.b}$ 標在數線上，$|x-a|$ 是 $x$ 到 $a$ 的距離。`, '兩個端點到 $a$ 一樣遠，所以 $a$ 在正中間；$b$ 是中間到端點的距離。', p.ask === 'a' ? '正中間的坐標是兩端相加除以 $2$。' : '兩端相減是整段的長，再取一半。', '找正中間，再量到端點的距離。'),
        steps: [
          S(`整段的長度是 $${p.b - p.a}$，一半是 ${mq(rad)}，這就是 $b$`, eq(`(${p.b}-${p.a < 0 ? `(${p.a})` : p.a})/2`, qText(rad)), '到中心距離一樣的兩個點，會在中心的兩邊對稱，所以中心剛好把整段分成兩半。', 'fractions'),
          p.ask === 'a' ? S(`從左端往右走 ${mq(rad)} 就是中心，所以 $a$ 是 ${mq(mid)}`, eq(`${p.a}+${qText(rad)}`, qText(mid)), '也可以直接把兩端相加除以 $2$，結果一樣。') : S(`檢查：從中心 ${mq(mid)} 到右端，距離是 ${mq(rad)}`, eq(`${p.b}-${mid.n < 0n || mid.d > 1n ? `(${qText(mid)})` : qText(mid)}`, qText(rad)), '到左端也一樣遠，所以 $b$ 就是這個數。'),
        ],
        seconds: 75,
      };
    }
    const src = `abs(${linear(q(p.a), q(p.b))})`;
    const inner = linear(q(p.a), q(p.b));
    const [lo, hi] = [q(-p.c - p.b, p.a), q(p.c - p.b, p.a)];
    const small = p.op === '<' || p.op === '<=';
    const ok = range(lo, hi, p.op);
    const swap = ({ '<': '>', '>': '<', '<=': '>=', '>=': '<=' } as const)[p.op];
    const shiftBad: [Q, Q] = [q(-p.c + p.b, p.a), q(p.c + p.b, p.a)];
    const raw: [Q, Q] = [q(-p.c - p.b), q(p.c - p.b)];
    const wrong: DraftOption[] = [
      W(range(lo, hi, swap), small ? '距離「小於」是在中間那一段，不是往兩邊跑。' : '距離「大於」是往兩邊跑，不是中間那一段。'),
      W(range(...shiftBad, p.op), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
      ...(level === 2 ? [W(range(...raw, p.op), `還沒除以 $${p.a}$。`, 'careless', 'linear-eq')] : []),
      W(small ? `$x${TEX[p.op]}${bare(hi)}$` : `$x${TEX[p.op]}${bare(hi)}$`, `只看了裡面是正數的情形，漏了另外一邊。`),
      W(range(q(-p.c), q(p.c), p.op), `絕對值裡面不是只有 $x$，解出範圍後還要處理 $${p.b > 0 ? '+' : ''}${p.b}$。`, 'careless'),
    ];
    const edge = small ? hi : qAdd(hi, q(1));
    const pt = small ? qAdd(hi, q(-1, 1000)) : edge;
    const right = { l: inner, op: p.op, r: `${p.c}`, at: { x: qText(pt) } } as const;
    const steps: Step[] = [
      S(small ? `裡面那一塊夾在 $${-p.c}$ 和 $${p.c}$ 之間；先看右半邊` : `裡面那一塊比 $${p.c}$ 大，或比 $${-p.c}$ 小；先看右半邊`, right, small ? '到 $0$ 的距離不超過某個數，就是在中間那一段。' : '到 $0$ 的距離超過某個數，就是在兩側。'),
      S(`解出右半邊的 $x$`, { l: 'x', op: p.op, r: qText(hi), at: { x: qText(pt) }, iff: { l: right.l, op: right.op, r: right.r } }, `左半邊同樣解出 ${mq(lo)} 這個端點。`, 'inequality'),
      S(`合起來是 ${ok}`, undefined, small ? '兩個條件要同時成立，所以寫成連在一起的一段。' : '兩段分開，要用「或」連接。'),
    ];
    return {
      kind: 'single',
      stem: `解不等式 $${m(src).slice(1, -1)}${TEX[p.op]}${p.c}$。`,
      correct: { text: ok, note: small ? '距離比較小，在中間一段。' : '距離比較大，在左右兩段。' },
      wrong,
      hints: ['把絕對值念成「到 $0$ 的距離」。', '距離小於某數，是中間一段；距離大於某數，是左右兩段。', `端點就是 ${me(inner, p.c)} 和 ${me(inner, -p.c)} 的解。`],
      steps,
      seconds: level === 1 ? 45 : 65,
    };
  },
  judge(p, c, level) {
    const holds = (d: number, op: Op): boolean => (op === '<' ? d < -1e-9 : op === '>' ? d > 1e-9 : op === '<=' ? d < 1e-9 : d > -1e-9);
    if (level === 3) {
      const v = cand(c);
      if (!v) return false;
      const n = Number(v.n) / Number(v.d);
      // 問 a：到兩端一樣遠；問 b：從左端走兩個 b 會到右端。
      return p.ask === 'a' ? Math.abs(Math.abs(p.a - n) - Math.abs(p.b - n)) < 1e-9 : Math.abs(p.a + 2 * n - p.b) < 1e-9;
    }
    const t = c.replace(/\$/g, '').replace(/\\dfrac\{(\d+)\}\{(\d+)\}/g, '$1/$2');
    const num = (s: string): number => {
      const v = cand(s.trim());
      if (!v) throw new SyntaxError(s);
      return Number(v.n) / Number(v.d);
    };
    const O: Record<string, Op> = { '<': '<', '>': '>', '\\le ': '<=', '\\ge ': '>=' };
    const both = /^([^<\\]+)(<|\\le )x(<|\\le )(.+)$/.exec(t);
    const pts: number[] = [];
    let says: (x: number) => boolean;
    if (both) {
      const [a, b] = [num(both[1]!), num(both[4]!)];
      pts.push(a, b);
      says = (x) => holds(a - x, O[both[2]!]!) && holds(x - b, O[both[3]!]!);
    } else {
      const parts = t.split('或').map((s) => /^x(<|>|\\le |\\ge )(.+)$/.exec(s.trim())!);
      const list = parts.map((g) => [O[g[1]!]!, num(g[2]!)] as const);
      pts.push(...list.map((x) => x[1]));
      says = (x) => list.some(([o, v]) => holds(x - v, o));
    }
    const all = [...pts, ...pts.flatMap((v) => [v - 0.01, v + 0.01]), -500, 500];
    return all.every((x) => holds(Math.abs(p.a * x + p.b) - p.c, p.op) === says(x));
  },
});
export const ABS_VALUE: readonly GeneratorSpec[] = [equation, inequality];
