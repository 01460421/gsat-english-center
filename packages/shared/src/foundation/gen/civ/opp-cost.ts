/** f.civ.opp-cost 機會成本與比較利益。數字都是假設的。judge 用逐一比較或逐日模擬。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul } from '../../rational';
import { sid } from '../util';
import { calc, level, numFamily, say } from './kit';

const SKILL = sid('f.civ.opp-cost');
const FRAC = sid('f.math.fractions');

interface C { a: number; b: number; c: number; d: number; e: number }
const choice = numFamily({
  skill: SKILL,
  family: 'choice',
  version: 1,
  levels: [
    level<C>({
      draw: (r) => {
        const [a, b, c, d] = [0, 0, 0, 0].map(() => r.int(4, 60) * 50) as [number, number, number, number];
        return new Set([a, b, c, d]).size < 4 ? null : { a, b, c, d, e: 0 };
      },
      fallback: { a: 1200, b: 900, c: 600, d: 300, e: 0 },
      ans: (p) => `${Math.max(p.b, p.c, p.d)}`,
      stem: (p) => `週六下午只能選一件事：當家教賺 $${p.a}$ 元、到餐廳打工賺 $${p.b}$ 元、發傳單賺 $${p.c}$ 元、賣二手書賺 $${p.d}$ 元。其他條件都一樣。小文選擇**當家教**，他的機會成本是幾元？`,
      hints: () => ['選了一件事，其他的都不能做。先把沒選的圈出來。', '下午只有一段時間，沒選的也只能再做其中一件。', '在沒選的裡面，找價值最高的那一個。'],
      steps: (p) => {
        const [m, second] = [p.b, p.c, p.d].sort((x, y) => y - x) as [number, number, number];
        return [say(`沒選的有三個：$${p.b}$、$${p.c}$、$${p.d}$ 元`, '選了的不算在機會成本裡。'), { do: `其中最高的是 $${m}$ 元`, show: { l: `${m}`, op: '>' as const, r: `${second}` }, why: '就算不當家教，也只能改做一件事，所以只看最好的那一個。' }];
      },
      traps: (p) => [[`${p.b}+${p.c}+${p.d}`, '不能全部相加。同一段時間只能再做一件事。', 'concept'], [`${p.a}`, '這是選到的那一個賺的錢，不是放棄的。', 'concept'], [`${Math.min(p.b, p.c, p.d)}`, '要看放棄的裡面最高的，不是最低的。', 'concept']],
      check: (p, x) => {
        const v = [p.b, p.c, p.d].sort((m, n) => n - m)[0]!;
        return qEq(x, q(v));
      },
      seconds: 30,
    }),
    level<C>({
      draw: (r) => ({ a: r.int(8, 40), b: r.int(2, 12), c: r.int(1, 8), d: r.int(3, 7), e: 0 }),
      fallback: { a: 20, b: 8, c: 3, d: 4, e: 0 },
      ans: (p) => `${p.b}+${p.c}+${p.d}`,
      stem: (p) => `小華辭掉月薪 $${p.d}$ 萬元的工作，自己開店。每個月付材料費 $${p.b}$ 萬元、店租 $${p.c}$ 萬元，營業收入是 $${p.a}$ 萬元。把放棄的薪水也算進去，他每個月的**全部成本**（經濟成本）是幾萬元？`,
      hints: () => ['成本有兩種：真的付出去的錢、放棄掉的收入。', '收入不是成本，先遮起來。', '材料費、店租、放棄的薪水，全部加起來。'],
      steps: (p) => [calc('真的付出去的錢', `${p.b}+${p.c}`, '這叫外顯成本，帳簿上看得到。', '\\text{萬元}'), calc('加上放棄的薪水', `${p.b + p.c}+${p.d}`, '這叫隱含成本，沒有付錢，但真的少賺了。', '\\text{萬元}')],
      traps: (p) => [[`${p.b}+${p.c}`, '漏掉放棄的薪水。', 'concept'], [`${p.a}-${p.b}-${p.c}`, '這是會計利潤，不是成本。', 'misread'], [`${p.d}`, '這只是放棄的薪水，還有真的付出去的錢。', 'misread']],
      check: (p, x) => {
        // 如果每個月的收入剛好等於全部成本，開店賺的要和上班一樣多。
        const left = qAdd(x, q(-(p.b + p.c)));
        return qEq(left, q(p.d));
      },
      seconds: 50,
    }),
    level<C>({
      draw: (r) => ({ a: r.int(14, 50), b: r.int(4, 16), c: r.int(1, 6), d: r.int(3, 9), e: r.int(1, 5) }),
      fallback: { a: 22, b: 9, c: 2, d: 5, e: 3 },
      ans: (p) => `${p.a}-${p.b}-${p.c}-${p.d}-${p.e}`,
      stem: (p) => `小美用**自己的店面**開咖啡店（不開店的話，可以租給別人，每月收 $${p.e}$ 萬元）。她原本的工作月薪 $${p.d}$ 萬元。現在每月收入 $${p.a}$ 萬元，付材料費 $${p.b}$ 萬元、員工薪水 $${p.c}$ 萬元。算進所有的機會成本後，她每月的經濟利潤是幾萬元？（虧損寫負數）`,
      hints: () => ['自己的店面不用付租金，但是有沒有放棄什麼？', '把成本分兩堆：付出去的、放棄的。', '收入減掉兩堆成本，可能是負的。'],
      steps: (p) => [calc('付出去的錢', `${p.b}+${p.c}`, '材料費和員工薪水。', '\\text{萬元}'), calc('放棄的收入', `${p.d}+${p.e}`, '原本的薪水，加上店面可以收的租金。', '\\text{萬元}'), calc('收入減掉兩種成本', `${p.a}-${p.b + p.c}-${p.d + p.e}`, '正的表示比原來好，負的表示不如做原本的選擇。', '\\text{萬元}')],
      traps: (p) => [[`${p.a}-${p.b}-${p.c}`, '這是會計利潤，還沒扣掉放棄的薪水和租金。', 'concept'], [`${p.a}-${p.b}-${p.c}-${p.d}`, '漏掉自己的店面可以收的租金。', 'concept'], [`${p.a}-${p.b}-${p.c}+${p.d}-${p.e}`, '開店後就沒有原本的薪水了，要用減的。', 'logic']],
      check: (p, x) => {
        // 開店實際留下的錢，和不開店能得到的錢相比，差距就是經濟利潤。
        const open = p.a - p.b - p.c;
        const not = p.d + p.e;
        return qEq(qAdd(x, q(not)), q(open));
      },
      seconds: 80,
    }),
  ],
});

/** 甲每天做 ax 個 X 或 ay 個 Y；乙每天 bx 或 by。 */
interface T { g: number; ax: number; ay: number; bx: number; by: number; n: number }
const GOODS = [['麵包', '個', '蛋糕', '個'], ['桌子', '張', '椅子', '張'], ['稻米', '公斤', '茶葉', '公斤'], ['襯衫', '件', '褲子', '件']] as const;
const compare = numFamily({
  skill: SKILL,
  family: 'comparative',
  version: 1,
  levels: [
    level<T>({
      draw: (r) => {
        const ax = r.int(2, 20);
        const ay = r.int(2, 40);
        return ax === ay ? null : { g: r.int(0, 3), ax, ay, bx: 0, by: 0, n: 0 };
      },
      fallback: { g: 0, ax: 4, ay: 12, bx: 0, by: 0, n: 0 },
      fraction: true,
      ans: (p) => `${p.ay}/${p.ax}`,
      stem: (p) => {
        const [x, u, y, w] = GOODS[p.g]!;
        return `甲國一天可以做 $${p.ax}$ ${u}${x}，或 $${p.ay}$ ${w}${y}。多做 $1$ ${u}${x}，要放棄幾${w}${y}？（可以寫分數）`;
      },
      hints: (p) => {
        const [x, , y] = GOODS[p.g]!;
        return [`用一整天做${x}，就少掉一整天的${y}。`, `要問的是「1 份${x}」，所以把一天的${y}平均分到每一份${x}。`, `${y}的數量放上面，${x}的數量放下面。`];
      },
      steps: (p) => {
        const [x, u, y, w] = GOODS[p.g]!;
        return [say(`$${p.ax}$ ${u}${x}，換掉 $${p.ay}$ ${w}${y}`, '同一天只能做其中一種。'), calc(`平均分到每 1 ${u}${x}`, `${p.ay}/${p.ax}`, '這就是機會成本。', `\\text{${w}${y}}`, FRAC)];
      },
      traps: (p) => {
        const [x, u, y] = GOODS[p.g]!;
        return [[`${p.ax}/${p.ay}`, `上下放反了。這是多做 1 份${y}，要放棄多少${x}。`, 'misread'], [`${p.ay}`, `這是放棄一整天的${y}，題目問的是 1 ${u}${x}。`, 'misread'], [`${p.ax}*${p.ay}`, '要平均分，用除的，不是用乘的。', 'concept']];
      },
      check: (p, x) => qEq(qMul(x, q(p.ax)), q(p.ay)),
      seconds: 35,
    }),
    level<T>({
      draw: (r) => {
        const ax = r.int(2, 12);
        const k = r.int(2, 6);
        const bx = r.int(2, 12);
        const m = r.int(2, 6);
        return k === m ? null : { g: r.int(0, 3), ax, ay: ax * k, bx, by: bx * m, n: r.int(2, 9) * 5 };
      },
      fallback: { g: 0, ax: 4, ay: 8, bx: 5, by: 15, n: 20 },
      ans: (p) => `${p.n}*${Math.min(p.ay / p.ax, p.by / p.bx)}`,
      stem: (p) => {
        const [x, u, y, w] = GOODS[p.g]!;
        return `甲國一天可以做 $${p.ax}$ ${u}${x}或 $${p.ay}$ ${w}${y}；乙國一天可以做 $${p.bx}$ ${u}${x}或 $${p.by}$ ${w}${y}。現在要多做 $${p.n}$ ${u}${x}，交給**比較利益在${x}**的國家做。會少做幾${w}${y}？`;
      },
      hints: (p) => {
        const [x, u, y] = GOODS[p.g]!;
        return [`分別算兩國多做 1 ${u}${x}，各要放棄多少${y}。`, '放棄得比較少的國家，就有比較利益。', `用比較少的那個數，乘上要多做的數量。`];
      },
      steps: (p) => {
        const [x, u, , w] = GOODS[p.g]!;
        const a = p.ay / p.ax;
        const b = p.by / p.bx;
        return [calc(`甲國 1 ${u}${x}的機會成本`, `${p.ay}/${p.ax}`, '放棄的除以得到的。', undefined, FRAC), calc(`乙國 1 ${u}${x}的機會成本`, `${p.by}/${p.bx}`, `${a < b ? '甲' : '乙'}國比較低，所以由${a < b ? '甲' : '乙'}國做。`), calc('乘上要多做的數量', `${p.n}*${Math.min(a, b)}`, `每 1 ${u}都要放棄這麼多。`, `\\text{${w}}`)];
      },
      traps: (p) => [[`${p.n}*${Math.max(p.ay / p.ax, p.by / p.bx)}`, '選到機會成本比較高的國家了。比較利益要看誰放棄得比較少。', 'concept'], [`${p.n}`, '1 份換 1 份才會這樣，要先算每份放棄多少。', 'concept']],
      check: (p, x) => {
        // 讓兩國各自做，比較誰損失比較少。
        const lose = (gx: number, gy: number) => qMul(qDiv(q(p.n), q(gx)), q(gy));
        const [m, n] = [lose(p.ax, p.ay), lose(p.bx, p.by)];
        const less = Number(m.n) * Number(n.d) < Number(n.n) * Number(m.d) ? m : n;
        return qEq(x, less);
      },
      seconds: 80,
    }),
    level<T>({
      // 每國 2n 天；原本各半，後來各自專做機會成本低的。問 Y 總共多幾份。
      draw: (r) => {
        const ax = r.int(2, 12);
        const bx = ax;
        const ay = r.int(2, 20);
        const by = r.int(2, 20);
        return ay >= by ? null : { g: r.int(0, 3), ax, ay, bx, by, n: r.int(2, 10) };
      },
      fallback: { g: 0, ax: 6, ay: 4, bx: 6, by: 9, n: 5 },
      ans: (p) => `${2 * p.n}*${p.by}-(${p.n}*${p.ay}+${p.n}*${p.by})`,
      stem: (p) => {
        const [x, u, y, w] = GOODS[p.g]!;
        return `甲國一天可以做 $${p.ax}$ ${u}${x}或 $${p.ay}$ ${w}${y}；乙國一天可以做 $${p.bx}$ ${u}${x}或 $${p.by}$ ${w}${y}。原本兩國各用 $${p.n}$ 天做${x}、$${p.n}$ 天做${y}。現在甲國 $${2 * p.n}$ 天全做${x}，乙國 $${2 * p.n}$ 天全做${y}。兩國合計，${y}比原本多幾${w}？`;
      },
      hints: (p) => {
        const [x, , y] = GOODS[p.g]!;
        return [`先算原本兩國的${y}，各做了幾天。`, `專門生產以後，只有乙國做${y}。`, `用後來的${y}減掉原本的。${x}的總數其實沒有變。`];
      },
      steps: (p) => {
        const [x, , y, w] = GOODS[p.g]!;
        return [calc(`原本兩國的${y}`, `${p.n}*${p.ay}+${p.n}*${p.by}`, '天數乘每天的數量。', `\\text{${w}}`), calc(`專門生產後的${y}`, `${2 * p.n}*${p.by}`, '只有乙國做。', `\\text{${w}}`), calc('多了多少', `${2 * p.n * p.by}-${p.n * p.ay + p.n * p.by}`, `${x}的總數不變，${y}變多，這就是分工的好處。`, `\\text{${w}}`)];
      },
      traps: (p) => [[`${2 * p.n}*${p.by}`, '這是專門生產後的總數，還要減掉原本的。', 'misread'], [`${2 * p.n}*${p.by}-${p.n}*${p.by}`, '原本甲國也有做，漏減了。', 'misread'], [`${p.n}*${p.ay}+${p.n}*${p.by}`, '這是原本的總數。', 'misread']],
      check: (p, x) => {
        // 一天一天數。
        let before = 0;
        let after = 0;
        for (let d = 0; d < 2 * p.n; d++) {
          if (d >= p.n) before += p.ay + p.by;
          after += p.by;
        }
        return qEq(x, q(after - before));
      },
      seconds: 110,
    }),
  ],
});
export const OPP_COST: readonly GeneratorSpec[] = [choice, compare];
