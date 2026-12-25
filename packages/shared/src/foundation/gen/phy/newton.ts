/** f.phy.newton 用 F = ma 算一條直線上的運動。 */
import type { GeneratorSpec } from '../../generator';
import { PHY, U, calc, lv, numberFamily, say } from './kit';

const SKILL = PHY.newton;

interface Basic {
  m: number;
  a: number;
  ask: 'a' | 'F';
}
interface Rough {
  m: number;
  a2: number;
  f: number;
}
interface Pair {
  m1: number;
  m2: number;
  a: number;
}
const findA = numberFamily(SKILL, 'force-accel', {
  1: lv<Basic>({
    draw: (r) => ({ m: r.int(2, 40), a: r.int(1, 20) / 2, ask: r.pick(['a', 'F'] as const) }),
    fallback: { m: 4, a: 3, ask: 'a' },
    ans: (p) => (p.ask === 'a' ? `${p.m * p.a}/${p.m}` : `${p.m}*${p.a}`),
    stem: (p) =>
      p.ask === 'a'
        ? `質量 $${p.m}\\ ${U.kg}$ 的推車在光滑水平地面上，受到 $${p.m * p.a}\\ ${U.N}$ 的水平推力。加速度是多少 $${U.mss}$？`
        : `質量 $${p.m}\\ ${U.kg}$ 的推車在光滑水平地面上，要讓它得到 $${p.a}\\ ${U.mss}$ 的加速度，水平推力要多少 $${U.N}$？`,
    hints: (p) => ['水平方向只有推力，它就是合力。', '合力等於質量乘以加速度。', p.ask === 'a' ? '知道合力和質量，要求加速度，用合力除以質量。' : '知道質量和加速度，兩個相乘。'],
    steps: (p) => [say('地面光滑，水平方向的合力就是推力', '沒有摩擦力要扣。', PHY.forces), p.ask === 'a' ? calc('合力除以質量', `${p.m * p.a}/${p.m}`, U.mss, '合力＝質量×加速度，兩邊都除以質量。') : calc('質量乘以加速度', `${p.m}*${p.a}`, U.N, '合力＝質量×加速度。')],
    traps: (p) =>
      p.ask === 'a'
        ? [
            [`${p.m * p.a}*${p.m}`, '用乘的了。同樣的力，質量越大，加速度應該越小。', 'concept'],
            [`${p.m}/${p.m * p.a}`, '除反了，是合力除以質量。', 'concept'],
            [`${p.m * p.a}/${p.m * 10}`, '不用再乘以重力加速度，題目給的已經是質量。', 'concept'],
          ]
        : [
            [`${p.m}/${p.a}`, '用除的了。質量越大、加速度越大，需要的力就越大。', 'concept'],
            [`${p.m}*10`, '這是重力。推力要用題目給的加速度算。', 'concept'],
          ],
    verify: (p) => (p.ask === 'a' ? [`x*${p.m}`, String(p.m * p.a)] : [`x/${p.m}`, String(p.a)]),
    seconds: 30,
  }),
  2: lv<Rough>({
    draw: (r) => ({ m: r.int(2, 20), a2: r.int(1, 12), f: r.int(2, 40) }),
    fallback: { m: 5, a2: 4, f: 10 },
    ans: (p) => `(${(p.m * p.a2) / 2 + p.f}-${p.f})/${p.m}`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的木箱在水平地面上滑動，受到向前 $${(p.m * p.a2) / 2 + p.f}\\ ${U.N}$ 的水平拉力和向後 $${p.f}\\ ${U.N}$ 的動摩擦力。加速度是多少 $${U.mss}$？`,
    hints: () => ['先找出水平方向的所有力。', '$F=ma$ 的 $F$ 是**合力**，不是其中一個力。', '拉力減掉摩擦力，再除以質量。'],
    steps: (p) => [calc('先算水平方向的合力', `${(p.m * p.a2) / 2 + p.f}-${p.f}`, U.N, '兩個力方向相反。', PHY.forces), calc('合力除以質量', `(${(p.m * p.a2) / 2 + p.f}-${p.f})/${p.m}`, U.mss, '合力＝質量×加速度。')],
    traps: (p) => [
      [`${(p.m * p.a2) / 2 + p.f}/${p.m}`, '只用了拉力，忘了扣掉摩擦力。', 'concept', PHY.forces],
      [`(${(p.m * p.a2) / 2 + p.f}+${p.f})/${p.m}`, '摩擦力和前進方向相反，要用減的。', 'concept', PHY.forces],
      [`${(p.m * p.a2) / 2}`, '這是合力，還沒除以質量。', 'careless'],
    ],
    verify: (p) => [`x*${p.m}+${p.f}`, String((p.m * p.a2) / 2 + p.f)],
    seconds: 45,
  }),
  3: lv<Pair>({
    draw(r) {
      const p = { m1: r.int(1, 12), m2: r.int(1, 12), a: r.int(1, 12) / 2 };
      return p.m1 !== p.m2 ? p : null;
    },
    fallback: { m1: 3, m2: 2, a: 4 },
    ans: (p) => `${(p.m1 + p.m2) * p.a}/(${p.m1}+${p.m2})*${p.m2}`,
    stem: (p) => `光滑水平地面上，$${p.m1}\\ ${U.kg}$ 的甲車在前、$${p.m2}\\ ${U.kg}$ 的乙車在後，中間用一條很輕的繩子連著。用 $${(p.m1 + p.m2) * p.a}\\ ${U.N}$ 的水平力向前拉甲車，兩車一起加速。繩子拉**乙車**的力是多少 $${U.N}$？`,
    hints: () => ['兩車一起動，加速度一樣。', '先把兩車當成一個整體，求出加速度。', '再單獨看乙車：水平方向只有繩子拉它。'],
    steps: (p) => [
      calc('兩車看成一個整體，求加速度', `${(p.m1 + p.m2) * p.a}/(${p.m1}+${p.m2})`, U.mss, '外面給的水平力只有拉力，質量是兩車加起來。'),
      calc('單獨看乙車，繩子的力就是它的合力', `${(p.m1 + p.m2) * p.a}/(${p.m1}+${p.m2})*${p.m2}`, U.N, '乙車水平方向只受到繩子的拉力，等於乙的質量乘以加速度。', PHY.forces),
    ],
    traps: (p) => [
      [String((p.m1 + p.m2) * p.a), '這是拉甲車的力。它要讓兩輛車都加速，繩子只要讓乙車加速，所以比較小。', 'concept'],
      [`${p.m1}*${p.a}`, '乘成甲車的質量了。繩子拉的是乙車。', 'misread'],
      [`${(p.m1 + p.m2) * p.a}/2`, '不是平分。兩車加速度相同，質量大的需要比較大的力。', 'concept'],
    ],
    verify: (p) => [`x/${p.m2}*${p.m1}+x`, String((p.m1 + p.m2) * p.a)],
    seconds: 85,
  }),
});

interface Change {
  m: number;
  v0: number;
  v: number;
  t: number;
}
interface FromRest {
  m: number;
  F: number;
  f: number;
  t: number;
}
interface Brake {
  m: number;
  f: number;
  v: number;
}
const withMotion = numberFamily(SKILL, 'with-motion', {
  1: lv<Change>({
    draw(r) {
      const p = { m: r.int(2, 30), v0: r.int(0, 10), v: r.int(2, 24), t: r.int(2, 8) };
      return p.v > p.v0 && Number.isInteger((p.v - p.v0) * 2 / p.t) ? p : null;
    },
    fallback: { m: 10, v0: 2, v: 8, t: 3 },
    ans: (p) => `(${p.v}-${p.v0})/${p.t}*${p.m}`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的推車沿直線前進，$${p.t}$ 秒內速度從 $${p.v0}\\ ${U.ms}$ 穩定增加到 $${p.v}\\ ${U.ms}$，方向不變。推車受到的合力是多少 $${U.N}$？`,
    hints: () => ['要用 $F=ma$，還缺哪一個量？', '先用速度的改變求加速度。', '速度的改變量除以時間，再乘以質量。'],
    steps: (p) => [calc('先求加速度', `(${p.v}-${p.v0})/${p.t}`, U.mss, '每一秒速度改變多少。', PHY.motion), calc('乘以質量', `(${p.v}-${p.v0})/${p.t}*${p.m}`, U.N, '合力＝質量×加速度。')],
    traps: (p) => [
      [`${p.v}*${p.m}/${p.t}`, '要用速度的「改變量」，忘了減掉原來的速度。', 'concept', PHY.motion],
      [`(${p.v}-${p.v0})*${p.m}`, '還沒除以時間，這不是加速度。', 'careless', PHY.motion],
      [`(${p.v}-${p.v0})/${p.t}`, '這是加速度，還要乘以質量。', 'careless'],
    ],
    verify: (p) => [`${p.v0}+x/${p.m}*${p.t}`, String(p.v)],
    seconds: 50,
  }),
  2: lv<FromRest>({
    draw(r) {
      const p = { m: r.int(2, 20), F: r.int(6, 90), f: r.int(2, 30), t: r.int(2, 8) };
      return p.F > p.f && (p.F - p.f) / p.m <= 6 && Number.isInteger(((p.F - p.f) * 2) / p.m) ? p : null;
    },
    fallback: { m: 4, F: 20, f: 8, t: 5 },
    ans: (p) => `(${p.F}-${p.f})/${p.m}*${p.t}`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的箱子原本靜止，受到 $${p.F}\\ ${U.N}$ 的水平拉力後開始滑動，動摩擦力固定是 $${p.f}\\ ${U.N}$。$${p.t}$ 秒後，箱子的速率是多少 $${U.ms}$？`,
    hints: () => ['先只看水平方向的力。', '合力 → 加速度 → 速度，一步一步來。', '拉力減摩擦力，除以質量，得到加速度；從靜止開始，再乘以時間。'],
    steps: (p) => [calc('合力', `${p.F}-${p.f}`, U.N, '拉力和摩擦力方向相反。', PHY.forces), calc('加速度', `(${p.F}-${p.f})/${p.m}`, U.mss, '合力除以質量。'), calc('乘以時間', `(${p.F}-${p.f})/${p.m}*${p.t}`, U.ms, '從靜止開始，每一秒增加這麼多。', PHY.motion)],
    traps: (p) => [
      [`${p.F}/${p.m}*${p.t}`, '忘了扣掉摩擦力。', 'concept', PHY.forces],
      [`(${p.F}-${p.f})/${p.m}`, '這是加速度，題目問的是速率。', 'misread'],
      [`(${p.F}-${p.f})*${p.t}`, '還沒除以質量。', 'careless'],
    ],
    verify: (p) => [`x/${p.t}*${p.m}+${p.f}`, String(p.F)],
    seconds: 65,
  }),
  3: lv<Brake>({
    draw(r) {
      // 先選加速度（每秒慢 1 到 8 公尺每秒），再倒推阻力。
      const m = r.int(4, 40) * 50;
      return { m, f: (m * r.int(2, 16)) / 2, v: r.int(2, 15) * 2 };
    },
    fallback: { m: 1000, f: 5000, v: 20 },
    ans: (p) => `${p.v}^2/(2*${p.f}/${p.m})`,
    stem: (p) => `質量 $${p.m}\\ ${U.kg}$ 的車以 $${p.v}\\ ${U.ms}$ 前進，煞車後受到固定 $${p.f}\\ ${U.N}$ 的阻力，直到停下。從開始煞車到停下，車子走了多少公尺？`,
    hints: () => ['先求車子慢下來的加速度大小。', '再求多久停下來，最後求距離。', '等加速度時，這段時間的平均速率是一開始速率的一半。'],
    steps: (p) => [
      calc('加速度的大小', `${p.f}/${p.m}`, U.mss, '水平方向的合力就是阻力，除以質量。'),
      calc('多久停下來', `${p.v}/(${p.f}/${p.m})`, U.s, '每一秒慢下來這麼多，一直到 0。', PHY.motion),
      calc('平均速率乘以時間', `${p.v}/2*${p.v}/(${p.f}/${p.m})`, U.m, '從一開始的速率穩定降到 0，平均是一半。', PHY.motion),
    ],
    traps: (p) => [
      [`${p.v}*${p.v}/(${p.f}/${p.m})`, '用一開始的速率乘以時間。車子越來越慢，平均只有一半。', 'concept', PHY.motion],
      [`${p.v}/(${p.f}/${p.m})`, '這是停下來花的時間，題目問的是距離。', 'misread'],
      [`${p.v}/(2*${p.f}/${p.m})`, '代公式時，速率忘了平方。', 'careless'],
    ],
    // 功與動能：阻力作的功等於原本的動能。
    verify: (p) => [`${p.f}*x*2`, `${p.m}*${p.v}^2`],
    seconds: 100,
  }),
});

export const NEWTON: readonly GeneratorSpec[] = [findA, withMotion];
