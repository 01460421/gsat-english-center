/** f.math.quadratic-eq 一元二次方程式。先選根再倒推；judge 把候選的根代回原式。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qAdd, qCmp, qDiv, qEq, qMul, qNeg, qSub, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, gcd, hints, joinTerms, m, me, mono, mq, near, poly, same, texExpr, thenEq } from './kit-a';

const SKILL = sid('f.math.quadratic-eq');
interface Fa {
  /** (ax+b)(cx+d)＝0；第 2 級再把 e x+f 移到右邊。 */
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  big: 1 | -1;
}
const cs = (p: Fa): [number, number, number] => [p.a * p.c, p.a * p.d + p.b * p.c, p.b * p.d];
const sides = (p: Fa): [string, string] => {
  const [A, B, C] = cs(p);
  return [poly([A, B + p.e, C + p.f]), poly([p.e, p.f])];
};
const factoring = defineGenerator<Fa>({
  skill: SKILL,
  family: 'by-factoring',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Fa = { a: level === 3 ? r.int(2, 5) : 1, b: r.nonzero(-9, 9), c: level === 3 ? r.int(1, 3) : 1, d: r.nonzero(-9, 9), e: level === 2 ? r.int(-5, 5) : 0, f: level === 2 ? r.nonzero(-12, 12) : 0, big: r.pick([1, -1] as const) };
    const [A, B, C] = cs(p);
    if (B === 0 || p.a * p.d === p.b * p.c || gcd(p.a, p.b) > 1 || gcd(p.c, p.d) > 1 || gcd(gcd(A, B), C) > 1) return null;
    if (level === 2 && (C + p.f === 0 && B + p.e === 0)) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 1, b: -5, c: 1, d: 3, e: 0, f: 0, big: 1 } : level === 2 ? { a: 1, b: -5, c: 1, d: 3, e: 2, f: 4, big: 1 } : { a: 2, b: -1, c: 1, d: 3, e: 0, f: 0, big: 1 }),
  build(p, level) {
    const [l, r] = sides(p);
    const std = poly(cs(p));
    const [r1, r2] = [q(-p.b, p.a), q(-p.d, p.c)];
    const [lo, hi] = qCmp(r1, r2) < 0 ? [r1, r2] : [r2, r1];
    const ans = p.big > 0 ? hi : lo;
    const other = p.big > 0 ? lo : hi;
    const word = p.big > 0 ? '較大' : '較小';
    const f1 = `(${poly([p.a, p.b])})`;
    const f2 = `(${poly([p.c, p.d])})`;
    const at = { x: ans };
    const steps: Step[] = [];
    if (level === 2) steps.push(S('全部移到同一邊，讓右邊是 $0$', { ...eq(std, '0', at), iff: { l, op: '=', r } }, '要等於 $0$，才能用「相乘等於 $0$」的道理。', 'linear-eq'));
    steps.push(S('左邊因式分解', same(std, `${f1}*${f2}`), '找兩個數，讓常數項和中間項都對。', 'factoring'));
    const mine = qEq(ans, r1) ? poly([p.a, p.b]) : poly([p.c, p.d]);
    steps.push(S('兩個因式相乘等於 $0$，至少有一個是 $0$', eq(`${f1}*${f2}`, '0', at), `所以兩根是 ${mq(lo)} 和 ${mq(hi)}。`, 'linear-eq'));
    steps.push(S(`${word}的根來自 ${me(mine, 0)}，是 ${mq(ans)}`, thenEq(eq(mine, '0', at), 'x', qText(ans)), '在數線上越右邊的數越大。', 'linear-eq'));
    return {
      kind: 'number',
      stem: `方程式 ${me(l, r)} 有兩個根，${word}的根是多少？`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(other, `這是另一個根，題目問${word}的。`, 'misread'),
        T(qNeg(other), '根和因式裡的數字，正負號相反：$x-3=0$ 的解是 $x=3$。', 'calculation', 'linear-eq'),
        T(qNeg(ans), '根和因式裡的數字，正負號相反：$x-3=0$ 的解是 $x=3$。', 'calculation', 'linear-eq'),
        T(level === 3 ? (qEq(ans, r1) ? -p.b : -p.d) : null, '還沒除以 $x$ 前面的係數。', 'careless', 'linear-eq'),
        T(level === 2 ? p.f : null, '右邊不是 $0$ 的時候，不能直接把因式和右邊的數配對。'),
      ]),
      hints: hints(qText(ans), level === 2 ? '先讓等號右邊變成 $0$。' : '右邊已經是 $0$，看左邊能不能分解成兩個一次式相乘。', '兩個數相乘等於 $0$，其中一定有一個是 $0$。', `分解成 ${me(`${f1}*${f2}`, 0)}，各讓一個因式等於 $0$。`, '分解之後，各讓一個因式等於 $0$，再比大小。'),
      steps,
      seconds: 30 + 20 * level,
    };
  },
  judge(p, c) {
    const v = cand(c);
    if (!v) return false;
    const [l, r] = sides(p);
    const f = (x: Q): Q => qSub(evalExpr(l, { x }) as Q, evalExpr(r, { x }) as Q);
    if (f(v).n !== 0n) return false;
    // 首項係數是正的：兩根之間是負的、外側是正的。往問的方向走一點點，要是正的。
    return f(qAdd(v, q(p.big, 1000))).n > 0n;
  },
});

interface Fo {
  a: number;
  b: number;
  c: number;
}
/** n＝s²·t，t 沒有平方因數。 */
const split = (n: number): [number, number] => {
  let s = 1;
  for (let i = 2; i * i <= n; i++) while (n % (i * i) === 0) {
    n /= i * i;
    s *= i;
  }
  return [s, n];
};
const pmText = (u: number, s: number, t: number, d: number): string => {
  const root = `${s === 1 ? '' : s}\\sqrt{${t}}`;
  const top = u === 0 ? `\\pm ${root}` : `${u}\\pm ${root}`;
  return d === 1 ? `$x=${top}$` : `$x=\\dfrac{${top}}{${d}}$`;
};
/** (−b ± √D)/(2a) 約分後的 [u, s, t, d]。 */
const rootForm = (a: number, b: number, D: number): [number, number, number, number] => {
  const [s, t] = split(D);
  const g = gcd(gcd(Math.abs(b), s), 2 * a);
  return [-b / g, s / g, t, (2 * a) / g];
};
const pmWrong = (p: Fo): { ok: string; wrong: DraftOption[] } => {
  const D = p.b * p.b - 4 * p.a * p.c;
  const [u, s, t, d] = rootForm(p.a, p.b, D);
  const ok = pmText(u, s, t, d);
  const Dw = p.b * p.b + 4 * p.a * p.c;
  const list: DraftOption[] = [];
  if (p.b !== 0) list.push(W(pmText(-u, s, t, d), '公式的開頭是 $-b$，正負號要變。', 'calculation', 'integers'));
  if (d > 1) list.push(W(pmText(u, s, t, d === 2 ? 1 : d / (d % 2 === 0 ? 2 : 1)), '分母是 $2a$，不是 $a$ 或 $1$。', 'careless'));
  if (Dw > 0 && split(Dw)[1] !== 1) list.push(W(pmText(...rootForm(p.a, p.b, Dw)), '根號裡是 $b^2-4ac$，減法的正負號看錯了。', 'calculation', 'order-ops'));
  if (u % d === 0 || d === 1) list.push(W(pmText(u, 2 * s, t, d), '分母的 $2$ 只除了前面那一項。約分要整個分子一起約。', 'concept', 'fractions'));
  list.push(W(pmText(u, s * s === s ? s + 1 : s * s, t, d), '根號化簡時，開出來的數算錯了。', 'calculation', 'radicals'));
  list.push(W(pmText(u + (u >= 0 ? 1 : -1), s, t, d), '代公式時 $b$ 的值看錯了，代回原式檢查一次。', 'careless'));
  return { ok, wrong: list.filter((w, i) => w.text !== ok && list.findIndex((x) => x.text === w.text) === i) };
};
const formula = defineGenerator<Fo>({
  skill: SKILL,
  family: 'formula',
  version: 1,
  source: 'calc',
  draw(r, level) {
    let p: Fo;
    if (level === 1) {
      const h = r.nonzero(-9, 9);
      const k = r.pick([2, 3, 5, 6, 7, 8, 10, 11, 12, 13, 18, 20, 27]);
      p = { a: 1, b: -2 * h, c: h * h - k };
    } else p = { a: level === 2 ? 1 : r.int(2, 5), b: r.nonzero(-9, 9), c: r.nonzero(-9, 9) };
    const D = p.b * p.b - 4 * p.a * p.c;
    if (D <= 0 || split(D)[1] === 1 || split(D)[1] > 100 || gcd(gcd(p.a, p.b), p.c) > 1 || pmWrong(p).wrong.length < 3) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 1, b: -6, c: 4 } : level === 2 ? { a: 1, b: -3, c: 1 } : { a: 2, b: -3, c: -1 }),
  build(p, level) {
    const src = poly([p.a, p.b, p.c]);
    const D = p.b * p.b - 4 * p.a * p.c;
    const [u, s, t, d] = rootForm(p.a, p.b, D);
    const { ok, wrong } = pmWrong(p);
    const plus = `(${joinTerms([u === 0 ? '' : `${u}`, mono(s, `sqrt(${t})`)])})${d === 1 ? '' : `/${d}`}`;
    const X = plus.replace(/^\((.*)\)$/, '$1');
    if (level === 1) {
      const h = -p.b / 2;
      const k = h * h - p.c;
      const sq = `(${poly([1, -h])})^2`;
      return {
        kind: 'single',
        stem: `解方程式 ${me(sq, k)}。`,
        correct: { text: ok, note: `括號裡等於 $\\pm \\sqrt{${k}}$，再移項。` },
        wrong: [
          W(pmText(-u, s, t, d), '移項時正負號沒有變。', 'calculation', 'linear-eq'),
          W(`$x=${u}+${s === 1 ? '' : s}\\sqrt{${t}}$`, `平方等於 $${k}$ 的數有兩個，一正一負，漏了負的那一個。`),
          W(`$x=${u + k}$ 或 $x=${u - k}$`, `要開平方，不是直接用 $${k}$。`, 'concept', 'radicals'),
          W(pmText(u, s + 1, t, d), '根號化簡算錯了。', 'calculation', 'radicals'),
        ],
        hints: ['左邊整個是一個平方，把括號看成一個數。', `平方等於 $${k}$ 的數有兩個：一正一負。`, `先寫成 ${m(poly([1, -h]))} 等於 $\\pm \\sqrt{${k}}$，再移項。`],
        steps: [
          S(`兩邊開平方：括號裡是 $\\pm \\sqrt{${k}}$`, same(`(${m1(s)}sqrt(${t}))^2`, `${k}`), `${s > 1 ? `$\\sqrt{${k}}$ 化簡成 ${m(`${s}*sqrt(${t})`)}。` : ''}正的和負的，平方後都一樣。`, 'radicals'),
          S(`移項，得到 ${ok}`, same(`((${X})-${h < 0 ? `(${h})` : h})^2`, `${k}`), '代回去檢查：兩個都對。', 'linear-eq'),
        ],
        seconds: 45,
      };
    }
    return {
      kind: 'single',
      stem: `解方程式 ${me(src, 0)}。`,
      correct: { text: ok, note: `判別式是 $${D}$，代公式後化簡。` },
      wrong,
      hints: ['先試試看能不能因式分解；湊不出來，就用公式。', '公式是 $x=\\dfrac{-b\\pm \\sqrt{b^2-4ac}}{2a}$，先把 $a$、$b$、$c$ 連正負號寫清楚。', `$b^2-4ac$ 算出來是 $${D}$。`],
      steps: [
        S(`$a=${p.a}$、$b=${p.b}$、$c=${p.c}$，先算 $b^2-4ac$`, eq(`${p.b < 0 ? `(${p.b})` : p.b}^2-4*${p.a}*${p.c < 0 ? `(${p.c})` : p.c}`, `${D}`), D > 0 ? '大於 $0$，所以有兩個相異的實數根。' : '', 'order-ops'),
        ...(s * (d === 2 * p.a ? 1 : (2 * p.a) / d) > 1 ? [S('化簡根號', eq(`sqrt(${D})`, `${split(D)[0]}*sqrt(${t})`), '平方數開出來。', 'radicals')] : []),
        S(`代公式並約分，得到 ${ok}`, same(`${p.a === 1 ? '' : `${p.a}*`}(${plus})^2${p.b < 0 ? '-' : '+'}${Math.abs(p.b) === 1 ? '' : `${Math.abs(p.b)}*`}(${plus})${p.c < 0 ? '-' : '+'}${Math.abs(p.c)}`, '0'), '把其中一根代回原式，結果是 $0$。', 'fractions'),
      ],
      seconds: level === 2 ? 70 : 90,
    };
  },
  judge(p, c) {
    const body = c.replace(/\$/g, '').replace(/^x=/, '');
    if (!body.includes('\\pm')) return false;
    return ['+', '-'].every((g) => {
      const x = evalExpr(texExpr(body.replace(/\\pm /, g).replace(/\{\+/, '{').replace(/^\+/, '')));
      const v = typeof x === 'number' ? x : Number(x.n) / Number(x.d);
      return near(p.a * v * v + p.b * v + p.c, 0);
    });
  },
});
const m1 = (s: number): string => (s === 1 ? '' : `${s}*`);

interface Di {
  a: number;
  b: number;
  c: number;
  /** 第 3 級：＋1＝有兩個相異實根（求最大整數 k），-1＝沒有實根（求最小整數 k）。 */
  want: 1 | -1;
}
const discriminant = defineGenerator<Di>({
  skill: SKILL,
  family: 'discriminant',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { a: r.int(1, 5), b: r.int(-9, 9), c: r.nonzero(-9, 9), want: 1 };
    if (level === 2) {
      const a = r.int(1, 9);
      const b = 2 * a * r.nonzero(-6, 6);
      return Math.abs(b) > 60 ? null : { a, b, c: (b * b) / (4 * a), want: 1 };
    }
    return { a: r.int(1, 6), b: r.nonzero(-15, 15), c: 0, want: r.pick([1, -1] as const) };
  },
  fallback: (level) => (level === 1 ? { a: 1, b: 3, c: -2, want: 1 } : level === 2 ? { a: 1, b: 6, c: 9, want: 1 } : { a: 1, b: 5, c: 0, want: 1 }),
  build(p, level) {
    const B2 = p.b * p.b;
    if (level === 1) {
      const D = B2 - 4 * p.a * p.c;
      const n = D > 0 ? 2 : D === 0 ? 1 : 0;
      return {
        kind: 'number',
        stem: `方程式 ${me(poly([p.a, p.b, p.c]), 0)} 的判別式 $b^2-4ac$ 是多少？`,
        answer: `${D}`,
        traps: numberTraps(q(D), [
          T(B2 + 4 * p.a * p.c, '$-4ac$ 的正負號看反了。$c$ 是負的時候，減去負數會變成加。', 'calculation', 'integers'),
          T(-B2 - 4 * p.a * p.c, '$b$ 是負數時，平方之後是正的。', 'calculation', 'order-ops'),
          T(B2 - p.a * p.c, '漏了前面的 $4$。', 'careless'),
          T(p.b - 4 * p.a * p.c, '$b$ 忘了平方。', 'careless'),
        ]),
        hints: hints(`${D}`, `先寫下 $a$、$b$、$c$，連正負號一起。${p.b === 0 ? '沒有 $x$ 項，$b$ 就是 $0$。' : ''}`, '負數代進去先加括號，再平方、相乘。', `$b^2$ 是 $${B2}$，$4ac$ 是 $${4 * p.a * p.c}$，再相減。`, '兩塊都算好之後相減。'),
        steps: [S(`$a=${p.a}$、$b=${p.b}$、$c=${p.c}$，代進去`, eq(`${p.b < 0 ? `(${p.b})` : p.b}^2-4*${p.a}*${p.c < 0 ? `(${p.c})` : p.c}`, `${D}`), '次方和乘法先算，再相減。', 'order-ops'), S(`判別式是 $${D}$`, undefined, n === 2 ? '大於 $0$，所以有兩個相異的實數根。' : n === 1 ? '等於 $0$，所以兩個根相等（重根）。' : '小於 $0$，所以沒有實數根。')],
        seconds: 40,
      };
    }
    const src = joinTerms([mono(p.a, 'x^2'), mono(p.b, 'x'), 'k']);
    const edge = q(B2, 4 * p.a);
    if (level === 2)
      return {
        kind: 'number',
        stem: `方程式 ${me(src, 0)} 有兩個相等的實根，$k$ 是多少？`,
        answer: qText(edge),
        traps: numberTraps(edge, [
          T(qNeg(edge), '移項時正負號反了。', 'calculation', 'linear-eq'),
          T(q(B2, 4), `$4ac$ 裡的 $a$ 是 $${p.a}$，漏了除。`, 'careless'),
          T(q(p.b, 2 * p.a), '只取了一半，沒有平方。', 'careless', 'complete-square'),
          T(q(B2, p.a), '漏了 $4ac$ 前面的 $4$。', 'careless'),
          T(0, '判別式等於 $0$，不是 $k$ 等於 $0$。'),
        ]),
        hints: hints(qText(edge), '「兩個相等的實根」在說判別式是正、負，還是零？', '相等的兩根，代表 $b^2-4ac$ 等於 $0$。', `列成 $${B2}-${4 * p.a}k=0$，解出 $k$。`, '列出判別式等於 $0$ 的式子，再解 $k$。'),
        steps: [S('兩根相等，判別式等於 $0$', eq(`${B2}-${4 * p.a}*k`, '0', { k: edge }), '根號裡是 $0$，加減都一樣，所以只有一個值。'), S(`解出 $k=${bareQ(edge)}$`, { ...eq('k', qText(edge), { k: edge }), iff: { l: `${B2}-${4 * p.a}*k`, op: '=', r: '0' } }, '這時左邊剛好是一個完全平方。', 'linear-eq')],
        seconds: 65,
      };
    // D＝b²−4ak；want>0：k＜b²/4a，最大整數；want<0：k＞b²/4a，最小整數。
    const fl = Number(edge.n / edge.d);
    const exact = edge.d === 1n;
    const ans = p.want > 0 ? (exact ? fl - 1 : fl) : fl + 1;
    const o = p.want > 0 ? '>' : '<';
    const o2 = p.want > 0 ? '<' : '>';
    return {
      kind: 'number',
      stem: `方程式 ${me(src, 0)} ${p.want > 0 ? '有兩個相異的實根' : '沒有實根'}，整數 $k$ 的${p.want > 0 ? '最大' : '最小'}值是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(ans + p.want, exact ? '這時判別式剛好是 $0$，兩根相等，不符合題目的條件。' : '這個數已經超過界線了，代回判別式檢查正負。'),
        T(exact ? null : edge, '這是界線，題目要的是整數。', 'misread'),
        T(p.want > 0 ? fl + 2 : fl - 1, `不等號的方向反了。除以負數時方向要改變。`, 'concept', 'inequality'),
        T(-ans, '數字對，正負號反了。', 'calculation', 'integers'),
      ]),
      hints: hints(`${ans}`, `「${p.want > 0 ? '兩個相異的實根' : '沒有實根'}」對應判別式是正還是負？`, `判別式要${p.want > 0 ? '大於' : '小於'} $0$，是一個 $k$ 的一次不等式。`, `列成 $${B2}-${4 * p.a}k${o}0$，解出 $k$ 的範圍再找整數。`, '解出 $k$ 的範圍之後，再找最靠近界線的整數。'),
      steps: [
        S(`判別式${p.want > 0 ? '大於' : '小於'} $0$`, { l: `${B2}-${4 * p.a}*k`, op: o, r: '0', at: { k: String(ans) } }, '$c$ 的位置是 $k$，所以 $4ac$ 就是 $4ak$。'),
        S('解出 $k$ 的範圍', { l: 'k', op: o2, r: qText(edge), at: { k: String(ans) }, iff: { l: `${B2}-${4 * p.a}*k`, op: o, r: '0' } }, '除以負數，不等號方向要反過來。', 'inequality'),
        S(`符合的${p.want > 0 ? '最大' : '最小'}整數是 $${ans}$`, undefined, exact ? '界線本身不能取，因為那時判別式等於 $0$。' : `界線是 ${mq(edge)}，不是整數，取它${p.want > 0 ? '左' : '右'}邊的第一個整數。`),
      ],
      seconds: 85,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return qEq(v, evalExpr('b^2-4*a*c', { a: q(p.a), b: q(p.b), c: q(p.c) }) as Q);
    // 頂點的高度：a·f(頂點)＝(4ak−b²)/4，正負直接決定有沒有實根。
    const h = (k: Q): Q => {
      const x = qDiv(q(-p.b), q(2 * p.a));
      return qAdd(qAdd(qMul(q(p.a), qMul(x, x)), qMul(q(p.b), x)), k);
    };
    if (level === 2) return h(v).n === 0n;
    if (v.d !== 1n) return false;
    const fits = (k: Q): boolean => (p.want > 0 ? h(k).n < 0n : h(k).n > 0n);
    return fits(v) && !fits(qAdd(v, q(p.want)));
  },
});
const bareQ = (v: Q): string => mq(v).slice(1, -1);
export const QUADRATIC_EQ: readonly GeneratorSpec[] = [factoring, formula, discriminant];
