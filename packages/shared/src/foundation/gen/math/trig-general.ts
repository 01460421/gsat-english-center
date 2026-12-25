/** f.math.trig-general 廣義角與坐標上的三角比。 */
import { exprTex } from '../../expr';
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qEq, qMul, qNeg, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { TRIPLES, close, pn, ratioClaim, tex, texNum, val } from './kit-b';

const SKILL = sid('f.math.trig-general');
const PYTH = sid('f.math.pythagoras');
const RATIO = sid('f.math.trig-ratio');
type Fn = 'sin' | 'cos' | 'tan';
const FNS: readonly Fn[] = ['sin', 'cos', 'tan'];
const QUAD = ['第一象限', '第二象限', '第三象限', '第四象限'] as const;
const SIGN: ReadonlyArray<readonly [number, number]> = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const DEF: Record<Fn, string> = { sin: '\\dfrac{y}{r}', cos: '\\dfrac{x}{r}', tan: '\\dfrac{y}{x}' };

interface Point {
  x: number;
  y: number;
  r: number;
  fn: Fn;
  given?: Fn;
}
const value = (p: Point, f: Fn): Q => (f === 'sin' ? q(p.y, p.r) : f === 'cos' ? q(p.x, p.r) : q(p.y, p.x));
const parts = (p: Point, f: Fn): readonly [number, number] => (f === 'sin' ? [p.y, p.r] : f === 'cos' ? [p.x, p.r] : [p.y, p.x]);
const quadOf = (p: Point): number => SIGN.findIndex(([a, b]) => a === Math.sign(p.x) && b === Math.sign(p.y));
const pointRatio = defineGenerator<Point>({
  skill: SKILL,
  family: 'point-ratio',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [a, b, c] = r.pick(TRIPLES);
    const flip = r.next() < 0.5;
    const k = level === 3 ? 1 : r.int(1, c > 30 ? 2 : c > 13 ? 4 : 8);
    // 第 1 級只在第一、第二象限；第 3 級不放第一象限，正負號一定要判斷。
    const [sx, sy] = SIGN[level === 1 ? r.int(0, 1) : r.int(1, 3)]!;
    const p: Point = { x: sx * (flip ? b : a) * k, y: sy * (flip ? a : b) * k, r: c * k, fn: r.pick(FNS) };
    return level === 3 ? { ...p, given: r.pick(FNS.filter((f) => f !== p.fn)) } : p;
  },
  fallback: (level) => ({ x: -3, y: 4, r: 5, fn: 'cos', ...(level === 3 && { given: 'sin' as const }) }),
  build(p, level) {
    const ans = value(p, p.fn);
    const k = quadOf(p);
    const [n, d] = parts(p, p.fn);
    const g = p.given && exprTex(qText(value(p, p.given)));
    const missing = p.given === 'sin' ? 'x' : p.given === 'cos' ? 'y' : 'r';
    const steps: Step[] = [];
    if (p.given)
      steps.push({
        do: `在終邊上取一點，讓 $\\${p.given}\\theta=${g}$：${p.given === 'sin' ? `$y=${p.y}$、$r=${p.r}$` : p.given === 'cos' ? `$x=${p.x}$、$r=${p.r}$` : `$x=${p.x}$、$y=${p.y}$`}`,
        why: `${QUAD[k]}的點，$x$ 是${p.x > 0 ? '正' : '負'}的、$y$ 是${p.y > 0 ? '正' : '負'}的；$r$ 是距離，永遠是正的。`,
      });
    if (missing === 'r') steps.push({ do: `求 $r$，也就是點到原點的距離，是 $${p.r}$`, show: val(`sqrt(${pn(p.x)}^2+${pn(p.y)}^2)`, String(p.r)), why: '距離用畢氏定理算，開根號取正的。', skill: PYTH });
    else {
      const [v, o] = missing === 'x' ? [p.x, p.y] : [p.y, p.x];
      steps.push({ do: `求 $${missing}$：長度是 $${Math.abs(v)}$，再看象限決定正負，所以 $${missing}=${v}$`, show: val(`sqrt(${p.r}^2-${pn(o)}^2)`, String(Math.abs(v))), why: `在${QUAD[k]}，$${missing}$ 是${v > 0 ? '正' : '負'}的。`, skill: PYTH });
    }
    // 分母是負數（tan）時，先寫成分數值再給最簡。
    const [nn, dd] = d < 0 ? [-n, -d] : [n, d];
    steps.push({ do: `$\\${p.fn}\\theta=${DEF[p.fn]}$，代入得到 $${exprTex(qText(ans))}$`, show: d < 0 && nn !== 0 ? val(`${pn(n)}/${pn(d)}`, qText(ans)) : ratioClaim(nn, dd), why: '用坐標的定義，正負號直接跟著 $x$、$y$ 走。' });
    return {
      kind: 'number',
      stem: p.given
        ? `$\\theta$ 的終邊在${QUAD[k]}，$\\${p.given}\\theta=${g}$。$\\${p.fn}\\theta$ 等於多少？（可以填分數）`
        : `標準位置角 $\\theta$ 的終邊通過點 $P(${p.x},\\ ${p.y})$${level === 1 ? `，$P$ 到原點的距離是 $${p.r}$` : ''}。$\\${p.fn}\\theta$ 等於多少？（可以填分數）`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: qNeg(ans), note: `大小對，正負號反了。終邊在${QUAD[k]}，先寫出 $x$、$y$ 的正負再代。`, mistake: 'concept' },
        ...(p.fn === 'tan' ? [{ v: q(p.x, p.y), note: '上下放反了，$\\tan\\theta$ 是 $\\dfrac{y}{x}$。', mistake: 'concept' as const }] : [{ v: value(p, p.fn === 'sin' ? 'cos' : 'sin'), note: `用錯坐標了。$\\${p.fn}\\theta$ 的分子是 $${p.fn === 'sin' ? 'y' : 'x'}$。`, mistake: 'concept' as const }]),
        ...(p.fn === 'tan' ? [] : [{ v: q(p.r, p.fn === 'sin' ? p.y : p.x), note: '分子和分母放反了，$r$ 要在分母。', mistake: 'concept' as const }, { v: value(p, 'tan'), note: '這是 $\\tan\\theta$。$\\sin$、$\\cos$ 的分母是 $r$。', mistake: 'concept' as const }]),
        { v: qNeg(value(p, p.fn === 'sin' ? 'cos' : 'sin')), note: `坐標用錯，正負號也反了。先寫出 $x$、$y$、$r$ 各是多少，再代 $\\${p.fn}\\theta=${DEF[p.fn]}$。`, mistake: 'concept' },
      ]),
      hints: [
        p.given ? '先看終邊在哪一個象限，$x$、$y$ 各是正還是負。' : '先看 $P$ 的兩個坐標各是正還是負。',
        `用坐標的定義：$\\${p.fn}\\theta=${DEF[p.fn]}$，$r$ 是點到原點的距離。`,
        p.given ? `取好點之後，還沒知道的長度用畢氏定理算出來是 $${Math.abs(missing === 'x' ? p.x : missing === 'y' ? p.y : p.r)}$，再決定正負。` : `$r$ 是 $${p.r}$，接著把坐標連同正負號一起代進去。`,
      ],
      steps,
      seconds: level === 1 ? 35 : level === 2 ? 50 : 75,
    };
  },
  // 候選值要滿足平方關係，而且正負號要和象限相同。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v || v.n === 0n) return false;
    const sign = p.fn === 'sin' ? p.y : p.fn === 'cos' ? p.x : p.x * p.y;
    if (v.n > 0n !== sign > 0) return false;
    const sq = qMul(v, v);
    const of = (a: number, b: number): Q => qMul(q(a, b), q(a, b));
    return p.fn === 'tan' ? qEq(qAdd(sq, q(1)), of(p.r, p.x)) : qEq(qAdd(sq, of(p.fn === 'sin' ? p.x : p.y, p.r)), q(1));
  },
});

const EXACT: Record<Fn, Record<number, string>> = {
  sin: { 0: '0', 30: '1/2', 45: 'sqrt(2)/2', 60: 'sqrt(3)/2', 90: '1' },
  cos: { 0: '1', 30: 'sqrt(3)/2', 45: 'sqrt(2)/2', 60: '1/2', 90: '0' },
  tan: { 0: '0', 30: 'sqrt(3)/3', 45: '1', 60: 'sqrt(3)' },
};
interface Angle {
  deg: number;
  fn: Fn;
}
const reduce = (deg: number): number => ((deg % 360) + 360) % 360;
const specialValue = defineGenerator<Angle>({
  skill: SKILL,
  family: 'special-value',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const all = level === 1 ? [90, 120, 135, 150, 180] : [210, 225, 240, 270, 300, 315, 330];
    const base = level === 3 ? r.pick([0, 90, 180, 30, 45, 60, 120, 135, 150, ...all]) : r.pick(all);
    const deg = level === 3 ? base + 360 * r.pick([-2, -1, 1, 2]) : base;
    const fn = r.pick(FNS);
    return fn === 'tan' && reduce(deg) % 180 === 90 ? null : { deg, fn };
  },
  fallback: (level) => (level === 1 ? { deg: 150, fn: 'cos' } : level === 2 ? { deg: 240, fn: 'sin' } : { deg: -45, fn: 'cos' }),
  build(p, level) {
    const d = reduce(p.deg);
    const axis = d % 90 === 0;
    const k = Math.floor(d / 90);
    // 參考角：終邊和 x 軸夾的銳角。
    const ref = d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d;
    const [sx, sy] = axis ? ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[k]! : SIGN[k]!;
    const s = p.fn === 'sin' ? sy : p.fn === 'cos' ? sx : sx * sy;
    const size = EXACT[p.fn][ref]!;
    const flip = (e: string, sign: number): string => (e === '0' || sign > 0 ? e : `-${e}`);
    const ans = s === 0 ? '0' : flip(size, s);
    const f = `\\${p.fn}`;
    const shownAngle = p.deg < 0 ? `(${p.deg}^\\circ)` : `${p.deg}^\\circ`;
    const steps: Step[] = [];
    if (p.deg !== d) steps.push({ do: `$${p.deg}^\\circ$ 和 $${d}^\\circ$ 的終邊相同`, show: val(`${p.deg}${p.deg < 0 ? '+' : '-'}360*${Math.abs((p.deg - d) / 360)}`, String(d)), why: '多轉或少轉整圈，終邊停在同一個位置，三角比就一樣。' });
    const at = `(${sx},\\ ${sy})$`;
    let wrong: DraftOption[];
    if (axis) {
      steps.push({ do: `$${d}^\\circ$ 的終邊在坐標軸上，在單位圓上的點是 $${at}，所以 $${f} ${shownAngle}=${exprTex(ans)}$`, show: val(`${p.fn}(${p.deg})`, ans), why: `$r=1$ 時，$\\cos$ 就是 $x$ 坐標，$\\sin$ 就是 $y$ 坐標，$\\tan$ 是 $\\dfrac{y}{x}$。` });
      wrong = (['0', '1', '-1', '1/2'] as const).map((e) => ({
        text: tex(e),
        note: e === '1/2' ? `$\\dfrac{1}{2}$ 是 $30^\\circ$ 或 $60^\\circ$ 那一類的值；終邊在坐標軸上時，坐標只會是 $0$、$1$ 或 $-1$。` : `終邊上的點是 $${at}。再看一次 $${f}$ 要用哪一個坐標。`,
        mistake: 'concept' as const,
      }));
    } else {
      const co = EXACT[p.fn === 'tan' ? 'tan' : p.fn][90 - ref]!;
      const other = p.fn === 'tan' ? EXACT.sin[ref]! : EXACT.tan[ref]!;
      steps.push({ do: `終邊在${QUAD[k]}，和 $x$ 軸夾 $${ref}^\\circ$，所以大小和 $${f} ${ref}^\\circ$ 一樣`, show: val(`abs(${p.fn}(${p.deg}))`, `${p.fn}(${ref})`), why: '把終邊上的點對坐標軸翻回第一象限（第三象限要翻兩次），長度都沒有變。' });
      steps.push({ do: `在${QUAD[k]}，$${f}$ 是${s > 0 ? '正' : '負'}的，所以 $${f} ${shownAngle}=${exprTex(ans)}$`, show: val(`${p.fn}(${p.deg})`, ans), why: p.fn === 'sin' ? '$\\sin$ 的正負看 $y$ 坐標。' : p.fn === 'cos' ? '$\\cos$ 的正負看 $x$ 坐標。' : '$\\tan$ 的正負看 $x$、$y$ 是同號還是異號。' });
      wrong = [
        { text: tex(flip(size, -s)), note: `大小對，正負號反了。在${QUAD[k]}，$${f}$ 是${s > 0 ? '正' : '負'}的。`, mistake: 'concept' },
        { text: tex(flip(co, s)), note: `正負號對，但把 $${ref}^\\circ$ 看成 $${90 - ref}^\\circ$ 了。夾角要從 $x$ 軸量，不是從 $y$ 軸量。`, mistake: 'concept', skill: RATIO },
        { text: tex(flip(co, -s)), note: '夾角和正負號都要再看一次：從 $x$ 軸量夾角，再看象限。', mistake: 'concept', skill: RATIO },
        { text: tex(flip(other, s)), note: `用成別的三角比了。$${f}$ 是 $${DEF[p.fn]}$。`, mistake: 'concept', skill: RATIO },
        { text: tex(flip(other, -s)), note: `用成別的三角比，正負號也不對。$${f}$ 是 $${DEF[p.fn]}$。`, mistake: 'concept', skill: RATIO },
      ];
    }
    return {
      kind: 'single',
      stem: `$${f} ${shownAngle}$ 等於多少？`,
      correct: { text: tex(ans), note: axis ? `終邊上的點是 $${at}，直接讀坐標。` : `終邊在${QUAD[k]}，和 $x$ 軸夾 $${ref}^\\circ$，大小與正負都對。` },
      wrong,
      hints: [
        level === 3 ? '先加或減幾圈 $360^\\circ$，換成 $0^\\circ$ 到 $360^\\circ$ 之間的角。' : '先畫出這個角的終邊停在哪裡。',
        axis ? '終邊在坐標軸上時，取單位圓上的那一點，直接讀坐標。' : '先看終邊和 $x$ 軸夾幾度決定大小，再看象限決定正負。',
        axis ? `終邊和 $${d}^\\circ$ 一樣，把那一點的坐標寫出來就好。` : `終邊在${QUAD[k]}，和 $x$ 軸夾 $${ref}^\\circ$；接著只差判斷正負。`,
      ],
      steps,
      seconds: level === 1 ? 35 : level === 2 ? 40 : 55,
    };
  },
  judge: (p, candidate) => close(texNum(candidate), Math.round(Math[p.fn]((p.deg * Math.PI) / 180) * 1e12) / 1e12),
});

interface Where {
  deg?: number;
  /** 第 3 級：兩個三角比的正負。 */
  a?: readonly [Fn, number];
  b?: readonly [Fn, number];
}
const signOf = (f: Fn, k: number): number => (f === 'sin' ? SIGN[k]![1] : f === 'cos' ? SIGN[k]![0] : SIGN[k]![0] * SIGN[k]![1]);
const whichQuadrant = defineGenerator<Where>({
  skill: SKILL,
  family: 'which-quadrant',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 3) {
      const k = r.int(0, 3);
      const [f, g] = r.shuffle(FNS);
      return { a: [f!, signOf(f!, k)], b: [g!, signOf(g!, k)] };
    }
    const deg = level === 1 ? r.int(1, 359) : r.pick([r.int(-719, -1), r.int(361, 1079)]);
    return deg % 90 === 0 ? null : { deg };
  },
  fallback: (level) => (level === 1 ? { deg: 200 } : level === 2 ? { deg: -100 } : { a: ['sin', -1], b: ['tan', 1] }),
  build(p, level) {
    const word = (s: number): string => (s > 0 ? '>0' : '<0');
    if (p.a && p.b) {
      const [a, b] = [p.a, p.b];
      const good = (x: readonly [Fn, number]): number[] => [0, 1, 2, 3].filter((i) => signOf(x[0], i) === x[1]);
      const k = good(a).find((i) => good(b).includes(i))!;
      const say = (x: readonly [Fn, number]): string => `$\\${x[0]}\\theta${word(x[1])}$`;
      const [sx, sy] = SIGN[k]!;
      return {
        kind: 'single',
        stem: `已知 ${say(a)}，而且 ${say(b)}。$\\theta$ 的終邊在哪一個象限？`,
        correct: { text: QUAD[k]!, note: `只有${QUAD[k]}同時符合兩個條件。` },
        wrong: [0, 1, 2, 3]
          .filter((i) => i !== k)
          .map((i) => {
            const bad = signOf(a[0], i) !== a[1] ? a : b;
            return { text: QUAD[i]!, note: `在${QUAD[i]}，$\\${bad[0]}\\theta$ 是${signOf(bad[0], i) > 0 ? '正' : '負'}的，和條件 ${say(bad)} 不合。`, mistake: 'concept' as const };
          }),
        hints: ['兩個條件分開看，先各自找出哪些象限可以。', '$\\sin$ 看 $y$ 的正負，$\\cos$ 看 $x$ 的正負，$\\tan$ 看 $x$、$y$ 是不是同號。', '第一個條件會刪掉兩個象限；剩下的兩個，各取一點試試看第二個條件。'],
        steps: [
          { do: `由 ${say(a)}，留下${good(a).map((i) => QUAD[i]).join('和')}`, why: '先看一個條件，刪掉不可能的象限。' },
          { do: `由 ${say(b)}，只剩下${QUAD[k]}`, show: val(b[0] === 'tan' ? `${pn(sy)}/${pn(sx)}` : `${b[0] === 'sin' ? sy : sx}/1`, String(signOf(b[0], k))), why: `在${QUAD[k]}取坐標大小都是 $1$ 的點 $(${sx},\\ ${sy})$ 檢查正負，兩個條件都符合。` },
        ],
        seconds: 45,
      };
    }
    const deg = p.deg!;
    const d = reduce(deg);
    const k = Math.floor(d / 90);
    const steps: Step[] = [];
    if (level === 2) steps.push({ do: `換成 $0^\\circ$ 到 $360^\\circ$ 之間的角，是 $${d}^\\circ$`, show: val(`${deg}${deg < 0 ? '+' : '-'}360*${Math.abs((deg - d) / 360)}`, String(d)), why: '加減整圈，終邊不變。' });
    steps.push({ do: `$${d}^\\circ$ 在 $${90 * k}^\\circ$ 和 $${90 * (k + 1)}^\\circ$ 之間，所以在${QUAD[k]}`, show: { l: String(d), op: '<', r: String(90 * (k + 1)) }, why: '從 $x$ 軸正向逆時針轉，每 $90^\\circ$ 換一個象限。' });
    const mirror = Math.floor(reduce(-deg) / 90);
    return {
      kind: 'single',
      stem: `$${deg}^\\circ$ 角放在標準位置，終邊在哪一個象限？`,
      correct: { text: QUAD[k]!, note: `終邊和 $${d}^\\circ$ 相同。` },
      wrong: [0, 1, 2, 3]
        .filter((i) => i !== k)
        .map((i) => ({
          text: QUAD[i]!,
          note: i === mirror ? '這是往反方向轉的結果。正的角逆時針轉，負的角順時針轉。' : `${QUAD[i]}的角（換到一圈以內）在 $${90 * i}^\\circ$ 和 $${90 * (i + 1)}^\\circ$ 之間，這裡是 $${d}^\\circ$。`,
          mistake: 'concept' as const,
        })),
      hints: [level === 1 ? '從 $x$ 軸的正向開始，逆時針轉。' : deg < 0 ? '負的角是順時針轉。先加幾圈，變成正的。' : '這個角超過一圈了，先減掉整圈。', '每轉 $90^\\circ$ 換一個象限，分界是 $90^\\circ$、$180^\\circ$、$270^\\circ$。', level === 1 ? `比一比 $${deg}^\\circ$ 夾在哪兩個分界之間。` : `換算後是 $${d}^\\circ$，看它夾在哪兩個分界之間。`],
      steps,
      seconds: level === 1 ? 20 : 35,
    };
  },
  // 取終邊上的點，直接看坐標的正負。
  judge(p, candidate) {
    const k = QUAD.indexOf(candidate as (typeof QUAD)[number]);
    if (k < 0) return false;
    const [sx, sy] = SIGN[k]!;
    if (p.deg !== undefined) {
      const t = (p.deg * Math.PI) / 180;
      return Math.sign(Math.cos(t)) === sx && Math.sign(Math.sin(t)) === sy;
    }
    const mid = (45 + 90 * k) * (Math.PI / 180);
    return [p.a!, p.b!].every(([f, s]) => Math.sign(Math[f](mid)) === s);
  },
});

export const TRIG_GENERAL: readonly GeneratorSpec[] = [pointRatio, specialValue, whichQuadrant];
