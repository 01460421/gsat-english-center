/** f.phy.density-pressure 密度、壓力與浮力。水的密度在題幹寫 1 g/cm³（1000 kg/m³）。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.density-pressure');
const D = '\\mathrm{g/cm^3}';
const CM3 = '\\mathrm{cm^3}';
const G = '\\mathrm{g}';
const g = '重力加速度取 $10\\ \\mathrm{m/s^2}$';

interface Block {
  /** 密度 × 10。 */
  d: number;
  V: number;
  ask: 'd' | 'm' | 'V';
}
interface Sink {
  d: number;
  V: number;
  before: number;
}
interface Hollow {
  /** 密度 × 10。 */
  d: number;
  /** 金屬、空心的體積。 */
  solid: number;
  hole: number;
}
interface Float {
  /** 密度 × 100（比水小）。 */
  d: number;
  V: number;
}
const density = numberFamily(SKILL, 'density', {
  1: lv<Block>({
    draw: (r) => ({ d: r.int(5, 90), V: r.int(2, 30) * 10, ask: r.pick(['d', 'm', 'V'] as const) }),
    fallback: { d: 27, V: 20, ask: 'd' },
    ans: (p) => (p.ask === 'd' ? `${(p.d * p.V) / 10}/${p.V}` : p.ask === 'm' ? `${dec(p.d)}*${p.V}` : `${(p.d * p.V) / 10}/${dec(p.d)}`),
    stem: (p) =>
      p.ask === 'd'
        ? `一塊實心材料的質量是 $${(p.d * p.V) / 10}\\ ${G}$，體積是 $${p.V}\\ ${CM3}$。它的密度是多少 $${D}$？`
        : p.ask === 'm'
          ? `一塊實心材料的密度是 $${dec(p.d)}\\ ${D}$，體積是 $${p.V}\\ ${CM3}$。它的質量是多少 $${G}$？`
          : `一塊實心材料的密度是 $${dec(p.d)}\\ ${D}$，質量是 $${(p.d * p.V) / 10}\\ ${G}$。它的體積是多少 $${CM3}$？`,
    hints: (p) => ['密度的單位是「公克每立方公分」，單位就說出了算法。', '密度是每 1 立方公分有幾公克。', p.ask === 'd' ? '質量除以體積。' : p.ask === 'm' ? '每 1 立方公分的質量，乘以有幾立方公分。' : '總質量除以每 1 立方公分的質量。'],
    steps: (p) => [
      say(`密度就是 $1\\ ${CM3}$ 有幾公克`, '從單位就看得出來：公克除以立方公分。'),
      p.ask === 'd' ? calc('質量除以體積', `${(p.d * p.V) / 10}/${p.V}`, D, '平均分給每 1 立方公分。') : p.ask === 'm' ? calc('密度乘以體積', `${dec(p.d)}*${p.V}`, G, '有幾個 1 立方公分，就有幾份。') : calc('質量除以密度', `${(p.d * p.V) / 10}/${dec(p.d)}`, CM3, '看總質量包含幾份 1 立方公分的質量。'),
    ],
    traps: (p) =>
      p.ask === 'd'
        ? [
            [`${p.V}/${(p.d * p.V) / 10}`, '除反了。看單位：公克在分子。', 'concept'],
            [`${(p.d * p.V) / 10}*${p.V}`, '用乘的了。密度是每一份體積有多少質量，要用除的。', 'concept'],
          ]
        : p.ask === 'm'
          ? [
              [`${p.V}/${dec(p.d)}`, '用除的了。每 1 立方公分有這麼多公克，要乘以體積。', 'concept'],
              [`${dec(p.d)}/${p.V}`, '用除的了。每 1 立方公分有這麼多公克，要乘以體積。', 'concept'],
            ]
          : [
              [`${(p.d * p.V) / 10}*${dec(p.d)}`, '用乘的了。看單位：公克要被約掉，所以要除以密度。', 'concept'],
              [`${dec(p.d)}/${(p.d * p.V) / 10}`, '除反了，是質量除以密度。', 'concept'],
            ],
    verify: (p) => (p.ask === 'd' ? [`x*${p.V}`, String((p.d * p.V) / 10)] : p.ask === 'm' ? [`x/${p.V}`, dec(p.d)] : [`x*${dec(p.d)}`, String((p.d * p.V) / 10)]),
    seconds: 35,
  }),
  2: lv<Sink>({
    // 常見岩石大約 2 到 3.5。
    draw: (r) => ({ d: r.int(20, 35), V: r.int(5, 60), before: r.int(4, 14) * 10 }),
    fallback: { d: 27, V: 20, before: 50 },
    ans: (p) => `${dec(p.d * p.V)}/${p.V}`,
    stem: (p) => `量筒裡原本有 $${p.before}\\ \\mathrm{mL}$ 的水，放進一塊質量 $${dec(p.d * p.V)}\\ ${G}$ 的石頭，石頭完全沉入水中，水面升到 $${p.before + p.V}\\ \\mathrm{mL}$。石頭的密度是多少 $${D}$？`,
    hints: () => ['石頭的體積藏在哪兩個讀數裡？', '石頭占掉的空間，等於水面上升的體積。1 毫升就是 1 立方公分。', '兩個讀數相減是體積；質量除以體積。'],
    steps: (p) => [calc('水面上升的體積就是石頭的體積', `${p.before + p.V}-${p.before}`, CM3, '石頭完全沉入，擠開和自己一樣大的體積；1 毫升是 1 立方公分。'), calc('質量除以體積', `${dec(p.d * p.V)}/${p.V}`, D, '密度的定義。')],
    traps: (p) => [
      [`${dec(p.d * p.V)}/${p.before + p.V}`, '用了水面最後的讀數，那是水加上石頭的體積。', 'misread'],
      [`${dec(p.d * p.V)}/${p.before}`, '用了水原本的體積，石頭的體積要用相減的。', 'misread'],
      [`${p.V}/${dec(p.d * p.V)}`, '除反了，密度是質量除以體積。', 'concept'],
    ],
    verify: (p) => [`x*(${p.before + p.V}-${p.before})`, dec(p.d * p.V)],
    seconds: 55,
  }),
  3: lv<Hollow>({
    draw(r) {
      const p = { d: r.pick([25, 27, 45, 70, 78, 80, 90]), solid: r.int(2, 30) * 10, hole: r.int(1, 30) * 10 };
      return p.solid !== p.hole ? p : null;
    },
    fallback: { d: 27, solid: 100, hole: 50 },
    ans: (p) => `${p.solid + p.hole}-${(p.d * p.solid) / 10}/${dec(p.d)}`,
    stem: (p) => `一顆**空心**的金屬球，從外面量到的體積是 $${p.solid + p.hole}\\ ${CM3}$，質量是 $${(p.d * p.solid) / 10}\\ ${G}$。這種金屬的密度是 $${dec(p.d)}\\ ${D}$。球裡面空心的部分有多少 $${CM3}$？（空心裡的空氣很輕，不計）`,
    hints: () => ['從外面量到的體積，包含了哪兩個部分？', '質量全部來自金屬。用質量和密度，可以算出金屬自己占多少體積。', '質量除以密度是金屬的體積；外面量到的體積減掉它，就是空心的部分。'],
    steps: (p) => [calc('金屬自己的體積', `${(p.d * p.solid) / 10}/${dec(p.d)}`, CM3, '質量除以密度。'), calc('外面的體積減掉金屬的體積', `${p.solid + p.hole}-${p.solid}`, CM3, '剩下的就是空心的部分。')],
    traps: (p) => [
      [`${p.solid}`, '這是金屬自己的體積，題目問的是空心的部分。', 'misread'],
      [`${p.solid + p.hole}`, '這是整顆球的體積，還要減掉金屬占的部分。', 'misread'],
      [`${(p.d * p.solid) / 10}/${p.solid + p.hole}`, '這是整顆球平均的密度，不是體積。', 'concept'],
    ],
    verify: (p) => [`(${p.solid + p.hole}-x)*${dec(p.d)}`, String((p.d * p.solid) / 10)],
    seconds: 75,
  }),
}, 2);

interface Stand {
  F: number;
  /** 面積（平方公分）。 */
  A: number;
}
interface Deep {
  h: number;
  /** 液體密度（公斤／立方公尺）。 */
  d: number;
}
interface Window {
  /** 深度（公尺）。 */
  h: number;
  /** 面積 × 100（平方公尺）。 */
  A: number;
}
interface Scale {
  /** 空氣中、水中的讀數，以 0.1 牛頓為單位。 */
  air: number;
  water: number;
}
const pressure = numberFamily(SKILL, 'pressure', {
  1: lv<Stand>({
    draw: (r) => ({ F: r.int(2, 120) * 5, A: r.pick([2, 4, 5, 8, 10, 20, 25, 40, 50]) }),
    fallback: { F: 60, A: 5 },
    ans: (p) => `${p.F}/${dec(p.A, 2)}`,
    stem: (p) => `重 $${p.F}\\ ${U.N}$ 的箱子靜止放在水平地面上，和地面接觸的面積是 $${dec(p.A, 2)}\\ \\mathrm{m^2}$。箱子對地面的壓力是多少 $${U.Pa}$？（這裡的壓力指每單位面積受的力）`,
    hints: () => ['帕就是「每平方公尺幾牛頓」。', '垂直的力除以接觸的面積。', '這裡的力就是箱子的重量，除以小於 1 的數，結果會變大。'],
    steps: (p) => [say('箱子壓地面的力等於它的重量', '地面水平、箱子靜止，沒有其他鉛直的力。', PHY.forces), calc('力除以面積', `${p.F}/${dec(p.A, 2)}`, U.Pa, '壓力是每 1 平方公尺受多少力。')],
    traps: (p) => [
      [`${p.F}*${dec(p.A, 2)}`, '用乘的了。同樣的力，面積越小，壓力越大，所以要用除的。', 'concept'],
      [`${p.F}`, '這是力，還要除以面積。', 'concept'],
      [`${p.F}/${dec(p.A, 1)}`, '小數點移錯一位，再算一次。', 'calculation'],
    ],
    verify: (p) => [`x*${dec(p.A, 2)}`, String(p.F)],
    seconds: 35,
  }),
  2: lv<Deep>({
    draw: (r) => ({ h: r.int(2, 80) * 5, d: r.pick([800, 900, 1000, 1000, 1200]) }),
    fallback: { h: 50, d: 1000 },
    ans: (p) => `${p.d}*10*${dec(p.h, 2)}`,
    stem: (p) => `容器裡裝著密度 $${p.d}\\ \\mathrm{kg/m^3}$ 的液體。液面下 $${p.h}\\ \\mathrm{cm}$ 深的地方，由液體造成的壓力是多少 $${U.Pa}$？（不計大氣壓力，${g}）`,
    hints: () => ['深度給的是公分，其他的量用的是公尺。', '液體的壓力看三件事：液體密度、重力加速度、深度。和容器形狀無關。', '深度換成公尺後，三個相乘。'],
    steps: (p) => [calc('深度換成公尺', `${p.h}/100`, U.m, '密度的單位用的是公尺。', PHY.units), calc('密度 × 重力加速度 × 深度', `${p.d}*10*${dec(p.h, 2)}`, U.Pa, '這就是上面那一柱液體壓在每 1 平方公尺上的重量。')],
    traps: (p) => [
      [`${p.d}*10*${p.h}`, '深度還沒換成公尺。', 'misread', PHY.units],
      [`${p.d}*${dec(p.h, 2)}`, '忘了乘以重力加速度，還不是壓力。', 'careless'],
    ],
    verify: (p) => [`x/${p.d}/10*100`, String(p.h)],
    seconds: 55,
  }),
  3: lv<Window>({
    draw(r) {
      const p = { h: r.int(2, 40), A: r.pick([1, 2, 4, 5, 10, 20, 25, 50]) };
      return p.h * 10 !== p.A ? p : null;
    },
    fallback: { h: 6, A: 5 },
    ans: (p) => `1000*10*${p.h}*${dec(p.A, 2)}`,
    stem: (p) => `潛水艇停在湖裡，頂部有一扇水平的窗，在水面下 $${p.h}\\ \\mathrm{m}$，面積 $${dec(p.A, 2)}\\ \\mathrm{m^2}$。湖水壓在這扇窗上的力是多少 $${U.N}$？（水的密度是 $1000\\ \\mathrm{kg/m^3}$，不計大氣壓力，${g}）`,
    hints: () => ['題目問的是力，不是壓力。兩者差在哪裡？', '先算那個深度的水壓，再換成力。', '壓力是每 1 平方公尺受的力，所以乘以面積就是全部的力。'],
    steps: (p) => [calc('那個深度的水壓', `1000*10*${p.h}`, U.Pa, '密度 × 重力加速度 × 深度。'), calc('壓力乘以面積', `${10000 * p.h}*${dec(p.A, 2)}`, U.N, '每 1 平方公尺受這麼多力，有幾平方公尺就乘幾。')],
    traps: (p) => [
      [`1000*10*${p.h}`, '這是壓力，題目問的是整扇窗受的力，還要乘以面積。', 'misread'],
      [`1000*10*${p.h}/${dec(p.A, 2)}`, '用除的了。壓力乘以面積才是力。', 'concept'],
      [`1000*${p.h}*${dec(p.A, 2)}`, '忘了乘以重力加速度，還不是力。', 'careless'],
    ],
    verify: (p) => [`x/${dec(p.A, 2)}/10/1000`, String(p.h)],
    seconds: 70,
  }),
}, 2);

interface Under {
  /** 排開的體積（立方公分）。 */
  V: number;
  /** 液體密度 × 10。 */
  d: number;
}
/** 浮力自成一種題型：能力的目標有「會浮還是會沉」，不能只考密度和水壓就算會了。 */
const buoyancy = numberFamily(SKILL, 'buoyancy', {
  2: lv<Scale>({
    draw(r) {
      const air = r.int(20, 150);
      const water = r.int(5, 140);
      // 金屬塊的密度是空氣中讀數 ÷ 讀數差（g/cm³）：鋁約 2.7、鉛約 11.3，超出這個範圍就不像金屬。
      const d = air / (air - water);
      return air - water >= 5 && d >= 2.5 && d <= 11.5 ? { air, water } : null;
    },
    fallback: { air: 54, water: 34 },
    ans: (p) => `(${dec(p.air)}-${dec(p.water)})/(1000*10)*1000000`,
    stem: (p) => `用彈簧秤吊著一個金屬塊，在空氣中的讀數是 $${dec(p.air)}\\ ${U.N}$；讓金屬塊完全沉入水中、不碰到底，讀數變成 $${dec(p.water)}\\ ${U.N}$。金屬塊的體積是多少 $${CM3}$？（水的密度是 $1000\\ \\mathrm{kg/m^3}$，${g}）`,
    hints: () => ['讀數為什麼變小？少掉的部分是什麼力？', '少掉的就是浮力，它等於排開的水的重量。', '浮力除以（水的密度乘以重力加速度）是排開的體積，單位是立方公尺，還要換成立方公分。'],
    steps: (p) => [
      calc('浮力是兩次讀數的差', `${dec(p.air)}-${dec(p.water)}`, U.N, '水往上托，彈簧秤少出了這麼多力。', PHY.forces),
      calc('換成排開的水有幾立方公尺', `${dec(p.air - p.water)}/(1000*10)`, '\\mathrm{m^3}', '浮力等於水的密度乘以重力加速度，再乘以排開的體積。'),
      calc('換成立方公分', `${dec(p.air - p.water)}/(1000*10)*1000000`, CM3, '1 立方公尺是 1000000 立方公分；完全沉入時，排開的體積就是金屬塊的體積。', PHY.units),
    ],
    traps: (p) => [
      [`${dec(p.water)}/(1000*10)*1000000`, '用了在水中的讀數。浮力是兩次讀數的差。', 'concept'],
      [`${dec(p.air)}/(1000*10)*1000000`, '用了金屬塊的重量。浮力是兩次讀數的差。', 'concept'],
      [`(${dec(p.air)}-${dec(p.water)})/(1000*10)*10000`, '立方公尺換立方公分，要乘三次 100。', 'careless', PHY.units],
    ],
    verify: (p) => [`x/1000000*1000*10+${dec(p.water)}`, dec(p.air)],
    seconds: 100,
  }),
  1: lv<Under>({
    draw: (r) => ({ V: r.int(2, 60) * 50, d: r.pick([8, 9, 10, 10, 10, 12]) }),
    fallback: { V: 500, d: 10 },
    digits: 3,
    ans: (p) => `${p.V}/1000000*${p.d * 100}*10`,
    stem: (p) => `把一塊體積 $${p.V}\\ ${CM3}$（也就是 $${dec(p.V, 6)}\\ \\mathrm{m^3}$）的石頭整個放進密度 $${p.d * 100}\\ \\mathrm{kg/m^3}$ 的液體，石頭沉到底。石頭受到的浮力是多少 $${U.N}$？（${g}）`,
    hints: () => ['浮力等於什麼東西的重量？', '浮力等於「排開的液體」的重量。石頭整個在液體裡，排開的體積就是石頭的體積。', '液體的密度 × 排開的體積 × 重力加速度，體積用立方公尺。'],
    steps: (p) => [calc('排開的液體有幾公斤', `${p.d * 100}*${dec(p.V, 6)}`, U.kg, '石頭整個沒入，排開的體積和石頭一樣大。'), calc('換成重量，就是浮力', `${p.d * 100}*${dec(p.V, 6)}*10`, U.N, '沉到底的東西一樣有浮力，只是浮力比重量小。')],
    traps: (p) => [
      ['0', '沉到底的東西還是有浮力，只是浮力比重量小。', 'concept'],
      [`${p.d * 100}*${dec(p.V, 6)}`, '這是排開的液體有幾公斤，還要乘以重力加速度。', 'careless'],
      [`${p.d * 100}*${p.V}*10`, '體積要用立方公尺。', 'misread', PHY.units],
    ],
    verify: (p) => [`x/10/${p.d * 100}*1000000`, String(p.V)],
    seconds: 50,
  }),
  3: lv<Float>({
    draw: (r) => ({ d: r.int(4, 19) * 5, V: r.int(2, 40) * 10 }),
    fallback: { d: 60, V: 200 },
    ans: (p) => `${p.V}-${dec(p.d, 2)}*${p.V}`,
    stem: (p) => `一塊體積 $${p.V}\\ ${CM3}$、密度 $${dec(p.d, 2)}\\ ${D}$ 的實心木塊浮在水面上靜止。**露出水面**的體積是多少 $${CM3}$？（水的密度是 $1\\ ${D}$）`,
    hints: () => ['木塊浮著不動，浮力和重力的關係是什麼？', '浮力等於木塊排開的水的重量，所以排開的水和木塊一樣重。', '先求木塊的質量，就知道排開幾立方公分的水；那是沉在水裡的部分。'],
    steps: (p) => [
      calc('木塊的質量', `${dec(p.d, 2)}*${p.V}`, G, '密度乘以體積。'),
      say('排開的水也是這個質量，水的密度是 1，所以水下的體積數字相同', '浮著靜止時，浮力等於重力；浮力等於排開的水重。', PHY.forces),
      calc('全部的體積減掉水下的', `${p.V}-${dec(p.d, 2)}*${p.V}`, CM3, '題目問的是露出來的部分。'),
    ],
    traps: (p) => [
      [`${dec(p.d, 2)}*${p.V}`, '這是沉在水裡的體積，題目問的是露出水面的。', 'misread'],
      ['0', '密度比水小，會有一部分露出來。', 'concept'],
      [`${p.V}`, '木塊會有一部分沉在水裡，才有浮力。', 'concept'],
    ],
    verify: (p) => [`(${p.V}-x)/${p.V}`, dec(p.d, 2)],
    seconds: 80,
  }),
}, 2);

export const DENSITY_PRESSURE: readonly GeneratorSpec[] = [density, pressure, buoyancy];
