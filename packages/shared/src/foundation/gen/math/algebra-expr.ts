/** f.math.algebra-expr 代數式的化簡與展開。選項是式子；judge 代 6 組不整齊的數字和原式比，不用展開的公式。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { S, W, joinTerms, m, mono, poly, same, sameExpr, type Num } from './kit-a';

const SKILL = sid('f.math.algebra-expr');
/** 丟掉和正解（或彼此）寫起來一樣的錯法；不到 3 個就不出這一題。 */
const distinct = (ok: string, list: DraftOption[]): DraftOption[] => list.filter((w, i) => w.text !== ok && list.findIndex((x) => x.text === w.text) === i);

interface Co {
  /** 第 1 級：ax+b+cx+d；第 2 級：ax+b−(cx+d)；第 3 級：p(ax+b)−r(cx+d)。 */
  a: number;
  b: number;
  c: number;
  d: number;
  p: number;
  r: number;
}
const coText = (p: Co, level: number): string => (level === 1 ? joinTerms([mono(p.a, 'x'), mono(p.b, ''), mono(p.c, 'x'), mono(p.d, '')]) : level === 2 ? `(${poly([p.a, p.b])})-(${poly([p.c, p.d])})` : `${p.p}*(${poly([p.a, p.b])})-${p.r}*(${poly([p.c, p.d])})`);
const coAns = (p: Co, level: number): [number, number] => (level === 1 ? [p.a + p.c, p.b + p.d] : level === 2 ? [p.a - p.c, p.b - p.d] : [p.p * p.a - p.r * p.c, p.p * p.b - p.r * p.d]);
const lin = (a: Num, b: Num): string => m(poly([a, b]));
const coWrong = (p: Co, level: number): DraftOption[] => {
  const [A, B] = coAns(p, level);
  const list =
    level === 1
      ? [W(lin(p.a - p.c, p.b + p.d), '$x$ 項的正負號看錯了。每一項要連同它前面的符號一起看。', 'careless', 'integers'), W(lin(A, p.b - p.d), '數字項的正負號看錯了。每一項要連同它前面的符號一起看。', 'careless', 'integers'), W(m(mono(A + B, 'x')), '把 $x$ 項和數字項也加在一起了。它們不是同類，不能合。'), W(m(poly([A, B, 0])), '$x$ 加 $x$ 是 $2x$，不會變成 $x^2$。合併時只加係數。')]
      : level === 2
        ? [W(lin(A, p.b + p.d), '括號前的減號只減到第一項。去括號時，裡面**每一項**都要變號。'), W(lin(p.a + p.c, p.b + p.d), '把減號看成加號了。', 'misread'), W(lin(p.a + p.c, B), '第一項也要變號。', 'calculation', 'integers'), W(lin(-A, -B), '前後順序顛倒了：是第一個括號減第二個括號。', 'misread')]
        : [W(lin(A, p.p * p.b + p.r * p.d), `$-${p.r}$ 要連同負號乘到第二個括號的**每一項**。`), W(lin(A, p.b - p.d), '括號外的數只乘了第一項，數字項也要乘。'), W(lin(A, p.p * p.b - p.d), `第二個括號外的 $${p.r}$ 沒有乘到數字項。`), W(lin(p.p * p.a + p.r * p.c, B), `$-${p.r}$ 乘第一項時，正負號看錯了。`, 'calculation', 'integers')];
  return distinct(lin(A, B), list);
};
const combine = defineGenerator<Co>({
  skill: SKILL,
  family: 'combine',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Co = { a: r.nonzero(-9, 9), b: r.nonzero(-12, 12), c: r.nonzero(-9, 9), d: r.nonzero(-12, 12), p: r.int(2, 6), r: r.int(2, 6) };
    if (level === 3 && Math.abs(p.a) + Math.abs(p.c) > 9) return null;
    const [A, B] = coAns(p, level);
    if (A === 0 || B === 0 || A + B === 0 || Math.abs(B) > 80 || coWrong(p, level).length < 3) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 5, b: -3, c: -2, d: 8, p: 2, r: 3 } : { a: 4, b: 1, c: 2, d: -5, p: 3, r: 2 }),
  build(p, level) {
    const src = coText(p, level);
    const [A, B] = coAns(p, level);
    const [u, v] = level === 1 ? [1, 1] : level === 2 ? [1, -1] : [p.p, -p.r];
    const [a1, b1, c1, d1] = [u * p.a, u * p.b, v * p.c, v * p.d];
    const flat = joinTerms([mono(a1, 'x'), mono(b1, ''), mono(c1, 'x'), mono(d1, '')]);
    const ok = lin(A, B);
    return {
      kind: 'single',
      stem: `化簡 ${m(src)}。`,
      correct: { text: ok, note: '同類項的係數相加減，字母不變。' },
      wrong: coWrong(p, level),
      hints: [level === 1 ? '先找哪些項有 $x$、哪些項只有數字。' : '先處理括號，再合併。', level === 1 ? '同類項才能合，每一項要帶著前面的符號。' : '括號前面是減號，去括號時裡面每一項都要變號。', level === 1 ? `$x$ 的係數是 $${p.a}$ 和 $${p.c}$，數字是 $${p.b}$ 和 $${p.d}$。` : `去括號後是 ${m(flat)}。`],
      steps: [
        ...(level === 1 ? [] : [S(level === 2 ? '去括號：第二個括號裡每一項都變號' : '去括號：外面的數乘到每一項', same(src, flat), level === 2 ? '減掉整個括號，等於每一項都減掉。' : `第二個括號是乘以 $-${p.r}$，負號也要一起乘。`, 'integers')]),
        S('$x$ 項放一起，數字放一起', same(flat, joinTerms([mono(a1, 'x'), mono(c1, 'x'), mono(b1, ''), mono(d1, '')])), '就像 $5$ 個 $x$ 加 $2$ 個 $x$ 是 $7$ 個 $x$：只加個數。'),
        S(`算出係數，得到 ${ok}`, same(flat, poly([A, B])), '$x$ 項和數字項不是同類，不能再合。', 'integers'),
      ],
      seconds: 25 + 20 * level,
    };
  },
  judge: (p, c, level) => sameExpr(c, coText(p, level)),
});

interface Ex {
  a: number;
  b: number;
  c: number;
  d: number;
}
const exText = (p: Ex, level: number): string => (level === 1 ? `${p.a}*x*(${poly([p.c, p.d])})` : `(${poly([p.a, p.b])})*(${poly([p.c, p.d])})`);
const exAns = (p: Ex, level: number): number[] => (level === 1 ? [p.a * p.c, p.a * p.d, 0] : [p.a * p.c, p.a * p.d + p.b * p.c, p.b * p.d]);
const exWrong = (p: Ex, level: number): DraftOption[] => {
  const [A, B, C] = exAns(p, level) as [number, number, number];
  const P = (...cs: number[]): string => m(poly(cs));
  const list =
    level === 1
      ? [W(P(A, 0, p.d), `外面的 ${m(mono(p.a, 'x'))} 只乘了第一項，第二項也要乘。`), W(P(A, 0, p.a * p.d), `第二項乘了 $${p.a}$，但忘了乘 $x$。`, 'careless'), W(P(A + B, 0, 0), '$x^2$ 和 $x$ 不是同類項，不能加在一起。'), W(P(A, -B, 0), '第二項的正負號不對。', 'calculation', 'integers')]
      : [W(P(A, 0, C), '只乘了「頭乘頭、尾乘尾」。兩個括號各兩項，一共要乘四次。'), W(P(A, B, -C), '最後一項的正負號不對：兩個數字相乘，同號為正、異號為負。', 'calculation', 'integers'), W(P(A, p.a * p.d - p.b * p.c, C), '中間兩塊要帶著自己的正負號相加。', 'calculation', 'integers'), W(P(A, B, p.b + p.d), '最後一項是兩個數字相**乘**，不是相加。', 'concept'), W(P(A, p.b + p.d, C), '交叉的兩塊漏乘了 $x$ 前面的係數。', 'careless')];
  return distinct(P(A, B, C), list);
};
const expand = defineGenerator<Ex>({
  skill: SKILL,
  family: 'expand',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ex = level === 1 ? { a: r.nonzero(-7, 7, [1, -1]), b: 0, c: r.nonzero(-4, 6), d: r.nonzero(-9, 9) } : level === 2 ? { a: 1, b: r.nonzero(-9, 9), c: 1, d: r.nonzero(-9, 9) } : { a: r.int(1, 5), b: r.nonzero(-7, 7), c: r.int(2, 5), d: r.nonzero(-7, 7) };
    const [A, B, C] = exAns(p, level) as [number, number, number];
    if (B === 0 || (level > 1 && (C === 0 || (p.a === p.c && Math.abs(p.b) === Math.abs(p.d)))) || (level === 1 && A + B === 0) || exWrong(p, level).length < 3) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 3, b: 0, c: 2, d: -5 } : level === 2 ? { a: 1, b: 3, c: 1, d: -5 } : { a: 2, b: 3, c: 3, d: -4 }),
  build(p, level) {
    const src = exText(p, level);
    const an = exAns(p, level);
    const ok = m(poly(an));
    const four = joinTerms([mono(p.a * p.c, 'x^2'), mono(p.a * p.d, 'x'), mono(p.b * p.c, 'x'), mono(p.b * p.d, '')]);
    if (level === 1)
      return {
        kind: 'single',
        stem: `展開 ${m(src)}。`,
        correct: { text: ok, note: '外面的式子分別乘到括號裡的每一項。' },
        wrong: exWrong(p, level),
        hints: [`${m(mono(p.a, 'x'))} 要乘到括號裡的哪幾項？`, '分配律：$k(m+n)=km+kn$。$x\\times x=x^2$。', `第一塊是 ${m(mono(p.a * p.c, 'x^2'))}，還有第二塊。`],
        steps: [S('乘第一項', same(`${p.a}*x*(${mono(p.c, 'x')})`, mono(p.a * p.c, 'x^2')), '係數乘係數，$x$ 乘 $x$ 是 $x^2$。', 'exponents'), S('乘第二項', same(`${p.a}*x*(${p.d})`, mono(p.a * p.d, 'x')), '第二項也要乘到，正負號一起乘。', 'integers'), S(`合起來是 ${ok}`, same(src, poly(an)), '一個是 $x^2$，一個是 $x$，不能再合。')],
        seconds: 35,
      };
    return {
      kind: 'single',
      stem: `展開並化簡 ${m(src)}。`,
      correct: { text: ok, note: '四塊都乘到，再合併中間的 $x$ 項。' },
      wrong: exWrong(p, level),
      hints: ['前面括號的每一項，都要乘後面括號的每一項，一共四次。', '頭乘頭、頭乘尾、尾乘頭、尾乘尾，再把同類項合起來。', `中間的兩塊是 ${m(mono(p.a * p.d, 'x'))} 和 ${m(mono(p.b * p.c, 'x'))}。`],
      steps: [S('四塊都乘出來', same(src, four), '可以想成長方形切成四塊，面積加起來。', 'integers'), S(`合併中間兩塊，得到 ${ok}`, same(four, poly(an)), '只有 $x$ 的項可以互相合併。')],
      seconds: level === 2 ? 50 : 65,
    };
  },
  judge: (p, c, level) => sameExpr(c, exText(p, level)),
});
export const ALGEBRA_EXPR: readonly GeneratorSpec[] = [combine, expand];
