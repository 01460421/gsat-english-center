/** f.math.space-basic 空間中的線與面：看圖找垂直與距離。用長方體、正方體與正四角錐，圖形全部由坐標決定。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qEq, qMul, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { TRIPLES, range, val } from './kit-b';

const SKILL = sid('f.math.space-basic');
const PYTH = sid('f.math.pythagoras');

/** 三邊與對角線都是整數的長方體。 */
const BOXES = range(24, 1).flatMap((a) => range(24, 1).flatMap((b) => range(24, 1).map((c) => [a, b, c, Math.sqrt(a * a + b * b + c * c)] as const))).filter(([, , , d]) => Number.isInteger(d));

interface Box {
  kind: 'face' | 'diag' | 'pole' | 'pyramid';
  /** 長方體的 AB、BC、AE；pole 是 PA、AB、BC；pyramid 是底邊的一半、高。 */
  a: number;
  b: number;
  c: number;
  d: number;
  /** 第 1 級問哪一條面對角線。 */
  seg?: 'AC' | 'AF' | 'BG';
}
const ABOUT = '長方體 $ABCD$-$EFGH$ 中，$ABCD$ 是底面，$E$、$F$、$G$、$H$ 依序在 $A$、$B$、$C$、$D$ 的正上方。';
const distance = defineGenerator<Box>({
  skill: SKILL,
  family: 'distance',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const [x, y, z] = r.pick(TRIPLES.slice(0, 5));
      const k = r.int(1, z < 10 ? 4 : 2);
      const [p, s] = r.shuffle([x * k, y * k]) as [number, number];
      const o = r.int(2, 20);
      const seg = r.pick(['AC', 'AF', 'BG'] as const);
      if (o === p || o === s) return null;
      const box = seg === 'AC' ? [p, s, o] : seg === 'AF' ? [p, o, s] : [o, p, s];
      return { kind: 'face', a: box[0]!, b: box[1]!, c: box[2]!, d: z * k, seg };
    }
    if (level === 3 && r.next() < 0.45) {
      const [x, y, z] = r.pick(TRIPLES);
      const k = r.int(1, z < 14 ? 3 : 1);
      const [half, h] = r.shuffle([x * k, y * k]) as [number, number];
      return { kind: 'pyramid', a: half, b: half, c: h, d: z * k };
    }
    const [a, b, c, d] = r.pick(BOXES);
    return { kind: level === 2 ? 'diag' : 'pole', a, b, c, d };
  },
  fallback: (level) => (level === 1 ? { kind: 'face', a: 3, b: 4, c: 7, d: 5, seg: 'AC' } : { kind: level === 2 ? 'diag' : 'pole', a: 2, b: 3, c: 6, d: 7 }),
  build(p) {
    const ans = q(p.d);
    if (p.kind === 'face') {
      const seg = p.seg!;
      const [u, v, un, vn, face] = seg === 'AC' ? [p.a, p.b, 'AB', 'BC', 'ABCD'] : seg === 'AF' ? [p.a, p.c, 'AB', 'BF', 'ABFE'] : [p.b, p.c, 'BC', 'CG', 'BCGF'];
      const o = seg === 'AC' ? p.c : seg === 'AF' ? p.b : p.a;
      return {
        kind: 'number',
        stem: `${ABOUT}$\\overline{AB}=${p.a}$、$\\overline{BC}=${p.b}$、$\\overline{AE}=${p.c}$。$\\overline{${seg}}$ 等於多少？`,
        answer: String(p.d),
        traps: numberTraps(ans, [
          { v: q(u + v), note: '把兩邊直接相加了。那是沿著邊走的長度，對角線是直接穿過去，會比較短。', mistake: 'concept', skill: PYTH },
          { v: q(u * u + v * v), note: '忘了開根號。', mistake: 'careless', skill: PYTH },
          { v: Number.isInteger(Math.hypot(u, o)) ? q(Math.hypot(u, o)) : null, note: `用錯邊了。$${seg}$ 在長方形 $${face}$ 上，要用這個長方形的兩邊。`, mistake: 'misread' },
        ]),
        hints: [`先在圖上找出 $${seg}$ 在哪一個面上。`, '長方形的對角線把它分成兩個直角三角形。', `直角三角形的兩股是 $\\overline{${un}}$ 和 $\\overline{${vn}}$，長度是 $${u}$ 和 $${v}$。`],
        steps: [
          { do: `$${seg}$ 是長方形 $${face}$ 的對角線，兩股是 $${u}$ 和 $${v}$`, why: `長方體的每個面都是長方形，所以 $\\angle ${un}${vn[1]!}$ 是直角。`, skill: PYTH },
          { do: `用畢氏定理，$\\overline{${seg}}=${p.d}$`, show: val(`sqrt(${u}^2+${v}^2)`, String(p.d)), why: '斜邊的平方等於兩股平方的和。', skill: PYTH },
        ],
        seconds: 40,
      };
    }
    if (p.kind === 'pyramid') {
      const side = 2 * p.a;
      const edge2 = p.d * p.d + p.a * p.a;
      return {
        kind: 'number',
        stem: `正四角錐的底面是邊長 $${side}$ 的正方形，頂點 $V$ 在底面中心 $O$ 的正上方，$\\overline{VO}=${p.c}$。$M$ 是一條底邊的中點，$\\overline{VM}$ 等於多少？`,
        answer: String(p.d),
        traps: numberTraps(ans, [
          { v: Number.isInteger(Math.hypot(side, p.c)) ? q(Math.hypot(side, p.c)) : null, note: `把 $\\overline{OM}$ 當成底邊的長了。中心到邊的中點，只有邊長的一半。`, mistake: 'concept' },
          { v: q(p.c + p.a), note: '把兩段直接相加了。$\\overline{VM}$ 是直角三角形的斜邊。', mistake: 'concept', skill: PYTH },
          { v: q(p.d * p.d), note: '忘了開根號。', mistake: 'careless', skill: PYTH },
          { v: Number.isInteger(Math.sqrt(edge2)) ? q(Math.sqrt(edge2)) : null, note: '這是側稜（頂點到底面頂點）的長，不是到邊中點的長。', mistake: 'misread' },
        ]),
        hints: ['先畫出 $V$、$O$、$M$ 三點，看它們圍成什麼三角形。', '$\\overline{VO}$ 垂直底面，所以也垂直底面上的 $\\overline{OM}$。', `$\\overline{OM}$ 是邊長的一半，長度是 $${p.a}$；接著用畢氏定理。`],
        steps: [
          { do: `中心到底邊中點的距離是邊長的一半，$\\overline{OM}=${p.a}$`, show: val(`${side}/2`, String(p.a)), why: '正方形的中心到四條邊一樣遠，兩邊加起來就是一個邊長。' },
          { do: `三角形 $VOM$ 的直角在 $O$，所以 $\\overline{VM}=${p.d}$`, show: val(`sqrt(${p.c}^2+${p.a}^2)`, String(p.d)), why: '直線垂直一個平面時，就垂直平面上每一條通過垂足的直線。', skill: PYTH },
        ],
        seconds: 80,
      };
    }
    const s2 = p.a ** 2 + p.b ** 2;
    const wrongs = numberTraps(ans, [
      { v: q(p.a + p.b + p.c), note: '把三段直接相加了。那是沿著邊走的長度，不是直線距離。', mistake: 'concept' },
      { v: q(p.d * p.d), note: '忘了開根號。', mistake: 'careless', skill: PYTH },
      ...([[p.a, p.b], [p.b, p.c], [p.a, p.c]] as const).map(([x, y]) => ({ v: Number.isInteger(Math.hypot(x, y)) ? q(Math.hypot(x, y)) : null, note: '只用了兩段，還有一個方向沒有算進去。', mistake: 'careless' as const })),
    ]);
    if (p.kind === 'diag')
      return {
        kind: 'number',
        stem: `${ABOUT}$\\overline{AB}=${p.a}$、$\\overline{BC}=${p.b}$、$\\overline{AE}=${p.c}$。$\\overline{AG}$ 等於多少？`,
        answer: String(p.d),
        traps: wrongs,
        hints: ['$A$ 在底面，$G$ 在 $C$ 的正上方。先想：在底面上從 $A$ 走到 $C$ 是哪一條線？', '分兩次用畢氏定理：先在底面求 $\\overline{AC}$，再看直立的三角形 $ACG$。', `$\\overline{AC}$ 的平方是 $${s2}$，$\\overline{CG}=${p.c}$，三角形 $ACG$ 的直角在 $C$。`],
        steps: [
          { do: `在底面上，$\\overline{AC}$ 的平方是 $${s2}$`, show: val(`${p.a}^2+${p.b}^2`, String(s2)), why: '底面是長方形，$\\angle ABC$ 是直角。先不必開根號。', skill: PYTH },
          { do: `$\\overline{CG}$ 垂直底面，所以三角形 $ACG$ 的直角在 $C$，$\\overline{AG}=${p.d}$`, show: val(`sqrt(${s2}+${p.c}^2)`, String(p.d)), why: `$\\overline{CG}=\\overline{AE}=${p.c}$。把 $\\overline{AC}$ 的平方直接代進去。`, skill: PYTH },
        ],
        seconds: 70,
      };
    return {
      kind: 'number',
      stem: `$\\overline{PA}$ 垂直平面 $ABC$，$\\overline{PA}=${p.a}$。在平面 $ABC$ 上，$\\angle ABC=90^\\circ$，$\\overline{AB}=${p.b}$、$\\overline{BC}=${p.c}$。$\\overline{PC}$ 等於多少？`,
      answer: String(p.d),
      traps: wrongs,
      hints: ['$\\overline{PA}$ 是直立的，$A$、$B$、$C$ 在同一個平面上。先畫出平面上的三角形。', '$\\overline{PA}$ 垂直這個平面，所以也垂直平面上的 $\\overline{AC}$。', `先由 $${p.b}$ 和 $${p.c}$ 求出 $\\overline{AC}$ 的平方是 $${p.b ** 2 + p.c ** 2}$，再看三角形 $PAC$。`],
      steps: [
        { do: `在平面上，$\\overline{AC}$ 的平方是 $${p.b ** 2 + p.c ** 2}$`, show: val(`${p.b}^2+${p.c}^2`, String(p.b ** 2 + p.c ** 2)), why: '$\\angle ABC$ 是直角，$\\overline{AC}$ 是斜邊。', skill: PYTH },
        { do: `三角形 $PAC$ 的直角在 $A$，所以 $\\overline{PC}=${p.d}$`, show: val(`sqrt(${p.a}^2+${p.b ** 2 + p.c ** 2})`, String(p.d)), why: '直線垂直一個平面，就垂直平面上每一條通過垂足的直線，包括 $\\overline{AC}$。', skill: PYTH },
      ],
      seconds: 90,
    };
  },
  // 放進坐標：兩點各方向差的平方和，等於候選距離的平方。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v || v.n <= 0n) return false;
    const A = [0, 0, 0];
    const to = p.kind === 'face' ? { AC: [p.a, p.b, 0], AF: [p.a, 0, p.c], BG: [0, p.b, p.c] }[p.seg!] : p.kind === 'pyramid' ? [p.a, 0, p.c] : [p.a, p.b, p.c];
    const sum = to.reduce<Q>((s, x, i) => qAdd(s, q((x - A[i]!) ** 2)), q(0));
    return qEq(qMul(v, v), sum);
  },
});

const XYZ: Readonly<Record<string, readonly [number, number, number]>> = { A: [0, 0, 0], B: [1, 0, 0], C: [1, 1, 0], D: [0, 1, 0], E: [0, 0, 1], F: [1, 0, 1], G: [1, 1, 1], H: [0, 1, 1] };
const EDGES = ['AB', 'BC', 'CD', 'DA', 'EF', 'FG', 'GH', 'HE', 'AE', 'BF', 'CG', 'DH'] as const;
const FACE_DIAG = ['AC', 'BD', 'EG', 'FH', 'AF', 'BE', 'DG', 'CH', 'BG', 'CF', 'AH', 'DE'] as const;
const SPACE_DIAG = ['AG', 'BH', 'CE', 'DF'] as const;
const REL = ['平行', '相交而且垂直', '相交但不垂直', '歪斜（不平行也不相交）'] as const;
const dirOf = (s: string): number[] => XYZ[s[1]!]!.map((x, i) => x - XYZ[s[0]!]![i]!);
const dot = (u: readonly number[], v: readonly number[]): number => u.reduce((a, x, i) => a + x * v[i]!, 0);
/** 0 平行、1 垂直相交、2 斜交、3 歪斜。 */
function relation(s: string, t: string): number {
  const [u, v] = [dirOf(s), dirOf(t)] as [number[], number[]];
  const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  if (cross.every((x) => x === 0)) return 0;
  const w = XYZ[t[0]!]!.map((x, i) => x - XYZ[s[0]!]![i]!);
  return dot(cross, w) !== 0 ? 3 : dot(u, v) === 0 ? 1 : 2;
}
interface Lines {
  s: string;
  t: string;
}
const kindOf = (x: string): string => ((EDGES as readonly string[]).includes(x) ? '稜' : (FACE_DIAG as readonly string[]).includes(x) ? '面上的對角線' : '通過中心的對角線');
const lineRelation = defineGenerator<Lines>({
  skill: SKILL,
  family: 'line-relation',
  version: 1,
  source: 'calc',
  draw(r, level) {
    // 先抽關係再抽線，四種答案才不會偏向歪斜。
    const want = r.pick(level === 1 ? [0, 1, 3] : [0, 1, 2, 3]);
    const s = r.pick(level === 3 ? FACE_DIAG : EDGES);
    const t = r.pick<string>(level === 1 ? EDGES : [...FACE_DIAG, ...SPACE_DIAG]);
    return s === t || relation(s, t) !== want ? null : { s, t };
  },
  fallback: (level) => (level === 1 ? { s: 'AB', t: 'CG' } : level === 2 ? { s: 'AE', t: 'BD' } : { s: 'AC', t: 'FH' }),
  build(p, level) {
    const k = relation(p.s, p.t);
    const shared = [...p.s].find((c) => p.t.includes(c));
    const [u, v] = [dirOf(p.s), dirOf(p.t)] as [number[], number[]];
    const d = dot(u, v);
    const what = `$${p.s}$ 是${kindOf(p.s)}，$${p.t}$ 是${kindOf(p.t)}`;
    const meet = shared ? `兩條線都通過 $${shared}$` : k === 0 ? '兩條線的方向相同' : k === 3 ? '兩條線不在同一個平面上，延長也碰不到' : '兩條線相交在中間的一點';
    const angle = d === 0 ? '方向互相垂直' : '夾角不是直角';
    const lens = [dot(u, u), dot(v, v)] as const;
    const far = u.map((x, i) => x - v[i]!);
    const gap = dot(far, far);
    const sum = u.map((x, i) => x + v[i]!);
    const near = Math.min(gap, dot(sum, sum));
    const steps: Step[] = [
      { do: `先看有沒有公共點或同方向：${what}，${meet}`, why: k === 3 ? '不平行又不相交的兩條直線，叫做歪斜線。' : k === 0 ? '其中一條平移之後，會和另一條重合。' : '有公共點，又不是同一條線，就是相交。' },
      k === 3
        ? { do: `再看方向：把兩條線移到從同一點出發，終點的距離平方最小是 $${near}$，不是 0，方向不同，所以不平行。兩線的關係是：${REL[3]}`, show: { l: String(near), op: '>', r: '0' }, why: '用每邊長 $1$ 的正方體來量。既不相交又不平行，只剩下這一種。' }
        : k === 0
          ? { do: `用每邊長 $1$ 的正方體量，兩段一樣長、方向也相同，所以兩線的關係是：${REL[0]}`, show: val(String(lens[0]), String(lens[1])), why: '兩邊的平方相同，平移就會重合。' }
          : {
              do: `用每邊長 $1$ 的正方體檢查夾角：把兩條線移到從同一點出發，兩邊的平方是 $${lens[0]}$ 和 $${lens[1]}$，第三邊的平方是 $${gap}$，${d === 0 ? '符合畢氏定理' : '不符合畢氏定理'}。兩線的關係是：${REL[k]!}`,
              show: { l: `${lens[0]}+${lens[1]}`, op: d === 0 ? '=' : '!=', r: String(gap) },
              why: '三邊的平方有「兩個加起來等於第三個」，那個角才是直角。',
              skill: PYTH,
            },
    ];
    const note = (i: number): string => {
      if (i === 0) return `平行的兩條線方向要相同，$${p.s}$ 和 $${p.t}$ 的方向不同。`;
      if (i === 3) return k === 0 ? '它們方向相同，在同一個平面上，所以是平行，不是歪斜。' : `${meet}，所以是相交，不是歪斜。`;
      if (k === 3) return `它們碰不到。${d === 0 ? '方向雖然互相垂直，但沒有交點，不能說相交。' : '看起來交叉，是因為把立體畫在平面上。'}`;
      if (k === 0) return '方向相同又不重合，延長也不會相交。';
      return i === 1 ? '有交點沒錯，但這兩個方向的夾角不是直角。用邊長檢查畢氏定理就知道。' : '有交點沒錯，而且這兩個方向互相垂直。用邊長檢查畢氏定理就知道。';
    };
    return {
      kind: 'single',
      stem: `正方體 $ABCD$-$EFGH$ 中，$ABCD$ 是底面，$E$、$F$、$G$、$H$ 依序在 $A$、$B$、$C$、$D$ 的正上方。直線 $${p.s}$ 和直線 $${p.t}$ 是什麼關係？`,
      correct: { text: REL[k]!, note: `${meet}；${k === 0 ? '其中一條平移就會和另一條重合' : k === 3 ? '也不平行' : angle}。` },
      wrong: range(4)
        .filter((i) => i !== k)
        .map((i) => ({ text: REL[i]!, note: note(i), mistake: 'concept' as const })),
      hints: ['先畫一個正方體，把兩條線描粗，看有沒有公共點。', '沒有公共點時，再看方向一不一樣：一樣是一種，不一樣是另一種。', shared ? `它們都通過 $${shared}$。接著只差看夾角是不是直角。` : level === 1 ? '把其中一條往另一條平移，看會不會重合。' : '想像把兩條線都延長；畫在紙上交叉，不代表真的碰到。'],
      steps,
      seconds: level === 1 ? 30 : level === 2 ? 45 : 60,
    };
  },
  // 不用外積：平行＝方向相同或相反；相交＝有公共的端點或中點；垂直＝兩方向的和與差一樣長。
  judge(p, candidate) {
    const [u, v] = [dirOf(p.s), dirOf(p.t)] as [number[], number[]];
    const plus = u.map((x, i) => x + v[i]!);
    const minus = u.map((x, i) => x - v[i]!);
    const zero = (w: number[]): boolean => w.every((x) => x === 0);
    const marks = (s: string): string[] => [XYZ[s[0]!]!, XYZ[s[1]!]!, XYZ[s[0]!]!.map((x, i) => (x + XYZ[s[1]!]![i]!) / 2)].map((x) => x.join());
    const touch = marks(p.s).some((x) => marks(p.t).includes(x));
    const k = zero(plus) || zero(minus) ? 0 : !touch ? 3 : dot(plus, plus) === dot(minus, minus) ? 1 : 2;
    return REL[k] === candidate;
  },
});

export const SPACE_BASIC: readonly GeneratorSpec[] = [distance, lineRelation];
