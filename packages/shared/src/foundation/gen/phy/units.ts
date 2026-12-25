/** f.phy.units 單位換算、數量級與科學記號。 */
import type { GeneratorSpec } from '../../generator';
import type { Step } from '../../types';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = PHY.units;

interface Simple {
  v: string;
  from: string;
  to: string;
  /** 換算：乘或除多少。 */
  op: '*' | '/';
  k: number;
  fact: string;
}
const SIMPLE = [
  { from: '\\mathrm{km}', to: U.m, op: '*', k: 1000, fact: '1 公里是 1000 公尺' },
  { from: '\\mathrm{cm}', to: U.m, op: '/', k: 100, fact: '1 公尺是 100 公分' },
  { from: '\\mathrm{mm}', to: '\\mathrm{cm}', op: '/', k: 10, fact: '1 公分是 10 毫米' },
  { from: U.m, to: '\\mathrm{cm}', op: '*', k: 100, fact: '1 公尺是 100 公分' },
  { from: '\\mathrm{g}', to: U.kg, op: '/', k: 1000, fact: '1 公斤是 1000 公克' },
  { from: U.kg, to: '\\mathrm{g}', op: '*', k: 1000, fact: '1 公斤是 1000 公克' },
  { from: '\\mathrm{min}', to: U.s, op: '*', k: 60, fact: '1 分鐘是 60 秒' },
  { from: '\\mathrm{mA}', to: U.A, op: '/', k: 1000, fact: '1 安培是 1000 毫安培' },
  { from: '\\mathrm{kW}', to: U.W, op: '*', k: 1000, fact: '1 千瓦是 1000 瓦' },
] as const;
const back = (op: '*' | '/'): '*' | '/' => (op === '*' ? '/' : '*');

interface Compound {
  v: string;
  from: string;
  to: string;
  /** 分子、分母各換成多少：答案 ＝ v × up ÷ down。 */
  up: number;
  down: number;
  why: string;
  half: string;
}
const COMPOUND = [
  { from: '\\mathrm{km/h}', to: U.ms, up: 1000, down: 3600, why: '1 公里是 1000 公尺，1 小時是 3600 秒。', half: '只換了公里，小時還沒換成秒。' },
  { from: U.ms, to: '\\mathrm{km/h}', up: 3600, down: 1000, why: '1 小時有 3600 秒，1000 公尺是 1 公里。', half: '只把秒換成小時，公尺還沒換成公里。' },
  { from: '\\mathrm{g/cm^3}', to: '\\mathrm{kg/m^3}', up: 1_000_000, down: 1000, why: '1 立方公尺是 1000000 立方公分，1000 公克是 1 公斤。', half: '只換了體積，公克還沒換成公斤。' },
  { from: '\\mathrm{m^2}', to: '\\mathrm{cm^2}', up: 10_000, down: 1, why: '1 公尺是 100 公分，面積要乘兩次 100。', half: '' },
] as const;

interface Travel {
  kmh: number;
  t: number;
}
const convert = numberFamily(SKILL, 'convert', {
  1: lv<Simple>({
    draw(r) {
      const c = r.pick(SIMPLE);
      const v = dec(r.int(11, 999), r.pick([1, 2]));
      return { ...c, v };
    },
    fallback: { ...SIMPLE[0], v: '2.5' },
    digits: 5,
    ans: (p) => `${p.v}${p.op}${p.k}`,
    stem: (p) => `$${p.v}\\ ${p.from}$ 等於多少 $${p.to}$？`,
    hints: (p) => ['先想這兩個單位哪一個比較大。', `${p.fact}。`, p.op === '*' ? `從大的單位換成小的單位，數字會變大，要用乘的。` : '從小的單位換成大的單位，數字會變小，要用除的。'],
    steps: (p) => [say(p.fact, '先寫下兩個單位的關係。'), calc(p.op === '*' ? `換成比較小的單位，乘以 $${p.k}$` : `換成比較大的單位，除以 $${p.k}$`, `${p.v}${p.op}${p.k}`, p.to, p.op === '*' ? '單位變小，數字就變大，實際的量沒有變。' : '單位變大，數字就變小，實際的量沒有變。')],
    traps: (p) => [
      [`${p.v}${back(p.op)}${p.k}`, '乘和除弄反了。換成比較小的單位，數字要變大；換成比較大的單位，數字要變小。', 'concept'],
      [`${p.v}${p.op}${p.k === 60 ? 100 : p.k / 10}`, p.k === 60 ? '1 分鐘是 60 秒，不是 100 秒。' : '少算一個 0，回去看兩個單位差幾倍。', 'careless'],
    ],
    verify: (p) => [`x${back(p.op)}${p.k}`, p.v],
    seconds: 25,
  }),
  2: lv<Compound>({
    draw(r) {
      const c = r.pick(COMPOUND);
      const v = c.from === '\\mathrm{km/h}' ? dec(r.int(2, 60) * 18) : c.from === U.ms ? dec(r.int(5, 200) * 5) : c.from === '\\mathrm{m^2}' ? dec(r.int(2, 400), 2) : dec(r.int(11, 199));
      return { ...c, v };
    },
    fallback: { ...COMPOUND[0], v: '72' },
    ans: (p) => `${p.v}*${p.up}/${p.down}`,
    stem: (p) => `$${p.v}\\ ${p.from}$ 等於多少 $${p.to}$？`,
    hints: (p) => [p.down === 1 ? '這是面積，單位右上角有平方。' : '這個單位有分子和分母，兩個都要換。', p.why, p.down === 1 ? '先想邊長 1 公尺的正方形，邊長是幾公分、面積是幾平方公分。' : `先乘以 $${p.up}$，再除以 $${p.down}$。`],
    steps(p): Step[] {
      if (p.down === 1) return [calc('1 平方公尺換成平方公分', '100*100', p.to, '長和寬都要換，所以乘兩次。'), calc('再乘以題目的數字', `${p.v}*${p.up}`, p.to, '有幾個 1 平方公尺，就乘以幾。')];
      return [say('把分子、分母的關係分開寫', p.why), calc(`乘以 $${p.up}$，再除以 $${p.down}$`, `${p.v}*${p.up}/${p.down}`, p.to, '分子換的用乘，分母換的用除，兩個都要做。')];
    },
    traps: (p) =>
      p.down === 1
        ? [[`${p.v}*100`, '只乘了一次 100。面積是長乘寬，兩邊都要換。', 'concept']]
        : [
            [`${p.v}*${p.down}/${p.up}`, '方向反了，乘的和除的對調了。', 'concept'],
            [`${p.v}*${p.up}`, p.half, 'careless'],
          ],
    verify: (p) => [`x*${p.down}/${p.up}`, p.v],
    seconds: 45,
  }),
  3: lv<Travel>({
    draw: (r) => ({ kmh: r.int(1, 14) * 9, t: r.int(2, 60) * 2 }),
    fallback: { kmh: 54, t: 20 },
    ans: (p) => `${p.kmh}*1000/3600*${p.t}`,
    stem: (p) => `一輛車以 $${p.kmh}\\ \\mathrm{km/h}$ 等速前進 $${p.t}$ 秒，這段時間車子走了多少公尺？`,
    hints: () => ['速率用的時間單位和題目給的時間單位不一樣。', '先把速率換成每秒走幾公尺。', '公里每小時換成公尺每秒，是乘以 1000 再除以 3600；最後乘以秒數。'],
    steps: (p) => [
      calc('先把速率換成公尺每秒', `${p.kmh}*1000/3600`, U.ms, '時間給的是秒，距離要的是公尺，所以速率也用公尺和秒。'),
      calc('乘以時間', `${p.kmh}*1000/3600*${p.t}`, U.m, '每秒走的距離乘以秒數，就是走的距離。', PHY.motion),
    ],
    traps: (p) => [
      [`${p.kmh}*${p.t}`, '公里每小時直接乘以秒，單位對不起來。', 'misread'],
      [`${p.kmh}*36/10*${p.t}`, '換成公尺每秒時方向反了。1 公尺每秒是 3.6 公里每小時，所以要除以 3.6。', 'concept'],
      [`${p.kmh}*1000/60*${p.t}`, '1 小時當成 60 秒了，應該是 3600 秒。', 'careless'],
    ],
    verify: (p) => [`x/${p.t}*3600`, `${p.kmh}*1000`],
    seconds: 70,
  }),
});

interface Sci {
  plain: string;
  a: string;
  n: number;
}
interface Prefix {
  v: string;
  a: string;
  /** v ＝ a × 10^k。 */
  k: number;
  from: string;
  to: string;
  e: number;
  name: string;
}
const PREFIX = [
  { from: U.nm, to: U.m, e: -9, name: '奈米的「奈」是 $10^{-9}$' },
  { from: '\\mathrm{\\mu m}', to: U.m, e: -6, name: '微米的「微」是 $10^{-6}$' },
  { from: '\\mathrm{mm}', to: U.m, e: -3, name: '毫米的「毫」是 $10^{-3}$' },
  { from: '\\mathrm{mA}', to: U.A, e: -3, name: '毫安培的「毫」是 $10^{-3}$' },
  { from: '\\mathrm{kW}', to: U.W, e: 3, name: '千瓦的「千」是 $10^{3}$' },
  { from: '\\mathrm{MHz}', to: U.Hz, e: 6, name: '百萬赫（MHz）是 $10^{6}$ 赫茲' },
  { from: '\\mathrm{GHz}', to: U.Hz, e: 9, name: '十億赫（GHz）是 $10^{9}$ 赫茲' },
] as const;
interface Combine {
  a: number;
  p: number;
  b: number;
  q: number;
  kind: 'mass' | 'time';
}
const neg = (v: number): string => (v < 0 ? `(${v})` : String(v));
const claim = (does: string, l: string, r: string, unit: string, why: string): Step => ({ do: does, show: { l, op: '=', r, ...(unit && { unit }) }, why, skill: PHY.exponents });
const sciExp = numberFamily(SKILL, 'sci-exp', {
  1: lv<Sci>({
    draw(r) {
      const n = r.pick([-5, -4, -3, -2, 3, 4, 5, 6, 7]);
      const m = r.int(11, 99);
      if (m % 10 === 0) return null;
      return { plain: n < 0 ? dec(m, 1 - n) : String(m * 10 ** (n - 1)), a: dec(m), n };
    },
    fallback: { plain: '0.00045', a: '4.5', n: -4 },
    ans: (p) => String(p.n),
    stem: (p) => `把 $${p.plain}$ 寫成 $a\\times10^n$（$1\\le a<10$）。$n$ 是多少？`,
    hints: (p) => ['先找出第一個不是 0 的數字。', '把小數點移到那個數字的右邊，數一數移了幾位。', p.n < 0 ? '原本的數比 1 小，次方會是負的。' : '原本的數比 10 大，次方會是正的。'],
    steps: (p) => [
      say(`小數點移到第一個不是 0 的數字右邊，得到 $${p.a}$`, '科學記號前面的數要在 1 到 10 之間。'),
      claim(`一共移了 $${Math.abs(p.n)}$ 位，所以 $n$ 是 $${p.n}$`, p.plain, `${p.a}*10^${p.n}`, '', p.n < 0 ? '原本的數比 1 小，次方是負的。' : '原本的數比 10 大，次方是正的。'),
    ],
    traps: (p) => [
      [String(-p.n), '位數對，正負號反了。很大的數次方是正的，很小的數次方是負的。', 'concept'],
      [String(p.n - 1), '移的位數數錯了，把小數點移動的每一格再數一次。', 'careless'],
      [String(p.n + 1), '移的位數數錯了，把小數點移動的每一格再數一次。', 'careless'],
    ],
    verify: (p) => [`${p.a}*10^x`, p.plain],
    seconds: 30,
  }),
  2: lv<Prefix>({
    draw(r) {
      const c = r.pick(PREFIX);
      const m = r.int(11, 99);
      const k = r.pick([1, 2]);
      if (m % 10 === 0) return null;
      return { ...c, v: String(m * 10 ** (k - 1)), a: dec(m), k };
    },
    fallback: { ...PREFIX[0], v: '650', a: '6.5', k: 2 },
    ans: (p) => `${p.k}+${neg(p.e)}`,
    stem: (p) => `$${p.v}\\ ${p.from}$ 等於 $a\\times10^n\\ ${p.to}$（$1\\le a<10$）。$n$ 是多少？`,
    hints: (p) => ['先把單位前面的字換成 10 的幾次方。', `${p.name}。`, `$${p.v}$ 本身也要寫成科學記號，再把兩個次方相加。`],
    steps: (p) => [
      claim(`先把 $${p.v}$ 寫成科學記號`, p.v, `${p.a}*10^${p.k}`, '', '前面的數要在 1 到 10 之間。'),
      say(`${p.name}`, '字首就是 10 的次方。'),
      calc('同樣是 10 的次方相乘，次方相加，得到 $n$', `${p.k}+${neg(p.e)}`, '', '底數一樣，相乘時指數相加。', PHY.exponents),
    ],
    traps: (p) => [
      [String(p.e), `只換了字首，$${p.v}$ 還沒寫成 1 到 10 之間的數。`, 'careless'],
      [`${neg(p.e)}-${p.k}`, '次方要相加，這裡用減的了。', 'concept'],
      [String(p.k), '只看了數字，字首代表的次方還沒放進來。', 'misread'],
    ],
    verify: (p) => [`${p.a}*10^x`, `${p.v}*10^${p.e}`],
    seconds: 50,
  }),
  3: lv<Combine>({
    draw(r) {
      const kind = r.pick(['mass', 'time'] as const);
      const [a, b] = [r.int(2, 9), r.int(2, 9)];
      if (kind === 'mass') return a * b > 10 && (a * b) % 10 !== 0 ? { a, b, p: -r.int(15, 27), q: r.int(18, 24), kind } : null;
      return a < b && b !== 7 && b !== 9 && b !== 3 && b !== 6 ? { a, b, p: r.int(9, 13), q: r.int(3, 7), kind } : null;
    },
    fallback: { a: 3, b: 6, p: -26, q: 23, kind: 'mass' },
    ans: (p) => (p.kind === 'mass' ? `${neg(p.p)}+${p.q}+1` : `${p.p}-${p.q}-1`),
    stem: (p) =>
      p.kind === 'mass'
        ? `某種粒子每一個的質量是 $${p.a}\\times10^{${p.p}}\\ \\mathrm{kg}$，一共有 $${p.b}\\times10^{${p.q}}$ 個。總質量寫成 $c\\times10^n\\ \\mathrm{kg}$（$1\\le c<10$），$n$ 是多少？`
        : `一艘太空船要走 $${p.a}\\times10^{${p.p}}\\ \\mathrm{m}$，速率固定是 $${p.b}\\times10^{${p.q}}\\ \\mathrm{m/s}$。需要的時間寫成 $c\\times10^n\\ \\mathrm{s}$（$1\\le c<10$），$n$ 是多少？`,
    hints: (p) => ['把前面的數和 10 的次方分開算。', p.kind === 'mass' ? '相乘時，10 的次方相加。' : '時間是距離除以速率；相除時，10 的次方相減。', '前面的數算出來不在 1 到 10 之間，還要再調整一位。'],
    steps: (p) =>
      p.kind === 'mass'
        ? [
            claim('前面的數相乘，再寫成 1 到 10 之間', `${p.a}*${p.b}`, `${dec(p.a * p.b)}*10^1`, '', '超過 10，要多拿出一個 10。'),
            calc('次方全部加起來，得到 $n$', `${neg(p.p)}+${p.q}+1`, '', '相乘時次方相加，再加上剛才拿出來的那一個。', PHY.exponents),
          ]
        : [
            claim('前面的數相除，再寫成 1 到 10 之間', `${p.a}/${p.b}`, `${dec((p.a * 1000) / p.b, 2)}*10^-1`, '', '比 1 小，要借一個 10 過來。'),
            calc('次方相減，再減掉借的那一個，得到 $n$', `${p.p}-${p.q}-1`, '', '相除時次方相減。', PHY.exponents),
          ],
    traps: (p) =>
      p.kind === 'mass'
        ? [
            [`${neg(p.p)}+${p.q}`, '前面的數相乘後超過 10，還要多加一個次方。', 'careless'],
            [`${neg(p.p)}+${p.q}-1`, '把前面的數變小時，10 的次方要變大，不是變小。', 'concept'],
            [`${neg(p.p)}-${p.q}`, '相乘時次方要相加。', 'concept', PHY.exponents],
          ]
        : [
            [`${p.p}-${p.q}`, '前面的數相除後比 1 小，還要再減一個次方。', 'careless'],
            [`${p.p}-${p.q}+1`, '把前面的數變大時，10 的次方要變小，不是變大。', 'concept'],
            [`${p.p}+${p.q}`, '相除時次方要相減。', 'concept', PHY.exponents],
          ],
    verify: (p) => (p.kind === 'mass' ? [`${p.a * p.b}/10*10^x`, `${p.a}*10^${p.p}*${p.b}*10^${p.q}`] : [`${p.a}*10/${p.b}*10^x*${p.b}*10^${p.q}`, `${p.a}*10^${p.p}`]),
    seconds: 80,
  }),
});

export const UNITS: readonly GeneratorSpec[] = [convert, sciExp];
