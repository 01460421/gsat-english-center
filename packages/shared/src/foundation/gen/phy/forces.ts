/** f.phy.forces 找出物體受的力與合力。重力加速度一律在題幹寫 10 m/s²。 */
import type { GeneratorSpec } from '../../generator';
import { PHY, U, calc, lv, numberFamily, say } from './kit';

const SKILL = PHY.forces;
const g = '重力加速度取 $10\\ \\mathrm{m/s^2}$';

interface Two {
  R: number;
  L: number;
  extra: number;
}
interface Still {
  R: number;
  L: number;
}
interface Drag {
  F1: number;
  F2: number;
  W: number;
}
const line = numberFamily(SKILL, 'net-line', {
  1: lv<Two>({
    draw(r) {
      const p = { R: r.int(2, 40), L: r.int(2, 40), extra: r.int(0, 1) * r.int(2, 20) };
      return p.R + p.extra !== p.L ? p : null;
    },
    fallback: { R: 12, L: 7, extra: 0 },
    ans: (p) => `${p.R}+${p.extra}-${p.L}`,
    stem: (p) => `一個箱子在光滑水平地面上，受到向右 $${p.R}\\ ${U.N}$${p.extra ? `、向右 $${p.extra}\\ ${U.N}$` : ''} 和向左 $${p.L}\\ ${U.N}$ 的水平力。以向右為正，水平方向的合力是多少 $${U.N}$？`,
    hints: () => ['先把每個力標上方向。', '向右寫成正的，向左寫成負的。', '全部加起來；結果是負的，代表合力向左。'],
    steps: (p) => [say(`向左的力寫成 $-${p.L}\\ ${U.N}$`, '以向右為正，向左就是負的。'), calc('全部加起來', p.extra ? `${p.R}+${p.extra}-${p.L}` : `${p.R}-${p.L}`, U.N, '同一條直線上的力，帶著正負號相加。', PHY.integers)],
    traps: (p) => [
      [`${p.R}+${p.extra}+${p.L}`, '方向相反的力不能直接把大小相加。', 'concept'],
      [`${p.L}-${p.R}-${p.extra}`, '正負號反了，題目規定向右為正。', 'misread'],
    ],
    verify: (p) => [`x+${p.L}-${p.extra}`, String(p.R)],
    seconds: 30,
  }),
  2: lv<Still>({
    draw(r) {
      const p = { R: r.int(3, 60), L: r.int(3, 60) };
      return p.R !== p.L ? p : null;
    },
    fallback: { R: 20, L: 12 },
    ans: (p) => `${p.L}-${p.R}`,
    stem: (p) => `兩個人在粗糙的水平地面上推同一個箱子：一個向右推 $${p.R}\\ ${U.N}$，另一個向左推 $${p.L}\\ ${U.N}$，箱子**靜止不動**。以向右為正，地面給箱子的摩擦力是多少 $${U.N}$？`,
    hints: () => ['箱子靜止不動，合力是多少？', '兩個推力加上摩擦力，三個加起來要是 0。', '先看兩個推力合起來往哪邊，摩擦力就往另一邊。'],
    steps: (p) => [calc('兩個推力的合力', `${p.R}-${p.L}`, U.N, '以向右為正。'), calc('摩擦力要剛好抵銷它', `0-(${p.R}-${p.L})`, U.N, '箱子靜止，所有水平力加起來是 0，所以摩擦力和推力的合力大小相同、方向相反。')],
    traps: (p) => [
      [`${p.R}-${p.L}`, '這是兩個推力的合力，摩擦力要和它方向相反。', 'concept'],
      ['0', '合力是 0，不代表摩擦力是 0。', 'concept'],
      [`${p.R}+${p.L}`, '兩個推力方向相反，不能把大小相加。', 'careless'],
    ],
    verify: (p) => [`${p.R}-${p.L}+x`, '0'],
    seconds: 50,
  }),
  3: lv<Drag>({
    draw(r) {
      const p = { F1: r.int(4, 60), F2: r.int(4, 90), W: r.int(10, 40) * 10 };
      return p.F2 > p.F1 && p.F2 !== 2 * p.F1 ? p : null;
    },
    fallback: { F1: 15, F2: 25, W: 100 },
    ans: (p) => `${p.F2}-${p.F1}`,
    stem: (p) => `重 $${p.W}\\ ${U.N}$ 的箱子在水平地面上滑動。用 $${p.F1}\\ ${U.N}$ 的水平力拉它時，剛好以**等速度**前進。現在把拉力改成 $${p.F2}\\ ${U.N}$，方向不變，動摩擦力也不變。箱子受到的合力是多少 $${U.N}$？（以前進方向為正）`,
    hints: () => ['「等速度」告訴你合力是多少？', '等速度時，拉力和動摩擦力大小相同。這樣就知道摩擦力了。', '換成新的拉力，再扣掉剛才求出的摩擦力。鉛直方向的重力和正向力互相抵銷。'],
    steps: (p) => [say(`等速度時合力是 0，所以動摩擦力是 $${p.F1}\\ ${U.N}$，向後`, '速度的大小和方向都沒變，就沒有加速度。'), calc('改變拉力後的合力', `${p.F2}-${p.F1}`, U.N, '拉力向前、摩擦力向後；重力和正向力在鉛直方向，剛好抵銷。')],
    traps: (p) => [
      [String(p.F2), '忘了還有動摩擦力向後拉。', 'concept'],
      [`${p.W}-${p.F2}`, '重力是鉛直方向的力，不能和水平力相減。', 'concept'],
      [`${p.F2}+${p.F1}`, '摩擦力和前進的方向相反，要用減的。', 'concept'],
    ],
    verify: (p) => [`x+${p.F1}`, String(p.F2)],
    seconds: 70,
  }),
});

interface Rest {
  m: number;
}
interface Push {
  m: number;
  F: number;
  up: boolean;
}
interface Stack {
  a: number;
  b: number;
  F: number;
  up: boolean;
}
const normal = numberFamily(SKILL, 'normal', {
  1: lv<Rest>({
    draw: (r) => ({ m: r.int(5, 300) / 10 }),
    fallback: { m: 4 },
    ans: (p) => `${p.m}*10`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的箱子靜止放在水平桌面上，沒有別人碰它。桌面給箱子的正向力是多少 $${U.N}$？（${g}）`,
    hints: () => ['箱子受到哪兩個力？一個往下，一個往上。', '箱子靜止，兩個力大小一樣。', '往下的重力是質量乘以重力加速度。'],
    steps: (p) => [calc('先算重力', `${p.m}*10`, U.N, '重力等於質量乘以重力加速度，方向向下。'), calc('正向力和重力抵銷，大小相同', `${p.m}*10-0`, U.N, '箱子靜止，鉛直方向的合力是 0。')],
    traps: (p) => [
      [String(p.m), '這是質量，單位是公斤，還要乘以重力加速度才是力。', 'concept'],
      [`${p.m}/10`, '重力是質量乘以重力加速度，不是相除。', 'concept'],
      ['0', '合力是 0，不代表正向力是 0。桌面有托住箱子。', 'concept'],
    ],
    verify: (p) => ['x/10', String(p.m)],
    seconds: 30,
  }),
  2: lv<Push>({
    draw(r) {
      const p = { m: r.int(2, 20), F: r.int(1, 30) * 2, up: r.next() < 0.5 };
      return !p.up || p.F < p.m * 10 ? p : null;
    },
    fallback: { m: 5, F: 20, up: true },
    ans: (p) => `${p.m}*10${p.up ? '-' : '+'}${p.F}`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的箱子放在水平地面上，有人用 $${p.F}\\ ${U.N}$ 的力垂直${p.up ? '往上提它，箱子沒有離開地面' : '往下壓它'}。地面給箱子的正向力是多少 $${U.N}$？（${g}）`,
    hints: (p) => ['把箱子受到的三個力都畫出來，標上方向。', '箱子靜止，往上的力合起來等於往下的力合起來。', p.up ? '往上的有兩個：正向力和人的提力。' : '往下的有兩個：重力和人的壓力。'],
    steps: (p) => [calc('先算重力', `${p.m}*10`, U.N, '質量乘以重力加速度，方向向下。'), calc(p.up ? '往上的提力分擔了一部分，從重力扣掉' : '往下的壓力也要地面撐住，加上去', `${p.m}*10${p.up ? '-' : '+'}${p.F}`, U.N, '箱子靜止，往上的力合起來等於往下的力合起來。')],
    traps: (p) => [
      [`${p.m}*10`, '直接當成重力了。正向力不一定等於重力，要看鉛直方向還有沒有別的力。', 'concept'],
      [`${p.m}*10${p.up ? '+' : '-'}${p.F}`, p.up ? '提力往上，幫地面分擔，正向力會變小。' : '壓力往下，地面要撐更多，正向力會變大。', 'concept'],
      [`abs(${p.m}-${p.F})`, '質量還沒換成重力。', 'careless'],
    ],
    verify: (p) => [`x${p.up ? '+' : '-'}${p.F}`, `${p.m}*10`],
    seconds: 50,
  }),
  3: lv<Stack>({
    draw(r) {
      const p = { a: r.int(1, 9), b: r.int(1, 12), F: r.int(1, 20) * 2, up: r.next() < 0.5 };
      return !p.up || p.F < p.a * 10 ? p : null;
    },
    fallback: { a: 3, b: 5, F: 10, up: false },
    ans: (p) => `(${p.a}+${p.b})*10${p.up ? '-' : '+'}${p.F}`,
    stem: (p) => `水平地面上放著質量 $${p.b}\\ ${U.kg}$ 的木箱乙，乙的上面疊著質量 $${p.a}\\ ${U.kg}$ 的木箱甲。有人用 $${p.F}\\ ${U.N}$ 的力垂直${p.up ? '往上提' : '往下壓'}甲，兩個木箱都沒有動，也沒有分開。**地面給乙**的正向力是多少 $${U.N}$？（${g}）`,
    hints: () => ['兩個木箱都不動，可以把它們當成一個整體。', '甲和乙互相推的力在整體的內部，不用算。只算外面給的力。', '整體往下的重力是兩個加起來，再看人的力往哪邊。'],
    steps: (p) => [
      calc('兩個木箱一起的重力', `(${p.a}+${p.b})*10`, U.N, '看成一個整體，甲、乙之間的力是內部的力，不影響整體。'),
      calc(p.up ? '扣掉往上的提力' : '加上往下的壓力', `(${p.a}+${p.b})*10${p.up ? '-' : '+'}${p.F}`, U.N, '整體靜止，地面的力加上其他外力，合起來是 0。'),
    ],
    traps: (p) => [
      [`${p.b}*10`, '只算了乙的重力，上面的甲也壓著它。', 'misread'],
      [`(${p.a}+${p.b})*10`, '忘了人施的力。', 'careless'],
      [`(${p.a}+${p.b})*10${p.up ? '+' : '-'}${p.F}`, '人的力方向看反了。', 'misread'],
      [`${p.a}*10${p.up ? '-' : '+'}${p.F}`, '這是乙給甲的力，題目問的是地面給乙的力。', 'misread'],
    ],
    verify: (p) => [`(x${p.up ? '+' : '-'}${p.F})/10-${p.b}`, String(p.a)],
    seconds: 80,
  }),
});

export const FORCES: readonly GeneratorSpec[] = [line, normal];
