/** f.math.pythagoras 畢氏定理與特殊直角三角形。judge 用平方比較，或直接用邊長驗算。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qEq, qMul } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, exprTex, hints, near, texExpr } from './kit-a';

const SKILL = sid('f.math.pythagoras');
const BASE: ReadonlyArray<readonly [number, number, number]> = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29]];
/** √n 化簡後的算式。 */
const root = (n: number, k = 1): string => {
  let s = k;
  let t = n;
  for (let i = 2; i * i <= t; i++) while (t % (i * i) === 0) {
    t /= i * i;
    s *= i;
  }
  return t === 1 ? `${s}` : s === 1 ? `sqrt(${t})` : `${s}*sqrt(${t})`;
};
const tx = (src: string): string => `$${exprTex(src)}$`;

interface Si {
  a: number;
  b: number;
  c: number;
  hyp: boolean;
  scene: number;
}
const SCENE = [
  (c: number, a: number): string => `一條長 $${c}$ 公尺的鋼索，從旗塔頂端拉直到地面，固定的位置離塔底 $${a}$ 公尺，旗塔高幾公尺？`,
  (c: number, a: number): string => `長方形的對角線長 $${c}$ 公分，其中一邊長 $${a}$ 公分，另一邊長幾公分？`,
  (c: number, a: number): string => `一艘船先往正東走 $${a}$ 公里，再往正北走一段路，最後離出發點 $${c}$ 公里（直線距離），往北走了幾公里？`,
] as const;
const sides = defineGenerator<Si>({
  skill: SKILL,
  family: 'sides',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const hyp = r.pick([true, false] as const);
    if (level === 2) {
      const [a, b] = [r.int(2, 16), r.int(2, 16)];
      if (a === b) return null;
      const n = hyp ? a * a + b * b : Math.abs(a * a - b * b);
      return root(n).includes('sqrt') && sideWrong({ a: Math.min(a, b), b: Math.max(a, b), c: 0, hyp, scene: 0 }).length >= 3 ? { a: Math.min(a, b), b: Math.max(a, b), c: 0, hyp, scene: 0 } : null;
    }
    const t = r.pick(BASE);
    const k = r.int(1, t[2] > 20 ? 4 : 8);
    const sw = r.pick([true, false] as const);
    const p = { a: k * t[sw ? 1 : 0], b: k * t[sw ? 0 : 1], c: k * t[2], hyp, scene: r.int(0, 2) };
    return level === 3 && p.c > 100 ? null : p;
  },
  fallback: (level) => (level === 2 ? { a: 3, b: 6, c: 0, hyp: true, scene: 0 } : { a: 6, b: 8, c: 10, hyp: true, scene: 0 }),
  build(p, level) {
    if (level === 1) {
      const ans = p.hyp ? p.c : p.b;
      return {
        kind: 'number',
        stem: p.hyp ? `直角三角形的兩股（夾直角的兩邊）長是 $${p.a}$ 和 $${p.b}$，斜邊長是多少？` : SCENE[p.scene]!(p.c, p.a),
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(p.hyp ? p.a + p.b : p.c - p.a, p.hyp ? '直線最短，斜邊一定比兩股的和短。要平方再相加。' : '不是直接相減。要用平方相減，再開根號。'),
          T(p.hyp ? p.c ** 2 : p.b ** 2, '這是邊長的平方，還要開根號。', 'careless', 'radicals'),
          T(p.hyp ? Math.abs(p.a - p.b) : p.c + p.a, p.hyp ? '兩個平方要相加，不是直接相減。' : '最長的那一邊已經知道了，另一邊一定比它短。', 'logic'),
        ]),
        hints: hints(`${ans}`, '先畫圖，找出直角在哪裡；直角對面的就是斜邊，也是最長的一邊。', '兩股的平方相加，等於斜邊的平方。', p.hyp ? `$${p.a}^2+${p.b}^2$ 是 $${p.c ** 2}$，它是哪個數的平方？` : `$${p.c}^2-${p.a}^2$ 是 $${p.b ** 2}$，它是哪個數的平方？`, '最後要開根號。'),
        steps: [S(p.hyp ? '兩股的平方相加' : '斜邊的平方減去已知一股的平方', p.hyp ? eq(`${p.a}^2+${p.b}^2`, `${p.c ** 2}`) : eq(`${p.c}^2-${p.a}^2`, `${p.b ** 2}`), p.hyp ? '得到斜邊的平方。' : `$${p.c}$ 是最長的一邊，也就是直角對面的斜邊。`, 'exponents'), S(`開根號，答案是 $${ans}$`, eq(`sqrt(${ans ** 2})`, `${ans}`), '長度是正的，取正的平方根。', 'radicals')],
        seconds: 40,
      };
    }
    if (level === 2) {
      const n = p.hyp ? p.a ** 2 + p.b ** 2 : p.b ** 2 - p.a ** 2;
      const ok = tx(root(n));
      return {
        kind: 'single',
        stem: p.hyp ? `直角三角形的兩股長是 $${p.a}$ 和 $${p.b}$，斜邊長是哪一個？` : `直角三角形的斜邊長是 $${p.b}$，一股長是 $${p.a}$，另一股長是哪一個？`,
        correct: { text: ok, note: p.hyp ? '兩股的平方相加，再開根號化簡。' : '斜邊的平方減去一股的平方，再開根號化簡。' },
        wrong: sideWrong(p),
        hints: ['先確定題目給的是兩股，還是斜邊和一股。', p.hyp ? '求斜邊：平方相加。' : '求一股：斜邊的平方減去另一股的平方。', `平方算完是 $${n}$，再開根號，看能不能提出平方數。`],
        steps: [S(p.hyp ? '兩股的平方相加' : '斜邊的平方減去一股的平方', eq(p.hyp ? `${p.a}^2+${p.b}^2` : `${p.b}^2-${p.a}^2`, `${n}`), p.hyp ? '得到斜邊的平方。' : '斜邊最長，所以是用它的平方去減。', 'exponents'), S(`開根號化簡，得到 ${ok}`, eq(`(${root(n)})^2`, `${n}`), '檢查：平方之後要回到剛才的數。', 'radicals')],
        seconds: 55,
      };
    }
    // 等腰三角形：腰 c、底 2a → 面積 ab；或腰 c、高 b → 底 2a
    const area = p.a * p.b;
    const ans = p.hyp ? area : 2 * p.a;
    return {
      kind: 'number',
      stem: p.hyp ? `等腰三角形的兩腰都是 $${p.c}$，底邊是 $${2 * p.a}$，面積是多少？` : `等腰三角形的兩腰都是 $${p.c}$，底邊上的高是 $${p.b}$，底邊長是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(p.hyp ? 2 * area : p.a, p.hyp ? '三角形面積要再除以 $2$。' : '這只是底邊的一半。高把底邊平分成兩段。', 'careless'),
        T(p.hyp ? p.a * p.c : p.c - p.b, p.hyp ? '把腰當成高了。高要和底邊垂直。' : '不是直接相減，要用平方相減再開根號。'),
        T(p.hyp ? p.b : 4 * p.a, p.hyp ? '這是高，還要再求面積。' : '多乘了一次 $2$。', p.hyp ? 'misread' : 'careless'),
      ]),
      hints: hints(`${ans}`, '從頂點往底邊畫高，會得到兩個一樣的直角三角形。', '等腰三角形的高，會把底邊平分成兩半。', p.hyp ? `直角三角形的斜邊是 $${p.c}$，一股是 $${p.a}$，另一股就是高。` : `直角三角形的斜邊是 $${p.c}$，一股是 $${p.b}$，另一股是底邊的一半。`, '先求出直角三角形缺少的那一股。'),
      steps: p.hyp
        ? [S('底邊的一半', eq(`${2 * p.a}/2`, `${p.a}`), '等腰三角形左右對稱，高落在底邊的正中間。', 'fractions'), S('用畢氏定理求高', eq(`sqrt(${p.c}^2-${p.a}^2)`, `${p.b}`), '腰是直角三角形的斜邊。', 'radicals'), S(`底乘高除以 $2$，面積是 $${ans}$`, eq(`${2 * p.a}*${p.b}/2`, `${ans}`), '高和底邊垂直，才能這樣算。', 'order-ops')]
        : [S('用畢氏定理求底邊的一半', eq(`sqrt(${p.c}^2-${p.b}^2)`, `${p.a}`), '腰是直角三角形的斜邊，高是一股。', 'radicals'), S(`兩半合起來，底邊是 $${ans}$`, eq(`2*${p.a}`, `${ans}`), '等腰三角形左右對稱，高落在底邊的正中間。', 'integers')],
      seconds: 80,
    };
  },
  judge(p, c, level) {
    if (level === 2) return !c.includes('-') && near(evalExpr(`(${texExpr(c)})^2`), q(p.hyp ? p.a ** 2 + p.b ** 2 : p.b ** 2 - p.a ** 2));
    const v = cand(c);
    if (!v || v.n <= 0n) return false;
    if (level === 1) return qEq(qMul(v, v), q(p.hyp ? p.a ** 2 + p.b ** 2 : p.c ** 2 - p.a ** 2));
    // 海龍公式：16S²＝(2a)²(4c²−(2a)²)
    if (p.hyp) return qEq(qMul(q(16), qMul(v, v)), q((2 * p.a) ** 2 * (4 * p.c ** 2 - (2 * p.a) ** 2)));
    return qEq(qMul(v, v), q(4 * (p.c ** 2 - p.b ** 2)));
  },
});
function sideWrong(p: Si): DraftOption[] {
  const n = p.hyp ? p.a ** 2 + p.b ** 2 : p.b ** 2 - p.a ** 2;
  const other = p.hyp ? p.b ** 2 - p.a ** 2 : p.a ** 2 + p.b ** 2;
  const ok = tx(root(n));
  const list = [
    W(tx(root(other)), p.hyp ? '這是把其中一邊當成斜邊來減。題目給的是兩股，平方要相加。' : '題目給的一邊是斜邊，平方要相減，不是相加。', 'misread'),
    W(`$${n}$`, '這是邊長的平方，還要開根號。', 'careless', 'radicals'),
    W(`$${p.hyp ? p.a + p.b : p.b - p.a}$`, `根號不能拆開：平方${p.hyp ? '相加' : '相減'}再開根號，不等於直接${p.hyp ? '相加' : '相減'}。`, 'concept', 'radicals'),
    W(tx(root(2 * n)), '多乘了 $2$。平方算完直接開根號就好。', 'careless'),
  ];
  return list.filter((w, i) => w.text !== ok && w.text !== '$0$' && list.findIndex((x) => x.text === w.text) === i);
}

interface Sp {
  k: number;
  /** 已知哪一邊、問哪一邊；45 型：0 股、1 斜邊；30 型：0 短股、1 長股、2 斜邊。 */
  t45: boolean;
  from: number;
  to: number;
}
/** 每一邊除以「單位」之後的平方：45 型 1,2；30-60 型 1,3,4。 */
const SQ = (p: Sp): readonly number[] => (p.t45 ? [1, 2] : [1, 3, 4]);
/** 已知邊 k·√(SQ[from]) 或整數 k。求出的邊＝k·√(to/from)。 */
const sideOf = (k: number, num: number, den: number): string => {
  // k√(num/den)＝k√(num·den)/den
  const src = root(num * den, k);
  const g = /^(\d+)?(?:\*?(sqrt\(\d+\)))?$/.exec(src)!;
  const c = Number(g[1] ?? 1);
  let [n, d] = [c, den];
  for (let i = 2; i <= d; i++) while (n % i === 0 && d % i === 0) {
    n /= i;
    d /= i;
  }
  const top = g[2] ? (n === 1 ? g[2] : `${n}*${g[2]}`) : `${n}`;
  return d === 1 ? top : `${top}/${d}`;
};
const NAME45 = ['一股', '斜邊'] as const;
const NAME30 = ['$30^\\circ$ 對面的邊', '$60^\\circ$ 對面的邊', '斜邊'] as const;
const special = defineGenerator<Sp>({
  skill: SKILL,
  family: 'special',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const t45 = r.pick([true, false, false] as const);
    const p: Sp = { k: r.int(3, 60), t45, from: r.int(0, t45 ? 1 : 2), to: r.int(0, t45 ? 1 : 2) };
    if (level === 3) return { k: 2 * r.int(2, 60), t45: r.pick([true, false] as const), from: r.int(0, 1), to: 0 };
    if (p.from === p.to) return null;
    const s = SQ(p);
    // 第 1 級：從最短邊出發；第 2 級：要除以根號或從斜邊、長股回推
    if (level === 1 ? p.from !== 0 : p.from === 0) return null;
    if (level === 2 && !p.t45 && p.from === 2 && p.to === 0 && p.k % 2) return null;
    const src = sideOf(p.k, s[p.to]!, s[p.from]!);
    // 提示會寫到「2 份」和 30、60、90 度，答案不要剛好是這幾個數。
    return ['2', '30', '60', '90', 'sqrt(2)', 'sqrt(3)'].includes(src) || specialWrong(p, src).length < 3 ? null : p;
  },
  fallback: (level) => (level === 1 ? { k: 5, t45: false, from: 0, to: 1 } : level === 2 ? { k: 6, t45: true, from: 1, to: 0 } : { k: 6, t45: false, from: 0, to: 0 }),
  build(p, level) {
    if (level === 3) {
      // 正三角形邊長 k：高、面積；正方形：對角線 k → 面積
      if (p.t45) {
        const ans = p.from === 0 ? (p.k * p.k) / 2 : p.k * p.k * 2;
        return {
          kind: 'number',
          stem: p.from === 0 ? `正方形的對角線長是 $${p.k}$，面積是多少？` : `正方形的邊長是 $${p.k}$，以它的對角線為邊長，再畫一個大正方形，大正方形的面積是多少？`,
          answer: `${ans}`,
          traps: numberTraps(q(ans), [
            T(p.k * p.k, p.from === 0 ? '這是把對角線當成邊長了。' : '這是原來小正方形的面積。', 'misread'),
            T(p.from === 0 ? p.k * p.k * 2 : p.k * p.k * 4, p.from === 0 ? '方向反了。對角線比邊長長，面積會比對角線的平方小。' : '對角線不是邊長的 $2$ 倍，是 $\\sqrt{2}$ 倍。'),
            T(p.from === 0 ? 2 * p.k : 4 * p.k, '這樣算的比較像周長，不是面積。', 'misread'),
          ]),
          hints: hints(`${ans}`, '對角線把正方形切成兩個直角三角形，兩股一樣長。', '$45$ 度的直角三角形，三邊比是 $1:1:\\sqrt{2}$。', p.from === 0 ? '兩股平方的和等於對角線的平方，而面積正好是一股的平方。' : '大正方形的面積，就是對角線的平方。', '用邊長的平方來想面積。'),
          steps: p.from === 0
            ? [S('對角線的平方，是兩股平方的和', eq(`${p.k}^2`, `${p.k * p.k}`), '兩股一樣長，所以這是一股平方的 $2$ 倍。', 'exponents'), S(`面積是一股的平方，也就是 $${ans}$`, eq(`${p.k * p.k}/2`, `${ans}`), '不用先求出邊長，直接求它的平方就好。', 'fractions')]
            : [S('對角線的平方，是兩股平方的和', eq(`${p.k}^2+${p.k}^2`, `${ans}`), '畢氏定理。', 'exponents'), S(`大正方形的邊長就是對角線，面積是 $${ans}$`, undefined, '面積等於邊長的平方，剛才已經算好了。')],
          seconds: 60,
        };
      }
      const h = p.from === 0;
      const ok = tx(h ? sideOf(p.k / 2, 3, 1) : root(3, (p.k * p.k) / 4));
      return {
        kind: 'single',
        stem: h ? `正三角形的邊長是 $${p.k}$，高是哪一個？` : `正三角形的邊長是 $${p.k}$，面積是哪一個？`,
        correct: { text: ok, note: h ? '高把正三角形切成兩個 $30$、$60$、$90$ 度的三角形。' : '先求高，再用底乘高除以 $2$。' },
        wrong: h
          ? [W(tx(root(3, p.k)), '高是「一半邊長」的 $\\sqrt{3}$ 倍，不是整個邊長的。', 'careless'), W(`$${p.k / 2}$`, '這是底邊的一半，不是高。', 'misread'), W(tx(root(2, p.k / 2)), '$\\sqrt{2}$ 是 $45$ 度的三角形用的。正三角形切開是 $30$、$60$、$90$ 度。'), W(tx(root(3, 2 * p.k)), '方向反了。高一定比邊長短。', 'logic')]
          : [W(tx(root(3, (p.k * p.k) / 2)), '底乘高之後，還要除以 $2$。', 'careless'), W(`$${(p.k * p.k) / 2}$`, '把邊長當成高了，高要比邊長短。'), W(tx(root(3, p.k / 2)), '這是高，題目問的是面積。', 'misread'), W(tx(root(2, (p.k * p.k) / 4)), '$\\sqrt{2}$ 是 $45$ 度的三角形用的。')],
        hints: ['從一個頂點畫高，把正三角形切成兩半。', '切開後是 $30$、$60$、$90$ 度的直角三角形，三邊比是 $1:\\sqrt{3}:2$。', `最短邊是邊長的一半，也就是 $${p.k / 2}$，高是它的 $\\sqrt{3}$ 倍。`],
        steps: [
          S('底邊的一半', eq(`${p.k}/2`, `${p.k / 2}`), '高落在底邊的正中間。', 'fractions'),
          S(h ? `高是 ${ok}` : `高是 ${tx(root(3, p.k / 2))}`, eq(`(${root(3, p.k / 2)})^2+${p.k / 2}^2`, `${p.k * p.k}`), '高是短邊的 $\\sqrt{3}$ 倍。檢查：兩股的平方和等於邊長的平方。', 'radicals'),
          ...(h ? [] : [S(`底乘高除以 $2$，面積是 ${ok}`, eq(`${p.k}*(${root(3, p.k / 2)})/2`, root(3, (p.k * p.k) / 4)), '底和高垂直，才能這樣算。', 'radicals')]),
        ],
        seconds: 70,
      };
    }
    const s = SQ(p);
    const names = p.t45 ? NAME45 : NAME30;
    const src = sideOf(p.k, s[p.to]!, s[p.from]!);
    const ok = tx(src);
    const ratio = p.t45 ? '1:1:\\sqrt{2}' : '1:\\sqrt{3}:2';
    const ask = p.t45 && p.to === 0 ? '一股' : names[p.to]!;
    const one = sideOf(p.k, 1, s[p.from]!);
    return {
      kind: 'single',
      stem: p.t45 ? `等腰直角三角形的${names[p.from]}長是 $${p.k}$，${ask}長是哪一個？` : `三個角是 $30^\\circ$、$60^\\circ$、$90^\\circ$ 的三角形，${names[p.from]}長是 $${p.k}$，${ask}長是哪一個？`,
      correct: { text: ok, note: `三邊的比是 $${ratio}$，照比例放大。` },
      wrong: specialWrong(p, src),
      hints: ['先畫圖，標出每個角對面的邊。角越大，對面的邊越長。', `三邊的比是 $${ratio}$${p.t45 ? '，最後一個是斜邊' : '，依序是 $30$、$60$、$90$ 度對面的邊'}。`, level === 1 ? `「一份」就是 $${p.k}$，看要求的邊是幾份。` : `已知的邊是 $${exprTex(s[p.from] === 4 ? '2' : `sqrt(${s[p.from]})`)}$ 份，先求一份是多少。`],
      steps: [
        ...(level === 2 && src !== one ? [S(`先求一份：${tx(one)}`, eq(`${/^\d+$/.test(one) ? one : `(${one})`}*${s[p.from] === 4 ? '2' : `sqrt(${s[p.from]})`}`, `${p.k}`), '已知的邊除以它的份數。', 'radicals')] : []),
        S(`要求的邊是 ${ok}`, eq(`(${src})^2${s[p.from] === 1 ? '' : `*${s[p.from]}`}`, `${p.k * p.k * s[p.to]!}`), `檢查：兩邊平方的比，要等於 $${s[p.to]}:${s[p.from]}$。`, 'ratio'),
      ],
      seconds: level === 1 ? 40 : 60,
    };
  },
  judge(p, c, level) {
    const pos = !c.includes('-');
    if (level === 3) {
      if (p.t45) {
        const v = cand(c);
        return v !== null && qEq(qMul(v, q(p.from === 0 ? 2 : 1)), q(p.from === 0 ? p.k * p.k : 2 * p.k * p.k));
      }
      const x = evalExpr(texExpr(c));
      const n = typeof x === 'number' ? x : Number(x.n) / Number(x.d);
      return pos && Math.abs(n - (p.from === 0 ? p.k * Math.sin(Math.PI / 3) : (p.k * p.k * Math.sin(Math.PI / 3)) / 2)) < 1e-9 * p.k * p.k;
    }
    const x = evalExpr(texExpr(c));
    const n = typeof x === 'number' ? x : Number(x.n) / Number(x.d);
    // 正弦定理：邊長和對角的正弦成正比。
    const ang = p.t45 ? [45, 90] : [30, 60, 90];
    const sn = (i: number): number => Math.sin((ang[i]! * Math.PI) / 180);
    return pos && Math.abs(n / sn(p.to) - p.k / sn(p.from)) < 1e-9 * p.k;
  },
});
function specialWrong(p: Sp, src: string): DraftOption[] {
  const s = SQ(p);
  const ok = tx(src);
  const f = (a: number, b: number): string => tx(sideOf(p.k, a, b));
  const list: DraftOption[] = [
    W(f(s[p.from]!, s[p.to]!), '比例用反了。先看要求的邊應該比已知的邊長還是短。', 'logic', 'ratio'),
    p.t45 ? W(f(p.to === 1 ? 3 : 1, p.to === 1 ? 1 : 3), '$\\sqrt{3}$ 是 $30$、$60$、$90$ 度的三角形用的。') : W(f(2, s[p.from] === 4 ? 4 : 1), '$\\sqrt{2}$ 是 $45$ 度的三角形用的。'),
    p.t45 ? W(f(p.to === 1 ? 4 : 1, p.to === 1 ? 1 : 4), '斜邊不是一股的 $2$ 倍，是 $\\sqrt{2}$ 倍。') : W(f(s[3 - p.from - p.to]!, s[p.from]!), '看成另外一條邊了。先標出每個角對面的邊。', 'misread'),
    W(`$${p.k}$`, '三邊不會一樣長，要照比例放大或縮小。', 'guess'),
    W(f(s[p.to]! * 4, s[p.from]!), '多乘了 $2$。', 'careless'),
  ];
  return list.filter((w, i) => w.text !== ok && list.findIndex((x) => x.text === w.text) === i);
}
export const PYTHAGORAS: readonly GeneratorSpec[] = [sides, special];
