/** f.phy.components 把斜的向量分解與合成。只用題目給的 sin、cos，數值都是有限小數。 */
import type { GeneratorSpec } from '../../generator';
import type { Step } from '../../types';
import { sid } from '../util';
import { PHY, U, calc, lv, neg, numberFamily, say } from './kit';

const SKILL = PHY.components;
const TRIG = sid('f.math.trig-ratio');

/** 題目給的角度與近似值。 */
const ANGLES = [
  { deg: 37, sin: '0.6', cos: '0.8' },
  { deg: 53, sin: '0.8', cos: '0.6' },
] as const;
type Angle = (typeof ANGLES)[number];
const given = (a: Angle): string => `（取 $\\sin${a.deg}^\\circ=${a.sin}$，$\\cos${a.deg}^\\circ=${a.cos}$）`;

interface Split {
  F: number;
  a: Angle;
  ask: 'x' | 'y';
}
interface Slope {
  W: number;
  a: Angle;
  /** along 沿斜面往下、press 垂直斜面。 */
  ask: 'along' | 'press';
}
interface Lift {
  W: number;
  F: number;
  a: Angle;
}
const split = numberFamily(SKILL, 'split', {
  1: lv<Split>({
    draw: (r) => ({ F: r.int(2, 60) * 5, a: r.pick(ANGLES), ask: r.pick(['x', 'y'] as const) }),
    fallback: { F: 50, a: ANGLES[0], ask: 'x' },
    ans: (p) => `${p.F}*${p.ask === 'x' ? p.a.cos : p.a.sin}`,
    stem: (p) => `一條繩子以 $${p.F}\\ ${U.N}$ 的力斜向上拉箱子，繩子和**水平地面**的夾角是 $${p.a.deg}^\\circ$。這個力的${p.ask === 'x' ? '水平' : '鉛直'}分量是多少 $${U.N}$？${given(p.a)}`,
    hints: (p) => ['畫一個直角三角形，斜邊就是拉力。', '貼著夾角的那一邊用 cos，夾角對面的那一邊用 sin。', p.ask === 'x' ? '夾角是和水平面的夾角，水平邊貼著它。' : '夾角是和水平面的夾角，鉛直邊在它的對面。'],
    steps: (p) => [
      say(p.ask === 'x' ? '水平邊貼著夾角，用 cos' : '鉛直邊在夾角對面，用 sin', '先看要的那一邊和夾角的位置，再決定用哪一個。', TRIG),
      calc('拉力乘以這個比值', `${p.F}*${p.ask === 'x' ? p.a.cos : p.a.sin}`, U.N, '拉力是斜邊，分量就是斜邊乘以比值。'),
    ],
    traps: (p) => [
      [`${p.F}*${p.ask === 'x' ? p.a.sin : p.a.cos}`, 'sin 和 cos 用反了。先在圖上看要的那一邊有沒有貼著夾角。', 'concept', TRIG],
      [`${p.F}/${p.ask === 'x' ? p.a.cos : p.a.sin}`, '用除的了。分量一定比原來的力小。', 'concept'],
      [String(p.F), '直接用了整個拉力。斜的力只有一部分作用在這個方向。', 'concept'],
    ],
    verify: (p) => [`x/${p.F}`, p.ask === 'x' ? p.a.cos : p.a.sin],
    seconds: 40,
  }),
  2: lv<Slope>({
    draw: (r) => ({ W: r.int(2, 80) * 5, a: r.pick(ANGLES), ask: r.pick(['along', 'press'] as const) }),
    fallback: { W: 100, a: ANGLES[0], ask: 'along' },
    ans: (p) => `${p.W}*${p.ask === 'along' ? p.a.sin : p.a.cos}`,
    stem: (p) => `重 $${p.W}\\ ${U.N}$ 的箱子放在和水平面夾 $${p.a.deg}^\\circ$ 的斜面上。重力${p.ask === 'along' ? '沿著斜面往下' : '垂直壓向斜面'}的分量是多少 $${U.N}$？${given(p.a)}`,
    hints: (p) => ['重力朝正下方，把它拆成「沿斜面」和「垂直斜面」兩個方向。', `重力和「垂直斜面」的方向，夾角剛好也是 $${p.a.deg}^\\circ$。`, p.ask === 'along' ? '沿斜面的分量在這個夾角的對面。用極端情況檢查：斜面越陡，它越大。' : '垂直斜面的分量貼著這個夾角。用極端情況檢查：斜面越平，它越大。'],
    steps: (p) => [
      say(p.ask === 'along' ? '沿斜面的分量在夾角對面，用 sin' : '垂直斜面的分量貼著夾角，用 cos', '重力是斜邊；斜面放平時沿斜面的分量要變成 0，這樣可以檢查有沒有選對。', TRIG),
      calc('重量乘以這個比值', `${p.W}*${p.ask === 'along' ? p.a.sin : p.a.cos}`, U.N, '斜邊乘以比值就是分量。'),
    ],
    traps: (p) => [
      [`${p.W}*${p.ask === 'along' ? p.a.cos : p.a.sin}`, 'sin 和 cos 用反了。想像斜面放平：沿斜面的分量應該變成 0。', 'concept', TRIG],
      [String(p.W), '這是整個重力，不是其中一個方向的分量。', 'concept'],
    ],
    verify: (p) => [`x/${p.W}`, p.ask === 'along' ? p.a.sin : p.a.cos],
    seconds: 55,
  }),
  3: lv<Lift>({
    draw(r) {
      const p = { W: r.int(4, 60) * 5, F: r.int(1, 30) * 5, a: r.pick(ANGLES) };
      return p.F * Number(p.a.sin) < p.W ? p : null;
    },
    fallback: { W: 100, F: 50, a: ANGLES[0] },
    ans: (p) => `${p.W}-${p.F}*${p.a.sin}`,
    stem: (p) => `重 $${p.W}\\ ${U.N}$ 的箱子放在水平地面上，有人用 $${p.F}\\ ${U.N}$ 的力斜向**上**拉它，拉力和水平面夾 $${p.a.deg}^\\circ$，箱子沒有離開地面。地面給箱子的正向力是多少 $${U.N}$？${given(p.a)}`,
    hints: () => ['先只看鉛直方向：有哪些力？', '往上的有兩個：正向力，和拉力往上的分量。它們合起來抵銷重力。', '先算拉力往上的分量，再從重量裡扣掉。'],
    steps: (p) => [
      calc('拉力往上的分量', `${p.F}*${p.a.sin}`, U.N, '鉛直邊在夾角對面，用 sin。', TRIG),
      calc('從重量扣掉它', `${p.W}-${p.F}*${p.a.sin}`, U.N, '鉛直方向沒有加速，往上的力合起來等於重力。', PHY.forces),
    ],
    traps: (p) => [
      [String(p.W), '拉力有一部分往上，幫地面分擔了，正向力會比重量小。', 'concept', PHY.forces],
      [`${p.W}-${p.F}`, '拉力是斜的，只有往上的分量幫忙。', 'concept'],
      [`${p.W}+${p.F}*${p.a.sin}`, '拉力是斜向上，不是往下壓，要用減的。', 'misread'],
      [`${p.W}-${p.F}*${p.a.cos}`, '用成水平分量了。鉛直邊在夾角對面。', 'concept', TRIG],
    ],
    verify: (p) => [`x+${p.F}*${p.a.sin}`, String(p.W)],
    seconds: 80,
  }),
});

const TRIPLES = [
  [3, 4, 5],
  [5, 12, 13],
  [8, 15, 17],
  [7, 24, 25],
  [20, 21, 29],
] as const;
interface Perp {
  a: number;
  b: number;
  c: number;
  dirs: [string, string];
}
interface ThreeWay extends Perp {
  /** 反方向的那一個力。 */
  back: number;
}
interface Sum {
  u: [number, number];
  v: [number, number];
  c: number;
}
const hyp = (a: number, b: number, c: number, unit: string): Step[] => [
  calc('兩個方向各自平方，再相加', `${a}^2+${b}^2`, '', '兩個方向互相垂直，用畢氏定理。', PHY.pythagoras),
  { do: '開根號', show: { l: `sqrt(${a * a + b * b})`, op: '=', r: String(c), unit }, why: '合成的向量是直角三角形的斜邊。' },
];
const DIRS: ReadonlyArray<[string, string]> = [
  ['東', '北'],
  ['西', '北'],
  ['東', '南'],
  ['西', '南'],
];
const opposite = (d: string): string => ({ 東: '西', 西: '東', 南: '北', 北: '南' })[d] ?? d;
const combine = numberFamily(SKILL, 'combine', {
  1: lv<Perp>({
    draw(r) {
      const [a, b, c] = r.pick(TRIPLES);
      const k = r.int(1, 12);
      const dirs = r.pick(DIRS);
      return r.next() < 0.5 ? { a: a * k, b: b * k, c: c * k, dirs } : { a: b * k, b: a * k, c: c * k, dirs };
    },
    fallback: { a: 30, b: 40, c: 50, dirs: ['東', '北'] },
    ans: (p) => String(p.c),
    stem: (p) => `一個物體同時受到向${p.dirs[0]} $${p.a}\\ ${U.N}$ 和向${p.dirs[1]} $${p.b}\\ ${U.N}$ 的兩個力。這兩個力的合力大小是多少 $${U.N}$？`,
    hints: () => ['畫出這兩個力，它們的夾角是幾度？', '兩個互相垂直的向量，頭尾相接會和合力圍成直角三角形。', '用畢氏定理：兩個力各自平方、相加、再開根號。'],
    steps: (p) => hyp(p.a, p.b, p.c, U.N),
    traps: (p) => [
      [`${p.a}+${p.b}`, '方向不同的力不能直接把大小相加。', 'concept'],
      [`abs(${p.a}-${p.b})`, '方向相反才用減的，這裡是互相垂直。', 'concept'],
      [`${p.a}^2+${p.b}^2`, '還沒開根號。', 'careless'],
    ],
    verify: (p) => ['x*abs(x)', `${p.a}^2+${p.b}^2`],
    seconds: 45,
  }),
  2: lv<ThreeWay>({
    draw(r) {
      const [a, b, c] = r.pick(TRIPLES);
      const k = r.int(1, 8);
      const dirs = r.pick(DIRS);
      const flip = r.next() < 0.5;
      return { a: (flip ? b : a) * k, b: (flip ? a : b) * k, c: c * k, dirs, back: r.int(1, 30) };
    },
    fallback: { a: 30, b: 40, c: 50, dirs: ['東', '北'], back: 10 },
    ans: (p) => String(p.c),
    stem: (p) => `一個物體同時受到三個水平力：向${p.dirs[0]} $${p.a + p.back}\\ ${U.N}$、向${opposite(p.dirs[0])} $${p.back}\\ ${U.N}$、向${p.dirs[1]} $${p.b}\\ ${U.N}$。合力大小是多少 $${U.N}$？`,
    hints: () => ['先找出在同一條直線上的兩個力。', '同一條直線、方向相反的兩個力先相減，剩下兩個互相垂直的力。', '最後用畢氏定理：各自平方、相加、再開根號。'],
    steps: (p) => [calc('同一條直線上的兩個力先合起來', `${p.a + p.back}-${p.back}`, U.N, '方向相反，大小相減。', PHY.forces), ...hyp(p.a, p.b, p.c, U.N)],
    traps: (p) => [
      [`${p.a + p.back}-${p.back}+${p.b}`, '互相垂直的力不能直接把大小相加。', 'concept'],
      [`${p.a + p.back}+${p.back}+${p.b}`, '三個力的方向都不同，不能直接相加。', 'concept'],
    ],
    verify: (p) => ['x*abs(x)', `(${p.a + p.back}-${p.back})^2+${p.b}^2`],
    seconds: 65,
  }),
  3: lv<Sum>({
    draw(r) {
      const [a, b, c] = r.pick(TRIPLES);
      const k = r.int(1, 3);
      const [X, Y] = r.next() < 0.5 ? [a * k, b * k] : [b * k, a * k];
      const [sx, sy] = [r.pick([1, -1]), r.pick([1, -1])];
      const u: [number, number] = [r.nonzero(-20, 20), r.nonzero(-20, 20)];
      const v: [number, number] = [sx * X - u[0], sy * Y - u[1]];
      return v[0] !== 0 && v[1] !== 0 && Math.abs(v[0]) <= 60 ? { u, v, c: c * k } : null;
    },
    fallback: { u: [10, 5], v: [-4, 3], c: 10 },
    ans: (p) => String(p.c),
    stem: (p) => `以向東、向北為正，把兩個斜的力都分解好了：甲力的東西分量是 $${p.u[0]}\\ ${U.N}$、南北分量是 $${p.u[1]}\\ ${U.N}$；乙力的東西分量是 $${p.v[0]}\\ ${U.N}$、南北分量是 $${p.v[1]}\\ ${U.N}$。兩力的合力大小是多少 $${U.N}$？`,
    hints: () => ['同一個方向的分量放在一起，負號代表相反方向。', '東西分量相加，南北分量相加，得到合力的兩個分量。', '兩個分量互相垂直，最後用畢氏定理。'],
    steps: (p) => {
      const [X, Y] = [p.u[0] + p.v[0], p.u[1] + p.v[1]];
      return [
        calc('東西分量相加', `${neg(p.u[0])}+${neg(p.v[0])}`, U.N, '同一條直線上的才能直接相加，帶著正負號。', PHY.integers),
        calc('南北分量相加', `${neg(p.u[1])}+${neg(p.v[1])}`, U.N, '另一個方向分開算。', PHY.integers),
        ...hyp(Math.abs(X), Math.abs(Y), p.c, U.N),
      ];
    },
    traps: (p) => [
      [`abs(${p.u[0] + p.v[0]})+abs(${p.u[1] + p.v[1]})`, '最後兩個分量互相垂直，不能直接相加。', 'concept'],
      [`abs(${p.u[0] + p.v[0] + p.u[1] + p.v[1]})`, '東西和南北是不同方向，不能混在一起加。', 'concept'],
    ],
    verify: (p) => ['x*abs(x)', `(${p.u[0]}+${neg(p.v[0])})^2+(${p.u[1]}+${neg(p.v[1])})^2`],
    seconds: 90,
  }),
});

export const COMPONENTS: readonly GeneratorSpec[] = [split, combine];
