/** f.phy.momentum 動量、衝量與碰撞（一條直線上）。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, neg, numberFamily } from './kit';

const SKILL = sid('f.phy.momentum');
const NS = '\\mathrm{N\\cdot s}';

interface Ball {
  g: number;
  v: number;
}
interface Push {
  m: number;
  v0: number;
  F: number;
  t: number;
}
interface Bounce {
  g: number;
  u: number;
  v: number;
  ms: number;
}
const impulse = numberFamily(SKILL, 'impulse', {
  1: lv<Ball>({
    draw: (r) => ({ g: r.int(2, 80) * 10, v: r.int(2, 40) }),
    fallback: { g: 150, v: 20 },
    digits: 3,
    ans: (p) => `${p.g}/1000*${p.v}`,
    stem: (p) => `質量 $${p.g}\\ \\mathrm{g}$ 的球以 $${p.v}\\ ${U.ms}$ 向右飛。以向右為正，它的動量是多少 $${U.p}$？`,
    hints: () => ['先看質量的單位，和答案要的單位一不一樣。', '動量等於質量乘以速度。', '質量先換成公斤，再乘以速度。'],
    steps: (p) => [calc('公克換成公斤', `${p.g}/1000`, U.kg, '答案的單位裡用的是公斤。', PHY.units), calc('質量乘以速度', `${p.g}/1000*${p.v}`, U.p, '動量＝質量×速度，方向和速度相同。')],
    traps: (p) => [
      [`${p.g}*${p.v}`, '質量還沒換成公斤。', 'misread', PHY.units],
      [`${p.g}/1000*${p.v}^2/2`, '這是動能的算法。動量是質量乘以速度，沒有平方。', 'concept'],
      [`${p.g}/1000/${p.v}`, '用除的了。越重、越快，動量越大。', 'concept'],
    ],
    verify: (p) => [`x/${p.v}*1000`, String(p.g)],
    seconds: 35,
  }),
  2: lv<Push>({
    draw(r) {
      const p = { m: r.int(2, 20), v0: r.int(1, 12), F: r.nonzero(-30, 30), t: r.int(2, 10) };
      const v = p.v0 + (p.F * p.t) / p.m;
      return Number.isInteger(v * 2) && v !== 0 && Math.abs(v) <= 40 ? p : null;
    },
    fallback: { m: 4, v0: 3, F: 10, t: 2 },
    ans: (p) => `${p.v0}+${neg(p.F)}*${p.t}/${p.m}`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的滑車以 $${p.v0}\\ ${U.ms}$ 向右前進，受到${p.F > 0 ? '向右' : '向左'} $${Math.abs(p.F)}\\ ${U.N}$ 的合力，作用 $${p.t}$ 秒。以向右為正，之後的速度是多少 $${U.ms}$？`,
    hints: () => ['力作用一段時間，會改變什麼？', '力乘以時間，等於動量的改變量。', '先算改變了多少動量，除以質量得到速度改變多少，再加上原來的速度。'],
    steps: (p) => [
      calc('力乘以時間（衝量）', `${neg(p.F)}*${p.t}`, NS, p.F > 0 ? '向右是正的。這就是動量的改變量。' : '向左是負的。這就是動量的改變量。'),
      calc('除以質量，得到速度改變多少', `${neg(p.F)}*${p.t}/${p.m}`, U.ms, '質量不變，動量改變多少除以質量，就是速度改變多少。'),
      calc('加上原來的速度', `${p.v0}+${neg(p.F)}*${p.t}/${p.m}`, U.ms, '改變量加上原本的，才是後來的速度。', PHY.integers),
    ],
    traps: (p) => [
      [`${neg(p.F)}*${p.t}/${p.m}`, '這是速度的改變量，還要加上原來的速度。', 'careless'],
      [`${p.v0}-${neg(p.F)}*${p.t}/${p.m}`, '力的方向弄反了，向右為正、向左為負。', 'misread'],
      [`${p.v0}+${neg(p.F)}/${p.m}`, '只算了 1 秒的改變，忘了乘以時間。', 'careless'],
    ],
    verify: (p) => [`${p.m}*x-${p.m}*${p.v0}`, `${neg(p.F)}*${p.t}`],
    seconds: 60,
  }),
  3: lv<Bounce>({
    draw(r) {
      const p = { g: r.int(5, 60) * 10, u: r.int(5, 40), v: r.int(3, 30), ms: r.int(1, 10) * 10 };
      return p.v < p.u && Number.isInteger((p.g * (p.u + p.v)) / p.ms) ? p : null;
    },
    fallback: { g: 200, u: 20, v: 10, ms: 50 },
    ans: (p) => `${p.g}/1000*(${p.u}+${p.v})/${dec(p.ms, 3)}`,
    stem: (p) => `質量 $${dec(p.g, 3)}\\ ${U.kg}$ 的球以 $${p.u}\\ ${U.ms}$ 垂直撞上牆壁，再以 $${p.v}\\ ${U.ms}$ 沿原路彈回，和牆接觸了 $${dec(p.ms, 3)}\\ ${U.s}$。接觸期間，牆給球的平均力大小是多少 $${U.N}$？`,
    hints: () => ['彈回來的方向和原來相反，速度的正負號要不一樣。', '動量的改變量除以時間，就是平均的力。', '一正一負相減，速度改變的大小是兩個速率相加。'],
    steps: (p) => [
      calc('以彈回的方向為正，速度改變多少', `${p.v}-(${-p.u})`, U.ms, '原來的速度是負的，減掉負數等於加上去。', PHY.integers),
      calc('乘以質量，得到動量改變多少', `${dec(p.g, 3)}*(${p.u}+${p.v})`, U.p, '動量＝質量×速度。'),
      calc('除以接觸的時間', `${dec(p.g, 3)}*(${p.u}+${p.v})/${dec(p.ms, 3)}`, U.N, '力乘以時間等於動量的改變量。'),
    ],
    traps: (p) => [
      [`${dec(p.g, 3)}*(${p.u}-${p.v})/${dec(p.ms, 3)}`, '把兩個速率相減了。方向相反，速度的改變要用相加的。', 'concept', PHY.integers],
      [`${dec(p.g, 3)}*(${p.u}+${p.v})`, '這是動量的改變量，還要除以時間。', 'careless'],
      [`${dec(p.g, 3)}*${p.u}/${dec(p.ms, 3)}`, '只算到球停下來。它還要再被推回去，改變更多。', 'concept'],
    ],
    verify: (p) => [`x*${dec(p.ms, 3)}-${dec(p.g, 3)}*${p.v}`, `${dec(p.g, 3)}*${p.u}`],
    seconds: 90,
  }),
});

interface Stick {
  a: number;
  b: number;
  va: number;
  vb: number;
}
interface Apart extends Stick {
  va2: number;
}
const together = (p: Stick): string => `(${p.a}*${neg(p.va)}+${p.b}*${neg(p.vb)})/(${p.a}+${p.b})`;
const collide = numberFamily(SKILL, 'collide', {
  1: lv<Stick>({
    draw(r) {
      const p = { a: r.int(1, 12), b: r.int(1, 12), va: r.int(2, 24), vb: 0 };
      return Number.isInteger((2 * p.a * p.va) / (p.a + p.b)) ? p : null;
    },
    fallback: { a: 2, b: 3, va: 10, vb: 0 },
    ans: together,
    stem: (p) => `光滑水平軌道上，$${p.a}\\ ${U.kg}$ 的甲車以 $${p.va}\\ ${U.ms}$ 向右撞上靜止的 $${p.b}\\ ${U.kg}$ 乙車，撞後兩車黏在一起。撞後的速度是多少 $${U.ms}$？（向右為正）`,
    hints: () => ['軌道光滑，兩車合起來看，水平方向沒有外力。', '撞之前的總動量，等於撞之後的總動量。', '撞後一起動，質量要用兩車加起來。'],
    steps: (p) => [calc('撞之前的總動量', `${p.a}*${p.va}`, U.p, '乙車靜止，動量是 0。'), calc('除以兩車的總質量', `${p.a}*${p.va}/(${p.a}+${p.b})`, U.ms, '總動量不變，撞後兩車一起動，所以除以總質量。')],
    traps: (p) => [
      [String(p.va), '速率不會不變。同樣的動量，要帶動更多質量，會變慢。', 'concept'],
      [`${p.a}*${p.va}/${p.b}`, '撞後兩車黏在一起，要除以兩車的總質量。', 'misread'],
      [`${p.va}/2`, '不是平分速度，要看兩車的質量。', 'concept'],
    ],
    verify: (p) => [`x*${p.a}+x*${p.b}`, `${p.a}*${p.va}`],
    seconds: 50,
  }),
  2: lv<Stick>({
    draw(r) {
      const p = { a: r.int(1, 12), b: r.int(1, 12), va: r.int(2, 15), vb: -r.int(1, 15) };
      const v = (p.a * p.va + p.b * p.vb) / (p.a + p.b);
      return Number.isInteger(v * 2) && v !== 0 ? p : null;
    },
    fallback: { a: 3, b: 2, va: 6, vb: -4 },
    ans: together,
    stem: (p) => `光滑水平軌道上，$${p.a}\\ ${U.kg}$ 的甲車以 $${p.va}\\ ${U.ms}$ 向右，$${p.b}\\ ${U.kg}$ 的乙車以 $${-p.vb}\\ ${U.ms}$ 向左，兩車迎面相撞後黏在一起。以向右為正，撞後的速度是多少 $${U.ms}$？`,
    hints: () => ['先用正負號寫出兩車的速度。', '總動量不變；向左的動量是負的。', '兩個動量帶著正負號相加，再除以總質量。'],
    steps: (p) => [
      calc('撞之前的總動量，向左的寫成負的', `${p.a}*${p.va}+${p.b}*(${p.vb})`, U.p, '動量有方向，要帶著正負號相加。', PHY.integers),
      calc('除以兩車的總質量', `(${p.a}*${p.va}+${p.b}*(${p.vb}))/(${p.a}+${p.b})`, U.ms, '總動量不變；結果的正負號告訴我們往哪一邊。'),
    ],
    traps: (p) => [
      [`(${p.a}*${p.va}+${p.b}*${-p.vb})/(${p.a}+${p.b})`, '向左的速度沒有寫成負的。', 'misread'],
      [`${p.a}*${p.va}+${p.b}*(${p.vb})`, '這是總動量，還要除以總質量。', 'careless'],
      [`(${p.va}+(${p.vb}))/2`, '直接平均速度了，但兩車的質量不一定相同。', 'concept'],
    ],
    verify: (p) => [`${p.a}*(${p.va}-x)`, `${p.b}*(x-(${p.vb}))`],
    seconds: 65,
  }),
  3: lv<Apart>({
    draw(r) {
      const p = { a: r.int(1, 8), b: r.int(1, 8), va: r.int(3, 15), vb: r.int(0, 6), va2: r.nonzero(-8, 10) };
      const vb2 = p.vb + (p.a * (p.va - p.va2)) / p.b;
      if (p.vb >= p.va || p.va2 >= p.va || !Number.isInteger(vb2 * 2) || vb2 <= p.va2) return null;
      // 撞後的總動能不可以比撞前多，不然是不可能的碰撞。
      return p.a * p.va2 ** 2 + p.b * vb2 ** 2 <= p.a * p.va ** 2 + p.b * p.vb ** 2 ? p : null;
    },
    fallback: { a: 2, b: 4, va: 9, vb: 0, va2: 1 },
    ans: (p) => `(${p.a}*${p.va}+${p.b}*${p.vb}-${p.a}*${neg(p.va2)})/${p.b}`,
    stem: (p) => `光滑水平軌道上，$${p.a}\\ ${U.kg}$ 的甲車以 $${p.va}\\ ${U.ms}$ 向右，從後面撞上${p.vb === 0 ? `靜止的 $${p.b}\\ ${U.kg}$ 乙車` : `以 $${p.vb}\\ ${U.ms}$ 向右的 $${p.b}\\ ${U.kg}$ 乙車`}。撞後甲車以 $${Math.abs(p.va2)}\\ ${U.ms}$ ${p.va2 > 0 ? '繼續向右' : '彈回向左'}，兩車沒有黏在一起。以向右為正，撞後乙車的速度是多少 $${U.ms}$？`,
    hints: () => ['兩車撞後分開，速度不同，不能用總質量去除。', '撞之前的總動量，等於撞之後兩車動量的和。', '總動量減掉甲車撞後的動量，就是乙車的動量。'],
    steps: (p) => [
      calc('撞之前的總動量', `${p.a}*${p.va}+${p.b}*${p.vb}`, U.p, '兩車的動量相加。'),
      calc('減掉甲車撞後的動量，剩下的是乙車的', `${p.a}*${p.va}+${p.b}*${p.vb}-${p.a}*${neg(p.va2)}`, U.p, p.va2 < 0 ? '甲車彈回，動量是負的，減掉負數等於加上去。' : '總動量不變。', PHY.integers),
      calc('除以乙車的質量', `(${p.a}*${p.va}+${p.b}*${p.vb}-${p.a}*${neg(p.va2)})/${p.b}`, U.ms, '動量除以質量就是速度。'),
    ],
    traps: (p) => [
      [`(${p.a}*${p.va}+${p.b}*${p.vb})/(${p.a}+${p.b})`, '這是撞後黏在一起的算法，但題目說兩車分開了。', 'misread'],
      [`(${p.a}*${p.va}+${p.b}*${p.vb}-${p.a}*${Math.abs(p.va2)})/${p.b}`, '甲車彈回的速度沒有寫成負的。', 'misread', PHY.integers],
      [`(${p.a}*${p.va}+${p.b}*${p.vb})/${p.b}`, '甲車撞後還有動量，要先扣掉。', 'concept'],
    ],
    verify: (p) => [`${p.b}*(x-${p.vb})`, `${p.a}*(${p.va}-${neg(p.va2)})`],
    seconds: 95,
  }),
});

export const MOMENTUM: readonly GeneratorSpec[] = [impulse, collide];
