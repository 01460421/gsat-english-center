/** f.math.complete-square 配方法。judge 代數字比式子；最小值用「頂點兩側都比較大」確認；圓用圓上的點代回。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qAdd, qCmp, qEq, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, hints, joinTerms, m, me, mono, mq, poly, same, sameExpr, shift } from './kit-a';

const SKILL = sid('f.math.complete-square');
/** a(x+h)²+k */
const vert = (a: Q | number, h: Q | number, k: Q | number): string => joinTerms([`${a === 1 ? '' : a === -1 ? '-' : `${typeof a === 'number' ? a : qText(a)}*`}${shift(h)}^2`, mono(k, '')]);
const half = (b: number): Q => q(b, 2);
const sq = (v: Q): Q => qMul(v, v);

interface Sq {
  a: number;
  b: number;
  c: number;
}
const src = (p: Sq): string => poly([p.a, p.b, p.c]);
const sqWrong = (p: Sq): { ok: string; wrong: DraftOption[]; h: Q; k: Q } => {
  const h = q(p.b, 2 * p.a);
  const k = qSub(q(p.c), qMul(q(p.a), sq(h)));
  const ok = m(vert(p.a, h, k));
  const inner = q(p.b, p.a);
  const list = [
    W(m(vert(p.a, h, qAdd(q(p.c), qMul(q(p.a), sq(h))))), '加上去的數要減回來，式子才不會變。這裡變成又加了一次。', 'concept', 'integers'),
    W(m(vert(p.a, h, p.c)), '括號裡多出了一個平方，常數項沒有減回來。', 'careless'),
    ...(p.a !== 1 ? [W(m(vert(p.a, h, qSub(q(p.c), sq(h)))), `在括號裡加的數，外面還乘著 $${p.a}$。減回來時也要乘 $${p.a}$。`)] : []),
    W(m(vert(p.a, qNeg(h), k)), '括號裡的正負號要和一次項相同（提出領導係數之後）。', 'calculation', 'integers'),
    W(m(vert(p.a, inner, qSub(q(p.c), qMul(q(p.a), sq(inner))))), '括號裡要放一次項係數的**一半**，忘了除以 $2$。'),
    ...(p.a !== 1 ? [W(m(vert(p.a, half(p.b), k)), `還沒提出 $${p.a}$ 就直接取一半了。要先提出 $x^2$ 的係數。`)] : []),
  ].filter((w) => !sameExpr(w.text, src(p)));
  return { ok, wrong: list.filter((w, i) => list.findIndex((x) => x.text === w.text) === i), h, k };
};
const toSquare = defineGenerator<Sq>({
  skill: SKILL,
  family: 'to-square',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { a: 1, b: r.nonzero(-30, 30), c: 0 };
    if (level === 2) {
      const p = { a: 1, b: r.nonzero(-14, 14), c: r.int(-20, 20) };
      return sqWrong(p).k.n === 0n || (p.b % 2 !== 0 && r.next() < 0.5) ? null : p;
    }
    const a = r.nonzero(-5, 5, [1]);
    const p = { a, b: a * r.nonzero(-10, 10), c: r.int(-20, 20) };
    return Math.abs(p.b) > 40 || sqWrong(p).k.n === 0n || (p.b % (2 * a) !== 0 && r.next() < 0.6) ? null : p;
  },
  fallback: (level) => (level === 1 ? { a: 1, b: 10, c: 0 } : level === 2 ? { a: 1, b: -6, c: 5 } : { a: 2, b: 8, c: 3 }),
  build(p, level) {
    if (level === 1) {
      const v = sq(half(p.b));
      return {
        kind: 'number',
        stem: `$${poly([1, p.b, 0]).replace('*', '').replace('*', '')}+\\square$ 是一個完全平方式，$\\square$ 是多少？`,
        answer: qText(v),
        traps: numberTraps(v, [
          T(p.b * p.b, '要先取一半再平方。中間項是 $2ab$，所以 $b$ 是係數的一半。'),
          T(half(p.b), '只取了一半，還沒有平方。', 'careless'),
          T(qMul(half(p.b), q(p.b)), '是一半的平方，不是平方的一半。'),
          T(qNeg(v), '平方之後是正的。', 'calculation', 'integers'),
        ]),
        hints: hints(qText(v), '想成 $(x+h)^2=x^2+2hx+h^2$。', `$2h$ 等於 $${p.b}$，先求 $h$。`, `$h$ 是 ${mq(half(p.b))}，題目要的是 $h^2$。`, '求出 $h$ 之後再平方。'),
        steps: [S(`一次項係數 $${p.b}$ 取一半，是 ${mq(half(p.b))}`, eq(`2*(${qText(half(p.b))})`, `${p.b}`), '展開 $(x+h)^2$ 時，$x$ 的係數是 $2h$，所以要除以 $2$。', 'factoring'), S(`再平方，得到 ${mq(v)}`, eq(`(${p.b}/2)^2`, qText(v)), `補上這個數，就是 ${m(`${shift(half(p.b))}^2`)}。`, 'fractions')],
        seconds: 35,
      };
    }
    const { ok, wrong, h, k } = sqWrong(p);
    const s = src(p);
    const h2 = sq(h);
    const hint3 = `括號裡的數是 ${mq(h)}，別忘了把多加的減回來。`;
    if (level === 2)
      return {
        kind: 'single',
        stem: `把 ${m(s)} 配方。`,
        correct: { text: ok, note: '加一個數湊成平方，再減回同一個數，式子的值沒有變。' },
        wrong,
        hints: [`先只看 ${m(poly([1, p.b, 0]))}，要補多少才是完全平方？`, '補上「一次項係數一半的平方」，再減回來。', hint3],
        steps: [S(`一半是 ${mq(h)}，加上它的平方再減掉`, same(s, joinTerms([poly([1, p.b, 0]), qText(h2), qText(qNeg(h2)), mono(p.c, '')])), '加了又減，等於沒動，式子的值不變。', 'fractions'), S(`前三項寫成平方，常數合併，得到 ${ok}`, same(s, vert(1, h, k)), '展開檢查：$x$ 項和常數項都要對。', 'factoring')],
        seconds: 60,
      };
    const inn = joinTerms(['x^2', mono(q(p.b, p.a), 'x')]);
    return {
      kind: 'single',
      stem: `把 ${m(s)} 寫成 $a(x-h)^2+k$ 的形式。`,
      correct: { text: ok, note: `先提出 $${p.a}$，括號裡配方，減回來的數也要乘 $${p.a}$。` },
      wrong,
      hints: ['$x^2$ 前面有係數時，先把它從前兩項提出來。', '括號裡補「一半的平方」；括號外乘著係數，所以減回來時也要乘。', hint3],
      steps: [
        S(`前兩項提出 $${p.a}$`, same(s, joinTerms([`${p.a === -1 ? '-' : `${p.a}*`}(${inn})`, mono(p.c, '')])), '配方只會對「$x^2$ 係數是 $1$」的式子做，所以先提出來。', 'factoring'),
        S(`括號裡加上並減去 ${mq(h2)}`, same(s, joinTerms([`${p.a === -1 ? '-' : `${p.a}*`}(${inn}+${qText(h2)}-${qText(h2)})`, mono(p.c, '')])), `${mq(h2)} 是一次項係數一半的平方。`, 'fractions'),
        S(`減掉的那一個乘 $${p.a}$ 移到外面，得到 ${ok}`, same(s, vert(p.a, h, k)), '離開括號時要乘上外面的係數。', 'algebra-expr'),
      ],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    if (level === 1) {
      // x²+bx+v 的判別式是 0。
      const v = cand(c);
      return v !== null && qEq(q(p.b * p.b), qMul(q(4), v));
    }
    return sameExpr(c, src(p)) && !/x\^/.test(c);
  },
});

const extreme = defineGenerator<Sq>({
  skill: SKILL,
  family: 'extreme',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { a: 1, b: 2 * r.nonzero(-9, 9), c: r.int(-20, 30) };
    if (level === 2) return { a: r.pick([1, -1]), b: r.nonzero(-11, 11), c: r.int(-15, 15) };
    const a = r.nonzero(-5, 5, [1, -1]);
    return { a, b: 2 * a * r.nonzero(-6, 6), c: r.int(-30, 40) };
  },
  fallback: (level) => (level === 1 ? { a: 1, b: -6, c: 11 } : level === 2 ? { a: -1, b: 4, c: 1 } : { a: 2, b: 12, c: 5 }),
  build(p) {
    const { h, k } = sqWrong(p);
    const s = src(p);
    const word = p.a > 0 ? '最小' : '最大';
    const at = qNeg(h);
    return {
      kind: 'number',
      stem: `$x$ 是實數，${m(s)} 的${word}值是多少？`,
      answer: qText(k),
      traps: numberTraps(k, [
        T(at, `這是「$x$ 等於多少時」會${word}，題目問的是${word}**值**。`, 'misread'),
        T(p.c, '這是 $x=0$ 時的值，不一定最小或最大。要先配方。'),
        T(qAdd(q(p.c), qMul(q(p.a), sq(h))), '配方時加上去的數沒有減回來，反而又加了一次。', 'calculation', 'integers'),
        T(Math.abs(p.a) > 1 ? qSub(q(p.c), sq(h)) : null, `減回來的數忘了乘外面的 $${p.a}$。`),
        T(qNeg(k), '正負號反了，代回去檢查一次。', 'calculation', 'integers'),
      ]),
      hints: hints(qText(k), '先想：平方的數最小是多少？', `配成 $a(x-h)^2+k$。平方不會是負的，所以平方等於 $0$ 的時候就是${word}值。`, `配方後，括號裡是 ${m(poly([1, h]))}。`, '配方後，平方等於 $0$ 時剩下的就是答案。'),
      steps: [
        S('配方', same(s, vert(p.a, h, k)), '加一個數湊成平方，再減回來。', 'factoring'),
        S(`平方最小是 $0$，在 $x=${mq(at).slice(1, -1)}$ 時發生，${word}值是 ${mq(k)}`, eq(s, qText(k), { x: at }), p.a > 0 ? '平方乘以正數不會小於 $0$，所以整個式子不會比常數項小。' : '平方前面是負的，只會讓值變小，所以平方是 $0$ 時最大。'),
      ],
      seconds: 60,
    };
  },
  judge(p, c) {
    // 找一個 x 讓式子剛好等於候選值，而且左右兩邊的值都不會更好。
    const v = cand(c);
    if (!v) return false;
    const x = q(-p.b, 2 * p.a);
    const f = (t: Q): Q => evalExpr('a*x^2+b*x+c', { a: q(p.a), b: q(p.b), c: q(p.c), x: t }) as Q;
    const sides = [q(1, 100), q(-1, 100), q(3), q(-3)].every((d) => (p.a > 0 ? qCmp(f(qAdd(x, d)), v) > 0 : qCmp(f(qAdd(x, d)), v) < 0));
    return qEq(f(x), v) && sides;
  },
});

interface Ci {
  /** 圓心 (u, v)、半徑 r；整個方程式乘 a。 */
  u: number;
  v: number;
  r: number;
  a: number;
}
const circleL = (p: Ci): string => joinTerms([mono(p.a, 'x^2'), mono(p.a, 'y^2'), mono(-2 * p.a * p.u, 'x'), mono(-2 * p.a * p.v, 'y'), mono(p.a * (p.u * p.u + p.v * p.v - p.r * p.r), '')]);
const circle = defineGenerator<Ci>({
  skill: SKILL,
  family: 'circle',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ci = level === 1 ? { u: r.nonzero(-9, 9), v: 0, r: r.int(1, 9), a: 1 } : { u: r.nonzero(-7, 7), v: r.nonzero(-7, 7), r: r.int(1, 9), a: level === 3 ? r.int(2, 4) : 1 };
    if (level === 1 && r.next() < 0.5) [p.u, p.v] = [p.v, p.u];
    return p.u * p.u + p.v * p.v === p.r * p.r ? null : p;
  },
  fallback: (level) => (level === 1 ? { u: 3, v: 0, r: 5, a: 1 } : { u: 2, v: -3, r: 5, a: level === 3 ? 2 : 1 }),
  build(p, level) {
    const s = circleL(p);
    const f = p.u * p.u + p.v * p.v - p.r * p.r;
    const one = circleL({ ...p, a: 1 });
    const std = joinTerms([`${shift(-p.u)}^2`, `${shift(-p.v, 'y')}^2`]);
    const add = [p.u, p.v].filter((z) => z !== 0).map((z) => z * z);
    return {
      kind: 'number',
      stem: `圓 ${me(s, 0)} 的半徑是多少？`,
      answer: `${p.r}`,
      traps: numberTraps(q(p.r), [
        T(p.r * p.r, '這是半徑的平方，還要開平方。', 'careless', 'radicals'),
        T(p.a > 1 ? p.a * p.r : null, `要先把整個方程式除以 $${p.a}$，讓 $x^2$、$y^2$ 的係數變成 $1$。`),
        T(Math.abs(f), '常數項不是半徑，也不是半徑的平方。要配方之後才看得出來。'),
        T(p.u * p.u + p.v * p.v, '這是配方時補的數，還要和常數項合起來。', 'careless'),
      ]),
      hints: hints(`${p.r}`, p.a > 1 ? '先讓 $x^2$ 和 $y^2$ 的係數變成 $1$。' : '目標是 $(x-h)^2+(y-k)^2=r^2$。', '$x$ 的項一組、$y$ 的項一組，各自配方。補了多少，等號右邊就加多少。', `左邊會變成 ${m(std)}，右邊是半徑的平方。`, '配方完，右邊是半徑的平方，最後要開平方。'),
      steps: [
        ...(p.a > 1 ? [S(`兩邊除以 $${p.a}$，變成 ${me(one, 0)}`, same(s, `${p.a}*(${one})`), '配方只對係數是 $1$ 的平方項做。', 'linear-eq')] : []),
        S('$x$、$y$ 分別配方', same(one, `${std}-${p.r * p.r}`), `一次項係數一半的平方是 ${add.map((z) => `$${z}$`).join('、')}，加了再減回來。`),
        S(`移項得到 ${me(std, p.r * p.r)}，開平方，半徑是 $${p.r}$`, eq(`sqrt(${p.r * p.r})`, `${p.r}`), '右邊是半徑的平方；半徑是長度，取正的。', 'radicals'),
      ],
      seconds: 40 + 25 * level,
    };
  },
  judge(p, c) {
    // 從圓心往右走半徑，走到的點要在圓上。
    const v = cand(c);
    if (!v || v.n <= 0n) return false;
    const on = (x: Q, y: Q): boolean => {
      const z = evalExpr(circleL(p), { x, y });
      return typeof z !== 'number' && z.n === 0n;
    };
    return on(qAdd(q(p.u), v), q(p.v)) && on(q(p.u), qSub(q(p.v), v));
  },
});
export const COMPLETE_SQUARE: readonly GeneratorSpec[] = [toSquare, extreme, circle];
