/** f.phy.photon 光子的能量與能階。hc 取 1240 eV·nm（寫在題幹）；能階題都是「某種假想的原子」。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.photon');
const HC = '（光子能量 $E=\\dfrac{hc}{\\lambda}$，取 $hc=1240\\ \\mathrm{eV\\cdot nm}$）';
/** 1240 的因數組合：能量和波長都乾淨。 */
const LAMBDA = [100, 124, 155, 160, 200, 248, 250, 310, 320, 400, 496, 500, 620, 640, 775, 800, 1000, 1240] as const;

/** 能量（0.01 eV）：對應的波長也乾淨。 */
const ENERGY = [100, 124, 125, 155, 160, 200, 248, 250, 310, 320, 400, 496, 500, 620, 775, 800, 992, 1000, 1240] as const;

interface Light {
  l: number;
  /** 比較題：甲光能量（0.1 eV）與乙光波長是甲光的幾倍；直接算的題是 null。 */
  k: { e: number; times: number } | null;
}
interface Energy {
  /** 能量以 0.01 eV 為單位。 */
  e: number;
  /** 比較題：已知另一種光的能量（0.1 eV）與波長；直接算的題是 null。 */
  ref: { e: number; l: number; e2: number } | null;
}
interface Metal {
  l: number;
  /** 功函數以 0.1 eV 為單位。 */
  w: number;
}
const photon = numberFamily(SKILL, 'photon-energy', {
  1: lv<Light>({
    draw(r) {
      if (r.next() < 0.35) return { l: r.pick(LAMBDA), k: null };
      const times = r.pick([2, 3, 4, 5]);
      return { l: 0, k: { e: times * r.int(4, 40), times } };
    },
    fallback: { l: 400, k: null },
    digits: 4,
    ans: (p) => (p.k ? `${dec(p.k.e)}/${p.k.times}` : `1240/${p.l}`),
    stem: (p) =>
      p.k
        ? `乙光的波長是甲光的 $${p.k.times}$ 倍。甲光的每一個光子能量是 $${dec(p.k.e)}\\ ${U.eV}$，乙光的每一個光子能量是多少 $${U.eV}$？（光子能量 $E=\\dfrac{hc}{\\lambda}$）`
        : `波長 $${p.l}\\ ${U.nm}$ 的光，每一個光子的能量是多少 $${U.eV}$？${HC}`,
    hints: (p) => [p.k ? '先看誰的波長比較長。' : '波長已經用奈米了，可以直接代。', '波長越短，光子的能量越大，所以能量和波長成反比。', p.k ? '波長變成幾倍，能量就變成幾分之一。' : '$hc$ 的數字除以波長的數字。'],
    steps: (p) =>
      p.k
        ? [say('乙光的波長比較長，光子的能量比較小', '$hc$ 固定，波長在分母。'), calc(`能量變成 $\\dfrac{1}{${p.k.times}}$`, `${dec(p.k.e)}/${p.k.times}`, U.eV, '能量和波長成反比。', PHY.ratio)]
        : [say('波長的單位是奈米，和 $hc$ 的單位相配', '奈米會約掉，剩下電子伏特。', PHY.units), calc('$hc$ 除以波長', `1240/${p.l}`, U.eV, '光子的能量和波長成反比。')],
    traps: (p) =>
      p.k
        ? [
            [`${dec(p.k.e)}*${p.k.times}`, '方向反了。乙光波長比較長，光子的能量要比較小。', 'concept'],
            [dec(p.k.e), '波長不同，光子的能量就不同。', 'concept'],
          ]
        : [
            [`${p.l}/1240`, '除反了。波長越短，能量要越大。', 'concept'],
            [`1240*${p.l}`, '用乘的了。能量和波長成反比。', 'concept'],
          ],
    verify: (p) => (p.k ? [`x*${p.k.times}`, dec(p.k.e)] : [`x*${p.l}`, '1240']),
    seconds: 35,
  }),
  2: lv<Energy>({
    draw(r) {
      if (r.next() < 0.3) return { e: r.pick(ENERGY), ref: null };
      const e = r.int(12, 80);
      const l = r.int(20, 80) * 10;
      const e2 = r.int(12, 80);
      const l2 = (e * l) / e2;
      return e !== e2 && Number.isInteger(l2) && l2 >= 100 && l2 <= 1500 ? { e: 0, ref: { e, l, e2 } } : null;
    },
    fallback: { e: 310, ref: null },
    digits: 1,
    ans: (p) => (p.ref ? `${dec(p.ref.e)}*${p.ref.l}/${dec(p.ref.e2)}` : `1240/${dec(p.e, 2)}`),
    stem: (p) =>
      p.ref
        ? `不必知道 $hc$ 的數值也能算。某個單位制裡，波長 $${p.ref.l}\\ ${U.nm}$ 的光，每一個光子的能量記成 $${dec(p.ref.e)}$；另一種光的光子能量用同樣的單位記成 $${dec(p.ref.e2)}$。第二種光的波長是多少 $${U.nm}$？（光子能量 $E=\\dfrac{hc}{\\lambda}$）`
        : `某種光的每一個光子能量是 $${dec(p.e, 2)}\\ ${U.eV}$。這種光的波長是多少 $${U.nm}$？${HC}`,
    hints: (p) => ['知道的是能量，要求波長。', '能量乘以波長，剛好是固定的 $hc$。', p.ref ? '先用第一種光求出能量乘以波長，再除以第二種光的能量。' : '$hc$ 的數字除以能量的數字。'],
    steps: (p) =>
      p.ref
        ? [calc('用第一種光求出固定的乘積', `${dec(p.ref.e)}*${p.ref.l}`, '', '能量乘以波長就是 $hc$，每一種光都一樣。'), calc('除以第二種光的能量', `${dec(p.ref.e)}*${p.ref.l}/${dec(p.ref.e2)}`, U.nm, '乘積固定，除以能量就得到波長。', PHY.ratio)]
        : [say('能量和波長相乘是固定的 $1240\\ \\mathrm{eV\\cdot nm}$', '把關係式兩邊都乘以波長。', PHY.linear), calc('除以能量', `1240/${dec(p.e, 2)}`, U.nm, '兩邊都除以能量，就得到波長。')],
    traps: (p) =>
      p.ref
        ? [
            [`${p.ref.l}*${dec(p.ref.e2)}/${dec(p.ref.e)}`, '當成正比了。能量越大，波長要越短。', 'concept'],
            [String(p.ref.l), '能量不同，波長就不同。', 'concept'],
          ]
        : [
            [`1240*${dec(p.e, 2)}`, '用乘的了。能量越大，波長要越短。', 'concept'],
            [`${dec(p.e, 2)}/1240`, '除反了，是 $hc$ 除以能量。', 'concept'],
          ],
    verify: (p) => (p.ref ? [`x*${dec(p.ref.e2)}`, `${dec(p.ref.e)}*${p.ref.l}`] : [`x*${dec(p.e, 2)}`, '1240']),
    seconds: 45,
  }),
  3: lv<Metal>({
    draw(r) {
      const p = { l: r.pick(LAMBDA.slice(1, 14)), w: r.int(19, 55) };
      return 1240 / p.l - p.w / 10 >= 0.1 ? p : null;
    },
    fallback: { l: 248, w: 23 },
    digits: 4,
    ans: (p) => `1240/${p.l}-${dec(p.w)}`,
    stem: (p) => `用波長 $${p.l}\\ ${U.nm}$ 的光照射某種金屬，把一個電子從這種金屬拉出來最少要 $${dec(p.w)}\\ ${U.eV}$。被打出來的電子，動能最大是多少 $${U.eV}$？${HC}`,
    hints: () => ['一個光子把全部的能量交給一個電子。', '電子要先付出離開金屬的能量，剩下的才是動能。', '先求一個光子的能量，再扣掉離開金屬需要的能量。'],
    steps: (p) => [calc('一個光子的能量', `1240/${p.l}`, U.eV, '光子的能量和波長成反比。'), calc('扣掉離開金屬需要的能量', `1240/${p.l}-${dec(p.w)}`, U.eV, '能量不會憑空出現或消失，剩下的就是動能的最大值。')],
    traps: (p) => [
      [`1240/${p.l}`, '這是光子全部的能量，還要扣掉離開金屬需要的。', 'careless'],
      [`1240/${p.l}+${dec(p.w)}`, '電子離開金屬要付出能量，不是得到能量。', 'concept'],
      [dec(p.w), '這是離開金屬需要的能量，不是剩下的動能。', 'misread'],
    ],
    verify: (p) => [`(x+${dec(p.w)})*${p.l}`, '1240'],
    seconds: 70,
  }),
});

/** 能階：由低到高，以 0.1 eV 為單位，都是負的。 */
interface Levels {
  e: [number, number, number];
  hi: 1 | 2;
  lo: 0 | 1;
}
interface Absorb extends Levels {
  /** 照進來的光波長。 */
  up: boolean;
}
interface Jump {
  /** 高、低能階，以 0.01 eV 為單位。 */
  hi: number;
  lo: number;
}
interface Chain extends Jump {
  w: number;
}
const list = (e: readonly number[]): string => e.map((x) => `$${dec(x)}$`).join('、') + ` $${U.eV}$`;
const NAMES = ['最低的能階', '第二個能階', '第三個能階'] as const;
const levels = numberFamily(SKILL, 'level-jump', {
  1: lv<Absorb>({
    draw(r) {
      const a = -r.int(60, 140);
      const b = a + r.int(20, 50);
      const c = b + r.int(8, 25);
      if (c >= -3) return null;
      const [hi, lo] = r.pick([[1, 0], [2, 0], [2, 1]] as const);
      return { e: [a, b, c], hi, lo, up: r.next() < 0.5 };
    },
    fallback: { e: [-100, -60, -40], hi: 1, lo: 0, up: false },
    ans: (p) => `(${dec(p.e[p.hi])})-(${dec(p.e[p.lo])})`,
    stem: (p) => `某種假想的原子，能階由低到高是 ${list(p.e)}。電子從${NAMES[p.up ? p.lo : p.hi]}跳到${NAMES[p.up ? p.hi : p.lo]}，會${p.up ? '吸收' : '放出'}一個光子。這個光子的能量是多少 $${U.eV}$？`,
    hints: () => ['先把兩個能階的數字圈出來。', '光子的能量等於兩個能階的「差」，不是其中一個能階的數值。', '用高的減低的，兩個都是負數，注意正負號。'],
    steps: (p) => [say(`兩個能階是 $${dec(p.e[p.hi])}$ 和 $${dec(p.e[p.lo])}$`, '越靠近 0 的能階越高。'), calc('高的減低的', `(${dec(p.e[p.hi])})-(${dec(p.e[p.lo])})`, U.eV, `能量守恆：${p.up ? '電子增加的能量由光子帶來' : '電子減少的能量由光子帶走'}。`, PHY.integers)],
    traps: (p) => [
      [`abs(${dec(p.e[p.hi])}+(${dec(p.e[p.lo])}))`, '把兩個能階加起來了，要用減的。', 'concept'],
      [`abs(${dec(p.e[p.hi])})`, '用了一個能階的數值。光子的能量是兩個能階的差。', 'concept'],
      [`(${dec(p.e[p.lo])})-(${dec(p.e[p.hi])})`, '光子的能量是正的，要用高的減低的。', 'careless'],
    ],
    verify: (p) => [`x+(${dec(p.e[p.lo])})`, dec(p.e[p.hi])],
    seconds: 45,
  }),
  2: lv<Jump>({
    draw(r) {
      const d = 124_000 / r.pick(LAMBDA.slice(0, 16));
      const hi = -r.int(50, 500);
      return Number.isInteger(d) ? { hi, lo: hi - d } : null;
    },
    fallback: { hi: -150, lo: -400 },
    digits: 1,
    ans: (p) => `1240/((${dec(p.hi, 2)})-(${dec(p.lo, 2)}))`,
    stem: (p) => `某種假想原子的電子，從 $${dec(p.hi, 2)}\\ ${U.eV}$ 的能階跳到 $${dec(p.lo, 2)}\\ ${U.eV}$ 的能階，放出一個光子。這個光子的波長是多少 $${U.nm}$？${HC}`,
    hints: () => ['先求光子的能量，再求波長。', '光子的能量是兩個能階的差。', '高的減低的得到能量，再用 $hc$ 除以它。'],
    steps: (p) => [calc('光子的能量是能階的差', `(${dec(p.hi, 2)})-(${dec(p.lo, 2)})`, U.eV, '電子減少的能量由光子帶走。', PHY.integers), calc('$hc$ 除以能量', `1240/${dec(p.hi - p.lo, 2)}`, U.nm, '能量乘以波長是固定的。')],
    traps: (p) => [
      [`${dec(p.hi - p.lo, 2)}`, '這是光子的能量，題目問的是波長。', 'misread'],
      [`1240*${dec(p.hi - p.lo, 2)}`, '用乘的了。能量越大，波長要越短。', 'concept'],
      [`1240/${dec(-p.lo, 2)}`, '用了一個能階的數值，要用兩個能階的差。', 'concept'],
    ],
    verify: (p) => [`1240/x+(${dec(p.lo, 2)})`, dec(p.hi, 2)],
    seconds: 70,
  }),
  3: lv<Chain>({
    draw(r) {
      const hi = -r.int(5, 60) * 10;
      const d = r.int(25, 100) * 10;
      const w = r.int(19, 50) * 10;
      return d - w >= 20 ? { hi, lo: hi - d, w } : null;
    },
    fallback: { hi: -150, lo: -550, w: 230 },
    ans: (p) => `(${dec(p.hi, 2)})-(${dec(p.lo, 2)})-${dec(p.w, 2)}`,
    stem: (p) => `某種假想原子的電子，從 $${dec(p.hi, 2)}\\ ${U.eV}$ 的能階跳到 $${dec(p.lo, 2)}\\ ${U.eV}$ 的能階，放出一個光子。這個光子照在金屬上，而電子離開這種金屬最少需要 $${dec(p.w, 2)}\\ ${U.eV}$。打出來的電子，動能最大是多少 $${U.eV}$？`,
    hints: () => ['分成兩段看：原子放出光子，光子再打出電子。', '第一段：光子的能量是兩個能階的差。', '第二段：光子的能量扣掉離開金屬需要的，剩下的是動能。'],
    steps: (p) => [calc('光子的能量是能階的差', `(${dec(p.hi, 2)})-(${dec(p.lo, 2)})`, U.eV, '原子減少的能量由光子帶走。', PHY.integers), calc('扣掉離開金屬需要的能量', `${dec(p.hi - p.lo, 2)}-${dec(p.w, 2)}`, U.eV, '光子把全部的能量交給一個電子，剩下的是動能的最大值。')],
    traps: (p) => [
      [`${dec(p.hi - p.lo, 2)}`, '這是光子的能量，還要扣掉離開金屬需要的。', 'careless'],
      [`${dec(-p.lo, 2)}-${dec(p.w, 2)}`, '光子的能量是兩個能階的差，不是一個能階的數值。', 'concept'],
      [`${dec(p.hi - p.lo, 2)}+${dec(p.w, 2)}`, '電子離開金屬要付出能量，要用減的。', 'concept'],
    ],
    verify: (p) => [`(${dec(p.lo, 2)})+x+${dec(p.w, 2)}`, dec(p.hi, 2)],
    seconds: 85,
  }),
});

export const PHOTON: readonly GeneratorSpec[] = [photon, levels];
