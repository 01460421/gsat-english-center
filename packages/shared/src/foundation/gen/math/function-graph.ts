/** f.math.function-graph 函數與一次函數圖形。先選直線再取點；judge 用斜率相等或面積公式的另一種算法檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, evalExpr, exprTex, hints, linear, me, mq, poly, thenEq } from './kit-a';

const SKILL = sid('f.math.function-graph');
const pt = (x: number | string, y: number | string): string => `$(${x},${y})$`;
const pw = (x: number): string => (x < 0 ? `(${x})` : `${x}`);

/** 乘在前面的係數；±1 不寫出 1。 */
const mul1 = (c: number): string => (c === 1 ? '' : c === -1 ? '-' : `${c}*`);

interface Va {
  a: number;
  b: number;
  c: number;
  x: number;
}
const value = defineGenerator<Va>({
  skill: SKILL,
  family: 'value',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { a: 0, b: r.nonzero(-9, 9, [1]), c: r.nonzero(-15, 15), x: r.nonzero(-9, 9) };
    if (level === 2) {
      const p = { a: r.nonzero(-4, 4), b: r.nonzero(-7, 7), c: r.nonzero(-9, 9), x: r.int(-5, -1) };
      return p;
    }
    return { a: 0, b: r.nonzero(-9, 9, [1, -1]), c: r.nonzero(-15, 15), x: r.nonzero(-9, 9) };
  },
  fallback: (level) => (level === 2 ? { a: 2, b: -3, c: 1, x: -2 } : { a: 0, b: 3, c: -5, x: 4 }),
  build(p, level) {
    const f = poly(level === 2 ? [p.a, p.b, p.c] : [p.b, p.c]);
    const y = p.a * p.x * p.x + p.b * p.x + p.c;
    if (level === 3)
      return {
        kind: 'number',
        stem: `函數 $f(x)=${exprTex(f)}$，若 $f(a)=${y}$，$a$ 是多少？`,
        answer: `${p.x}`,
        traps: numberTraps(q(p.x), [
          T(p.b * y + p.c, `把 $${y}$ 當成 $x$ 代進去了。$f(a)=${y}$ 的意思是「代入 $a$ 之後，結果是 $${y}$」。`),
          T(q(y + p.c, p.b), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
          T(y - p.c, `還沒除以 $${p.b}$。`, 'careless', 'linear-eq'),
          T(-p.x, '數字對，正負號反了。', 'calculation', 'integers'),
        ]),
        hints: hints(`${p.x}`, `$f(a)$ 是把 $a$ 放進 $x$ 的位置之後算出來的結果，不是乘法。`, `已知的是結果 $${y}$，要倒回去找放進去的數。`, `列成 ${me(poly([p.b, p.c], 'a'), y)}，解出 $a$。`, '列成一次方程式再解。'),
        steps: [S(`把 $a$ 代進去，結果是 $${y}$`, eq(poly([p.b, p.c], 'a'), `${y}`, { a: p.x }), '題目給的是出來的數，要求放進去的數。'), S(`解出 $a=${p.x}$`, thenEq(eq(poly([p.b, p.c], 'a'), `${y}`, { a: p.x }), 'a', `${p.x}`), '代回去檢查一次。', 'linear-eq')],
        seconds: 45,
      };
    const put = level === 1 ? `${p.b === -1 ? '-' : `${p.b}*`}${pw(p.x)}` : '';
    const sq = p.x * p.x;
    const terms = level === 1 ? `${put}${p.c < 0 ? '-' : '+'}${Math.abs(p.c)}` : `${mul1(p.a)}${pw(p.x)}^2${p.b < 0 ? '-' : '+'}${mul1(Math.abs(p.b))}${pw(p.x)}${p.c < 0 ? '-' : '+'}${Math.abs(p.c)}`;
    const mid = level === 1 ? `${p.b * p.x}${p.c < 0 ? '-' : '+'}${Math.abs(p.c)}` : `${p.a * sq}${p.b * p.x < 0 ? '-' : '+'}${Math.abs(p.b * p.x)}${p.c < 0 ? '-' : '+'}${Math.abs(p.c)}`;
    return {
      kind: 'number',
      stem: `函數 $f(x)=${exprTex(f)}$，$f(${p.x})$ 是多少？`,
      answer: `${y}`,
      traps: numberTraps(q(y), [
        T(level === 1 ? -p.b * p.x + p.c : p.a * -sq + p.b * p.x + p.c, level === 1 ? '相乘時正負號看錯了。負數代進去要加括號。' : '負數平方之後是正的，代進去要先加括號。', 'calculation', level === 1 ? 'integers' : 'order-ops'),
        T(level === 2 ? p.a * sq - p.b * p.x + p.c : p.b + p.x + p.c, level === 2 ? '一次項的正負號看錯了。' : '數字寫在 $x$ 前面是相乘，不是相加。', level === 2 ? 'calculation' : 'concept', level === 2 ? 'integers' : 'algebra-expr'),
        T(level === 2 ? p.a * p.x * p.a * p.x + p.b * p.x + p.c : p.b * p.x, level === 2 ? '先平方再乘係數，不是乘完才平方。' : '後面的常數忘了算。', level === 2 ? 'concept' : 'careless', 'order-ops'),
        T(level === 1 ? p.b * (p.x + p.c) : null, '先乘再加，不是先加再乘。', 'concept', 'order-ops'),
      ]),
      hints: hints(`${y}`, `$f(${p.x})$ 的意思是把每一個 $x$ 都換成 $${p.x}$。`, '負數代進去要加括號，先算次方和乘法，再算加減。', level === 1 ? `$x$ 那一項算出來是 $${p.b * p.x}$，再處理後面的常數。` : `二次項是 $${p.a * sq}$，一次項是 $${p.b * p.x}$，再全部相加。`, '每一項各自算好，最後再相加。'),
      steps: [S(`把 $x$ 換成 $${p.x}$`, eq(terms, mid), '先算次方和乘法。', 'order-ops'), S(`再算加減，得到 $${y}$`, eq(mid, `${y}`), '這個數就是圖形上那一點的高度。', 'integers')],
      seconds: level === 1 ? 30 : 45,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    // 霍納算法由內往外代，和 build 分項相加的寫法不同。
    const h = (x: Q): Q => qAdd(qMul(qAdd(qMul(q(level === 2 ? p.a : 0), x), q(p.b)), x), q(p.c));
    return level === 3 ? qEq(h(v), h(q(p.x))) && p.b !== 0 : qEq(v, h(q(p.x)));
  },
});

interface Li {
  /** 斜率 n/d、一點 (x,y)、第二點 (x+u·d, y+u·n)。 */
  n: number;
  d: number;
  x: number;
  y: number;
  u: number;
  t: number;
}
const line = defineGenerator<Li>({
  skill: SKILL,
  family: 'two-points',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const d = level === 1 ? 1 : r.int(1, 4);
    const n = r.nonzero(-6, 6);
    const p: Li = { n, d, x: r.int(-6, 6), y: r.int(-9, 9), u: r.pick([1, 2, 3, -1, -2, -3]), t: 0 };
    const q1 = q(n, d);
    if (q1.d !== BigInt(d)) return null;
    const x2 = p.x + p.u * d;
    const y2 = p.y + p.u * n;
    if (Math.abs(x2) > 12 || Math.abs(y2) > 20 || x2 === p.x || p.y === y2) return null;
    p.t = p.x + d * r.nonzero(-5, 5);
    if (level === 1 && (p.x === 0 || x2 === 0 || p.u === 1)) return null;
    if (level === 3 && (p.t === p.x || p.t === x2 || Math.abs(p.t) > 15)) return null;
    // 第 2 級：y 截距要是整數
    if (level === 2 && ((p.x * n) % d !== 0 || p.x === 0 || x2 === 0 || p.y * d === p.x * n)) return null;
    return p;
  },
  fallback: (level) => (level === 2 ? { n: 1, d: 2, x: 2, y: 5, u: 2, t: 8 } : { n: 2, d: 1, x: 1, y: 3, u: 2, t: 6 }),
  build(p, level) {
    const [x2, y2] = [p.x + p.u * p.d, p.y + p.u * p.n];
    const k = q(p.n, p.d);
    const [dy, dx] = [y2 - p.y, x2 - p.x];
    const slope = S(`先算斜率：$y$ 的變化除以 $x$ 的變化`, eq(`(${y2}-${pw(p.y)})/(${x2}-${pw(p.x)})`, qText(k)), '分子和分母要用同一個順序相減。', 'integers');
    if (level === 1)
      return {
        kind: 'number',
        stem: `一次函數的圖形通過 ${pt(p.x, p.y)} 和 ${pt(x2, y2)}，$x$ 每增加 $1$，$y$ 增加多少？（減少就寫負數）`,
        answer: qText(k),
        traps: numberTraps(k, [
          T(qDiv(q(1), k), '上下放反了。是 $y$ 的變化除以 $x$ 的變化。'),
          T(qNeg(k), '相減的順序不一致，正負號就會反。', 'calculation', 'integers'),
          T(dy, `這是 $x$ 增加 $${dx}$ 時 $y$ 的變化，題目問每增加 $1$。`, 'misread'),
          T(p.x === 0 ? null : q(p.y, p.x), '不能只用一個點的 $y$ 除以 $x$，要看兩點之間的變化。'),
        ]),
        hints: hints(qText(k), '先看從第一點到第二點，$x$ 變了多少。', '再看 $y$ 變了多少，平均分給每一格的 $x$。', `$x$ 的變化是 $${dx}$，$y$ 的變化是 $${dy}$，用後者除以前者。`, '用 $y$ 的變化除以 $x$ 的變化。'),
        steps: [S(`$x$ 的變化`, eq(`${x2}-${pw(p.x)}`, `${dx}`), '用第二點減第一點。', 'integers'), { ...slope, do: `$y$ 的變化除以 $x$ 的變化，得到 ${mq(k)}`, why: '一次函數每一格的變化都一樣，這個數就是斜率。' }],
        seconds: 45,
      };
    const b = qSub(q(p.y), qMul(k, q(p.x)));
    if (level === 2)
      return {
        kind: 'number',
        stem: `直線通過 ${pt(p.x, p.y)} 和 ${pt(x2, y2)}，它和 $y$ 軸交點的 $y$ 坐標是多少？`,
        answer: qText(b),
        traps: numberTraps(b, [
          T(qAdd(q(p.y), qMul(k, q(p.x))), '算常數項時正負號反了。由 $y=ax+b$，$b$ 等於 $y$ 減去 $ax$。', 'calculation', 'linear-eq'),
          T(k, '這是斜率，題目問的是和 $y$ 軸的交點。', 'misread'),
          T(qSub(q(p.y), qMul(qDiv(q(p.d), q(p.n)), q(p.x))), '斜率上下放反了。是 $y$ 的變化除以 $x$ 的變化。'),
          T(qDiv(qNeg(b), k), '這是和 $x$ 軸的交點。和 $y$ 軸相交時，$x$ 是 $0$。', 'misread'),
        ]),
        hints: hints(qText(b), '和 $y$ 軸相交的地方，$x$ 坐標是多少？', '先求斜率 $a$，再把一個點代進 $y=ax+b$ 求 $b$。', `斜率是 ${mq(k)}，把 ${pt(p.x, p.y)} 代進去求常數項。`, '求出斜率後，把其中一點代進去求常數項。'),
        steps: [slope, S(`把 ${pt(p.x, p.y)} 代入 $y=ax+b$，得到 $b=${mq(b).slice(1, -1)}$`, eq(`${p.y}-${k.n < 0n || k.d > 1n ? `(${qText(k)})` : qText(k)}*${pw(p.x)}`, qText(b)), '點在直線上，代進去等號要成立。$x$ 等於 $0$ 時，$y$ 就是 $b$。', 'linear-eq')],
        seconds: 70,
      };
    const yt = qAdd(q(p.y), qMul(k, q(p.t - p.x)));
    return {
      kind: 'number',
      stem: `直線通過 ${pt(p.x, p.y)}、${pt(x2, y2)} 和 ${pt(p.t, 'k')}，$k$ 是多少？`,
      answer: qText(yt),
      traps: numberTraps(yt, [
        T(qAdd(q(p.y), qMul(qDiv(q(p.d), q(p.n)), q(p.t - p.x))), '斜率上下放反了。是 $y$ 的變化除以 $x$ 的變化。'),
        T(qSub(q(p.y), qMul(k, q(p.t - p.x))), '方向反了。$x$ 往右走，$y$ 要照斜率的正負去變。', 'calculation', 'integers'),
        T(qMul(k, q(p.t - p.x)), `這只是 $y$ 的變化量，還要加上原來的高度 $${p.y}$。`, 'careless'),
        T(qMul(k, q(p.t)), '直線不一定通過原點，不能直接用斜率乘 $x$。'),
        T(y2 + dy, '每段 $x$ 的間隔不一樣，不能直接再加一次同樣的變化。'),
      ]),
      hints: hints(qText(yt), '三個點在同一條直線上，任兩點算出來的斜率都一樣。', '先用已知的兩點求斜率。', `斜率是 ${mq(k)}，從 ${pt(p.x, p.y)} 到第三點，$x$ 變化 $${p.t - p.x}$。`, '用斜率乘上 $x$ 的變化，就是高度的變化。'),
      steps: [slope, S(`從第一點到第三點，$x$ 變化 $${p.t - p.x}$，所以 $k=${mq(yt).slice(1, -1)}$`, eq(`${p.y}+${k.n < 0n || k.d > 1n ? `(${qText(k)})` : qText(k)}*${pw(p.t - p.x)}`, qText(yt)), '斜率乘以 $x$ 的變化，就是 $y$ 的變化。')],
      seconds: 75,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const [x2, y2] = [p.x + p.u * p.d, p.y + p.u * p.n];
    // 三點共線：用面積（叉積）等於 0，不用斜率。
    const area = (X: Q, Y: Q): Q => qSub(qMul(q(x2 - p.x), qSub(Y, q(p.y))), qMul(q(y2 - p.y), qSub(X, q(p.x))));
    if (level === 1) return area(q(p.x + 1), qAdd(q(p.y), v)).n === 0n;
    return area(level === 2 ? q(0) : q(p.t), v).n === 0n;
  },
});

interface Tr {
  a: number;
  b: number;
  k: number;
}
const intercept = defineGenerator<Tr>({
  skill: SKILL,
  family: 'intercept',
  version: 1,
  source: 'calc',
  draw(r, level) {
    // ax+by＝k（第 1 級寫成 y＝ax+b 的形式：k 是 b）
    const p = { a: r.nonzero(-6, 6), b: r.nonzero(-6, 6), k: 0 };
    if (level === 1) return { a: r.nonzero(-8, 8, [1, -1]), b: r.nonzero(-20, 20), k: 0 };
    const z = r.nonzero(-3, 3);
    p.k = Math.abs(p.a * p.b) * z;
    if (level === 2) p.k = Math.abs(p.a) * r.nonzero(-6, 6);
    return Math.abs(p.k) > 60 || Math.abs(p.a) === Math.abs(p.b) || p.a === 1 || p.b === 1 || p.a < 0 ? null : p;
  },
  fallback: (level) => (level === 1 ? { a: 2, b: -6, k: 0 } : { a: 3, b: 4, k: 24 }),
  build(p, level) {
    if (level === 1) {
      const f = linear(q(p.a), q(p.b));
      const x0 = q(-p.b, p.a);
      const e = eq(f, '0', { x: x0 });
      return {
        kind: 'number',
        stem: `直線 $y=${exprTex(f)}$ 和 $x$ 軸交點的 $x$ 坐標是多少？`,
        answer: qText(x0),
        traps: numberTraps(x0, [
          T(p.b, '這是和 $y$ 軸的交點。在 $x$ 軸上，$y$ 才是 $0$。', 'misread'),
          T(qNeg(x0), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
          T(-p.b, `還沒除以 $${p.a}$。`, 'careless', 'linear-eq'),
          T(p.a, '這是斜率，不是交點的位置。'),
        ]),
        hints: hints(qText(x0), '在 $x$ 軸上的點，哪一個坐標是 $0$？', '讓 $y$ 等於 $0$，解出 $x$。', `列成 ${me(f, 0)}，解出 $x$。`, '讓 $y$ 等於 $0$，就變成一次方程式。'),
        steps: [S('$x$ 軸上的點，高度 $y$ 是 $0$', e, '所以讓右邊的式子等於 $0$。'), S(`解出 $x=${mq(x0).slice(1, -1)}$`, thenEq(e, 'x', qText(x0)), '這個 $x$ 就是交點的位置。', 'linear-eq')],
        seconds: 40,
      };
    }
    const f = `${poly([p.a, 0])}${p.b < 0 ? '-' : '+'}${Math.abs(p.b)}*y`.replace(/([+-])1\*y/, '$1y');
    const [X, Y] = [q(p.k, p.a), q(p.k, p.b)];
    const abs = (v: Q): Q => (v.n < 0n ? qNeg(v) : v);
    const area = qDiv(qMul(abs(X), abs(Y)), q(2));
    const ex = eq(poly([p.a, 0]), `${p.k}`, { x: X });
    const ey = eq(`${p.b === -1 ? '-' : `${p.b}*`}y`, `${p.k}`, { y: Y });
    const st: Step[] = [S(`讓 $y=0$，和 $x$ 軸交於 $x=${mq(X).slice(1, -1)}$`, thenEq(ex, 'x', qText(X)), '在 $x$ 軸上，$y$ 坐標是 $0$。', 'linear-eq'), S(`讓 $x=0$，和 $y$ 軸交於 $y=${mq(Y).slice(1, -1)}$`, thenEq(ey, 'y', qText(Y)), '在 $y$ 軸上，$x$ 坐標是 $0$。', 'linear-eq')];
    const sum = qAdd(X, Y);
    if (level === 2) {
      st.push(S(`兩個數相加，得到 ${mq(sum)}`, eq(`${qText(X)}+${par2(Y)}`, qText(sum)), '題目問的是兩個截距的和。', 'integers'));
      return {
        kind: 'number',
        stem: `直線 ${me(f, p.k)} 和 $x$ 軸交於 $(p,0)$、和 $y$ 軸交於 $(0,q)$，$p+q$ 是多少？`,
        answer: qText(sum),
        traps: numberTraps(sum, [
          T(qSub(X, Y), '第二個交點的正負號看錯了，或是把相加算成相減。', 'calculation', 'integers'),
          T(p.a + p.b, '這是把係數相加。要先讓另一個坐標是 $0$，解出交點。'),
          T(X, '只求了和 $x$ 軸的交點，還要加上另一個。', 'careless'),
          T(Y, '只求了和 $y$ 軸的交點，還要加上另一個。', 'careless'),
        ]),
        hints: hints(qText(sum), '在 $x$ 軸上的點，$y$ 是 $0$；在 $y$ 軸上的點，$x$ 是 $0$。', '分別讓 $y=0$ 和 $x=0$，各解一次。', `和 $x$ 軸的交點是 $x=${mq(X).slice(1, -1)}$，再求另一個。`, '兩個交點各解一次，再相加。'),
        steps: st,
        seconds: 60,
      };
    }
    st.push(S(`底和高是兩個交點到原點的距離，面積是 ${mq(area)}`, eq(`${qText(abs(X))}*${qText(abs(Y))}/2`, qText(area)), '三角形的直角在原點。距離不能是負的，要先取絕對值。', 'abs-value'));
    return {
      kind: 'number',
      stem: `直線 ${me(f, p.k)} 和兩條坐標軸圍成一個三角形，面積是多少？`,
      answer: qText(area),
      traps: numberTraps(area, [
        T(qMul(area, q(2)), '三角形面積要再除以 $2$。', 'careless'),
        T(X.n * Y.n < 0n ? qNeg(area) : null, '面積不會是負的。長度要取絕對值。', 'concept', 'abs-value'),
        T(qAdd(abs(X), abs(Y)), '這是底加高，面積要相乘再除以 $2$。'),
        T(q(Math.abs(p.a * p.b), 2), '係數不是長度。要先解出和兩軸的交點。'),
        T(Math.abs(p.k), '直接用常數當面積了。要先求兩個交點。'),
      ]),
      hints: hints(qText(area), '先找出直線和兩條軸的交點。', '直角的頂點在原點，底和高就是兩個交點到原點的距離。', `兩個交點到原點的距離是 ${mq(abs(X))} 和 ${mq(abs(Y))}。`, '底乘高再除以 $2$。'),
      steps: st,
      seconds: 80,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return (evalExpr('a*x+b', { a: q(p.a), b: q(p.b), x: v }) as Q).n === 0n;
    // p·a＝k、q·b＝k：和＝k(a+b)/(ab)；面積＝k²/(2|ab|)。
    if (level === 2) return qEq(qMul(v, q(p.a * p.b)), q(p.k * (p.a + p.b)));
    return v.n > 0n && qEq(qMul(v, q(2 * Math.abs(p.a * p.b))), q(p.k * p.k));
  },
});
const par2 = (v: Q): string => (v.n < 0n ? `(${qText(v)})` : qText(v));
export const FUNCTION_GRAPH: readonly GeneratorSpec[] = [value, line, intercept];
