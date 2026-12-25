/** f.math.linear-system 聯立方程式。先選 (x, y) 再列式；judge 把候選值代回，看另一個未知數在兩個式子裡是不是同一個數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qEq, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, evalExpr, exprTex, hints, joinTerms, lcm, linear, m, mono, thenEq } from './kit-a';

const SKILL = sid('f.math.linear-system');
/** ax+by */
const ax = (a: number, b: number): string => joinTerms([mono(a, 'x'), mono(b, 'y')]);
const cases = (r1: string, r2: string): string => `$\\begin{cases}${r1}\\\\${r2}\\end{cases}$`;

interface El {
  a: number;
  b: number;
  c: number;
  d: number;
  x: number;
  y: number;
}
const elim = defineGenerator<El>({
  skill: SKILL,
  family: 'elimination',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: El = { a: r.nonzero(1, 7), b: r.nonzero(-7, 7), c: r.nonzero(1, 7), d: r.nonzero(-7, 7), x: r.nonzero(-9, 9), y: r.nonzero(-9, 9) };
    if (level === 1) p.d = r.pick([p.b, -p.b]);
    if (p.a * p.d === p.b * p.c || p.x === p.y) return null;
    const [B, D] = [Math.abs(p.b), Math.abs(p.d)];
    const L = lcm(B, D);
    if (level === 1 && p.a === p.c && p.b === p.d) return null;
    if (level === 2 && (B === D || (L !== B && L !== D))) return null;
    if (level === 3 && (L === B || L === D || L > 30)) return null;
    const s = p.b > 0 === p.d > 0 ? -1 : 1;
    const k = (p.a * L) / B + (s * p.c * L) / D;
    if (Math.abs(k) < 2 || Math.abs(p.a * p.x + p.b * p.y) > 60 || Math.abs(p.c * p.x + p.d * p.y) > 60) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 3, b: 2, c: 1, d: -2, x: 4, y: 1 } : level === 2 ? { a: 2, b: 3, c: 5, d: -1, x: 1, y: 4 } : { a: 3, b: 2, c: 4, d: -3, x: 3, y: -1 }),
  build(p, level) {
    const e = p.a * p.x + p.b * p.y;
    const f = p.c * p.x + p.d * p.y;
    const [B, D] = [Math.abs(p.b), Math.abs(p.d)];
    const L = lcm(B, D);
    const [u, v] = [L / B, L / D];
    const s = p.b > 0 === p.d > 0 ? -1 : 1;
    const k = u * p.a + s * v * p.c;
    const w = u * e + s * v * f;
    const at = { x: p.x, y: p.y };
    const steps: Step[] = [];
    if (u > 1) steps.push(S(`第一式兩邊乘 $${u}$`, eq(ax(u * p.a, u * p.b), `${u * e}`, at), '每一項都要乘，右邊也要。', 'linear-eq'));
    if (v > 1) steps.push(S(`第二式兩邊乘 $${v}$`, eq(ax(v * p.c, v * p.d), `${v * f}`, at), `這樣兩式的 $y$ 係數大小都是 $${L}$。`, 'linear-eq'));
    const mid = eq(`${k}*x`, `${w}`, { x: p.x });
    steps.push(S(`兩式${s > 0 ? '相加' : '相減'}，$y$ 就消掉了`, mid, s > 0 ? '$y$ 的係數一正一負、大小一樣，相加等於 $0$。' : '$y$ 的係數一樣，相減等於 $0$。減的時候右邊也要減。', 'integers'));
    steps.push(S(`兩邊除以 $${k}$，得到 $x=${p.x}$`, thenEq(mid, 'x', `${p.x}`), `代回第一式可以求出 $y=${p.y}$，再用第二式檢查。`, 'linear-eq'));
    const wrongW = u * e - s * v * f;
    return {
      kind: 'number',
      stem: `解聯立方程式 ${cases(`${exprTex(ax(p.a, p.b))}=${e}`, `${exprTex(ax(p.c, p.d))}=${f}`)}，$x$ 等於多少？`,
      answer: `${p.x}`,
      traps: numberTraps(q(p.x), [
        T(q(wrongW, k), `左邊${s > 0 ? '相加' : '相減'}時，右邊也要做同樣的事。`),
        T(k === 0 || u * p.a - s * v * p.c === 0 ? null : q(w, u * p.a - s * v * p.c), '$x$ 的係數加減弄反了。兩個式子的每一項都要做同一種運算。', 'calculation', 'integers'),
        T(u > 1 || v > 1 ? q(e + s * f, k) : null, '乘的時候右邊的數忘了一起乘。', 'careless', 'linear-eq'),
        T(p.y, '這是 $y$ 的值，題目問 $x$。', 'misread'),
        T(w, `還沒除以 $x$ 的係數 $${k}$。`, 'careless'),
        T(-p.x, '數字對，正負號反了。代回去檢查一次。', 'calculation', 'integers'),
      ]),
      hints: hints(`${p.x}`, '兩個未知數沒辦法一次解。先想辦法讓其中一個消失。', level === 1 ? '看 $y$ 的係數：大小一樣、一正一負就相加；完全一樣就相減。' : '把式子乘上適當的數，讓 $y$ 的係數大小一樣，再相加或相減。', `消去 $y$ 之後，會得到 ${m(`${k}*x`).slice(0, -1)}=${w}$。`, '消去 $y$ 之後，只剩一個 $x$ 的一次方程式。'),
      steps,
      seconds: 30 + 25 * level,
    };
  },
  judge(p, c) {
    const x = cand(c);
    if (!x) return false;
    const y = (a: number, b: number, e: number): Q => evalExpr('(e-a*x)/b', { a: q(a), b: q(b), e: q(e), x }) as Q;
    return qEq(y(p.a, p.b, p.a * p.x + p.b * p.y), y(p.c, p.d, p.c * p.x + p.d * p.y));
  },
});

interface Su {
  /** y＝kx+h（第 2 級 x＝ky+h）；cx+dy＝e。 */
  k: number;
  h: number;
  c: number;
  d: number;
  x: number;
  y: number;
}
const substitution = defineGenerator<Su>({
  skill: SKILL,
  family: 'substitution',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const x = r.nonzero(-8, 8);
    const k = r.nonzero(-5, 5);
    const h = r.nonzero(-9, 9);
    const y = k * x + h;
    const p = { k, h, c: r.nonzero(-6, 6), d: r.nonzero(level === 1 ? 1 : -5, level === 1 ? 4 : 5), x, y };
    if (level === 3) {
      p.c = r.nonzero(-5, 5);
      p.d = r.nonzero(-5, 5);
    }
    const n = p.c + p.d * k;
    if ((p.d === 1 && k < 0) || y === 0 || y === x || Math.abs(y) > 30 || Math.abs(n) < 2 || Math.abs(p.c * x + p.d * y) > 90 || p.c * x + p.d * y === 0) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { k: 2, h: -3, c: 3, d: 1, x: 4, y: 5 } : { k: -3, h: 5, c: 2, d: -3, x: 2, y: -1 }),
  build(p, level) {
    // 第 2 級把 x、y 對調來寫；第 3 級求兩條直線的交點再算 x+y。
    const [X, Y] = level === 2 ? ['y', 'x'] : ['x', 'y'];
    const e = p.c * p.x + p.d * p.y;
    const f1 = linear(q(p.k), q(p.h), X);
    const f2 = joinTerms([mono(p.c, X), mono(p.d, Y)]);
    const n = p.c + p.d * p.k;
    const put = `${p.c === 1 ? '' : p.c === -1 ? '-' : `${p.c}*`}${X}${p.d < 0 ? '-' : '+'}${Math.abs(p.d) === 1 ? '' : `${Math.abs(p.d)}*`}(${f1})`;
    const c1 = eq(put, `${e}`, { [X]: p.x });
    const c2 = thenEq(c1, linear(q(n), q(p.d * p.h), X), `${e}`);
    const both = level === 3;
    const ans = both ? p.x + p.y : p.x;
    const steps: Step[] = [
      S(`把第二式的 $${Y}$ 換成 ${m(f1)}，括號一起寫`, c1, `第一式說 $${Y}$ 就是 ${m(f1)}，兩個一樣大，可以互相替換。`),
      S('打開括號、合併', c2, Math.abs(p.d) === 1 ? (p.d < 0 ? '括號前是減號，裡面每一項都要變號。' : '括號前是加號，可以直接拿掉括號。') : `$${p.d}$ 要乘到括號裡的每一項。`, 'algebra-expr'),
      S(`解出 $${X}=${p.x}$`, thenEq(c2, X, `${p.x}`), `代回第一式，$${Y}=${p.y}$。`, 'linear-eq'),
      ...(both ? [S(`相加，得到 $x+y=${ans}$`, eq('x+y', `${ans}`, { x: p.x, y: p.y }), '題目問的是和，兩個都要求出來。')] : []),
    ];
    return {
      kind: 'number',
      stem: both ? `直線 ${`$y=${exprTex(f1)}$`} 和直線 $${exprTex(f2)}=${e}$ 相交於點 $(x,y)$，$x+y$ 是多少？` : `解聯立方程式 ${cases(`${Y}=${exprTex(f1)}`, `${exprTex(level === 2 ? joinTerms([mono(p.d, 'x'), mono(p.c, 'y')]) : f2)}=${e}`)}，$${X}$ 等於多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(both ? null : q(e - p.h, n), p.d === -1 ? '減號只減到括號的第一項。代入時整個式子要加括號，每一項都要變號。' : `$${p.d}$ 只乘了括號的第一項，$${p.h}$ 忘了乘。代入時整個式子要加括號。`, 'concept', 'algebra-expr'),
        T(both ? null : q(e + p.d * p.h, n), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
        T(both ? p.x : p.y, both ? '這是 $x$，題目問 $x+y$。' : `這是 $${Y}$ 的值，題目問 $${X}$。`, 'misread'),
        T(both ? p.y : null, '這是 $y$，題目問 $x+y$。', 'misread'),
        T(both ? p.x - p.y : null, '題目問的是相加，不是相減。', 'misread'),
        T(both ? null : -p.x, '數字對，正負號反了。代回去檢查一次。', 'calculation', 'integers'),
      ]),
      hints: hints(`${ans}`, both ? '交點同時在兩條線上，所以兩個式子都要成立。' : `第一式已經告訴你 $${Y}$ 是什麼了。`, `把另一個式子裡的 $${Y}$ 整個換掉，換進去的式子要加括號。`, `代入並整理後是 ${m(linear(q(n), q(p.d * p.h), X)).slice(0, -1)}=${e}$。`, '代入之後，只剩一個未知數的一次方程式。'),
      steps,
      seconds: both ? 90 : 60,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const e = q(p.c * p.x + p.d * p.y);
    if (level < 3) return qEq(evalExpr('c*t+d*(k*t+h)', { c: q(p.c), d: q(p.d), k: q(p.k), h: q(p.h), t: v }) as Q, e);
    // y＝和−x：由第一式 x＝(和−h)/(k+1) 不一定能除，改在 −60…60 找同時滿足三個條件的整數 x。
    for (let x = -60; x <= 60; x++) if (qEq(evalExpr('c*x+d*(s-x)', { c: q(p.c), d: q(p.d), s: v, x: q(x) }) as Q, e) && qEq(evalExpr('s-x-k*x', { s: v, x: q(x), k: q(p.k) }) as Q, q(p.h))) return true;
    return false;
  },
});
export const LINEAR_SYSTEM: readonly GeneratorSpec[] = [elim, substitution];
