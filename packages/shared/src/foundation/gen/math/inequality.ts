/** f.math.inequality 一次不等式與數線。judge 拿很多點去試：原式成立的點，要和選項說的範圍完全一樣。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qAdd, qText, type Q } from '../../rational';
import type { ClaimOp } from '../../expr';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, exprTex, hints, linear, m, mq, thenEq } from './kit-a';

const SKILL = sid('f.math.inequality');
type Op = '<' | '>' | '<=' | '>=';
const FLIP: Record<Op, Op> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };
const TEX: Record<Op, string> = { '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ' };
export const holds = (l: Q | number, op: Op, r: Q | number): boolean => {
  const d = (typeof l === 'number' ? l : Number(l.n) / Number(l.d)) - (typeof r === 'number' ? r : Number(r.n) / Number(r.d));
  const z = Math.abs(d) < 1e-9;
  return op === '<' ? d < 0 && !z : op === '>' ? d > 0 && !z : op === '<=' ? d < 0 || z : d > 0 || z;
};
const say = (op: Op, v: Q): string => `$x${TEX[op]}${exprTex(qText(v))}$`;

interface In {
  l: string;
  r: string;
  op: Op;
  /** 整理後 kx (op) w。 */
  a: number;
  b: number;
  c: number;
  d: number;
  /** 第 3 級：先乘的公倍數。 */
  by: number;
}
const solveIt = (p: In): { k: number; w: number; op: Op; v: Q } => {
  const k = p.a - p.c;
  const w = p.d - p.b;
  return { k, w, op: k < 0 ? FLIP[p.op] : p.op, v: q(w, k) };
};
const solve = defineGenerator<In>({
  skill: SKILL,
  family: 'solve',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const op = r.pick(['<', '>', '<=', '>='] as const);
    if (level === 3) {
      const [p1, p2] = [r.int(2, 6), r.int(2, 6)];
      if (p1 === p2) return null;
      let by = p1;
      while (by % p2) by += p1;
      const [e, f] = [r.nonzero(-6, 6), r.nonzero(-6, 6)];
      const g = r.nonzero(-5, 5);
      // (x+e)/p1 − (x+f)/p2 (op) g
      const [u, v] = [by / p1, by / p2];
      const p: In = { l: `(${linear(q(1), q(e))})/${p1}-(${linear(q(1), q(f))})/${p2}`, r: `${g}`, op, a: u - v, b: u * e - v * f, c: 0, d: g * by, by };
      const s = solveIt(p);
      return s.v.d !== 1n || s.v.n === 0n || s.v.n > 90n || s.v.n < -90n || p.b === 0 || p.a === 1 ? null : p;
    }
    const a = r.nonzero(-9, 9);
    const c = level === 1 ? 0 : r.nonzero(-9, 9);
    const k = a - c;
    if (level === 1 ? k < 2 : k > -2) return null;
    const x = r.nonzero(-9, 9);
    const b = r.nonzero(-15, 15);
    const d = k * x + b;
    if (d === 0 || Math.abs(d) > 99) return null;
    return { l: linear(q(a), q(b)), r: linear(q(c), q(d)), op, a, b, c, d, by: 1 };
  },
  fallback: (level) => (level === 1 ? { l: '3*x-5', r: '7', op: '<', a: 3, b: -5, c: 0, d: 7, by: 1 } : level === 2 ? { l: '2*x+1', r: '5*x-8', op: '>=', a: 2, b: 1, c: 5, d: -8, by: 1 } : { l: '(x+1)/3-(x-2)/2', r: '1', op: '<', a: -1, b: 8, c: 0, d: 6, by: 6 }),
  build(p) {
    const { k, w, op, v } = solveIt(p);
    const at = { x: qText(['<', '<='].includes(op) ? q(v.n - v.d, v.d) : q(v.n + v.d, v.d)) };
    const steps: Step[] = [];
    let last = { l: p.l, op: p.op as ClaimOp, r: p.r, at };
    const push = (d: string, l: string, o: Op, r: string, why: string, skill?: string): void => {
      const show = thenEq(last, l, r, o, at);
      steps.push(S(d, show, why, skill));
      last = { l, op: o, r, at };
    };
    if (p.by > 1) push(`兩邊都乘 $${p.by}$，再打開括號整理`, linear(q(p.a), q(p.b)), p.op, `${p.d}`, `$${p.by}$ 是正的，方向不變。減號後面的整個分子都要變號。`, 'algebra-expr');
    if (p.c !== 0) push(`兩邊都${p.c > 0 ? '減' : '加'} ${m(linear(q(Math.abs(p.c)), q(0)))}`, linear(q(k), q(p.b)), p.op, `${p.d}`, '同加、同減一個數，方向不變。', 'linear-eq');
    push(`兩邊都${p.b > 0 ? '減' : '加'} $${Math.abs(p.b)}$`, linear(q(k), q(0)), p.op, `${w}`, '同加、同減一個數，方向不變。', 'linear-eq');
    const ok = say(op, v);
    if (k !== 1) push(`兩邊都除以 $${k}$${k < 0 ? '，**方向要反過來**' : ''}，得到 ${ok}`, 'x', op, qText(v), k < 0 ? '乘除負數時，數線會左右翻轉，大小的順序就顛倒了。' : '除以正數，方向不變。', 'linear-eq');
    const wrong: DraftOption[] = [
      W(say(FLIP[op], v), k < 0 ? `最後除以 $${k}$ 是負數，不等號要反過來。` : '這裡除以的是正數，不等號不用反過來。'),
      W(say(op, q(-w, k)), '數字對，正負號反了。', 'calculation', 'integers'),
      W(say(FLIP[op], q(-w, k)), '正負號和方向都反了。拿一個數代回去就能檢查。', 'calculation', 'integers'),
      W(say(op, q(p.d + p.b, k)), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
    ];
    return {
      kind: 'single',
      stem: `解不等式 $${exprTex(p.l)}${TEX[p.op]}${exprTex(p.r)}$。`,
      correct: { text: ok, note: k < 0 ? '最後除以負數，方向要反過來。' : '步驟和解方程式一樣，除以的是正數，方向不變。' },
      wrong,
      hints: ['前面的步驟和解方程式一樣：讓 $x$ 單獨留在一邊。', '只有乘以或除以**負數**時，不等號才要反過來。', `整理到 $${exprTex(linear(q(k), q(0)))}${TEX[p.op]}${w}$，看 $x$ 的係數是正還是負。`],
      steps,
      seconds: p.by > 1 ? 90 : p.c ? 60 : 40,
    };
  },
  judge(p, c) {
    const g = /^\$x(<|>|\\le |\\ge )(.+)\$$/.exec(c);
    if (!g) return false;
    const op = ({ '<': '<', '>': '>', '\\le ': '<=', '\\ge ': '>=' } as const)[g[1] as '<'];
    const v = evalExpr(g[2]!.replace(/\\dfrac\{(\d+)\}\{(\d+)\}/, '($1/$2)'));
    // 候選的端點、端點兩側和很遠的地方，原式的真假都要和候選說的一樣。
    const e = typeof v === 'number' ? q(Math.round(v)) : v;
    for (const x of [e, qAdd(e, q(1, 7)), qAdd(e, q(-1, 7)), q(500), q(-500)]) if (holds(evalExpr(p.l, { x }), p.op, evalExpr(p.r, { x })) !== holds(x, op, e)) return false;
    return true;
  },
});

interface Co {
  a: number;
  b: number;
  lo: number;
  hi: number;
  o1: '<' | '<=';
  o2: '<' | '<=';
  /** 第 3 級：第二個不等式 ex+f (o3) g。 */
  e: number;
  f: number;
  g: number;
  o3: Op;
}
const inside = (p: Co, level: number, x: number): boolean => {
  const v = p.a * x + p.b;
  return level < 3 ? holds(p.lo, p.o1, v) && holds(v, p.o2, p.hi) : holds(v, p.o2, p.hi) && holds(p.e * x + p.f, p.o3, p.g);
};
/** 由端點算出最小、最大的整數（不窮舉；窮舉留給 judge）。 */
const ends = (p: Co, level: number): [number, number] => {
  const [ln, ld] = level === 3 ? [p.f - p.g, -p.e] : [p.lo - p.b, p.a];
  const open = level === 3 ? p.o3 === '<' : p.o1 === '<';
  const lo = Math.ceil(ln / ld);
  const hi = Math.floor((p.hi - p.b) / p.a);
  return [open && lo * ld === ln ? lo + 1 : lo, p.o2 === '<' && hi * p.a === p.hi - p.b ? hi - 1 : hi];
};
const count = defineGenerator<Co>({
  skill: SKILL,
  family: 'count',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const o = (): '<' | '<=' => r.pick(['<', '<='] as const);
    const p: Co = { a: level === 1 ? 1 : r.int(2, 5), b: level === 1 ? 0 : r.nonzero(-9, 9), lo: r.int(-20, 10), hi: 0, o1: o(), o2: o(), e: 1, f: 0, g: 0, o3: '>' };
    if (level === 1) {
      p.lo = r.int(-9, 6);
      p.hi = p.lo + r.int(2, 14);
    } else if (level === 2) p.hi = p.lo + p.a * r.int(2, 8) + r.int(0, p.a - 1);
    else {
      p.hi = r.int(0, 40);
      p.e = -r.int(2, 5);
      p.f = r.nonzero(-9, 9);
      p.g = r.int(-10, 25);
      p.o3 = r.pick(['<', '<='] as const);
    }
    const [first, end] = ends(p, level);
    const n = end - first + 1;
    return n < 2 || n > 16 ? null : p;
  },
  fallback: (level) => (level === 3 ? { a: 2, b: 1, lo: 0, hi: 13, o1: '<', o2: '<', e: -3, f: 4, g: 10, o3: '<=' } : { a: level === 1 ? 1 : 2, b: level === 1 ? 0 : 1, lo: -3, hi: 9, o1: '<', o2: '<=', e: 1, f: 0, g: 0, o3: '>' }),
  build(p, level) {
    const [first, end] = ends(p, level);
    const n = end - first + 1;
    const f = linear(q(p.a), q(p.b));
    const L = level === 3 ? q(p.g - p.f, p.e) : q(p.lo - p.b, p.a);
    const H = q(p.hi - p.b, p.a);
    const ol: Op = level === 3 ? (p.o3 as '<' | '<=') : p.o1;
    const g = linear(q(p.e), q(p.f));
    const src = level < 3 ? `$${p.lo}${TEX[p.o1]}${exprTex(f)}${TEX[p.o2]}${p.hi}$` : `$${exprTex(f)}${TEX[p.o2]}${p.hi}$ 而且 $${exprTex(g)}${TEX[p.o3]}${p.g}$`;
    const range = `${mq(L).slice(0, -1)}${TEX[ol]}x${TEX[p.o2]}${mq(H).slice(1)}`;
    const steps: Step[] = [];
    if (level === 2) {
      steps.push(S(`左右各自解：先看右半邊`, { l: 'x', op: p.o2, r: qText(H), at: { x: String(first) }, iff: { l: f, op: p.o2, r: `${p.hi}` } }, `兩邊都${p.b > 0 ? '減' : '加'} $${Math.abs(p.b)}$，再除以 $${p.a}$，方向不變。`, 'linear-eq'));
      steps.push(S('再看左半邊', { l: 'x', op: FLIP[p.o1], r: qText(L), at: { x: String(first) }, iff: { l: f, op: FLIP[p.o1], r: `${p.lo}` } }, `合起來是 ${range}。`, 'linear-eq'));
    } else if (level === 3) {
      steps.push(S('解第一個', { l: 'x', op: p.o2, r: qText(H), at: { x: String(first) }, iff: { l: f, op: p.o2, r: `${p.hi}` } }, `除以 $${p.a}$ 是正數，方向不變。`, 'linear-eq'));
      steps.push(S('解第二個，除以負數要反過來', { l: 'x', op: FLIP[p.o3], r: qText(L), at: { x: String(first) }, iff: { l: g, op: p.o3, r: `${p.g}` } }, `「而且」要兩個都成立：${range}。`));
    }
    steps.push(S(`範圍裡最小的整數是 $${first}$，最大的是 $${end}$，一共 $${n}$ 個`, eq(`${end}-${first < 0 ? `(${first})` : first}+1`, `${n}`), '頭尾都要算進去，所以相減之後還要加 $1$。', 'integers'));
    return {
      kind: 'number',
      stem: `滿足 ${src} 的整數 $x$ 有幾個？`,
      answer: `${n}`,
      traps: numberTraps(q(n), [
        T(n - 1, '頭尾相減之後要再加 $1$，或是有一個端點「可以等於」卻沒有算進去。'),
        T(n + 1, `多算了一個。看清楚端點有沒有等號：$<$ 不包含端點，$\\le$ 才包含。`, 'misread'),
        T(end, `這是最大的整數，題目問的是有幾個。`, 'misread'),
        T(level === 2 ? p.hi - p.lo : null, `還沒有解出 $x$，就先去數了 ${m(f)} 的範圍。`, 'misread'),
        T(n + 2, '兩端都多算了。端點不包含，或不是整數時，要從裡面的第一個整數開始數。', 'misread'),
      ]),
      hints: hints(`${n}`, level === 1 ? '畫一條數線，標出兩個端點。' : '先解出 $x$ 的範圍，再數整數。', '有等號的端點畫實心、算進去；沒有等號的畫空心、不算。', `$x$ 最小可以是 $${first}$，一個一個數到右邊的端點。`, '找出最小和最大的整數，再數一共有幾個。'),
      steps,
      seconds: 25 + 25 * level,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    let n = 0;
    for (let x = -300; x <= 300; x++) if (inside(p, level, x)) n++;
    return v !== null && v.d === 1n && Number(v.n) === n;
  },
});
export const INEQUALITY: readonly GeneratorSpec[] = [solve, count];
