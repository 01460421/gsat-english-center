/** f.math.quadratic-fn 二次函數與圖形。先選頂點 (h,k) 再展開；judge 用左右對稱或窮舉比大小。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, exprTex, hints, joinTerms, m, poly, same, shift, texExpr } from './kit-a';

const SKILL = sid('f.math.quadratic-fn');
interface Ve {
  a: number;
  h: number;
  k: number;
  /** 第 3 級：給定範圍 lo≤x≤hi，問 max/min。 */
  lo: number;
  hi: number;
  max: boolean;
}
const coef = (a: number): string => (a === 1 ? '' : a === -1 ? '-' : `${a}*`);
const vf = (a: number, h: number, k: number): string => joinTerms([`${coef(a)}${shift(-h)}^2`, `${k}`]);
const f = (p: Ve, x: number): number => p.a * (x - p.h) ** 2 + p.k;
const pw = (x: number): string => (x < 0 ? `(${x})` : `${x}`);
const vertex = defineGenerator<Ve>({
  skill: SKILL,
  family: 'vertex',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ve = { a: r.nonzero(-4, 4), h: r.nonzero(-6, 6), k: r.nonzero(-9, 9), lo: 0, hi: 0, max: r.pick([true, false] as const) };
    if (level === 1) return p.h === p.k ? null : p;
    const c = p.a * p.h * p.h + p.k;
    if (c === 0 || Math.abs(c) > 90) return null;
    if (level === 2) return p;
    p.lo = p.h + r.int(-5, 1);
    p.hi = p.lo + r.int(2, 6);
    const [u, v] = [f(p, p.lo), f(p, p.hi)];
    if (u === v || Math.abs(u) > 90 || Math.abs(v) > 90) return null;
    return p;
  },
  fallback: (level) => (level === 3 ? { a: 1, h: 2, k: -3, lo: 0, hi: 5, max: true } : { a: 2, h: 3, k: -1, lo: 0, hi: 0, max: true }),
  build(p, level) {
    const src = level === 1 ? vf(p.a, p.h, p.k) : poly([p.a, -2 * p.a * p.h, p.a * p.h * p.h + p.k]);
    const [b, c] = [-2 * p.a * p.h, p.a * p.h * p.h + p.k];
    if (level === 1)
      return {
        kind: 'single',
        stem: `函數 $y=${exprTex(src)}$ 圖形的頂點坐標是哪一個？`,
        correct: { text: `$(${p.h},${p.k})$`, note: `括號等於 $0$ 時 $x=${p.h}$，這時 $y=${p.k}$。` },
        wrong: [
          W(`$(${-p.h},${p.k})$`, `$x$ 坐標是讓括號等於 $0$ 的數，正負號和括號裡看到的相反。`),
          W(`$(${p.h},${-p.k})$`, '後面加的常數就是頂點的高度，不用變號。', 'calculation'),
          W(`$(${p.k},${p.h})$`, '兩個坐標寫反了。先寫 $x$，再寫 $y$。', 'careless'),
          W(`$(${-p.h},${-p.k})$`, '兩個正負號都反了。只有括號裡的那一個要變號。', 'calculation'),
        ],
        hints: ['平方最小是 $0$，這時候就是圖形轉彎的地方。', '找出讓括號等於 $0$ 的 $x$。', `括號 ${m(shift(-p.h))} 等於 $0$ 時，看 $y$ 剩下多少。`],
        steps: [S(`讓括號等於 $0$，$x$ 是 $${p.h}$`, eq(shift(-p.h), '0', { x: p.h }), '平方不會是負的，等於 $0$ 的地方就是最低或最高點。'), S(`這時 $y$ 是 $${p.k}$，頂點是 $(${p.h},${p.k})$`, eq(src, `${p.k}`, { x: p.h }), '前面的平方是 $0$，只剩下後面的常數。')],
        seconds: 35,
      };
    if (level === 2)
      return {
        kind: 'number',
        stem: `函數 $y=${exprTex(src)}$ 圖形的對稱軸是 $x=h$，$h$ 是多少？`,
        answer: `${p.h}`,
        traps: numberTraps(q(p.h), [
          T(-p.h, '公式是 $-\\dfrac{b}{2a}$，前面有一個負號。', 'calculation', 'integers'),
          T(2 * p.h, '分母是 $2a$，不是 $a$。', 'careless'),
          T(Math.abs(p.a) > 1 ? q(-b, 2) : null, `$x^2$ 前面有 $${p.a}$，要一起除。`, 'careless', 'complete-square'),
          T(p.k, '這是頂點的高度，題目問的是左右的位置。', 'misread'),
          T(c, '這是和 $y$ 軸的交點，不是對稱軸。', 'misread'),
        ]),
        hints: hints(`${p.h}`, '對稱軸通過頂點，就是讓圖形左右對稱的那條直線。', '可以配方，或用 $x=-\\dfrac{b}{2a}$。', `$a=${p.a}$、$b=${b}$，代進公式。`, '找出 $a$ 和 $b$，連正負號一起代進公式。'),
        steps: [
          S(`先把數字認清楚：$a=${p.a}$、$b=${b}$，算 $2a$`, eq(`2*${pw(p.a)}`, `${2 * p.a}`), '係數要連正負號一起看。', 'algebra-expr'),
          S(`代入 $-\\dfrac{b}{2a}$，得到 $h=${p.h}$`, eq(`-${pw(b)}/${pw(2 * p.a)}`, `${p.h}`), `檢查：配方後是 $y=${exprTex(vf(p.a, p.h, p.k))}$，括號等於 $0$ 時也是這個數。`, 'complete-square'),
        ],
        seconds: 50,
      };
    const inside = p.lo <= p.h && p.h <= p.hi;
    const [u, v] = [f(p, p.lo), f(p, p.hi)];
    const vals = inside ? [u, v, p.k] : [u, v];
    const ans = p.max ? Math.max(...vals) : Math.min(...vals);
    const w = p.max ? '最大' : '最小';
    const from = inside && ans === p.k ? p.h : ans === u ? p.lo : p.hi;
    const steps = [S('配方，找出頂點的位置', same(src, vf(p.a, p.h, p.k)), `頂點在 $x=${p.h}$，${inside ? '在範圍裡面' : '不在範圍裡面，所以頂點的值不能用'}。`, 'complete-square')];
    const at = (x: number, y: number): ReturnType<typeof S> => S(`$x=${x}$ 時的值`, eq(src, `${y}`, { x }), x === p.h ? '頂點在範圍裡，要一起比。' : '端點可以取到，要算出來比。', 'function-graph');
    const rest = [...(inside ? [[p.h, p.k]] : []), [p.lo, u], [p.hi, v]].filter(([x], i, all) => all.findIndex((z) => z[0] === x) === i) as [number, number][];
    for (const [x, y] of rest.filter(([x]) => x !== from)) steps.push(at(x, y));
    steps.push(S(`${w}的是 $x=${from}$ 時的 $${ans}$`, eq(src, `${ans}`, { x: from }), '頂點（如果在範圍裡）和兩個端點都比過，才能確定。'));
    return {
      kind: 'number',
      stem: `在 $${p.lo}\\le x\\le ${p.hi}$ 的範圍內，函數 $y=${exprTex(src)}$ 的${w}值是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(p.k, inside ? `這是頂點的值，但開口${p.a > 0 ? '向上' : '向下'}，頂點是最${p.a > 0 ? '低' : '高'}點。` : `頂點在 $x=${p.h}$，不在題目給的範圍裡，取不到。`, 'concept'),
        T(p.max ? Math.min(...vals) : Math.max(...vals), `這是${p.max ? '最小' : '最大'}值，題目問${w}值。`, 'misread'),
        T(ans === u ? v : u, '只算了其中一個端點就停了。兩個端點和頂點都要比。', 'logic'),
        T(from, `這是${w}值發生的位置 $x$，題目問的是 $y$ 的值。`, 'misread'),
      ]),
      hints: hints(`${ans}`, '先看開口向上還是向下，再找頂點。', '頂點在不在範圍裡？在的話要一起比，不在就只比兩個端點。', `頂點在 $x=${p.h}$，再算 $x=${p.lo}$ 和 $x=${p.hi}$ 的值來比較。`, '把該比的點都算出來，再比大小。'),
      steps,
      seconds: 100,
    };
  },
  judge(p, c, level) {
    const [b, cc] = [-2 * p.a * p.h, p.a * p.h * p.h + p.k];
    const g = (x: number): number => p.a * x * x + b * x + cc;
    if (level === 1) {
      const z = /^\$\((-?\d+),(-?\d+)\)\$$/.exec(c);
      if (!z) return false;
      const [x, y] = [Number(z[1]), Number(z[2])];
      return g(x) === y && g(x - 1) === g(x + 1);
    }
    const v = cand(c);
    if (!v) return false;
    const n = Number(v.n) / Number(v.d);
    if (level === 2) return Math.abs(g(n - 2) - g(n + 2)) < 1e-9;
    let best = p.max ? -Infinity : Infinity;
    for (let i = 0; i <= (p.hi - p.lo) * 20; i++) best = p.max ? Math.max(best, g(p.lo + i / 20)) : Math.min(best, g(p.lo + i / 20));
    return Math.abs(best - n) < 1e-9;
  },
});

interface Mo {
  a: number;
  h: number;
  k: number;
  u: number;
  v: number;
}
const dir = (u: number, v: number): string => `${u ? `向${u > 0 ? '右' : '左'}移 $${Math.abs(u)}$ 單位` : ''}${u && v ? '，再' : ''}${v ? `向${v > 0 ? '上' : '下'}移 $${Math.abs(v)}$ 單位` : ''}`;
const move = defineGenerator<Mo>({
  skill: SKILL,
  family: 'shift',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Mo = { a: r.nonzero(-5, 5), h: level === 1 ? 0 : r.nonzero(-5, 5), k: level === 1 ? 0 : r.nonzero(-8, 8), u: r.nonzero(-6, 6), v: r.nonzero(-9, 9) };
    if (Math.abs(p.u) === Math.abs(p.v)) return null;
    if (level > 1 && (p.h + p.u === 0 || p.k + p.v === 0 || p.h - p.u === 0)) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 2, h: 0, k: 0, u: 3, v: -1 } : { a: -1, h: 2, k: 5, u: -4, v: 3 }),
  build(p, level) {
    const [H, K] = [p.h + p.u, p.k + p.v];
    if (level < 3) {
      const old = level === 1 ? poly([p.a, 0, 0]) : vf(p.a, p.h, p.k);
      const show = (h: number, k: number): string => `$y=${exprTex(h === 0 ? joinTerms([poly([p.a, 0, 0]), k ? `${k}` : '']) : k ? vf(p.a, h, k) : `${coef(p.a)}${shift(-h)}^2`)}$`;
      const ok = show(H, K);
      return {
        kind: 'single',
        stem: `把 $y=${exprTex(old)}$ 的圖形${dir(p.u, p.v)}，新的圖形是哪一個？`,
        correct: { text: ok, note: `頂點從 $(${p.h},${p.k})$ 移到 $(${H},${K})$，開口不變。` },
        wrong: [
          W(show(p.h - p.u, K), `左右移的方向反了。向${p.u > 0 ? '右' : '左'}移，頂點的 $x$ 坐標要${p.u > 0 ? '變大' : '變小'}。`),
          W(show(H, p.k - p.v), '上下移的方向反了。', 'calculation'),
          W(show(p.h - p.u, p.k - p.v), '兩個方向都反了。先寫出新頂點，再寫式子。'),
          W(show(p.h + p.v, p.k + p.u), '左右和上下的數字放反了。', 'careless'),
        ],
        hints: ['平移不會改變開口，只有頂點換位置。', '先寫出原來的頂點，再照題目移動。', `原來的頂點是 $(${p.h},${p.k})$，移動後再寫成 $y=a(x-h)^2+k$ 的樣子。`],
        steps: [S(`原來的頂點是 $(${p.h},${p.k})$，左右移動後的 $x$ 坐標`, eq(`${p.h}${p.u < 0 ? '-' : '+'}${Math.abs(p.u)}`, `${H}`), '向右加、向左減。', 'integers'), S('上下移動後的 $y$ 坐標', eq(`${p.k}${p.v < 0 ? '-' : '+'}${Math.abs(p.v)}`, `${K}`), '向上加、向下減。', 'integers'), S(`新頂點是 $(${H},${K})$，寫成 ${ok}`, undefined, '開口的係數不變；括號裡是 $x$ 減去頂點的 $x$ 坐標。')],
        seconds: 45,
      };
    }
    // 第 3 級：展開式移到另一個展開式，問左右移了多少
    const A = poly([p.a, -2 * p.a * p.h, p.a * p.h * p.h + p.k]);
    const B = poly([p.a, -2 * p.a * H, p.a * H * H + K]);
    const horiz = Math.abs(p.a) % 2 === 1;
    const ans = horiz ? p.u : p.v;
    return {
      kind: 'number',
      stem: `把 $y=${exprTex(A)}$ 的圖形平移之後，會和 $y=${exprTex(B)}$ 的圖形重合。圖形${horiz ? '向右' : '向上'}移動了多少單位？（${horiz ? '向左' : '向下'}移動就寫負數）`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(-ans, '方向反了。要用新的頂點減去原來的頂點。', 'calculation', 'integers'),
        T(horiz ? p.v : p.u, `這是${horiz ? '上下' : '左右'}移動的量，題目問${horiz ? '左右' : '上下'}。`, 'misread'),
        T(horiz ? -2 * p.a * p.u : p.a * H * H + K - (p.a * p.h * p.h + p.k), horiz ? '直接把 $x$ 的係數相減了。要先配方找頂點。' : '直接把常數項相減了。要先配方找頂點的高度。', 'concept', 'complete-square'),
        T(horiz ? p.h + H : p.k + K, '兩個頂點要相減，不是相加。', 'careless'),
      ]),
      hints: hints(`${ans}`, '兩個圖形的開口一樣，只要比較頂點就好。', '各自配方，寫出兩個頂點。', `原來的頂點是 $(${p.h},${p.k})$，再求新的頂點。`, '用新的頂點減去原來的頂點。'),
      steps: [
        S(`原來的式子配方，頂點是 $(${p.h},${p.k})$`, same(A, vf(p.a, p.h, p.k)), '展開式看不出頂點，要先配方。', 'complete-square'),
        S(`新的式子配方，頂點是 $(${H},${K})$`, same(B, vf(p.a, H, K)), '同樣的方法再做一次。', 'complete-square'),
        S(`${horiz ? '$x$' : '$y$'} 坐標相減，移動了 $${ans}$`, eq(horiz ? `${H}-${pw(p.h)}` : `${K}-${pw(p.k)}`, `${ans}`), '新的減原來的；正的是往右或往上。', 'integers'),
      ],
      seconds: 100,
    };
  },
  judge(p, c, level) {
    const g = (x: number): number => p.a * (x - p.h) ** 2 + p.k;
    if (level < 3) {
      const src = texExpr(c.replace(/\$/g, '').replace(/^y=/, ''));
      // 新圖形在 x+u 的高度，要等於舊圖形在 x 的高度加 v。
      return [-3, -1, 0, 2, 5].every((x) => {
        const v = evalExpr(src, { x: q(x + p.u) });
        return typeof v !== 'number' && Number(v.n) === (g(x) + p.v) * Number(v.d);
      });
    }
    const v = cand(c);
    if (!v || v.d !== 1n) return false;
    const n = Number(v.n);
    const [H, K] = [p.h + p.u, p.k + p.v];
    const G = (x: number): number => p.a * x * x - 2 * p.a * H * x + p.a * H * H + K;
    // 橫移 n：g(x) 和 G(x+n) 在每一點差固定值；直移 n：最高（低）點差 n。
    if (Math.abs(p.a) % 2 === 1) return new Set([-4, 0, 1, 7].map((x) => G(x + n) - g(x))).size === 1;
    const ex = (fn: (x: number) => number): number => {
      const ys = Array.from({ length: 81 }, (_, i) => fn(i - 40));
      return p.a > 0 ? Math.min(...ys) : Math.max(...ys);
    };
    return ex(G) - ex(g) === n;
  },
});
export const QUADRATIC_FN: readonly GeneratorSpec[] = [vertex, move];
