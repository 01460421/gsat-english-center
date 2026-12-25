/** f.phy.heat 溫度、熱量與比熱。水的比熱在題幹寫 4.2 J/(g·°C)；其他物質寫「某種金屬」，不冒充真的數據。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.heat');
const C = '^\\circ\\mathrm{C}';
const SH = '\\mathrm{J/(g\\cdot{}^\\circ C)}';
const G = '\\mathrm{g}';

interface Warm {
  m: number;
  /** 比熱 × 10。 */
  c: number;
  t0: number;
  dt: number;
}
interface Boil {
  k: number;
  t0: number;
  dt: number;
  min: number;
}
const sub = (c: number): string => (c === 42 ? '水' : '某種金屬');
const heatQ = numberFamily(SKILL, 'heat-amount', {
  1: lv<Warm>({
    draw(r) {
      const dt = r.int(2, 60);
      return { m: r.int(2, 50) * 10, c: r.pick([42, 42, 4, 5, 9]), t0: r.int(10, 35), dt };
    },
    fallback: { m: 200, c: 42, t0: 20, dt: 30 },
    ans: (p) => `${p.m}*${dec(p.c)}*${p.dt}`,
    stem: (p) => `把 $${p.m}\\ ${G}$ 的${sub(p.c)}從 $${p.t0}\\ ${C}$ 加熱到 $${p.t0 + p.dt}\\ ${C}$，需要多少 $${U.J}$ 的熱量？（${p.c === 42 ? '水' : '這種金屬'}的比熱是 $${dec(p.c)}\\ ${SH}$，過程中沒有熱散失，也沒有改變狀態）`,
    hints: () => ['先找出三個量：質量、比熱、溫度「改變」多少。', '比熱說的是 1 公克升高 1 度需要多少熱量。', '質量、比熱、溫度的改變量，三個相乘。'],
    steps: (p) => [calc('溫度改變多少', `${p.t0 + p.dt}-${p.t0}`, C, '用的是改變量，不是最後的溫度。'), calc('質量 × 比熱 × 溫度改變量', `${p.m}*${dec(p.c)}*${p.dt}`, U.J, '每 1 公克、每升高 1 度需要的熱量是固定的。')],
    traps: (p) => [
      [`${p.m}*${dec(p.c)}*${p.t0 + p.dt}`, '用成最後的溫度了，要用溫度的改變量。', 'misread'],
      [`${p.m}*${p.dt}`, '忘了乘以比熱。', 'careless'],
      [`${dec(p.c)}*${p.dt}`, '這只是 1 公克需要的熱量，忘了乘以質量。', 'careless'],
    ],
    verify: (p) => [`x/${p.m}/${dec(p.c)}+${p.t0}`, String(p.t0 + p.dt)],
    seconds: 45,
  }),
  2: lv<Warm>({
    draw: (r) => ({ m: r.int(2, 40) * 10, c: r.pick([4, 5, 8, 9, 42]), t0: r.int(10, 40), dt: r.int(2, 50) }),
    fallback: { m: 100, c: 4, t0: 25, dt: 30 },
    ans: (p) => `${p.t0}+${dec(p.m * p.c * p.dt)}/(${p.m}*${dec(p.c)})`,
    stem: (p) => `$${p.m}\\ ${G}$ 的${sub(p.c)}原本是 $${p.t0}\\ ${C}$，吸收 $${dec(p.m * p.c * p.dt)}\\ ${U.J}$ 的熱量後，溫度變成多少 $${C}$？（比熱是 $${dec(p.c)}\\ ${SH}$，沒有熱散失，也沒有改變狀態）`,
    hints: () => ['問的是最後的溫度，不是升高幾度。', '先用熱量求出溫度升高多少。', '熱量除以（質量乘以比熱）是升高的度數，再加上原來的溫度。'],
    steps: (p) => [
      calc('整塊每升高 1 度需要的熱量', `${p.m}*${dec(p.c)}`, '\\mathrm{J/{}^\\circ C}', '質量乘以比熱。'),
      calc('溫度升高多少', `${dec(p.m * p.c * p.dt)}/(${p.m}*${dec(p.c)})`, C, '看吸收的熱量夠升高幾度。', PHY.linear),
      calc('加上原來的溫度', `${p.t0}+${p.dt}`, C, '題目問的是最後的溫度。'),
    ],
    traps: (p) => [
      [String(p.dt), '這是升高的度數，還要加上原來的溫度。', 'misread'],
      [`${p.t0}+${dec(p.m * p.c * p.dt)}/${p.m}`, '忘了除以比熱。', 'careless'],
      [`abs(${p.t0}-${p.dt})`, '吸收熱量溫度會升高，要用加的。', 'careless'],
    ],
    verify: (p) => [`${p.m}*${dec(p.c)}*(x-${p.t0})`, dec(p.m * p.c * p.dt)],
    seconds: 60,
  }),
  3: lv<Boil>({
    draw(r) {
      const p = { k: r.int(1, 20), t0: r.int(10, 35), dt: r.int(10, 65), min: r.int(1, 10) };
      const W = (7 * p.k * p.dt) / p.min;
      return Number.isInteger(W) && W % 10 === 0 && W >= 200 && W <= 1500 && p.t0 + p.dt < 100 ? p : null;
    },
    fallback: { k: 5, t0: 20, dt: 40, min: 2 },
    ans: (p) => `${(7 * p.k * p.dt) / p.min}*${p.min}*60/(${p.k * 100}*4.2)+${p.t0}`,
    stem: (p) => `用 $${(7 * p.k * p.dt) / p.min}\\ ${U.W}$ 的電熱壺加熱 $${p.k * 100}\\ ${G}$、$${p.t0}\\ ${C}$ 的水 $${p.min}$ 分鐘。假設電能全部變成水吸收的熱，水溫會變成多少 $${C}$？（水的比熱是 $4.2\\ ${SH}$）`,
    hints: () => ['瓦是每秒幾焦耳，所以時間要用秒。', '先算這段時間一共給了多少焦耳，再看能讓水升高幾度。', '功率乘以秒數得到熱量；除以（質量乘以比熱）是升高的度數，最後加上原來的溫度。'],
    steps: (p) => [
      calc('一共給了多少熱量', `${(7 * p.k * p.dt) / p.min}*${p.min}*60`, U.J, '1 瓦就是每秒 1 焦耳，分鐘要換成秒。', PHY.units),
      calc('水溫升高多少', `${420 * p.k * p.dt}/(${p.k * 100}*4.2)`, C, '熱量除以質量和比熱。'),
      calc('加上原來的溫度', `${p.t0}+${p.dt}`, C, '題目問的是最後的溫度。'),
    ],
    traps: (p) => [
      [String(p.dt), '這是升高的度數，還要加上原來的溫度。', 'misread'],
      [`${p.t0}+${p.dt}/60`, '分鐘沒有換成秒。', 'misread', PHY.units],
      [`${p.t0}+${p.dt}*4.2`, '忘了除以比熱。', 'careless'],
    ],
    verify: (p) => [`(x-${p.t0})*${p.k * 100}*4.2/60`, `${(7 * p.k * p.dt) / p.min}*${p.min}`],
    seconds: 100,
  }),
});

interface Mix {
  m1: number;
  t1: number;
  m2: number;
  t2: number;
}
interface Metal {
  /** 金屬質量、水質量（公克）與溫度。 */
  m: number;
  w: number;
  th: number;
  tw: number;
  rise: number;
}
const mixed = (p: Mix): string => `(${p.m1}*${p.t1}+${p.m2}*${p.t2})/(${p.m1}+${p.m2})`;
const mix = numberFamily(SKILL, 'mix', {
  1: lv<Mix>({
    draw(r) {
      const m = r.int(5, 50) * 10;
      const p = { m1: m, m2: m, t1: r.int(50, 95), t2: r.int(5, 30) };
      return p;
    },
    fallback: { m1: 200, m2: 200, t1: 80, t2: 20 },
    ans: mixed,
    stem: (p) => `把 $${p.m1}\\ ${G}$、$${p.t1}\\ ${C}$ 的熱水和 $${p.m2}\\ ${G}$、$${p.t2}\\ ${C}$ 的冷水混在一起，沒有熱散失。最後的溫度是多少 $${C}$？`,
    hints: () => ['熱水放熱、冷水吸熱，放出的和吸收的一樣多。', '兩杯都是水、質量又相同，熱水降幾度，冷水就升幾度。', '最後的溫度剛好在兩個溫度的正中間。'],
    steps: (p) => [calc('兩個溫度差多少', `${p.t1}-${p.t2}`, C, '熱水要降、冷水要升，合起來就是這個差。'), calc('質量相同，各改變一半：從冷水往上加一半的差', `${p.t2}+(${p.t1}-${p.t2})/2`, C, '同一種物質、質量相同時，放出和吸收的熱量相同，溫度改變也相同。')],
    traps: (p) => [
      [`${p.t1}+${p.t2}`, '溫度不能相加。混合後會在兩個溫度中間。', 'concept'],
      [`${p.t1}-${p.t2}`, '這是溫度差，不是最後的溫度。', 'misread'],
      [`(${p.t1}-${p.t2})/2`, '這是各自改變幾度，還要加上冷水原來的溫度。', 'careless'],
    ],
    verify: (p) => [`${p.t1}-x`, `x-${p.t2}`],
    seconds: 40,
  }),
  2: lv<Mix>({
    draw(r) {
      const p = { m1: r.int(1, 12) * 50, m2: r.int(1, 12) * 50, t1: r.int(50, 95), t2: r.int(5, 30) };
      return p.m1 !== p.m2 && Number.isInteger((2 * (p.m1 * p.t1 + p.m2 * p.t2)) / (p.m1 + p.m2)) ? p : null;
    },
    fallback: { m1: 100, m2: 300, t1: 80, t2: 20 },
    ans: mixed,
    stem: (p) => `把 $${p.m1}\\ ${G}$、$${p.t1}\\ ${C}$ 的熱水倒進 $${p.m2}\\ ${G}$、$${p.t2}\\ ${C}$ 的冷水，沒有熱散失。最後的溫度是多少 $${C}$？`,
    hints: () => ['兩杯水的質量不一樣，不能直接取正中間。', '放出的熱量等於吸收的熱量；都是水，比熱可以約掉。', '設最後是 $T$ 度：熱水質量乘以降的度數，等於冷水質量乘以升的度數。'],
    steps(p) {
      const T = String((p.m1 * p.t1 + p.m2 * p.t2) / (p.m1 + p.m2));
      return [
        { do: '放出的熱量＝吸收的熱量（比熱約掉）', show: { l: `${p.m1}*(${p.t1}-T)`, op: '=', r: `${p.m2}*(T-${p.t2})`, at: { T } }, why: '沒有散失，熱水放出的全部被冷水吸收。' },
        calc('整理：總共的「質量×溫度」除以總質量', mixed(p), C, '把有 $T$ 的項移到同一邊，再除以總質量。', PHY.linear),
      ];
    },
    traps: (p) => [
      [`(${p.t1}+${p.t2})/2`, '直接平均了。兩杯質量不同，質量大的那杯影響比較大。', 'concept'],
      [`(${p.m1}*${p.t2}+${p.m2}*${p.t1})/(${p.m1}+${p.m2})`, '質量和溫度配反了。', 'careless'],
    ],
    verify: (p) => [`${p.m1}*(${p.t1}-x)`, `${p.m2}*(x-${p.t2})`],
    seconds: 75,
  }),
  3: lv<Metal>({
    draw(r) {
      const p = { m: r.int(2, 20) * 50, w: r.int(1, 8) * 50, th: r.pick([80, 85, 90, 95, 100]), tw: r.int(10, 30), rise: r.int(2, 15) };
      const c = (p.w * 4.2 * p.rise) / (p.m * (p.th - p.tw - p.rise));
      return c >= 0.1 && c <= 1.2 ? p : null;
    },
    fallback: { m: 200, w: 100, th: 100, tw: 20, rise: 10 },
    digits: 3,
    ans: (p) => `${p.w}*4.2*${p.rise}/(${p.m}*(${p.th}-${p.tw + p.rise}))`,
    stem: (p) => `把 $${p.m}\\ ${G}$、$${p.th}\\ ${C}$ 的金屬塊放進 $${p.w}\\ ${G}$、$${p.tw}\\ ${C}$ 的水裡，最後一起變成 $${p.tw + p.rise}\\ ${C}$。忽略容器吸收的熱與散失的熱，這種金屬的比熱是多少 $${SH}$？（水的比熱是 $4.2\\ ${SH}$）`,
    hints: () => ['誰放熱？誰吸熱？兩個的溫度各改變多少？', '水吸收的熱量，就是金屬放出的熱量。', '先算水吸收多少焦耳，再除以金屬的質量和金屬降低的度數。'],
    steps: (p) => [
      calc('水吸收的熱量', `${p.w}*4.2*${p.rise}`, U.J, `水從 $${p.tw}$ 度升到 $${p.tw + p.rise}$ 度，升高 $${p.rise}$ 度。`),
      say(`金屬從 $${p.th}$ 度降到 $${p.tw + p.rise}$ 度，降低 $${p.th - p.tw - p.rise}$ 度`, '最後兩個溫度相同。'),
      calc('除以金屬的質量和降低的度數', `${dec(p.w * 42 * p.rise)}/(${p.m}*${p.th - p.tw - p.rise})`, SH, '金屬放出的熱量等於水吸收的熱量。', PHY.linear),
    ],
    traps: (p) => [
      [`${p.w}*4.2*${p.rise}/(${p.m}*${p.rise})`, '金屬降低的度數和水升高的度數不一樣，要分開算。', 'concept'],
      [`${p.w}*4.2*${p.rise}/(${p.m}*${p.th})`, '要用金屬的溫度改變量，不是一開始的溫度。', 'misread'],
      [`${p.w}*${p.rise}/(${p.m}*(${p.th}-${p.tw + p.rise}))`, '忘了乘以水的比熱。', 'careless'],
    ],
    verify: (p) => [`x*${p.m}*(${p.th}-${p.tw + p.rise})/${p.w}/4.2+${p.tw}`, String(p.tw + p.rise)],
    seconds: 110,
  }),
}, 2);

export const HEAT: readonly GeneratorSpec[] = [heatQ, mix];
