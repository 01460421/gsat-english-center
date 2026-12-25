/** f.phy.measure-error 測量的平均、誤差與修正。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { calc, dec, lv, numberFamily, say } from './kit';

const SKILL = sid('f.phy.measure-error');
const cm = '\\mathrm{cm}';
const list = (v: number[], unit: string, k = 1): string => v.map((x) => `$${dec(x, k)}$`).join('、') + ` $${unit}$`;
const sumOf = (v: number[], k = 1): string => v.map((x) => dec(x, k)).join('+');

interface Three {
  /** 以 0.1 為單位。 */
  v: number[];
}
interface Outlier extends Three {
  bad: number;
  at: number;
}
interface Swing extends Three {
  n: number;
}
const average = numberFamily(SKILL, 'average', {
  1: lv<Three>({
    draw(r) {
      const b = r.int(80, 400);
      const v = [b + r.int(-3, 3), b + r.int(-3, 3), b + r.int(-3, 3)];
      return new Set(v).size > 1 && (v[0]! + v[1]! + v[2]!) % 3 === 0 ? { v } : null;
    },
    fallback: { v: [124, 126, 125] },
    ans: (p) => `(${sumOf(p.v)})/3`,
    stem: (p) => `用同一把尺量一支筆的長度，三次的讀數是 ${list(p.v, cm)}。最好的估計值（平均值）是多少 $${cm}$？`,
    hints: () => ['三次的讀數都沒有明顯看錯。', '每一次都會差一點點，平均可以讓偏大和偏小互相抵消。', '先把三個讀數加起來，再除以次數。'],
    steps: (p) => [calc('三個讀數加起來', sumOf(p.v), cm, '每一次都一樣重要，所以全部都加。'), calc('除以 3 次', `(${sumOf(p.v)})/3`, cm, '平均值就是總和除以次數。')],
    traps: (p) => [
      [sumOf(p.v), '還沒除以次數。', 'careless'],
      [`(${dec(Math.min(...p.v))}+${dec(Math.max(...p.v))})/2`, '只用最大和最小的兩次。三次的讀數都要用。', 'concept'],
      [dec(p.v[2]!), '只寫了最後一次的讀數。量很多次，是要用平均來減少偶然的偏差。', 'concept'],
    ],
    verify: (p) => ['x*3', sumOf(p.v)],
    seconds: 35,
  }),
  2: lv<Outlier>({
    draw(r) {
      const b = r.int(120, 500);
      const v = [0, 0, 0, 0].map(() => b + r.int(-3, 3));
      if (v.reduce((a, x) => a + x, 0) % 2 || new Set(v).size < 2) return null;
      return { v, bad: b + r.pick([-1, 1]) * r.int(50, 90), at: r.int(0, 4) };
    },
    fallback: { v: [152, 154, 153, 153], bad: 235, at: 2 },
    ans: (p) => `(${sumOf(p.v)})/4`,
    stem(p) {
      const all = [...p.v.slice(0, p.at), p.bad, ...p.v.slice(p.at)];
      return `五位同學量同一張紙的寬度，讀數是 ${list(all, cm)}。其中有一次明顯看錯刻度。去掉那一次之後，平均值是多少 $${cm}$？`;
    },
    hints: () => ['先找出和其他四個差很多的那一個。', '看錯刻度的讀數不能用，去掉之後次數也變少了。', '把剩下四個讀數加起來，再除以 4。'],
    steps: (p) => [say(`$${dec(p.bad)}$ 和其他四個差了好幾公分，去掉`, '其他四個彼此只差零點幾公分，這一個是看錯，不是一般的誤差。'), calc('剩下四個加起來', sumOf(p.v), cm, '只加留下來的讀數。'), calc('除以 4 次', `(${sumOf(p.v)})/4`, cm, '去掉一次，次數就變成 4。')],
    traps: (p) => [
      [`(${sumOf([...p.v, p.bad])})/5`, '看錯刻度的那一次也放進來了，平均值被它拉走。', 'misread'],
      [`(${sumOf(p.v)})/5`, '去掉一次之後，次數要改成 4。', 'careless'],
    ],
    verify: (p) => [`4*x-(${sumOf(p.v)})`, '0'],
    digits: 3,
    seconds: 60,
  }),
  3: lv<Swing>({
    draw(r) {
      const n = r.pick([10, 20]);
      const b = r.int(80, 220) * (n / 10);
      const v = [b + r.int(-3, 3), b + r.int(-3, 3), b + r.int(-3, 3)];
      return new Set(v).size > 1 && (v[0]! + v[1]! + v[2]!) % 3 === 0 ? { v, n } : null;
    },
    fallback: { v: [152, 154, 153], n: 10 },
    digits: 4,
    ans: (p) => `(${sumOf(p.v)})/3/${p.n}`,
    stem: (p) => `量單擺的週期時，因為擺一次太快，改成測「來回擺動 $${p.n}$ 次」的時間，做了三回，得到 ${list(p.v, '\\mathrm{s}')}。單擺擺動一次的時間平均是多少 $\\mathrm{s}$？`,
    hints: (p) => [`每一個讀數都是 $${p.n}$ 次的時間，不是一次的時間。`, '先求三回的平均，再換成一次的時間。', `三回平均之後，還要再除以 $${p.n}$。`],
    steps: (p) => [calc('先求三回的平均', `(${sumOf(p.v)})/3`, '\\mathrm{s}', '平均可以減少按碼錶時快時慢的影響。'), calc(`除以 $${p.n}$ 次`, `(${sumOf(p.v)})/3/${p.n}`, '\\mathrm{s}', '一次測很多個週期，按碼錶的誤差就由很多次一起分攤。')],
    traps: (p) => [
      [`(${sumOf(p.v)})/3`, `這是 $${p.n}$ 次的時間，還要除以 $${p.n}$。`, 'misread'],
      [`(${sumOf(p.v)})/${p.n}`, '忘了先除以三回。', 'careless'],
      [`(${sumOf(p.v)})/3/${p.n * 2}`, '來回一次就是一個週期，不用再除以 2。', 'concept'],
    ],
    verify: (p) => [`x*${3 * p.n}`, sumOf(p.v)],
    seconds: 70,
  }),
});

interface Known {
  /** 公認值與測量值，以 0.1 或 1 為單位。 */
  ref: number;
  got: number;
}
interface Avg extends Known {
  v: number[];
}
interface Zero extends Known {
  zero: number;
}
const percent = numberFamily(SKILL, 'percent-error', {
  1: lv<Known>({
    draw(r) {
      const ref = r.pick([20, 25, 40, 50, 80, 100, 120, 125, 150, 160, 200, 250, 400, 500]);
      const got = ref + r.nonzero(-Math.ceil(ref / 8), Math.ceil(ref / 8));
      return { ref, got };
    },
    fallback: { ref: 50, got: 48 },
    ans: (p) => `abs(${p.got}-${p.ref})/${p.ref}*100`,
    stem: (p) => `一個標準砝碼的質量是 $${p.ref}\\ \\mathrm{g}$，某個天平量出來是 $${p.got}\\ \\mathrm{g}$。這次測量的誤差是標準值的百分之幾？（只寫數字）`,
    hints: () => ['先算差了多少公克。', '百分誤差是和標準值比，不是和量出來的值比。', '差的量除以標準值，再乘以 100。'],
    steps: (p) => [calc('先算差多少（取正的）', `abs(${p.got}-${p.ref})`, '\\mathrm{g}', '誤差看差多少，偏大偏小另外說明。'), calc('除以標準值，換成百分率', `abs(${p.got}-${p.ref})/${p.ref}*100`, '\\%', '標準值是比較的基準，放在分母。')],
    traps: (p) => [
      [`abs(${p.got}-${p.ref})`, '這是差幾公克，還沒和標準值比。', 'careless'],
      [`abs(${p.got}-${p.ref})/${p.got}*100`, '除以量出來的值了，基準應該是標準值。', 'concept'],
      [`${p.got}*100/${p.ref}`, '這是量出來的值占標準值的百分之幾，不是差了百分之幾。', 'misread'],
    ],
    verify: (p) => [`x*${p.ref}`, `100*abs(${p.ref}-${p.got})`],
    seconds: 40,
  }),
  2: lv<Avg>({
    draw(r) {
      const ref = r.pick([40, 50, 80, 100, 125, 160, 200, 250]);
      const got = ref + r.nonzero(-9, 9);
      const [a, b] = [r.int(1, 4), r.int(1, 4)];
      return { ref, got, v: r.shuffle([got + a, got - b, got - a + b]) };
    },
    fallback: { ref: 50, got: 48, v: [49, 46, 49] },
    ans: (p) => `abs((${p.v.join('+')})/3-${p.ref})/${p.ref}*100`,
    stem: (p) => `用碼錶量一段已知是 $${p.ref}\\ \\mathrm{s}$ 的時間，三次讀數是 ${p.v.map((x) => `$${x}$`).join('、')} $\\mathrm{s}$。用平均值來看，誤差是已知值的百分之幾？（只寫數字）`,
    hints: () => ['要先得到一個代表這三次的數。', '先求平均，再和已知值比。', '平均值和已知值的差，除以已知值，再乘以 100。'],
    steps: (p) => [calc('先求平均', `(${p.v.join('+')})/3`, '\\mathrm{s}', '用平均值代表這三次。'), calc('和已知值差多少（取正的）', `abs(${p.got}-${p.ref})`, '\\mathrm{s}', '誤差看差多少。'), calc('除以已知值，換成百分率', `abs(${p.got}-${p.ref})/${p.ref}*100`, '\\%', '已知值是比較的基準。')],
    traps: (p) => [
      [`abs(${p.got}-${p.ref})`, '這是差幾秒，還沒和已知值比。', 'careless'],
      [`abs(${p.v[0]!}-${p.ref})/${p.ref}*100`, '只用了第一次的讀數，要先求平均。', 'misread'],
      [`abs(${p.got}-${p.ref})/${p.got}*100`, '除以平均值了，基準應該是已知值。', 'concept'],
    ],
    verify: (p) => [`x*${p.ref}*3`, `100*abs(${p.v.join('+')}-3*${p.ref})`],
    seconds: 75,
  }),
  3: lv<Zero>({
    draw(r) {
      const ref = r.pick([40, 50, 80, 100, 125, 160, 200, 250]);
      const got = ref + r.nonzero(-6, 6);
      return { ref, got, zero: r.nonzero(-5, 8) };
    },
    fallback: { ref: 100, got: 97, zero: 4 },
    ans: (p) => `abs(${p.got}-${p.ref})/${p.ref}*100`,
    stem: (p) => `一個電子秤還沒放東西時就顯示 $${dec(p.zero)}\\ \\mathrm{g}$，沒有歸零就放上標準值 $${dec(p.ref)}\\ \\mathrm{g}$ 的砝碼，顯示 $${dec(p.got + p.zero)}\\ \\mathrm{g}$。先修正沒歸零的影響，再算誤差是標準值的百分之幾。（只寫數字）`,
    hints: (p) => ['每一次讀數都多了（或少了）同樣的一個量。', '真正量到的＝顯示的數 − 還沒放東西時的數。', p.zero < 0 ? '減掉一個負數，等於加上它的大小；修正完再和標準值比。' : '先減掉還沒放東西時的數，修正完再和標準值比。'],
    steps: (p) => [
      calc('修正零點', `${dec(p.got + p.zero)}-${p.zero < 0 ? `(${dec(p.zero)})` : dec(p.zero)}`, '\\mathrm{g}', '沒歸零的影響每一次都一樣大，可以直接減掉；多量幾次取平均並不會讓它消失。'),
      calc('和標準值差多少（取正的）', `abs(${dec(p.got)}-${dec(p.ref)})`, '\\mathrm{g}', '修正之後再比較。'),
      calc('除以標準值，換成百分率', `abs(${dec(p.got)}-${dec(p.ref)})/${dec(p.ref)}*100`, '\\%', '標準值是比較的基準。'),
    ],
    traps: (p) => [
      [`abs(${p.got + p.zero}-${p.ref})/${p.ref}*100`, '沒有修正零點，就直接用顯示的數比較。', 'misread'],
      [`abs(${p.got + 2 * p.zero}-${p.ref})/${p.ref}*100`, '修正的方向反了，應該減掉還沒放東西時的數。', 'concept'],
      [`abs(${p.got}-${p.ref})/10`, '這是差幾公克，還沒和標準值比。', 'careless'],
    ],
    verify: (p) => [`x*${dec(p.ref)}/100`, `abs(${dec(p.got + p.zero)}-${dec(p.ref)}-(${dec(p.zero)}))`],
    seconds: 90,
  }),
});

export const MEASURE_ERROR: readonly GeneratorSpec[] = [average, percent];
