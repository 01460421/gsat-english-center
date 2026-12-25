/** f.civ.growth-price 成長率、物價指數與匯率。數字都是假設的。judge 用反推。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qSub } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, val } from './kit';

const SKILL = sid('f.civ.growth-price');
const RATIO = sid('f.math.ratio');
const PCT = '\\%';
const TWD = '\\text{新臺幣元}';
const neg = (n: number): string => (n < 0 ? `(${n})` : `${n}`);

interface G { a: number; b: number; m: number; n: number }
const growth = numFamily({
  skill: SKILL,
  family: 'growth-rate',
  version: 1,
  levels: [
    level<G>({
      draw: (r) => {
        const a = r.pick([200, 250, 400, 500, 800, 1000, 1250, 2000]);
        const g = r.int(-12, 30);
        return g === 0 || (a * g) % 200 !== 0 ? null : { a, b: a + (a * g) / 100, m: 0, n: 0 };
      },
      fallback: { a: 500, b: 520, m: 0, n: 0 },
      ans: (p) => `(${p.b}-${p.a})/${p.a}*100`,
      stem: (p) => `某國去年的實質 GDP 是 $${p.a}$ 億元，今年是 $${p.b}$ 億元。今年的經濟成長率是百分之幾？（減少就寫負數）`,
      hints: () => ['先求今年比去年多了多少。', '要和「去年」比，所以去年放在下面。', '差距除以去年，再乘 100。'],
      steps: (p) => [calc('今年減去年', `${p.b}-${p.a}`, p.b > p.a ? '比去年多。' : '比去年少，所以是負的。', '\\text{億元}'), calc('除以去年，換成百分比', `${neg(p.b - p.a)}/${p.a}*100`, '以去年當作比較的基準。', PCT, RATIO)],
      traps: (p) => [[`(${p.b}-${p.a})/${p.b}*100`, '下面要放去年，不是今年。', 'concept'], [`${p.b}/${p.a}*100`, '這是今年占去年的比例，還要減掉 100。', 'misread'], [`${p.b}-${p.a}`, '這是增加的金額，還要除以去年。', 'misread']],
      check: (p, x) => qEq(qAdd(q(p.a), qDiv(qMul(q(p.a), x), q(100))), q(p.b)),
      seconds: 45,
    }),
    level<G>({
      draw: (r) => {
        const m = r.int(2, 50) * 10;
        const y = r.int(4, 80);
        return { a: y * m, b: 0, m, n: 0 };
      },
      fallback: { a: 4800, b: 0, m: 160, n: 0 },
      ans: (p) => `${p.a}/${p.m}*10000`,
      stem: (p) => `某國一年的 GDP 是 $${p.a}$ 億元，人口是 $${p.m}$ 萬人。平均每人 GDP 是幾元？`,
      hints: () => ['平均每人，就是總數除以人數。', '一億是一萬個一萬，所以「億除以萬」會得到「萬」。', '先算 GDP 的數字除以人口的數字，再補上萬。'],
      steps: (p) => [calc('先用數字相除', `${p.a}/${p.m}`, '億元除以萬人，單位是「萬元」。', '\\text{萬元}', RATIO), calc('換成元', `${num(val(`${p.a}/${p.m}`))}*10000`, '1 萬元是 10000 元。', '\\text{元}')],
      traps: (p) => [[`${p.a}/${p.m}`, '這個數字的單位是萬元，題目問的是元。', 'misread'], [`${p.a}/${p.m}*100000000`, '億除以萬是萬，不是億。', 'calculation'], [`${p.a}/${p.m}*1000`, '少了一個零。1 萬是 10000。', 'calculation']],
      check: (p, x) => qEq(qMul(x, q(p.m * 10000)), q(p.a * 100000000)),
      seconds: 55,
    }),
    level<G>({
      draw: (r) => {
        const a = r.pick([200, 300, 400, 500, 600, 800, 1000, 1200]);
        const [m, n] = [r.pick([5, 10, 20, 25, 50, -10, -20]), r.pick([5, 10, 20, 25, 50, -10, -20])];
        const mid = (a * (100 + m)) / 100;
        const b = (mid * (100 + n)) / 100;
        return !Number.isInteger(b) || b === a ? null : { a, b, m, n };
      },
      fallback: { a: 500, b: 660, m: 10, n: 20 },
      ans: (p) => `((100+(${p.m}))/100*(100+(${p.n}))/100-1)*100`,
      stem: (p) => `某公司第一年的營收是 $${p.a}$ 萬元。第二年${p.m > 0 ? '成長' : '減少'} $${Math.abs(p.m)}\\%$，第三年又比第二年${p.n > 0 ? '成長' : '減少'} $${Math.abs(p.n)}\\%$。第三年和**第一年**相比，總共變化百分之幾？（減少就寫負數）`,
      hints: () => ['兩次的「百分之幾」，比較的基準不同，不能直接相加。', '先算出第二年的營收，再用它算第三年。', '最後拿第三年和第一年比。'],
      steps: (p) => {
        const mid = (p.a * (100 + p.m)) / 100;
        return [calc('第二年的營收', `${p.a}*(100+(${p.m}))/100`, '以第一年為基準。', '\\text{萬元}', RATIO), calc('第三年的營收', `${mid}*(100+(${p.n}))/100`, '以第二年為基準。', '\\text{萬元}'), calc('和第一年比', `(${p.b}-${p.a})/${p.a}*100`, '第一年放在下面。', PCT)];
      },
      traps: (p) => [[`${p.m}+(${p.n})`, '兩次的基準不同，不能直接相加。', 'concept'], [`${p.n}`, '這只是第三年和第二年相比。', 'misread'], [`(${p.b}-${p.a})/${p.b}*100`, '下面要放第一年，不是第三年。', 'concept']],
      check: (p, x) => qEq(qDiv(qMul(q(p.a), qAdd(x, q(100))), q(100)), q(p.b)),
      seconds: 90,
    }),
  ],
});

interface I { a: number; b: number; w: number; v: number }
const cpi = numFamily({
  skill: SKILL,
  family: 'price-index',
  version: 1,
  levels: [
    level<I>({
      draw: (r) => {
        const a = r.pick([80, 100, 125, 120, 150, 160, 200]);
        const g = r.int(-8, 30);
        const b = (a * (100 + g)) / 100;
        return g === 0 || !Number.isInteger(b * 10) ? null : { a, b, w: 0, v: 0 };
      },
      fallback: { a: 125, b: 130, w: 0, v: 0 },
      ans: (p) => `(${p.b}-${p.a})/${p.a}*100`,
      stem: (p) => `某國去年的消費者物價指數是 $${p.a}$，今年是 $${p.b}$。今年的物價上漲率（通貨膨脹率）是百分之幾？（下跌就寫負數）`,
      hints: () => ['指數的差，還不是上漲率。', '要和去年比，所以去年放在下面。', '差距除以去年的指數，再乘 100。'],
      steps: (p) => [calc('指數的變化', `${p.b}-${p.a}`, '今年減去年。'), calc('除以去年的指數，換成百分比', `${neg(Math.round((p.b - p.a) * 10) / 10)}/${p.a}*100`, '以去年為基準。', PCT, RATIO)],
      traps: (p) => [[`${p.b}-${p.a}`, '這是指數的差。去年的指數不是 100 時，不能直接當成百分比。', 'concept'], [`${p.b}-100`, '100 是基期，題目要和去年比。', 'misread'], [`(${p.b}-${p.a})/${p.b}*100`, '下面要放去年，不是今年。', 'concept']],
      check: (p, x) => qEq(qMul(q(p.a), qAdd(q(100), x)), qMul(val(`${p.b}`), q(100))),
      seconds: 45,
    }),
    level<I>({
      draw: (r) => {
        const b = r.pick([80, 100, 110, 120, 125, 140, 150, 160, 200]);
        return { a: 100, b, w: (b * r.int(180, 700)) / 1, v: 0 };
      },
      fallback: { a: 100, b: 125, w: 40000, v: 0 },
      ans: (p) => `${p.w}/${p.b}*100`,
      stem: (p) => `某年的物價指數是 $${p.b}$（基期是 $100$），小林的月薪是 $${p.w}$ 元。換成基期的物價，相當於幾元？（實質工資）`,
      hints: () => ['指數比 100 大，表示東西變貴，同樣的錢買到的比較少。', '指數比 100 大時，換算後的數字應該變小。', '名目的金額除以指數，再乘 100。'],
      steps: (p) => [calc('先看 1 個指數單位是幾元', `${p.w}/${p.b}`, `月薪對應指數 ${p.b}。`, undefined, RATIO), calc('換成基期的 100', `${p.w / p.b}*100`, p.b > 100 ? '物價比基期高，所以實質的比較少。' : p.b < 100 ? '物價比基期低，所以實質的比較多。' : '物價和基期相同，所以不變。', '\\text{元}')],
      traps: (p) => [[`${p.w}*${p.b}/100`, '乘除弄反了。物價越高，能買到的越少。', 'logic'], [`${p.w}/${p.b}`, '還要再乘 100，因為基期是 100。', 'misread'], [`${p.w}*2-${p.w}*${p.b}/100`, '不能直接扣掉上漲的百分比，要用除的。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(p.b, p.a)), q(p.w)),
      seconds: 60,
    }),
    level<I>({
      draw: (r) => {
        const v = r.int(-20, 80);
        const a = r.int(10, 120);
        return a === v ? null : { a: v, b: 0, w: a, v: r.int(1, 90) * 10000 };
      },
      fallback: { a: 20, b: 0, w: 15, v: 200000 },
      ans: (p) => `(${p.w}-(${p.a}))/10`,
      stem: (p) => `把 $${p.v}$ 元存進銀行一年，年利率是 $${num(val(`${p.w}/10`))}\\%$。這一年物價${p.a >= 0 ? '上漲' : '下跌'} $${num(val(`${Math.abs(p.a)}/10`))}\\%$。用「實質利率 ＝ 名目利率 − 物價上漲率」估計，實質利率是百分之幾？（可能是負數）`,
      hints: () => ['存款的金額用不到，先遮起來。', '名目利率是銀行寫的數字，實質利率是扣掉物價變化後的結果。', '物價下跌時，上漲率是負的；減掉負數等於加。'],
      steps: (p) => [calc('名目利率減物價上漲率', `${num(val(`${p.w}/10`))}-${p.a < 0 ? `(${num(val(`${p.a}/10`))})` : num(val(`${p.a}/10`))}`, p.w > p.a ? '結果是正的，存款的購買力增加。' : '結果是負的，錢變多了，但能買到的東西變少。', PCT)],
      traps: (p) => [[`(${p.w}+(${p.a}))/10`, '物價上漲會吃掉利息，要用減的。', 'concept'], [`${p.w}/10`, '這是名目利率，還沒有扣掉物價的變化。', 'misread'], [`((${p.a})-${p.w})/10`, '減反了，名目利率要放前面。', 'misread']],
      check: (p, x) => qEq(qAdd(qMul(x, q(10)), q(p.a)), q(p.w)),
      seconds: 55,
    }),
  ],
});

interface E { r1: number; r2: number; u: number; c: number }
const exchange = numFamily({
  skill: SKILL,
  family: 'exchange',
  version: 1,
  levels: [
    level<E>({
      draw: (r) => ({ r1: r.int(56, 68), r2: 0, u: r.int(4, 200) * 10, c: r.int(0, 1) }),
      fallback: { r1: 62, r2: 0, u: 200, c: 0 },
      ans: (p) => (p.c === 0 ? `${p.u}*${p.r1}/2` : `${p.u}`),
      stem: (p) => (p.c === 0 ? `假設 $1$ 美元可以換 $${num(val(`${p.r1}/2`))}$ 元新臺幣。$${p.u}$ 美元可以換幾元新臺幣？` : `假設 $1$ 美元可以換 $${num(val(`${p.r1}/2`))}$ 元新臺幣。$${(p.u * p.r1) / 2}$ 元新臺幣可以換幾美元？`),
      hints: () => ['先判斷：換完之後，數字應該變大還是變小？', '1 美元比 1 元新臺幣值錢，所以同樣的價值，美元的數字比較小。', '美元換新臺幣用乘的，新臺幣換美元用除的。'],
      steps: (p) => [p.c === 0 ? calc('美元換新臺幣，用乘的', `${p.u}*${num(val(`${p.r1}/2`))}`, '每 1 美元都換到這麼多。', TWD, RATIO) : calc('新臺幣換美元，用除的', `${(p.u * p.r1) / 2}/${num(val(`${p.r1}/2`))}`, '看裡面有幾個「1 美元的價錢」。', '\\text{美元}', RATIO)],
      traps: (p) => [[p.c === 0 ? `${p.u}*2/${p.r1}` : `${(p.u * p.r1) / 2}*${p.r1}/2`, '乘除弄反了。先想換完後數字會變大還是變小。', 'logic'], [p.c === 0 ? `${p.u}*${p.r1}/20` : `${p.u}/10`, '少了一個零，再對一次位數。', 'calculation']],
      check: (p, x) => (p.c === 0 ? qEq(qDiv(x, val(`${p.r1}/2`)), q(p.u)) : qEq(qMul(x, val(`${p.r1}/2`)), q((p.u * p.r1) / 2))),
      seconds: 35,
    }),
    level<E>({
      draw: (r) => {
        const [r1, r2] = [r.int(27, 34), r.int(27, 34)];
        return r1 === r2 ? null : { r1, r2, u: r.int(2, 60) * 10, c: 0 };
      },
      fallback: { r1: 30, r2: 32, u: 100, c: 0 },
      ans: (p) => `${p.u}*${p.r2}-${p.u}*${p.r1}`,
      stem: (p) => `一雙球鞋在美國賣 $${p.u}$ 美元。去年 $1$ 美元換 $${p.r1}$ 元新臺幣，今年 $1$ 美元換 $${p.r2}$ 元。美元的價格沒有變，今年買這雙鞋，比去年多花幾元新臺幣？（少花就寫負數）`,
      hints: () => ['鞋子的美元價格不變，變的是換匯的比例。', '分別算兩年要用多少新臺幣。', '用今年的減掉去年的。'],
      steps: (p) => [calc('去年要用的新臺幣', `${p.u}*${p.r1}`, '美元換新臺幣用乘的。', TWD, RATIO), calc('今年要用的新臺幣', `${p.u}*${p.r2}`, '換成今年的匯率。', TWD), calc('今年減去年', `${p.u * p.r2}-${p.u * p.r1}`, p.r2 > p.r1 ? '1 美元要用更多新臺幣換，表示新臺幣貶值，買外國貨變貴。' : '1 美元只要比較少的新臺幣，表示新臺幣升值，買外國貨變便宜。', TWD)],
      traps: (p) => [[`${p.u}*${p.r1}-${p.u}*${p.r2}`, '減反了，題目要用今年減去年。', 'misread'], [`${p.r2}-${p.r1}`, '這是每 1 美元的差距，還要乘上鞋子的價錢。', 'misread']],
      check: (p, x) => qEq(qDiv(x, q(p.u)), qSub(q(p.r2), q(p.r1))),
      seconds: 60,
    }),
    level<E>({
      draw: (r) => {
        const [r1, r2] = [r.int(27, 34), r.int(27, 34)];
        const u = r.int(1, 30) * 100;
        const c = r.int(18, 25);
        return r1 === r2 ? null : { r1, r2, u, c };
      },
      fallback: { r1: 32, r2: 30, u: 1000, c: 24 },
      ans: (p) => `${p.u}*(${p.r2}-${p.c})`,
      stem: (p) => `臺灣的工廠賣 $${p.u}$ 個零件給美國客戶，每個 $1$ 美元；每個的成本是 $${p.c}$ 元新臺幣。訂約時 $1$ 美元換 $${p.r1}$ 元，收款時變成 $1$ 美元換 $${p.r2}$ 元。用**收款時**的匯率算，利潤是幾元新臺幣？`,
      hints: () => ['收到的是美元，要換成新臺幣才能和成本比。', '題目指定用收款時的匯率，另一個匯率用不到。', '每個零件賺多少，再乘上個數。'],
      steps: (p) => [calc('每個零件賺多少', `${p.r2}-${p.c}`, '收款時的匯率，減掉成本。', TWD), calc('乘上個數', `${p.r2 - p.c}*${p.u}`, p.r2 < p.r1 ? '新臺幣升值，出口商收到的新臺幣變少，利潤比訂約時預估的低。' : '新臺幣貶值，出口商收到的新臺幣變多，利潤比訂約時預估的高。', TWD)],
      traps: (p) => [[`${p.u}*(${p.r1}-${p.c})`, '這是用訂約時的匯率算的。', 'misread'], [`${p.u}*${p.r2}`, '這是收入，還要減掉成本。', 'misread'], [`${p.u}*(${p.r2}-${p.r1})`, '這是匯率造成的差距，不是利潤。', 'misread']],
      check: (p, x) => qEq(qAdd(x, q(p.u * p.c)), q(p.u * p.r2)),
      seconds: 75,
    }),
  ],
});
export const GROWTH_PRICE: readonly GeneratorSpec[] = [growth, cpi, exchange];
