/** f.math.coord-distance 坐標上的距離與中點。judge 用平方距離或向量相等檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, exprTex, hints, joinTerms, mq, near, par, shift, texExpr, thenEq } from './kit-a';

const SKILL = sid('f.math.coord-distance');
const pt = (x: number | string, y: number | string): string => `$(${x},${y})$`;
const TRI: ReadonlyArray<readonly [number, number, number]> = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17], [12, 16, 20], [7, 24, 25]];
const sub = (a: number, b: number): string => `${a}-${par(b)}`;
/** √n 化簡後的算式字串。 */
export const rootSrc = (n: number): string => {
  let s = 1;
  let t = n;
  for (let i = 2; i * i <= t; i++) while (t % (i * i) === 0) {
    t /= i * i;
    s *= i;
  }
  return t === 1 ? `${s}` : s === 1 ? `sqrt(${t})` : `${s}*sqrt(${t})`;
};
const root = (n: number): string => `$${exprTex(rootSrc(n))}$`;

interface Di {
  x: number;
  y: number;
  u: number;
  v: number;
  /** 第 3 級：第二個點 (x2,y2)，求 x 軸上等距的點。 */
  x2: number;
  y2: number;
}
const equalX = (p: Di): Q => q(p.x2 ** 2 + p.y2 ** 2 - p.x ** 2 - p.y ** 2, 2 * (p.x2 - p.x));
const distance = defineGenerator<Di>({
  skill: SKILL,
  family: 'distance',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Di = { x: r.int(-8, 8), y: r.int(-8, 8), u: 0, v: 0, x2: 0, y2: 0 };
    if (level === 1) {
      const t = r.pick(TRI);
      const sw = r.pick([true, false] as const);
      p.u = (sw ? t[0] : t[1]) * r.pick([1, -1]);
      p.v = (sw ? t[1] : t[0]) * r.pick([1, -1]);
      return p;
    }
    if (level === 2) {
      p.u = r.nonzero(-9, 9);
      p.v = r.nonzero(-9, 9);
      const n = p.u ** 2 + p.v ** 2;
      return !rootSrc(n).includes('sqrt') || Math.abs(p.u) === Math.abs(p.v) ? null : p;
    }
    p.x2 = r.int(-9, 9);
    p.y2 = r.nonzero(-9, 9);
    if (p.x === p.x2 || p.y === 0 || Math.abs(p.y) === Math.abs(p.y2)) return null;
    const a = equalX(p);
    return a.d > 2n || a.n === 0n || a.n > 60n || a.n < -60n ? null : p;
  },
  fallback: (level) => (level === 3 ? { x: 1, y: 3, u: 0, v: 0, x2: 5, y2: 1 } : level === 2 ? { x: 1, y: 2, u: 2, v: 4, x2: 0, y2: 0 } : { x: 1, y: 2, u: 3, v: 4, x2: 0, y2: 0 }),
  build(p, level) {
    const [X, Y] = [p.x + p.u, p.y + p.v];
    const n = p.u ** 2 + p.v ** 2;
    const [au, av] = [Math.abs(p.u), Math.abs(p.v)];
    if (level === 1) {
      const d = Math.sqrt(n);
      return {
        kind: 'number',
        stem: `$A${pt(p.x, p.y).slice(1)} 和 $B${pt(X, Y).slice(1)} 的距離是多少？`,
        answer: `${d}`,
        traps: numberTraps(q(d), [
          T(au + av, '這是先橫走再直走的長度。直線距離要用平方相加再開根號。', 'concept', 'pythagoras'),
          T(n, '這是距離的平方，還要開根號。', 'careless', 'radicals'),
          T(Math.abs(p.u + p.v) === d ? null : Math.abs(au - av), '兩個差要各自平方再相加，不是相減。', 'concept', 'pythagoras'),
        ]),
        hints: hints(`${d}`, '在兩點之間畫一個直角三角形：一條邊水平、一條邊鉛直。', '兩條短邊的長，就是 $x$ 坐標的差和 $y$ 坐標的差。', `兩條短邊是 $${au}$ 和 $${av}$，斜邊就是距離。`, '用畢氏定理求斜邊。'),
        steps: [S('$x$ 坐標的差', eq(sub(X, p.x), `${p.u}`), '水平那條邊的長。負的沒關係，等一下會平方。', 'integers'), S('$y$ 坐標的差', eq(sub(Y, p.y), `${p.v}`), '鉛直那條邊的長。', 'integers'), S(`畢氏定理，距離是 $${d}$`, eq(`sqrt(${par(p.u)}^2+${par(p.v)}^2)`, `${d}`), '兩短邊的平方和，等於斜邊的平方。', 'pythagoras')],
        seconds: 45,
      };
    }
    if (level === 2) {
      const ok = root(n);
      const bad = Math.abs(p.u ** 2 - p.v ** 2);
      const plus = (X + p.x) ** 2 + (Y + p.y) ** 2;
      return {
        kind: 'single',
        stem: `$A${pt(p.x, p.y).slice(1)} 和 $B${pt(X, Y).slice(1)} 的距離是多少？`,
        correct: { text: ok, note: `差是 $${au}$ 和 $${av}$，平方相加是 $${n}$，再開根號。` },
        wrong: [
          W(`$${n}$`, '這是距離的平方，還要開根號。', 'careless', 'radicals'),
          W(`$${au + av}$`, '根號不能拆開來加：平方相加再開根號，不等於直接相加。', 'concept', 'radicals'),
          W(root(bad), '兩個平方要相加，不是相減。', 'concept', 'pythagoras'),
          W(root(plus), '坐標要相減，不是相加。', 'concept'),
          W(root(2 * n), '多乘了 $2$。平方相加之後直接開根號。', 'careless'),
        ],
        hints: ['畫一個直角三角形，兩條短邊是水平和鉛直方向的差。', '兩個差各自平方、相加，最後開根號並化簡。', `兩個差是 $${au}$ 和 $${av}$，平方後相加得到 $${n}$。`],
        steps: [S('兩個坐標的差，各自平方再相加', eq(`(${sub(X, p.x)})^2+(${sub(Y, p.y)})^2`, `${n}`), '用畢氏定理，先求斜邊的平方。', 'pythagoras'), S(`開根號，得到 ${ok}`, rootSrc(n).startsWith('sqrt') ? eq(`(${rootSrc(n)})^2`, `${n}`) : eq(`sqrt(${n})`, rootSrc(n)), rootSrc(n).startsWith('sqrt') ? '裡面沒有平方數可以提出來，這就是最簡的樣子。' : '能提出平方數就提出來。', 'radicals')],
        seconds: 60,
      };
    }
    const a = equalX(p);
    const lin = eq(`${2 * (p.x2 - p.x)}*t`, `${p.x2 ** 2 + p.y2 ** 2 - p.x ** 2 - p.y ** 2}`, { t: a });
    const L = `${shift(-p.x, 't')}^2+${p.y ** 2}`;
    const R = `${shift(-p.x2, 't')}^2+${p.y2 ** 2}`;
    return {
      kind: 'number',
      stem: `$x$ 軸上的點 $P(t,0)$ 到 $A${pt(p.x, p.y).slice(1)} 和 $B${pt(p.x2, p.y2).slice(1)} 的距離相等，$t$ 是多少？`,
      answer: qText(a),
      traps: numberTraps(a, [
        T(q(p.x + p.x2, 2), '這是中點的 $x$ 坐標。中點到兩點一樣遠，但它不在 $x$ 軸上。'),
        T(qNeg(a), '正負號反了。展開 $(t-a)^2$ 時，中間項是 $-2at$。', 'calculation', 'factoring'),
        T(qMul(a, q(2)), '展開平方時，中間項的 $2$ 倍漏了。', 'concept', 'factoring'),
        T(q(p.x2 ** 2 - p.x ** 2, 2 * (p.x2 - p.x)), '兩點的 $y$ 坐標也要算進距離裡。', 'careless'),
      ]),
      hints: hints(qText(a), '「距離相等」可以寫成「距離的平方相等」，就不用根號了。', '用 $t$ 寫出兩個距離的平方，列成等式。', `列成 $${exprTex(L)}=${exprTex(R)}$，展開後 $t^2$ 會消掉。`, '展開之後 $t^2$ 會消掉，剩下一次方程式。'),
      steps: [
        S('兩個距離的平方相等', eq(L, R, { t: a }), '長度是正的，平方相等，長度就相等。', 'pythagoras'),
        S('展開，兩邊的 $t^2$ 消掉，整理成一次方程式', thenEq(eq(L, R, { t: a }), lin.l, lin.r), '用 $(a-b)^2=a^2-2ab+b^2$ 展開。', 'factoring'),
        S(`解出 $t=${mq(a).slice(1, -1)}$`, thenEq(lin, 't', qText(a)), '代回去，兩個距離會一樣。', 'linear-eq'),
      ],
      seconds: 110,
    };
  },
  judge(p, c, level) {
    if (level === 2) return near(evalExpr(`(${texExpr(c)})^2`), q(p.u ** 2 + p.v ** 2)) && !c.includes('-');
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return v.n > 0n && qEq(qMul(v, v), q(p.u ** 2 + p.v ** 2));
    const d2 = (x: number, y: number): Q => qAdd(qMul(qSub(v, q(x)), qSub(v, q(x))), q(y * y));
    return qEq(d2(p.x, p.y), d2(p.x2, p.y2));
  },
});

const bare = (v: Q): string => mq(v).slice(1, -1);

interface Mi {
  x: number;
  y: number;
  u: number;
  v: number;
  /** 第 3 級：AP:PB＝m:n。 */
  m: number;
  n: number;
}
const midpoint = defineGenerator<Mi>({
  skill: SKILL,
  family: 'midpoint',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Mi = { x: r.nonzero(-9, 9), y: r.nonzero(-9, 9), u: r.nonzero(-6, 6), v: r.nonzero(-6, 6), m: 1, n: 1 };
    if (level === 3) {
      [p.m, p.n] = r.pick([[1, 2], [2, 1], [1, 3], [3, 1], [2, 3], [3, 2], [1, 4], [4, 1]] as const);
      if (Math.abs(p.u) > 4 || Math.abs(p.v) > 4) return null;
    }
    // 中點不要剛好是原點、也不要讓陷阱重合
    return p.x + p.u === 0 || p.y + p.v === 0 || Math.abs(p.u) === Math.abs(p.v) || p.x === p.y ? null : p;
  },
  fallback: (level) => (level === 3 ? { x: 1, y: 2, u: 1, v: 3, m: 1, n: 2 } : { x: 1, y: 2, u: 3, v: -1, m: 1, n: 1 }),
  build(p, level) {
    const A = `$A${pt(p.x, p.y).slice(1)}`;
    if (level < 3) {
      const [mx, my] = [p.x + p.u, p.y + p.v];
      const [bx, by] = [mx + p.u, my + p.v];
      if (level === 1)
        return {
          kind: 'single',
          stem: `${A} 和 $B${pt(bx, by).slice(1)} 的中點坐標是哪一個？`,
          correct: { text: pt(mx, my), note: '兩個坐標各自取平均。' },
          wrong: [
            W(pt(p.x + bx, p.y + by), '相加之後還要除以 $2$。', 'careless'),
            W(pt(p.u, p.v), '這是相減再除以 $2$，算出來的是半段的長，不是位置。'),
            W(pt(my, mx), '兩個坐標寫反了。先寫 $x$，再寫 $y$。', 'careless'),
            W(pt(bx - p.x, by - p.y), '相減得到的是兩點的差，不是中間的位置。'),
          ],
          hints: ['中點在正中間，$x$ 和 $y$ 可以分開看。', '兩個 $x$ 坐標取平均，兩個 $y$ 坐標也取平均。', `$x$ 坐標相加是 $${p.x + bx}$，$y$ 坐標相加是 $${p.y + by}$，各除以 $2$。`],
          steps: [S('$x$ 坐標取平均', eq(`(${p.x}+${par(bx)})/2`, `${mx}`), '到兩端一樣遠的位置，就是平均。', 'integers'), S(`$y$ 坐標取平均，中點是 ${pt(mx, my)}`, eq(`(${p.y}+${par(by)})/2`, `${my}`), '$x$、$y$ 分開算，最後合成一個點。', 'integers')],
          seconds: 35,
        };
      return {
        kind: 'single',
        stem: `$M${pt(mx, my).slice(1)} 是線段 $AB$ 的中點，${A}，$B$ 的坐標是哪一個？`,
        correct: { text: pt(bx, by), note: `從 $A$ 到 $M$ 走多少，從 $M$ 到 $B$ 就再走一樣多。` },
        wrong: [
          W(`$(${bare(q(p.x + mx, 2))},${bare(q(p.y + my, 2))})$`, '這是 $A$ 和 $M$ 的中點。題目是 $M$ 在正中間，$B$ 在另一頭。', 'misread'),
          W(pt(p.x - p.u, p.y - p.v), '方向反了，走到 $A$ 的另一邊去了。', 'logic'),
          W(pt(p.u, p.v), '這是從 $A$ 走到 $M$ 的變化量，還要加到 $M$ 上。', 'careless'),
          W(pt(2 * mx, 2 * my), '$M$ 的兩倍是 $A$ 和 $B$ 坐標的和，還要減掉 $A$。', 'careless'),
        ],
        hints: ['在數線上想：從 $A$ 走到中點，再走一樣的距離就到 $B$。', '先求從 $A$ 到 $M$，$x$ 和 $y$ 各變了多少。', `$x$ 變化 $${p.u}$，$y$ 變化 $${p.v}$，從 $M$ 再走一次。`],
        steps: [S(`$x$ 坐標：中點的兩倍減去 $A$`, eq(`2*${par(mx)}-${par(p.x)}`, `${bx}`), '中點是平均，所以兩端的和是中點的 $2$ 倍。', 'linear-eq'), S(`$y$ 坐標也一樣，$B$ 是 ${pt(bx, by)}`, eq(`2*${par(my)}-${par(p.y)}`, `${by}`), '檢查：$A$ 和 $B$ 平均起來就是 $M$。', 'linear-eq')],
        seconds: 50,
      };
    }
    const w = p.m + p.n;
    const [bx, by] = [p.x + w * p.u, p.y + w * p.v];
    const [px, py] = [p.x + p.m * p.u, p.y + p.m * p.v];
    return {
      kind: 'single',
      stem: `$P$ 在線段 $AB$ 上，${A}，$B${pt(bx, by).slice(1)}，而且 $\\overline{AP}:\\overline{PB}=${p.m}:${p.n}$，$P$ 的坐標是哪一個？`,
      correct: { text: pt(px, py), note: `全長分成 $${w}$ 份，從 $A$ 走 $${p.m}$ 份。` },
      wrong: [
        W(pt(p.x + p.n * p.u, p.y + p.n * p.v), `從 $A$ 出發要走 $${p.m}$ 份，不是 $${p.n}$ 份。這一點離兩端的比反了。`, 'misread'),
        W(`$(${bare(qAdd(q(p.x), q(w * p.u * p.m, p.n)))},${bare(qAdd(q(p.y), q(w * p.v * p.m, p.n)))})$`, `全長是 $${w}$ 份，不是 $${p.n}$ 份。`, 'concept', 'ratio'),
        W(`$(${bare(q(p.x + bx, 2))},${bare(q(p.y + by, 2))})$`, '這是中點。比不是一比一，就不會在正中間。', 'misread'),
        W(pt(p.m * p.u, p.m * p.v), '這是從 $A$ 走的變化量，還要加上 $A$ 的坐標。', 'careless'),
      ],
      hints: [`把 $AB$ 平均分成 $${w}$ 份。`, `從 $A$ 走到 $P$ 是 $${p.m}$ 份。先算每一份 $x$、$y$ 各走多少。`, `每一份 $x$ 走 $${p.u}$，$y$ 走 $${p.v}$。`],
      steps: [
        S(`全部 $${w}$ 份，每一份的 $x$ 變化`, eq(`(${sub(bx, p.x)})/${w}`, `${p.u}`), `比是 $${p.m}:${p.n}$，合起來是 $${w}$ 份。`, 'ratio'),
        S(`從 $A$ 走 $${p.m}$ 份，$x$ 坐標`, eq(`${p.x}+${p.m}*${par(p.u)}`, `${px}`), '出發點的坐標要加進去。', 'order-ops'),
        S(`$y$ 坐標也這樣算，$P$ 是 ${pt(px, py)}`, eq(`${p.y}+${p.m}*${par(p.v)}`, `${py}`), `每一份的 $y$ 變化是 $${p.v}$，走的份數和 $x$ 一樣。`, 'order-ops'),
      ],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    const g = /^\$\((.+),(.+)\)\$$/.exec(c);
    const [X, Y] = [cand(g?.[1] ?? ''), cand(g?.[2] ?? '')];
    if (!X || !Y) return false;
    const w = level === 3 ? p.m + p.n : 2;
    const [bx, by] = [p.x + w * p.u, p.y + w * p.v];
    // n·(P−A)＝m·(B−P)；第 2 級問的是 B：M−A＝B−M。
    const ok = (a: number, b: number, z: Q): boolean => (level === 2 ? qEq(qAdd(z, q(a)), q(2 * (a + (b - a) / 2))) : qEq(qMul(q(p.n), qSub(z, q(a))), qMul(q(p.m), qSub(q(b), z))));
    return ok(p.x, bx, X) && ok(p.y, by, Y);
  },
});

interface Ci {
  h: number;
  k: number;
  u: number;
  v: number;
  r: number;
}
const side = (h: number, k: number): string => joinTerms([`${shift(-h)}^2`, `${shift(-k, 'y')}^2`]);
const circleTex = (h: number, k: number, r2: number): string => `$${exprTex(side(h, k))}=${r2}$`;
const circle = defineGenerator<Ci>({
  skill: SKILL,
  family: 'circle',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ci = { h: r.nonzero(-7, 7), k: r.nonzero(-7, 7), u: r.nonzero(-6, 6), v: r.nonzero(-6, 6), r: r.int(2, 9) };
    if (Math.abs(p.h) === Math.abs(p.k)) return null;
    if (level > 1 && (Math.abs(p.u) === Math.abs(p.v) || p.u * p.u + p.v * p.v === 4)) return null;
    return p;
  },
  fallback: () => ({ h: 2, k: -3, u: 3, v: 1, r: 5 }),
  build(p, level) {
    const r2 = level === 1 ? p.r ** 2 : p.u ** 2 + p.v ** 2;
    if (level === 1) {
      const say = (h: number, k: number, r: number): string => `圓心 $(${h},${k})$，半徑 $${r}$`;
      return {
        kind: 'single',
        stem: `圓 ${circleTex(p.h, p.k, r2)} 的圓心和半徑是哪一組？`,
        correct: { text: say(p.h, p.k, p.r), note: '讓兩個括號等於 $0$ 的點是圓心；右邊開根號是半徑。' },
        wrong: [
          W(say(-p.h, -p.k, p.r), '圓心是讓括號等於 $0$ 的數，正負號和括號裡看到的相反。'),
          W(say(p.h, p.k, r2), '右邊是半徑的平方，要開根號。', 'careless', 'radicals'),
          W(say(-p.h, -p.k, r2), '圓心的正負號反了，而且右邊還要開根號。'),
          W(say(p.k, p.h, p.r), '圓心的兩個坐標寫反了。', 'careless'),
        ],
        hints: ['圓的方程式說的是「點到圓心的距離等於半徑」，兩邊都平方了。', '讓括號等於 $0$ 的 $x$、$y$，就是圓心。', `右邊的 $${r2}$ 是半徑的平方。`],
        steps: [S(`兩個括號都等於 $0$ 的點是圓心 $(${p.h},${p.k})$`, eq(side(p.h, p.k), '0', { x: p.h, y: p.k }), '到圓心的距離是 $0$ 的點，就是圓心自己。'), S(`半徑是 $${p.r}$，所以${say(p.h, p.k, p.r)}`, eq(`sqrt(${r2})`, `${p.r}`), '右邊是半徑的平方。', 'radicals')],
        seconds: 35,
      };
    }
    const [X, Y] = [p.h + p.u, p.k + p.v];
    const [X0, Y0] = [p.h - p.u, p.k - p.v];
    const ok = circleTex(p.h, p.k, r2);
    const d2 = 4 * r2;
    return {
      kind: 'single',
      stem: level === 2 ? `圓心是 ${pt(p.h, p.k)}，而且通過點 ${pt(X, Y)} 的圓，方程式是哪一個？` : `$A${pt(X, Y).slice(1)} 和 $B${pt(X0, Y0).slice(1)} 是一個圓的直徑兩端，這個圓的方程式是哪一個？`,
      correct: { text: ok, note: level === 2 ? '右邊是圓心到這一點距離的平方。' : '圓心是直徑的中點，右邊是半徑的平方。' },
      wrong: [
        W(circleTex(-p.h, -p.k, r2), '括號裡是「減去圓心坐標」，正負號反了。', 'calculation', 'integers'),
        level === 2 ? W(circleTex(X, Y, r2), '把圓上的點當成圓心了。', 'misread') : W(circleTex(p.h, p.k, d2), '這是直徑的平方。右邊要用半徑，不是直徑。'),
        level === 2 ? W(circleTex(p.h, p.k, Math.abs(p.u) + Math.abs(p.v)), '半徑的平方是兩個差「各自平方」再相加。', 'concept', 'pythagoras') : W(circleTex(X, Y, r2), '把直徑的端點當成圓心了。圓心在正中間。', 'misread'),
        W(circleTex(-p.h, -p.k, level === 2 ? Math.abs(p.u) + Math.abs(p.v) : d2), '括號裡的正負號和右邊的數都要再檢查。', 'careless'),
      ],
      hints: [level === 2 ? '圓的方程式需要圓心和半徑。圓心已經有了。' : '直徑的正中間就是圓心。', level === 2 ? '半徑就是圓心到圓上任何一點的距離。' : '求出圓心後，圓心到其中一端的距離就是半徑。', `圓心是 ${pt(p.h, p.k)}，再算它到 ${pt(X, Y)} 的距離的平方。`],
      steps: [
        ...(level === 3 ? [S(`圓心是中點 ${pt(p.h, p.k)}，先看 $x$ 坐標`, eq(`(${X}+${par(X0)})/2`, `${p.h}`), '$y$ 坐標也用一樣的方法取平均。', 'integers')] : []),
        S('半徑的平方', eq(`(${sub(X, p.h)})^2+(${sub(Y, p.k)})^2`, `${r2}`), '圓心到圓上一點的距離。右邊要的就是平方，不用再開根號。', 'pythagoras'),
        S(`方程式是 ${ok}`, eq(side(p.h, p.k), `${r2}`, { x: X, y: Y }), `檢查：把 ${pt(X, Y)} 代進去，等號成立。`, 'order-ops'),
      ],
      seconds: level === 2 ? 65 : 85,
    };
  },
  judge(p, c, level) {
    if (level === 1) {
      const g = /^圓心 \$\((-?\d+),(-?\d+)\)\$，半徑 \$(\d+)\$$/.exec(c);
      if (!g) return false;
      const [h, k, r] = [Number(g[1]), Number(g[2]), Number(g[3])];
      // 從候選的圓心往四個方向走半徑，四個點都要在圓上。
      return [[h + r, k], [h - r, k], [h, k + r], [h, k - r]].every(([x, y]) => (x! - p.h) ** 2 + (y! - p.k) ** 2 === p.r ** 2);
    }
    const [l, r] = c.replace(/\$/g, '').split('=');
    const on = (x: number, y: number): boolean => near(evalExpr(texExpr(l!), { x: q(x), y: q(y) }), evalExpr(r!));
    // 圓上的點繞圓心轉 0、90、180、270 度都還在圓上。
    return on(p.h + p.u, p.k + p.v) && on(p.h - p.u, p.k - p.v) && on(p.h - p.v, p.k + p.u) && on(p.h + p.v, p.k - p.u);
  },
});
export const COORD_DISTANCE: readonly GeneratorSpec[] = [distance, midpoint, circle];
