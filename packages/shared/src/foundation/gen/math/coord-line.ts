/** f.math.coord-line 斜率與直線方程式。judge 用內積／叉積或代點檢查，不用斜率公式。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qDiv, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, exprTex, gcd, hints, joinTerms, linear, mono, mq, par, texExpr } from './kit-a';

const SKILL = sid('f.math.coord-line');
const pt = (x: number | string, y: number | string): string => `$(${x},${y})$`;
const sub = (a: number | string, b: number): string => `${a}-${par(b)}`;
/** 整係數 ax+by＝c，最簡而且首項為正。 */
const norm = (a: number, b: number, c: number): [number, number, number] => {
  const g = gcd(gcd(a, b), c) * (a < 0 || (a === 0 && b < 0) ? -1 : 1);
  return [a / g, b / g, c / g];
};
const lhs = (a: number, b: number): string => joinTerms([mono(a, 'x'), mono(b, 'y')]);
const line = (t: readonly [number, number, number]): string => `$${exprTex(lhs(t[0], t[1]))}=${t[2]}$`;
const wrapQ = (k: Q): string => (k.n < 0n || k.d > 1n ? `(${qText(k)})` : qText(k));

interface Sl {
  x: number;
  y: number;
  u: number;
  v: number;
  a: number;
  b: number;
  c: number;
  perp: boolean;
}
const slope = defineGenerator<Sl>({
  skill: SKILL,
  family: 'slope',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Sl = { x: r.int(-7, 7), y: r.int(-9, 9), u: r.nonzero(-8, 8), v: r.nonzero(-9, 9), a: r.nonzero(-7, 7), b: r.nonzero(-7, 7), c: r.nonzero(-12, 12), perp: r.pick([true, false] as const) };
    if (Math.abs(p.a) === Math.abs(p.b)) return null;
    if (level === 1) return Math.abs(p.u) === Math.abs(p.v) || p.v % p.u === 0 ? null : p;
    if (level === 2) return gcd(gcd(p.a, p.b), p.c) > 1 || p.a < 0 ? null : p;
    if (gcd(p.a, p.b) > 1 || p.a < 0) return null;
    // 通過 (x,y) 和 (x+u, k)；平行：方向 (b,−a)，垂直：方向 (a,b)
    const [du, dv] = p.perp ? [p.a, p.b] : [p.b, -p.a];
    p.u = du * r.pick([1, 2, -1, -2]);
    p.v = (p.u / du) * dv;
    return p.a * p.x + p.b * p.y === p.c || p.v === 0 || Math.abs(p.y + p.v) > 20 || p.y + p.v === 0 ? null : p;
  },
  fallback: (level) => (level === 3 ? { x: 1, y: 2, u: 2, v: 3, a: 2, b: 3, c: 7, perp: true } : { x: 1, y: 2, u: 4, v: 6, a: 2, b: 3, c: 7, perp: true }),
  build(p, level) {
    if (level === 1) {
      const k = q(p.v, p.u);
      const [X, Y] = [p.x + p.u, p.y + p.v];
      return {
        kind: 'number',
        stem: `直線通過 ${pt(p.x, p.y)} 和 ${pt(X, Y)}，斜率是多少？`,
        answer: qText(k),
        traps: numberTraps(k, [
          T(qDiv(q(1), k), '上下放反了。斜率是 $y$ 的變化除以 $x$ 的變化。'),
          T(qNeg(k), '分子、分母相減的順序不一樣，正負號就會反。', 'calculation', 'integers'),
          T(X + p.x === 0 ? null : q(Y + p.y, X + p.x), '斜率用的是相減，不是相加。相加除以 $2$ 是中點。'),
          T(p.v, '這只是 $y$ 的變化，還要除以 $x$ 的變化。', 'careless'),
        ]),
        hints: hints(qText(k), '斜率說的是：$x$ 往右走 $1$，$y$ 會變多少。', '$y$ 的變化放上面，$x$ 的變化放下面，兩個都用「後面的點減前面的點」。', `$y$ 變化 $${p.v}$，$x$ 變化 $${p.u}$，寫成分數再約分。`, '把兩個變化寫成分數，再約分。'),
        steps: [S('$x$ 的變化', eq(sub(X, p.x), `${p.u}`), '用第二點減第一點。', 'integers'), S(`$y$ 的變化除以 $x$ 的變化，斜率是 ${mq(k)}`, eq(`(${sub(Y, p.y)})/${par(p.u)}`, qText(k)), '順序要一致，也是第二點減第一點。', 'fractions')],
        seconds: 45,
      };
    }
    const [a, b] = [p.a, p.b];
    const k0 = q(-a, b);
    if (level === 2) {
      const iso = linear(k0, q(-p.c, b));
      return {
        kind: 'number',
        stem: `直線 $${exprTex(joinTerms([lhs(a, b), `${p.c}`]))}=0$ 的斜率是多少？`,
        answer: qText(k0),
        traps: numberTraps(k0, [
          T(qNeg(k0), '移項時正負號要變。先把 $y$ 那一項單獨留在左邊。', 'calculation', 'linear-eq'),
          T(qDiv(q(1), k0), '除的時候上下放反了。要除以 $y$ 的係數。'),
          T(a, `這是 $x$ 的係數。要先整理成 $y=mx+k$ 的樣子，$x$ 前面的數才是斜率。`),
          T(-a, `還沒除以 $y$ 的係數 $${b}$。`, 'careless', 'linear-eq'),
          T(q(-p.c, b), '這是和 $y$ 軸的交點，不是斜率。', 'misread'),
        ]),
        hints: hints(qText(k0), '先整理成 $y=mx+k$，$x$ 前面的數就是斜率。', `把 $x$ 項和常數移到右邊，讓 $y$ 那一項單獨留在左邊。`, b === 1 ? '左邊只剩 $y$ 的時候，就可以直接讀 $x$ 前面的數。' : `左邊剩下 $${exprTex(mono(b, 'y'))}$，兩邊都${b === -1 ? '乘以' : '除以'} $${b}$。`, '最後兩邊都除以 $y$ 前面的係數。'),
        steps: [
          S(`把 $y$ 那一項分出來，另外兩項移到右邊會變成 $${exprTex(joinTerms([mono(-a, 'x'), `${-p.c}`]))}$`, { l: joinTerms([lhs(a, b), `${p.c}`]), op: '=', r: `${mono(b, 'y')}-(${joinTerms([mono(-a, 'x'), `${-p.c}`])})`, identity: true }, '移到等號另一邊，每一項的正負號都要變。', 'linear-eq'),
          S(`${b === 1 ? '左邊只剩 $y$' : `兩邊${b === -1 ? '乘以' : '除以'} $${b}$`}，得到 $y=${exprTex(iso)}$，斜率是 ${mq(k0)}`, eq(`${wrapQ(qSub(k0, q(p.c, b)))}-${wrapQ(q(-p.c, b))}`, qText(k0)), '檢查：$x$ 從 $0$ 變成 $1$ 時，$y$ 的變化正好是這個數。', 'fractions'),
        ],
        seconds: 50,
      };
    }
    const k = p.perp ? q(b, a) : k0;
    const ans = p.y + p.v;
    const other = p.perp ? k0 : q(b, a);
    const X = p.x + p.u;
    const g = (z: Q): Q => evalExpr('y+z*u', { y: q(p.y), z, u: q(p.u) }) as Q;
    return {
      kind: 'number',
      stem: `通過 ${pt(p.x, p.y)} 和 ${pt(X, 'k')} 的直線，和直線 ${line([a, b, p.c])} ${p.perp ? '垂直' : '平行'}，$k$ 是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(g(other), p.perp ? '平行才是斜率相等。垂直的時候，兩個斜率相乘要等於 $-1$。' : '平行時斜率相等，不用取倒數、也不用變號。'),
        T(p.perp ? g(q(-b, a)) : g(q(a, b)), p.perp ? '取了倒數，但忘了變正負號。' : '求已知直線的斜率時，移項沒有變號。', 'calculation', 'integers'),
        T(p.v, `這是 $y$ 的變化，還要加上原來的 $${p.y}$。`, 'careless'),
        T(p.y - p.v, '加減的方向反了。', 'calculation', 'integers'),
      ]),
      hints: hints(`${ans}`, '先求已知直線的斜率。', p.perp ? '垂直的兩條斜線，斜率相乘等於 $-1$：取倒數，再變號。' : '平行的兩條直線，斜率相等。', `要求的直線斜率是 ${mq(k)}，$x$ 從 $${p.x}$ 變到 $${X}$。`, '用斜率乘上 $x$ 的變化，得到 $y$ 的變化。'),
      steps: [
        S(`已知直線的斜率是 ${mq(k0)}`, eq(`${par(b)}*${wrapQ(k0)}`, `${-a}`), b === 1 ? '把 $x$ 項移到右邊，左邊只剩 $y$，$x$ 前面的數就是斜率。' : `把 $x$ 項移到右邊，再除以 $${b}$。檢查：$${b}$ 乘斜率，正好等於 $${-a}$。`, 'linear-eq'),
        ...(p.perp ? [S(`垂直，所以要求的斜率是 ${mq(k)}`, eq(`${wrapQ(k0)}*${wrapQ(k)}`, '-1'), '轉 $90$ 度，橫的變化和直的變化會對調，而且其中一個變號。', 'fractions')] : []),
        S(`用斜率乘 $x$ 的變化，得到 $k=${ans}$`, eq(`${p.y}+${wrapQ(k)}*${par(p.u)}`, `${ans}`), `$x$ 變化 $${p.u}$。${p.perp ? '' : '平行，所以斜率和已知直線一樣。'}`, 'order-ops'),
      ],
      seconds: 85,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return qMul(v, q(p.u)).n === BigInt(p.v) * qMul(v, q(p.u)).d;
    // 第 2 級：沿著 (1, v) 走，ax+by 不變。
    if (level === 2) return (evalExpr('a+b*v', { a: q(p.a), b: q(p.b), v }) as Q).n === 0n;
    // 第 3 級：方向 (u, k−y) 和法向量 (a,b)：平行直線→內積 0；垂直→叉積 0。
    return (evalExpr(p.perp ? 'u*b-(k-y)*a' : 'u*a+(k-y)*b', { a: q(p.a), b: q(p.b), u: q(p.u), y: q(p.y), k: v }) as Q).n === 0n;
  },
});

interface Le {
  x: number;
  y: number;
  /** 方向向量（第 1 級 u＝1，v＝斜率）。 */
  u: number;
  v: number;
  perp: boolean;
  c: number;
}
const equation = defineGenerator<Le>({
  skill: SKILL,
  family: 'line-eq',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Le = { x: r.nonzero(-7, 7), y: r.nonzero(-9, 9), u: level === 1 ? 1 : r.nonzero(-6, 6), v: r.nonzero(-6, 6), perp: r.pick([true, false] as const), c: r.nonzero(-12, 12) };
    if (level === 1) return p.v === 1 || p.v === -1 || p.y === p.v * p.x || p.x === p.y ? null : p;
    if (gcd(p.u, p.v) > 1 || Math.abs(p.u) === Math.abs(p.v) || Math.abs(p.u) === 1 && Math.abs(p.v) === 1) return null;
    const [a, b, k] = norm(p.v, -p.u, p.v * p.x - p.u * p.y);
    if (k === 0 || Math.abs(k) > 60) return null;
    if (level === 2 && (p.x + p.u === 0 || p.y + p.v === 0)) return null;
    return level === 3 && !p.perp && p.c === k ? null : a && b ? p : null;
  },
  fallback: (level) => (level === 1 ? { x: 2, y: 5, u: 1, v: 3, perp: true, c: 1 } : { x: 2, y: 5, u: 2, v: 3, perp: true, c: 1 }),
  build(p, level) {
    const k = q(p.v, p.u);
    if (level === 1) {
      const eqn = (s: number, c: number): string => `$y=${exprTex(linear(q(s), q(c)))}$`;
      const b = p.y - p.v * p.x;
      const ok = eqn(p.v, b);
      const wrong: DraftOption[] = [
        W(eqn(p.v, p.y + p.v * p.x), '求常數時正負號反了。把點代進去檢查，兩邊會不相等。', 'calculation', 'linear-eq'),
        W(eqn(p.v, p.y), `$${p.y}$ 是這一點的高度，不是和 $y$ 軸的交點。`),
        W(eqn(-p.v, p.y + p.v * p.x), `斜率的正負號反了，$x$ 前面應該是 $${p.v}$。`, 'calculation'),
        W(eqn(p.v, p.x - p.v * p.y), '點的 $x$、$y$ 坐標代反了。', 'careless'),
      ];
      return {
        kind: 'single',
        stem: `通過 ${pt(p.x, p.y)}、斜率是 $${p.v}$ 的直線，方程式是哪一個？`,
        correct: { text: ok, note: '斜率對，把點代進去兩邊也相等。' },
        wrong,
        hints: ['直線可以寫成 $y=mx+k$，$m$ 是斜率。', '斜率已經知道了，把點代進去求 $k$。', `代入後是 $${p.y}=${p.v}\\times ${par(p.x)}+k$，解出 $k$。`],
        steps: [S('把點代入 $y=mx+k$，求 $k$', eq(`${p.y}-${par(p.v)}*${par(p.x)}`, `${b}`), '點在直線上，代進去等號要成立。', 'linear-eq'), S(`方程式是 ${ok}`, eq(linear(q(p.v), q(b)), `${p.y}`, { x: p.x }), `檢查：$x=${p.x}$ 時，$y$ 正好是 $${p.y}$。`, 'order-ops')],
        seconds: 45,
      };
    }
    const [a, b, c] = norm(p.v, -p.u, p.v * p.x - p.u * p.y);
    const ok = line([a, b, c]);
    const at = (s: number, t: number, X = p.x, Y = p.y): string => line(norm(s, t, s * X + t * Y));
    const wrong: DraftOption[] = [
      W(at(p.u, p.v), level === 2 ? '斜率上下放反又差一個負號了。把第二個點代進去檢查，等號不成立。' : p.perp ? '這條和已知直線平行，不是垂直。' : '這條和已知直線垂直，不是平行。'),
      W(at(p.v, p.u), '斜率的正負號反了。', 'calculation', 'integers'),
      W(line([a, b, -c]), '常數的正負號反了。把點代進去檢查，等號不成立。', 'calculation', 'linear-eq'),
      W(at(p.v, -p.u, p.y, p.x), '點的 $x$、$y$ 坐標代反了。', 'careless'),
    ];
    const fin = S(`方程式是 ${ok}`, eq(lhs(a, b), `${c}`, { x: p.x, y: p.y }), `檢查：把 ${pt(p.x, p.y)} 代進去，等號成立。`, 'order-ops');
    const steps: Step[] = [];
    const [X, Y] = [p.x + p.u, p.y + p.v];
    let stem = `通過 ${pt(p.x, p.y)} 和 ${pt(X, Y)} 的直線，方程式是哪一個？`;
    if (level === 2) steps.push(S(`先求斜率`, eq(`(${sub(Y, p.y)})/(${sub(X, p.x)})`, qText(k)), '$y$ 的變化除以 $x$ 的變化，順序要一致。', 'integers'));
    else {
      const g = norm(...(p.perp ? ([p.u, p.v, p.c] as const) : ([p.v, -p.u, p.c] as const)));
      const k0 = q(-g[0], g[1]);
      stem = `通過 ${pt(p.x, p.y)}，和直線 ${line(g)} ${p.perp ? '垂直' : '平行'}的直線，方程式是哪一個？`;
      steps.push(S(`已知直線的斜率是 ${mq(k0)}`, eq(`${par(g[1])}*${wrapQ(k0)}`, `${-g[0]}`), `把 $x$ 項移到右邊，再除以 $${g[1]}$。檢查：$${g[1]}$ 乘斜率，正好等於 $${-g[0]}$。`, 'linear-eq'));
      if (p.perp) steps.push(S(`垂直，所以要求的斜率是 ${mq(k)}`, eq(`${wrapQ(k0)}*${wrapQ(k)}`, '-1'), '兩個斜率相乘等於 $-1$。', 'fractions'));
    }
    steps.push(S(`寫成 $y-y_0=m(x-x_0)$ 再整理，$x$、$y$ 的係數是 $${a}$ 和 $${b}$，把點代進去求常數`, eq(`${a}*${par(p.x)}+${par(b)}*${par(p.y)}`, `${c}`), `斜率是 ${mq(k)}，兩邊乘分母就沒有分數了。`, 'linear-eq'));
    steps.push(fin);
    return {
      kind: 'single',
      stem,
      correct: { text: ok, note: level === 2 ? '兩個點代進去，等號都成立。' : `斜率是 ${mq(k)}，點代進去等號也成立。` },
      wrong,
      hints: [level === 2 ? '兩個點決定一條直線：先求斜率。' : '先求已知直線的斜率，再決定要求的斜率。', level === 2 ? '也可以直接把兩個點代進每一個選項。' : p.perp ? '垂直時，斜率取倒數再變號。' : '平行時，斜率一樣。', `斜率是 ${mq(k)}，再把 ${pt(p.x, p.y)} 代進去。`],
      steps,
      seconds: level === 2 ? 75 : 90,
    };
  },
  judge(p, c) {
    const [l, r] = c.replace(/\$/g, '').split('=');
    if (l === undefined || r === undefined) return false;
    const [L, R] = [texExpr(l), texExpr(r)];
    const on = (x: number, y: number): boolean => (evalExpr(`(${L})-(${R})`, { x: q(x), y: q(y) }) as Q).n === 0n;
    // 通過已知點，也通過沿著方向再走一步、反方向走兩步的點。
    return on(p.x, p.y) && on(p.x + p.u, p.y + p.v) && on(p.x - 2 * p.u, p.y - 2 * p.v);
  },
});
export const COORD_LINE: readonly GeneratorSpec[] = [slope, equation];
