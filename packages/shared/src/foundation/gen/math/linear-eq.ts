/**
 * f.math.linear-eq 一元一次方程式。先選答案再倒推題目，所以不會出現不乾淨的數字。
 * 示範「calc」：步驟的算式同時是畫面與驗算（show），judge 用代回原式，不用解題的公式。
 */
import { exprTex, evalExpr, linear, type Claim } from '../../expr';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDiv, qEq, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { joinTerms, numberTraps, sid } from '../util';

const SKILL = sid('f.math.linear-eq');
const EXPR = sid('f.math.algebra-expr');
const FRAC = sid('f.math.fractions');

/** 兩邊都是字串算式；ans 是抽題時就決定的答案。 */
interface Sides {
  l: string;
  r: string;
}
/** 代回原式，兩邊相等才是解。 */
const solves = (s: Sides, candidate: string): boolean => {
  const v = parseNumber(candidate);
  if (!v) return false;
  const a = evalExpr(s.l, { x: v.value });
  const b = evalExpr(s.r, { x: v.value });
  return typeof a !== 'number' && typeof b !== 'number' && qEq(a, b);
};
const stem = (s: Sides): string => `解方程式 $${exprTex(s.l)}=${exprTex(s.r)}$，$x$ 等於多少？`;
const at = (x: Q): Record<string, string> => ({ x: qText(x) });
const move = (v: Q, name: string): string => (v.n < 0n ? `兩邊都加 $${exprTex(name.replace(/^-/, ''))}$` : `兩邊都減 $${exprTex(name)}$`);
const checkStep = (s: Sides, x: Q): Step => ({ do: `代回去驗算：左邊和右邊相等，所以 $x=${exprTex(qText(x))}$。`, show: { l: 'x', op: '=', r: qText(x), at: at(x) }, why: `$x=${exprTex(qText(x))}$ 時，兩邊都是 $${exprTex(qText(evalExpr(s.l, { x }) as Q))}$。` });

/** ax+b=cx+d 的步驟；prev 是上一句，用來檢查每一步等價。 */
function solveLinear(a: Q, b: Q, c: Q, d: Q, x: Q, prev: Claim): Step[] {
  const out: Step[] = [];
  let last = prev;
  const push = (does: string, l: string, r: string, why: string, skill = EXPR): void => {
    const show: Claim = { l, op: '=', r, at: at(x), iff: { l: last.l, op: '=', r: last.r } };
    out.push({ do: does, show, why, skill });
    last = show;
  };
  const k = qSub(a, c);
  const m = qSub(d, b);
  if (c.n !== 0n) push(`${move(c, linear(c, q(0)))}，讓 $x$ 只留在左邊`, linear(k, b), qText(d), '兩邊做同一件事，等號仍然成立。');
  if (b.n !== 0n) push(`${move(b, qText(b))}，讓數字只留在右邊`, linear(k, q(0)), qText(m), '左邊的常數抵消，只剩下 $x$ 的那一項。');
  if (!qEq(k, q(1))) push(`兩邊都除以 $${exprTex(qText(k))}$`, 'x', qText(x), '係數不是 0，可以除；除完 $x$ 的係數變成 1。', FRAC);
  return out;
}

interface TwoSides extends Sides {
  a: string;
  b: string;
  c: string;
  d: string;
  x: string;
  /** 第 3 級：先乘這個數去分母。 */
  by: number;
}
const bothSides = defineGenerator<TwoSides>({
  skill: SKILL,
  family: 'both-sides',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level < 3) {
      const a = level === 1 ? r.int(2, 9) : r.nonzero(-9, 9);
      const c = level === 1 ? 0 : r.nonzero(-9, 9);
      const b = r.nonzero(level === 1 ? -12 : -20, level === 1 ? 12 : 20);
      const k = a - c;
      if (Math.abs(k) < 2) return null;
      let x = q(r.nonzero(-9, 9));
      if (level === 2 && r.next() < 0.3) x = q(r.nonzero(-20, 20), Math.abs(k));
      const d = qAdd(qMul(q(k), x), q(b));
      if (d.d !== 1n || (d.n < 0n ? -d.n : d.n) > 90n || (level === 2 && d.n === 0n)) return null;
      return { l: linear(q(a), q(b)), r: linear(q(c), d), a: String(a), b: String(b), c: String(c), d: qText(d), x: qText(x), by: 1 };
    }
    // x/m + b = x/n + d
    const m = r.int(2, 6);
    const n = r.int(2, 6);
    if (m === n) return null;
    let by = m;
    while (by % n) by += m;
    const x = by * r.nonzero(-4, 4);
    const b = r.nonzero(-9, 9);
    const d = x / m + b - x / n;
    if (d === 0 || Math.abs(by / m - by / n) < 2) return null;
    return { l: linear(q(1, m), q(b)), r: linear(q(1, n), q(d)), a: String(by / m), b: String(b * by), c: String(by / n), d: String(d * by), x: String(x), by };
  },
  fallback: (level) =>
    level === 1
      ? { l: '3*x-5', r: '13', a: '3', b: '-5', c: '0', d: '13', x: '6', by: 1 }
      : level === 2
        ? { l: '5*x-8', r: '2*x+7', a: '5', b: '-8', c: '2', d: '7', x: '5', by: 1 }
        : { l: 'x/2+1', r: 'x/6+3', a: '3', b: '6', c: '1', d: '18', x: '6', by: 6 },
  build(p, level) {
    const [a, b, c, d, x] = [p.a, p.b, p.c, p.d, p.x].map((s) => parseNumber(s)!.value) as [Q, Q, Q, Q, Q];
    const steps: Step[] = [];
    let prev: Claim = { l: p.l, op: '=', r: p.r };
    if (p.by > 1) {
      const show: Claim = { l: linear(a, b), op: '=', r: linear(c, d), at: at(x), iff: { l: p.l, op: '=', r: p.r } };
      steps.push({ do: `兩邊的每一項都乘 $${p.by}$，把分母去掉`, show, why: `$${p.by}$ 是兩個分母的公倍數。數字項也要乘。`, skill: FRAC });
      prev = show;
    }
    steps.push(...solveLinear(a, b, c, d, x, prev), checkStep(p, x));
    const k = qSub(a, c);
    const div = (n: Q, den: Q): Q | null => (den.n === 0n ? null : qDiv(n, den));
    const by = q(p.by);
    return {
      kind: 'number',
      stem: stem(p),
      answer: qText(x),
      traps: numberTraps(x, [
        ...(p.by > 1 ? [{ v: div(qSub(qDiv(d, by), qDiv(b, by)), k), note: `去分母時只乘了有 $x$ 的項，數字項忘了乘 $${p.by}$。等號兩邊的每一項都要乘。`, mistake: 'concept' as const, skill: FRAC }] : []),
        { v: div(qAdd(d, b), k), note: `處理左邊的常數時沒有變號：要讓它消失，兩邊要${b.n < 0n ? '加' : '減'}同一個數，不是只把它搬到右邊。`, mistake: 'concept', skill: EXPR },
        ...(c.n !== 0n ? [{ v: div(qSub(d, b), qAdd(a, c)), note: '處理右邊的 $x$ 項時沒有變號：兩邊同減（或同加）之後，左邊的係數要相減，不是相加。', mistake: 'concept' as const, skill: EXPR }] : []),
        { v: qSub(d, b), note: `只做到 $${exprTex(linear(k, q(0)))}=${exprTex(qText(qSub(d, b)))}$ 就停了，還要除以 $x$ 的係數。`, mistake: 'careless' },
        { v: qNeg(x), note: '數字對，正負號相反。最後一步的除法再看一次負號。', mistake: 'calculation', skill: sid('f.math.integers') },
      ]),
      hints: [
        level === 1 ? '先看 $x$ 的那一邊多了哪個數字。' : '先看 $x$ 出現在哪幾個地方，要把它們放到同一邊。',
        p.by > 1 ? '有分母時，兩邊的每一項都乘公倍數，先變成沒有分母的方程式。' : '想讓某一項消失，就在兩邊做相反的事：看到加就都減，看到減就都加。',
        `做到 $${exprTex(linear(k, q(0)))}=${exprTex(qText(qSub(d, b)))}$ 之後，只差最後一步除法。`,
      ],
      steps,
      seconds: level === 1 ? 30 : level === 2 ? 50 : 80,
    };
  },
  judge: (p, candidate) => solves(p, candidate),
});

interface Brackets extends Sides {
  /** k(x+b) − m(x+e) = cx+d；沒有第二個括號時 m=0。 */
  k: number;
  b: number;
  m: number;
  e: number;
  c: number;
  d: number;
  x: number;
}
const paren = (k: number, b: number): string => `${k}*(${linear(q(1), q(b))})`;
const brackets = defineGenerator<Brackets>({
  skill: SKILL,
  family: 'brackets',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const k = r.int(2, level === 1 ? 9 : 7);
    const b = r.nonzero(-9, 9);
    const m = level === 3 ? r.int(2, 6) : 0;
    const e = level === 3 ? r.nonzero(-9, 9, [b]) : 0;
    const c = level === 2 ? r.nonzero(-7, 7) : 0;
    const x = r.nonzero(-9, 9, [-b, -e]);
    const d = k * (x + b) - m * (x + e) - c * x;
    // d＝x 時，整理後的式子右邊就是答案，等於先說出來。
    if (Math.abs(k - m - c) < 2 || d === 0 || d === x || Math.abs(d) > 99) return null;
    return { l: joinTerms([paren(k, b), m ? `-${paren(m, e)}` : '']), r: linear(q(c), q(d)), k, b, m, e, c, d, x };
  },
  fallback: (level) =>
    level === 1
      ? { l: '4*(x-3)', r: '20', k: 4, b: -3, m: 0, e: 0, c: 0, d: 20, x: 8 }
      : level === 2
        ? { l: '3*(x+4)', r: '-2*x+2', k: 3, b: 4, m: 0, e: 0, c: -2, d: 2, x: -2 }
        : { l: '5*(x+1)-2*(x-3)', r: '17', k: 5, b: 1, m: 2, e: -3, c: 0, d: 17, x: 2 },
  build(p, level) {
    const x = q(p.x);
    const open: Claim = {
      l: joinTerms([linear(q(p.k), q(p.k * p.b)), ...(p.m ? [linear(q(-p.m), q(-p.m * p.e))] : [])]),
      op: '=',
      r: p.r,
      at: at(x),
      iff: { l: p.l, op: '=', r: p.r },
    };
    const a = q(p.k - p.m);
    const b = q(p.k * p.b - p.m * p.e);
    const steps: Step[] = [{ do: '把括號打開，外面的數要乘到括號裡的每一項', show: open, why: p.m ? '第二個括號前面是減號，裡面兩項都要變號。' : '分配律：外面的數乘第一項，也乘第二項。', skill: EXPR }];
    let prev = open;
    if (p.m) {
      const show: Claim = { l: linear(a, b), op: '=', r: p.r, at: at(x), iff: { l: open.l, op: '=', r: open.r } };
      steps.push({ do: '左邊同類項合併', show, why: '$x$ 的項和 $x$ 的項加減，數字和數字加減。', skill: EXPR });
      prev = show;
    }
    steps.push(...solveLinear(a, b, q(p.c), q(p.d), x, prev), checkStep(p, x));
    const den = p.k - p.m - p.c;
    const half = p.k * p.b - p.m * p.e;
    return {
      kind: 'number',
      stem: stem(p),
      answer: String(p.x),
      traps: numberTraps(x, [
        ...(p.m ? [{ v: q(p.d - p.k * p.b - p.m * p.e, den), note: '第二個括號前面的減號只減到第一項。減掉整個括號時，裡面每一項都要變號。', mistake: 'concept' as const, skill: EXPR }] : []),
        { v: q(p.d - p.b + p.e * (p.m ? 1 : 0), den), note: '外面的數只乘了括號裡的第一項，第二項忘了乘。', mistake: 'concept', skill: EXPR },
        { v: q(p.d + half, den), note: '打開括號是對的，但處理常數時沒有變號：兩邊要做同一件事。', mistake: 'concept' },
        { v: q(p.d - half), note: '還沒除以 $x$ 的係數就停了。', mistake: 'careless' },
        { v: qNeg(x), note: '數字對，正負號相反。最後一步的除法再看一次負號。', mistake: 'calculation', skill: sid('f.math.integers') },
      ]),
      hints: [
        '先看括號外面乘了什麼數。',
        p.m ? '先把兩個括號都打開。第二個括號前面是減號，裡面每一項都要變號。' : '用分配律把括號打開：外面的數要乘到裡面的每一項。',
        `打開並整理後會得到 $${exprTex(linear(a, b))}=${exprTex(p.r)}$，再用兩邊做同一件事的方法解。`,
      ],
      steps,
      seconds: level === 1 ? 40 : level === 2 ? 60 : 90,
    };
  },
  judge: (p, candidate) => solves(p, candidate),
});

export const LINEAR_EQ: readonly GeneratorSpec[] = [bothSides, brackets];
