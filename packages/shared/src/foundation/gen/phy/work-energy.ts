/** f.phy.work-energy 功、動能與位能。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.work-energy');
const g = '重力加速度取 $10\\ \\mathrm{m/s^2}$';

interface Along {
  F: number;
  d: number;
  back: boolean;
}
interface Tilt {
  F: number;
  d: number;
  deg: number;
  cos: string;
  sin: string;
}
interface Net {
  m: number;
  v: number;
  d: number;
  f: number;
}
const pullOf = (p: Net): number => (p.m * p.v * p.v) / 2 / p.d + p.f;
const work = numberFamily(SKILL, 'work', {
  1: lv<Along>({
    draw: (r) => ({ F: r.int(2, 60), d: r.int(2, 20), back: r.next() < 0.4 }),
    fallback: { F: 20, d: 5, back: false },
    ans: (p) => (p.back ? `0-${p.F}*${p.d}` : `${p.F}*${p.d}`),
    stem: (p) =>
      p.back
        ? `箱子在地面上向右滑了 $${p.d}\\ ${U.m}$，滑動時地面給它向左 $${p.F}\\ ${U.N}$ 的摩擦力。摩擦力對箱子作了多少 $${U.J}$ 的功？（要寫正負號）`
        : `用向右 $${p.F}\\ ${U.N}$ 的水平力推箱子，箱子向右移動 $${p.d}\\ ${U.m}$。這個推力對箱子作了多少 $${U.J}$ 的功？`,
    hints: (p) => ['先比較力的方向和移動的方向。', '力和移動在同一條直線上時，功的大小是力乘以距離。', p.back ? '力和移動方向相反，功是負的。' : '力和移動方向相同，功是正的。'],
    steps: (p) => [say(p.back ? '摩擦力向左、移動向右，方向相反' : '推力和移動的方向相同', p.back ? '方向相反的力會讓物體的動能變少，功是負的。' : '方向相同的力會讓物體的動能變多，功是正的。'), calc('力乘以移動的距離', p.back ? `0-${p.F}*${p.d}` : `${p.F}*${p.d}`, U.J, '1 牛頓的力讓物體沿著力移動 1 公尺，就是 1 焦耳。')],
    traps: (p) => [
      [p.back ? `${p.F}*${p.d}` : `0-${p.F}*${p.d}`, p.back ? '摩擦力和移動方向相反，功是負的。' : '方向相同，功是正的。', 'concept'],
      [`${p.F}/${p.d}`, '用除的了。功是力乘以距離。', 'concept'],
      [`${p.F}*${p.d}*10`, '不用再乘以重力加速度，題目給的已經是力。', 'concept'],
    ],
    verify: (p) => [`x/${p.d}`, String(p.back ? -p.F : p.F)],
    seconds: 35,
  }),
  2: lv<Tilt>({
    draw: (r) => ({ F: r.int(2, 40) * 5, d: r.int(2, 20), ...r.pick([{ deg: 37, cos: '0.8', sin: '0.6' }, { deg: 53, cos: '0.6', sin: '0.8' }]) }),
    fallback: { F: 50, d: 4, deg: 37, cos: '0.8', sin: '0.6' },
    ans: (p) => `${p.F}*${p.cos}*${p.d}`,
    stem: (p) => `用 $${p.F}\\ ${U.N}$ 的力斜向上拉行李箱，拉力和水平面夾 $${p.deg}^\\circ$，行李箱沿水平地面前進 $${p.d}\\ ${U.m}$。拉力作了多少 $${U.J}$ 的功？（取 $\\sin${p.deg}^\\circ=${p.sin}$，$\\cos${p.deg}^\\circ=${p.cos}$）`,
    hints: () => ['行李箱只有水平方向在移動。', '只有「沿著移動方向」的那個分量會作功。', '先求拉力的水平分量，水平邊貼著夾角；再乘以距離。'],
    steps: (p) => [calc('拉力的水平分量', `${p.F}*${p.cos}`, U.N, '水平邊貼著夾角，用 cos。', PHY.components), calc('乘以移動的距離', `${p.F}*${p.cos}*${p.d}`, U.J, '鉛直分量和移動方向垂直，不作功。')],
    traps: (p) => [
      [`${p.F}*${p.d}`, '用了整個拉力。只有水平分量沿著移動方向。', 'concept'],
      [`${p.F}*${p.sin}*${p.d}`, '用成鉛直分量了。它和移動方向垂直，不作功。', 'concept', PHY.components],
    ],
    verify: (p) => [`x/${p.d}/${p.F}`, p.cos],
    seconds: 55,
  }),
  3: lv<Net>({
    draw(r) {
      const p = { m: r.int(1, 20), v: r.int(2, 10), d: r.int(2, 20), f: r.int(2, 40) };
      return Number.isInteger(pullOf(p)) && pullOf(p) < 400 ? p : null;
    },
    fallback: { m: 4, v: 5, d: 10, f: 3 },
    ans: (p) => String(p.v),
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的箱子原本靜止在水平地面上，受到 $${pullOf(p)}\\ ${U.N}$ 的水平拉力，向前滑了 $${p.d}\\ ${U.m}$，途中動摩擦力固定是 $${p.f}\\ ${U.N}$。這時箱子的速率是多少 $${U.ms}$？`,
    hints: () => ['題目給的是距離，沒有給時間。', '所有力作的功加起來，等於動能的改變。', '先算合力乘以距離，得到動能；再從動能反推速率。'],
    steps: (p) => [
      calc('合力作的總功', `(${pullOf(p)}-${p.f})*${p.d}`, U.J, '拉力作正功，摩擦力作負功；重力和正向力與移動方向垂直，不作功。', PHY.forces),
      { do: '從靜止開始，總功全部變成動能', show: { l: `${p.m}*v^2/2`, op: '=', r: String((pullOf(p) - p.f) * p.d), at: { v: String(p.v) } }, why: '動能是質量乘以速率平方，再除以 2。' },
      { do: '解出速率', show: { l: `sqrt(2*${(pullOf(p) - p.f) * p.d}/${p.m})`, op: '=', r: String(p.v), unit: U.ms }, why: '先乘 2、除以質量，再開根號。' },
    ],
    traps: (p) => [
      [`(${pullOf(p)}-${p.f})*${p.d}`, '這是動能，題目問的是速率。', 'misread'],
      [`${p.v}^2`, '還沒開根號。', 'careless'],
      [`${p.v}^2/2`, '動能的公式還沒整理完：先乘 2、除以質量，再開根號。', 'calculation'],
    ],
    // 換一種方法：等加速度，v² ＝ 2ad。
    verify: (p) => ['x*abs(x)', `2*(${pullOf(p)}-${p.f})/${p.m}*${p.d}`],
    seconds: 95,
  }),
});

interface One {
  m: number;
  v: number;
  h: number;
  ask: 'k' | 'u';
}
interface Fall {
  h10: number;
  v: number;
  up: boolean;
  m: number;
}
interface Two {
  v1: number;
  v2: number;
  m: number;
}
const energy = numberFamily(SKILL, 'energy', {
  1: lv<One>({
    draw: (r) => ({ m: r.int(1, 30), v: r.int(2, 15), h: r.int(1, 20), ask: r.pick(['k', 'u'] as const) }),
    fallback: { m: 4, v: 5, h: 3, ask: 'k' },
    ans: (p) => (p.ask === 'k' ? `${p.m}*${p.v}^2/2` : `${p.m}*10*${p.h}`),
    stem: (p) => (p.ask === 'k' ? `質量 $${p.m}\\ ${U.kg}$ 的物體以 $${p.v}\\ ${U.ms}$ 運動，它的動能是多少 $${U.J}$？` : `把質量 $${p.m}\\ ${U.kg}$ 的物體從地面搬到 $${p.h}\\ ${U.m}$ 高的架子上。以地面為零位面，它的重力位能是多少 $${U.J}$？（${g}）`),
    hints: (p) => [p.ask === 'k' ? '動能看質量和速率。' : '重力位能看重力和高度。', p.ask === 'k' ? '動能是質量乘以速率的平方，再除以 2。' : '重力位能是質量乘以重力加速度，再乘以高度。', p.ask === 'k' ? '只有速率要平方，質量不用。' : '先算重力，再乘以高度。'],
    steps: (p) =>
      p.ask === 'k'
        ? [calc('速率先平方', `${p.v}^2`, '', '只有速率要平方。'), calc('乘以質量，再除以 2', `${p.m}*${p.v}^2/2`, U.J, '動能的定義。')]
        : [calc('先算重力', `${p.m}*10`, U.N, '質量乘以重力加速度。', PHY.forces), calc('再乘以高度', `${p.m}*10*${p.h}`, U.J, '把物體慢慢抬高，抵抗重力作的功就存成位能。')],
    traps: (p) =>
      p.ask === 'k'
        ? [
            [`${p.m}*${p.v}^2`, '忘了除以 2。', 'careless'],
            [`${p.m}*${p.v}/2`, '速率忘了平方。', 'careless'],
            [`${p.m}*${p.v}`, '這是動量，不是動能。', 'concept'],
          ]
        : [
            [`${p.m}*${p.h}`, '忘了乘以重力加速度。', 'careless'],
            [`${p.m}*10*${p.h}/2`, '重力位能不用除以 2，除以 2 的是動能。', 'concept'],
          ],
    verify: (p) => (p.ask === 'k' ? [`2*x/${p.m}`, `${p.v}*${p.v}`] : [`x/${p.h}/10`, String(p.m)]),
    seconds: 35,
  }),
  2: lv<Fall>({
    draw(r) {
      const v = r.int(2, 30);
      return { v, h10: v * v, up: r.next() < 0.5, m: r.int(1, 20) };
    },
    fallback: { v: 10, h10: 100, up: false, m: 2 },
    ans: (p) => (p.up ? `${p.v}^2/20` : String(p.v)),
    stem: (p) =>
      p.up
        ? `把質量 $${p.m}\\ ${U.kg}$ 的球以 $${p.v}\\ ${U.ms}$ 鉛直向上拋出，不計空氣阻力。球最高會上升多少 $${U.m}$？（${g}）`
        : `質量 $${p.m}\\ ${U.kg}$ 的滑車從靜止開始，沿光滑軌道滑下，垂直高度下降了 $${(p.h10 / 20).toFixed(2).replace(/\.?0+$/, '')}\\ ${U.m}$。這時滑車的速率是多少 $${U.ms}$？（${g}）`,
    hints: (p) => ['沒有摩擦和空氣阻力時，動能加位能不變。', p.up ? '一開始的動能，在最高點全部變成位能。' : '減少的位能全部變成動能。', '兩邊都有質量，可以約掉；剩下速率平方除以 2，等於重力加速度乘以高度。'],
    steps: (p) =>
      p.up
        ? [say('最高點速率是 0，動能全部變成位能', '只有重力作功，力學能不變。'), calc('質量約掉，高度是速率平方除以 $2g$', `${p.v}^2/(2*10)`, U.m, '兩邊都有質量，所以高度和質量無關。')]
        : [
            calc('質量約掉，速率平方是 $2g$ 乘以高度', `2*10*${p.h10}/20`, '', '減少的位能等於增加的動能，兩邊的質量可以約掉。'),
            { do: '開根號', show: { l: `sqrt(${p.h10})`, op: '=', r: String(p.v), unit: U.ms }, why: '速率取正的。' },
          ],
    traps: (p) =>
      p.up
        ? [
            [`${p.v}^2/10`, '動能有除以 2，少除了一次。', 'careless'],
            [`${p.v}/10`, '這是上升花的時間，不是高度。', 'misread', PHY.motion],
            [`${p.m}*${p.v}^2/2`, '這是一開始的動能，還要換成高度。', 'misread'],
          ]
        : [
            [String(p.h10), '還沒開根號。', 'careless'],
            [`10*${p.h10}/20*${p.m}`, '這是減少的位能，題目問的是速率。', 'misread'],
          ],
    verify: (p) => (p.up ? [`${p.m}*10*x`, `${p.m}*${p.v}^2/2`] : [`${p.m}*x*abs(x)/2`, `${p.m}*10*${p.h10}/20`]),
    seconds: 70,
  }),
  3: lv<Two>({
    draw(r) {
      const p = { v1: r.int(2, 20), v2: r.int(3, 30), m: r.int(1, 10) * 10 };
      const h = (p.v2 ** 2 - p.v1 ** 2) / 20;
      return h > 0 && h <= 30 && Number.isInteger(h * 4) ? p : null;
    },
    fallback: { v1: 5, v2: 15, m: 50 },
    ans: (p) => String(p.v2),
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的滑板與人以 $${p.v1}\\ ${U.ms}$ 的速率經過軌道的高處，接著滑到比那裡低 $${(p.v2 ** 2 - p.v1 ** 2) / 20}\\ ${U.m}$ 的地方。軌道光滑，不計空氣阻力。這時的速率是多少 $${U.ms}$？（${g}）`,
    hints: () => ['一開始就有速率，所以一開始就有動能。', '後來的動能＝原來的動能＋減少的位能。', '質量可以約掉：後來的速率平方，等於原來的速率平方加上 $2gh$。'],
    steps: (p) => [
      calc('質量約掉，速率平方增加了 $2gh$', `2*10*${(p.v2 ** 2 - p.v1 ** 2) / 20}`, '', '減少的位能全部變成動能。'),
      calc('加上原來的速率平方', `${p.v1}^2+${p.v2 ** 2 - p.v1 ** 2}`, '', '相加的是動能，所以是速率的平方相加，不是速率相加。'),
      { do: '開根號', show: { l: `sqrt(${p.v2 ** 2})`, op: '=', r: String(p.v2), unit: U.ms }, why: '速率取正的。' },
    ],
    traps: (p) => [
      [`${p.v2}^2`, '還沒開根號。', 'careless'],
      [`${p.v2}^2-${p.v1}^2`, '忘了加上原來的動能，也還沒開根號。', 'concept'],
      [`${p.v1}+${p.v2 ** 2 - p.v1 ** 2}`, '原來的速率忘了平方，也還沒開根號。', 'careless'],
    ],
    verify: (p) => [`${p.m}*x*abs(x)/2-${p.m}*${p.v1}^2/2`, `${p.m}*10*${(p.v2 ** 2 - p.v1 ** 2) / 20}`],
    seconds: 95,
  }),
});

export const WORK_ENERGY: readonly GeneratorSpec[] = [work, energy];
