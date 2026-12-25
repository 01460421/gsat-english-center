/** f.bio.food-web 食物網與能量傳遞。效率都由題目給定，不當成定律。 */
import type { GeneratorSpec } from '../../generator';
import { q, qEq, qMul, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, numFamily, say, val } from './kit';

const SKILL = sid('f.bio.food-web');
const RATIO = sid('f.math.ratio');
const CHAINS = [
  ['草', '蝗蟲', '青蛙', '蛇'],
  ['浮游藻類', '水蚤', '小魚', '大魚'],
  ['水草', '蝸牛', '溪蟹', '白鷺'],
  ['樹葉', '毛毛蟲', '小鳥', '老鷹'],
  ['海藻', '海膽', '龍蝦', '章魚'],
  ['稻子', '田鼠', '鼬', '貓頭鷹'],
] as const;
const KJ = '\\mathrm{kJ}';
const MJ = '\\mathrm{MJ}';
const KG = '\\mathrm{kg}';
interface P { c: readonly string[]; E: number; e: number[] }
/** 從最底層一層一層傳；judge 反過來由上層除回去。 */
const down = (E: number, e: readonly number[]): string => `${E}${e.map((x) => `*${x}/100`).join('')}`;
const undo = (x: Q, e: readonly number[]): Q => e.reduce((a, k) => qMul(a, q(100, k)), x);
const arrows = (c: readonly string[], n: number): string => c.slice(0, n).join(' → ');
const steps = (p: P): ReturnType<typeof say>[] => {
  let cur = String(p.E);
  return p.e.map((k, i) => {
    const s = calc(`${p.c[i]}傳到${p.c[i + 1]}：取 $${k}\\%$`, `${cur}*${k}/100`, i === 0 ? `其餘的能量被${p.c[i]}自己用掉、變成熱，或沒有被吃掉。` : '每傳一層，都要再乘一次。', KJ, RATIO);
    cur = (s.show as { r: string }).r;
    return s;
  });
};
const pass = numFamily({
  skill: SKILL,
  family: 'energy-pass',
  version: 1,
  levels: [
    level<P>({
      draw: (r) => ({ c: r.pick(CHAINS), E: r.int(4, 90) * 100, e: [10] }),
      fallback: { c: CHAINS[0], E: 5000, e: [10] },
      ans: (p) => down(p.E, p.e),
      stem: (p) => `食物鏈「${arrows(p.c, 3)}」中，${p.c[0]}儲存的能量是 $${p.E}\\ ${KJ}$。假設每一層只有 $10\\%$ 傳到下一層，${p.c[1]}可以得到多少 $${KJ}$？`,
      hints: (p) => [`先看${p.c[0]}到${p.c[1]}傳了幾次。`, '每傳一次，乘上百分之十。', `把 $${p.E}$ 分成十份，取其中一份。`],
      steps,
      traps: (p) => [[`${p.E}*90/100`, '這是沒有傳下去的部分。', 'misread'], [`${p.E}/100`, '多傳了一層。', 'misread'], [`${p.E}`, '能量不會全部傳下去。', 'concept']],
      check: (p, x) => qEq(undo(x, p.e), q(p.E)),
      seconds: 30,
    }),
    level<P>({
      draw: (r) => ({ c: r.pick(CHAINS), E: r.int(4, 99) * 1000, e: r.pick([[10, 10], [10, 10, 10]]) }),
      fallback: { c: CHAINS[0], E: 20000, e: [10, 10] },
      ans: (p) => down(p.E, p.e),
      stem: (p) => `食物鏈「${arrows(p.c, 4)}」中，${p.c[0]}儲存的能量是 $${p.E}\\ ${KJ}$。假設每一層只有 $10\\%$ 傳到下一層，${p.c[p.e.length]}可以得到多少 $${KJ}$？`,
      hints: (p) => [`數一數從${p.c[0]}到${p.c[p.e.length]}有幾個箭頭。`, '一個箭頭乘一次百分之十。', `一共要乘 $${p.e.length}$ 次。`],
      steps,
      traps: (p) => [[down(p.E, p.e.slice(1)), '少傳了一層。要數箭頭的數目。', 'careless'], [down(p.E, [...p.e, 10]), '多傳了一層。要數箭頭，不是數生物。', 'misread'], [`${p.E}*${p.e.length * 10}/100`, '把百分率相加了。每一層是用剩下的再乘。', 'concept']],
      check: (p, x) => qEq(undo(x, p.e), q(p.E)),
      seconds: 45,
    }),
    level<P>({
      draw: (r) => ({ c: r.pick(CHAINS), E: r.int(4, 80) * 1000, e: [r.pick([5, 8, 12, 15]), r.pick([5, 10, 20])] }),
      fallback: { c: CHAINS[1], E: 20000, e: [15, 10] },
      ans: (p) => down(p.E, p.e),
      stem: (p) => `調查食物鏈「${arrows(p.c, 3)}」：${p.c[0]}儲存能量 $${p.E}\\ ${KJ}$，其中 $${p.e[0]}\\%$ 傳到${p.c[1]}；${p.c[1]}的能量中有 $${p.e[1]}\\%$ 傳到${p.c[2]}。${p.c[2]}得到多少 $${KJ}$？`,
      hints: (p) => ['兩段的百分率不同，分開算。', `第二個百分率是「${p.c[1]}的能量」的，不是${p.c[0]}的。`, `先算出${p.c[1]}得到多少，再乘 $${p.e[1]}\\%$。`],
      steps,
      traps: (p) => [[down(p.E, [p.e[1]!]), `把第二個百分率直接乘在${p.c[0]}上了，它是${p.c[1]}的百分率。`, 'misread'], [down(p.E, [p.e[0]!]), `這是${p.c[1]}得到的，還要再傳一次。`, 'misread'], [`${p.E}*(${p.e[0]}+${p.e[1]})/100`, '百分率不能相加，要一層一層乘。', 'concept']],
      check: (p, x) => qEq(undo(x, p.e), q(p.E)),
      seconds: 60,
    }),
  ],
});

interface Eff { c: readonly string[]; low: number; high: number; k: number }
const efficiency = numFamily({
  skill: SKILL,
  family: 'transfer-rate',
  version: 1,
  levels: [
    level<Eff>({
      draw: (r) => {
        const k = r.int(5, 20);
        const low = r.int(3, 60) * 100;
        return { c: r.pick(CHAINS), low, high: (low * k) / 100, k };
      },
      fallback: { c: CHAINS[0], low: 2000, high: 240, k: 12 },
      ans: (p) => `${p.high}/${p.low}*100`,
      stem: (p) => `${p.c[0]}儲存的能量是 $${p.low}\\ ${KJ}$，吃它的${p.c[1]}得到 $${p.high}\\ ${KJ}$。能量傳遞的效率是百分之幾？`,
      hints: () => ['效率是「得到的占原來的多少」。', '上一層得到的，除以下一層原有的。', '算出小數之後，再換成百分率。'],
      steps: (p) => [calc('得到的能量除以原有的能量，再換成百分率', `${p.high}/${p.low}*100`, '效率就是「得到的」占「原有的」多少。', '\\%', RATIO)],
      traps: (p) => [[`100-${p.k}`, '這是沒有傳下去的百分率。', 'misread'], [`${p.high}/${p.low}`, '還沒有換成百分率。', 'careless']],
      check: (p, x) => qEq(qMul(x, q(p.low)), q(p.high * 100)),
      seconds: 40,
    }),
    // 反推：上層需要多少，最底層要多少。
    level<{ c: readonly string[]; need: number; n: number }>({
      draw: (r) => ({ c: r.pick(CHAINS), need: r.int(2, 60), n: r.pick([2, 3]) }),
      fallback: { c: CHAINS[1], need: 5, n: 2 },
      ans: (p) => `${p.need}*10^${p.n}`,
      stem: (p) => `食物鏈「${arrows(p.c, p.n + 1)}」中，假設每增加 $1\\ ${KG}$ 需要吃下 $10\\ ${KG}$ 的下一層食物。${p.c[p.n]}要增加 $${p.need}\\ ${KG}$，最底層的${p.c[0]}至少需要多少 $${KG}$？`,
      hints: (p) => ['這次是由上往下倒推。', '每往下一層，需要的量變成十倍。', `從${p.c[p.n]}到${p.c[0]}有 $${p.n}$ 個箭頭。`],
      steps: (p) => {
        let cur = p.need;
        return Array.from({ length: p.n }, (_, i) => {
          const s = calc(`${p.c[p.n - i]}往下到${p.c[p.n - i - 1]}，需要十倍`, `${cur}*10`, i === 0 ? '每增加 1 公斤要吃 10 公斤。' : '下一層也一樣，再乘十。', KG);
          cur *= 10;
          return s;
        });
      },
      traps: (p) => [[`${p.need}*10^${p.n - 1}`, '少算了一層，要數箭頭。', 'careless'], [`${p.need}*10*${p.n}`, '每一層是乘十，不是把十相加。', 'concept'], [`${p.need}/10^${p.n}`, '方向反了，越往下層需要越多。', 'concept']],
      check: (p, x) => qEq(undo(q(p.need), Array.from({ length: p.n }, () => 10)), x),
      seconds: 50,
    }),
    // 同一塊地：直接吃植物，或先養動物再吃。每人每天約 10 MJ。
    level<{ plant: number; eat: number; k: number; feed: string }>({
      draw: (r) => {
        const p = { plant: r.int(6, 90) * 200, eat: r.pick([8, 10, 12]), k: r.pick([5, 8, 10, 12, 20]), feed: r.pick(['雞', '豬', '羊', '吳郭魚']) };
        // 兩種吃法都要剛好是整數。
        return p.plant % p.eat === 0 && (p.plant * p.k) % (100 * p.eat) === 0 ? p : null;
      },
      fallback: { plant: 2000, eat: 10, k: 10, feed: '雞' },
      ans: (p) => `${p.plant}/${p.eat}-${p.plant}*${p.k}/100/${p.eat}`,
      stem: (p) => `一塊地收成的玉米含能量 $${p.plant}\\ ${MJ}$。假設一個人一天需要 $${p.eat}\\ ${MJ}$。玉米直接給人吃，或拿去養${p.feed}再吃${p.feed}肉（玉米的能量有 $${p.k}\\%$ 變成${p.feed}肉的能量）。直接吃玉米，可以**多供應**幾個人一天所需？`,
      hints: (p) => ['兩種吃法分開算，再相減。', `養${p.feed}時，先算${p.feed}肉裡有多少能量。`, '題目問「多供應」，所以是兩個人數的差。'],
      steps: (p) => [calc('直接吃玉米能供應的人數', `${p.plant}/${p.eat}`, '總能量除以每人每天需要的能量。'), calc(`${p.feed}肉裡的能量`, `${p.plant}*${p.k}/100`, '只有一部分的能量傳到下一層。', MJ, RATIO), calc(`吃${p.feed}肉能供應的人數`, `${num(p)}/${p.eat}`, '同樣除以每人每天需要的能量。'), calc('相差多少', `${p.plant / p.eat}-${(p.plant * p.k) / 100 / p.eat}`, '題目問的是多出來的人數。')],
      traps: (p) => [[`${p.plant}/${p.eat}`, '這是直接吃玉米能供應的人數，還沒有和另一種比較。', 'misread'], [`${p.plant}*${p.k}/100/${p.eat}`, `這是吃${p.feed}肉能供應的人數。`, 'misread']],
      // 多出來的人次 × 每人每天的能量，加上肉的能量，應該等於玉米全部的能量。
      check: (p, x) => {
        const meat = qMul(q(p.plant), q(p.k, 100));
        const extra = qMul(x, q(p.eat));
        return qEq(q(extra.n * meat.d + meat.n * extra.d, extra.d * meat.d), q(p.plant)) && x.d === 1n;
      },
      seconds: 90,
    }),
  ],
});
const num = (p: { plant: number; k: number }): string => String(val(`${p.plant}*${p.k}/100`).n);
export const FOOD_WEB: readonly GeneratorSpec[] = [pass, efficiency];
