/** f.phy.circuit 電流、電壓、電阻與電功率。電源一律理想，導線電阻不計。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.circuit');

interface Ohm {
  /** 電流以 0.1 A 為單位。 */
  i: number;
  R: number;
  ask: 'V' | 'I' | 'R';
}
interface Series {
  i: number;
  a: number;
  b: number;
}
interface Parallel {
  V: number;
  a: number;
  b: number;
}
const volt = (p: Ohm): string => dec(p.i * p.R);
const ohm = numberFamily(SKILL, 'ohm', {
  1: lv<Ohm>({
    draw: (r) => ({ i: r.int(1, 30), R: r.int(2, 60), ask: r.pick(['V', 'I', 'R'] as const) }),
    fallback: { i: 5, R: 12, ask: 'I' },
    ans: (p) => (p.ask === 'V' ? `${dec(p.i)}*${p.R}` : p.ask === 'I' ? `${volt(p)}/${p.R}` : `${volt(p)}/${dec(p.i)}`),
    stem: (p) =>
      p.ask === 'V'
        ? `$${p.R}\\ ${U.ohm}$ 的電阻通過 $${dec(p.i)}\\ ${U.A}$ 的電流，電阻兩端的電壓是多少 $${U.V}$？`
        : p.ask === 'I'
          ? `$${p.R}\\ ${U.ohm}$ 的電阻，兩端接上 $${volt(p)}\\ ${U.V}$ 的電壓，通過的電流是多少 $${U.A}$？`
          : `某個電阻兩端的電壓是 $${volt(p)}\\ ${U.V}$ 時，通過的電流是 $${dec(p.i)}\\ ${U.A}$。電阻是多少 $${U.ohm}$？`,
    hints: (p) => ['先寫下題目給了電壓、電流、電阻中的哪兩個。', '電壓等於電流乘以電阻。', p.ask === 'V' ? '兩個已知數相乘。' : p.ask === 'I' ? '要求電流，就用電壓除以電阻。' : '要求電阻，就用電壓除以電流。'],
    steps: (p) => [
      say('寫下關係：電壓＝電流×電阻', '電壓推動電流；電阻越大，要推動同樣的電流就需要越大的電壓。'),
      p.ask === 'V' ? calc('電流乘以電阻', `${dec(p.i)}*${p.R}`, U.V, '兩個都是已知的，直接相乘。') : p.ask === 'I' ? calc('電壓除以電阻', `${volt(p)}/${p.R}`, U.A, '兩邊都除以電阻。') : calc('電壓除以電流', `${volt(p)}/${dec(p.i)}`, U.ohm, '兩邊都除以電流。'),
    ],
    traps: (p) =>
      p.ask === 'V'
        ? [
            [`${p.R}/${dec(p.i)}`, '用除的了。電壓等於電流乘以電阻。', 'concept'],
            [`${dec(p.i)}/${p.R}`, '用除的了。電壓等於電流乘以電阻。', 'concept'],
          ]
        : p.ask === 'I'
          ? [
              [`${p.R}/${volt(p)}`, '除反了。電阻越大，電流應該越小。', 'concept'],
              [`${volt(p)}*${p.R}`, '用乘的了。電流等於電壓除以電阻。', 'concept'],
            ]
          : [
              [`${dec(p.i)}/${volt(p)}`, '除反了。電阻是每 1 安培需要幾伏特。', 'concept'],
              [`${volt(p)}*${dec(p.i)}`, '這是電功率的算法，不是電阻。', 'concept'],
            ],
    verify: (p) => (p.ask === 'V' ? [`x/${p.R}`, dec(p.i)] : p.ask === 'I' ? [`x*${p.R}`, volt(p)] : [`x*${dec(p.i)}`, volt(p)]),
    seconds: 30,
  }),
  2: lv<Series>({
    draw(r) {
      const p = { i: r.int(1, 20), a: r.int(1, 30), b: r.int(1, 30) };
      return p.a !== p.b ? p : null;
    },
    fallback: { i: 5, a: 8, b: 16 },
    ans: (p) => `${dec(p.i * (p.a + p.b))}/(${p.a}+${p.b})*${p.b}`,
    stem: (p) => `$${p.a}\\ ${U.ohm}$ 和 $${p.b}\\ ${U.ohm}$ 的兩個電阻**串聯**後，接在 $${dec(p.i * (p.a + p.b))}\\ ${U.V}$ 的理想電池上。$${p.b}\\ ${U.ohm}$ 的電阻兩端的電壓是多少 $${U.V}$？`,
    hints: (p) => ['串聯只有一條路，兩個電阻的什麼會相同？', '電流相同。先求總電阻，再求電流。', `串聯的總電阻是相加；求出電流後，再乘以 $${p.b}$。`],
    steps: (p) => [
      calc('總電阻', `${p.a}+${p.b}`, U.ohm, '串聯時電流要依序通過兩個，電阻相加。'),
      calc('電路的電流', `${dec(p.i * (p.a + p.b))}/(${p.a}+${p.b})`, U.A, '整個電路的電壓除以總電阻。'),
      calc(`乘以 $${p.b}\\ ${U.ohm}$`, `${dec(p.i)}*${p.b}`, U.V, '只看這個電阻：自己的電壓等於電流乘以自己的電阻。'),
    ],
    traps: (p) => [
      [dec(p.i * (p.a + p.b)), '這是電池的電壓，兩個電阻要一起分。', 'concept'],
      [`${dec(p.i)}*${p.a}`, '這是另一個電阻的電壓。', 'misread'],
      [`${dec(p.i * (p.a + p.b))}/2`, '不是平分。電流相同，電阻大的分到比較多電壓。', 'concept'],
    ],
    verify: (p) => [`x+x/${p.b}*${p.a}`, dec(p.i * (p.a + p.b))],
    seconds: 60,
  }),
  3: lv<Parallel>({
    draw(r) {
      const p = { V: r.int(2, 48), a: r.int(2, 40), b: r.int(2, 40) };
      return p.a !== p.b && p.V * 100 % p.a === 0 && p.V * 100 % p.b === 0 ? p : null;
    },
    fallback: { V: 12, a: 4, b: 6 },
    ans: (p) => `${p.V}/${p.a}+${p.V}/${p.b}`,
    stem: (p) => `$${p.a}\\ ${U.ohm}$ 和 $${p.b}\\ ${U.ohm}$ 的兩個電阻**並聯**後，接在 $${p.V}\\ ${U.V}$ 的理想電池上。電池流出的總電流是多少 $${U.A}$？`,
    hints: () => ['並聯時，兩個電阻的什麼會相同？', '兩個電阻的電壓都等於電池電壓，分別求電流。', '總電流是兩條路的電流相加。'],
    steps: (p) => [
      calc(`$${p.a}\\ ${U.ohm}$ 的電流`, `${p.V}/${p.a}`, U.A, '並聯時，每個電阻兩端的電壓都是電池電壓。'),
      calc(`$${p.b}\\ ${U.ohm}$ 的電流`, `${p.V}/${p.b}`, U.A, '同樣用電池電壓。'),
      calc('兩條路的電流相加', `${p.V}/${p.a}+${p.V}/${p.b}`, U.A, '電荷不會消失，分開的電流合起來就是總電流。'),
    ],
    traps: (p) => [
      [`${p.V}/(${p.a}+${p.b})`, '這是串聯的算法。並聯時總電阻會比每一個都小。', 'concept'],
      [`${p.V}/${Math.min(p.a, p.b)}`, '只算了其中一條路的電流。', 'careless'],
    ],
    // 換一種方法：等效電阻＝積除以和。
    verify: (p) => [`x*${p.a}*${p.b}/(${p.a}+${p.b})`, String(p.V)],
    seconds: 70,
  }),
});

interface Device {
  V: number;
  i: number;
  ask: 'P' | 'I';
}
interface Bill {
  P: number;
  h: number;
  days: number;
}
interface Rated {
  V: number;
  P: number;
  low: number;
}
const power = numberFamily(SKILL, 'power', {
  1: lv<Device>({
    draw: (r) => ({ V: r.pick([5, 6, 9, 12, 20, 24, 110, 220]), i: r.int(1, 80), ask: r.pick(['P', 'I'] as const) }),
    fallback: { V: 110, i: 50, ask: 'P' },
    ans: (p) => (p.ask === 'P' ? `${p.V}*${dec(p.i)}` : `${dec(p.V * p.i)}/${p.V}`),
    stem: (p) => (p.ask === 'P' ? `某電器接在 $${p.V}\\ ${U.V}$ 的電壓下，通過 $${dec(p.i)}\\ ${U.A}$ 的電流。它消耗的電功率是多少 $${U.W}$？` : `某電器接在 $${p.V}\\ ${U.V}$ 的電壓下，消耗的電功率是 $${dec(p.V * p.i)}\\ ${U.W}$。通過它的電流是多少 $${U.A}$？`),
    hints: (p) => ['電功率說的是每秒用掉多少焦耳的電能。', '電功率等於電壓乘以電流。', p.ask === 'P' ? '兩個已知數相乘。' : '要求電流，就用電功率除以電壓。'],
    steps: (p) => [say('寫下關係：電功率＝電壓×電流', '電壓是每 1 庫侖給多少焦耳，電流是每秒幾庫侖，相乘就是每秒幾焦耳。'), p.ask === 'P' ? calc('電壓乘以電流', `${p.V}*${dec(p.i)}`, U.W, '兩個都是已知的，直接相乘。') : calc('電功率除以電壓', `${dec(p.V * p.i)}/${p.V}`, U.A, '兩邊都除以電壓。')],
    traps: (p) =>
      p.ask === 'P'
        ? [
            [`${p.V}/${dec(p.i)}`, '這是電阻的算法。電功率要用乘的。', 'concept'],
            [`${dec(p.i)}/${p.V}`, '用除的了。電功率等於電壓乘以電流。', 'concept'],
          ]
        : [
            [`${dec(p.V * p.i)}*${p.V}`, '用乘的了。電流等於電功率除以電壓。', 'concept'],
            [`${p.V}/${dec(p.V * p.i)}`, '除反了，是電功率除以電壓。', 'concept'],
          ],
    verify: (p) => (p.ask === 'P' ? [`x/${p.V}`, dec(p.i)] : [`x*${p.V}`, dec(p.V * p.i)]),
    seconds: 30,
  }),
  2: lv<Bill>({
    draw: (r) => ({ P: r.int(1, 30) * 50, h: r.int(1, 12), days: r.pick([5, 10, 20, 30]) }),
    fallback: { P: 800, h: 2, days: 30 },
    ans: (p) => `${p.P}/1000*${p.h}*${p.days}`,
    stem: (p) => `一台 $${p.P}\\ ${U.W}$ 的電器，每天使用 $${p.h}$ 小時。$${p.days}$ 天一共用了幾**度**電？（1 度是 1000 瓦的電器使用 1 小時的電能）`,
    hints: () => ['1 度電用的是「千瓦」和「小時」。', '先把瓦換成千瓦。', '千瓦乘以全部的小時數。'],
    steps: (p) => [calc('瓦換成千瓦', `${p.P}/1000`, '\\mathrm{kW}', '1 千瓦是 1000 瓦。', PHY.units), calc('一共用了幾小時', `${p.h}*${p.days}`, '\\mathrm{h}', '每天的時數乘以天數。'), calc('千瓦乘以小時', `${p.P}/1000*${p.h}*${p.days}`, '\\mathrm{kW\\cdot h}', '1 千瓦用 1 小時就是 1 度。')],
    traps: (p) => [
      [`${p.P}*${p.h}*${p.days}`, '瓦還沒換成千瓦。', 'misread', PHY.units],
      [`${p.P}/1000*${p.h}`, '這是一天的用電量，忘了乘以天數。', 'careless'],
      [`${p.P}/1000*${p.h}*${p.days}*3600`, '時間不用換成秒，度的定義用的就是小時。', 'concept'],
    ],
    verify: (p) => [`x/${p.days}/${p.h}*1000`, String(p.P)],
    seconds: 50,
  }),
  3: lv<Rated>({
    draw(r) {
      const V = r.pick([12, 24, 100, 110, 120, 200, 220]);
      const k = r.pick([2, 4, 5]);
      const n = r.int(1, k - 1);
      const P = r.int(1, 60) * 25;
      return Number.isInteger((V * n) / k) ? { V, P, low: (V * n) / k } : null;
    },
    fallback: { V: 220, P: 1000, low: 110 },
    ans: (p) => `${p.P}*(${p.low}/${p.V})^2`,
    stem: (p) => `一個電熱器標示「$${p.V}\\ ${U.V}$、$${p.P}\\ ${U.W}$」，也就是接 $${p.V}\\ ${U.V}$ 時電功率是 $${p.P}\\ ${U.W}$。如果改接 $${p.low}\\ ${U.V}$，而且電阻不變，電功率是多少 $${U.W}$？`,
    hints: () => ['同一個電熱器，改變電壓時，什麼沒有變？', '電阻不變時，電壓變小，電流也跟著變小。', '電壓變成幾倍，電流也變成幾倍；電功率是兩個相乘，要乘兩次這個倍數。'],
    steps: (p) => [
      calc('電壓變成原來的幾倍', `${p.low}/${p.V}`, '', '拿新的電壓和標示的電壓比。', PHY.ratio),
      say('電阻不變，電流也變成同樣的倍數', '電流等於電壓除以電阻。'),
      calc('電功率＝電壓×電流，要乘兩次這個倍數', `${p.P}*(${p.low}/${p.V})^2`, U.W, '兩個因數都變了，所以是倍數的平方。'),
    ],
    traps: (p) => [
      [`${p.P}*${p.low}/${p.V}`, '只乘了一次倍數。電壓變小時，電流也變小。', 'concept'],
      [String(p.P), '標示的電功率只在標示的電壓下才成立。', 'concept'],
      [`${p.P}*(1-${p.low}/${p.V})`, '不能用扣掉的比例算，要乘以倍數的平方。', 'calculation'],
    ],
    // 換一種方法：電阻由標示值求出，兩次的 V²/P 要相同。
    verify: (p) => [`x*${p.V}^2`, `${p.low}^2*${p.P}`],
    seconds: 90,
  }),
});

export const CIRCUIT: readonly GeneratorSpec[] = [ohm, power];
