/**
 * f.chem.electrolysis 電解的計量：電解水的氣體比例、電量 → 電子 → 產物。
 * check 用反推：由候選的產物算回原子數、電子數或電量。
 */
import type { GeneratorSpec } from '../../generator';
import { q, qDiv, qEq, qMul, qNum, toQ } from '../../rational';
import { calc, level, num, numFamily, say, val } from '../bio/kit';
import { sid } from '../util';
import { MASS, tex } from './util';

const SKILL = sid('f.chem.electrolysis');
const REDOX = sid('f.chem.redox');
const MOLE = sid('f.chem.mole');
const MOL = '\\mathrm{mol}';
const G = '\\mathrm{g}';
const F = 96500;
const WATER = '$\\mathrm{2H_2O\\rightarrow 2H_2+O_2}$';

interface Gas {
  /** 已知的量（第 1 級毫升、第 2 級水的公克、第 3 級電子的毫莫耳）。 */
  a: number;
  giveH: boolean;
}
const water = numFamily({
  skill: SKILL,
  family: 'water-gas',
  version: 1,
  levels: [
    level<Gas>({
      draw: (r) => ({ a: r.int(3, 120) * 2, giveH: r.pick([true, false]) }),
      fallback: { a: 40, giveH: true },
      ans: (p) => (p.giveH ? `${p.a}/2` : `${p.a}*2`),
      stem: (p) => `用惰性電極電解加了少量硫酸的水，${p.giveH ? '陰極' : '陽極'}收集到 $${p.a}$ 毫升的氣體。同溫同壓下，另一極收集到幾毫升的氣體？（不計氣體溶於水）`,
      hints: () => ['先判斷兩極各產生哪一種氣體。', `反應式：${WATER}。`, '同溫同壓下，氣體的體積比等於莫耳數比，也就是係數比。'],
      steps: (p) => [say(`陰極產生 ${tex('H2')}，陽極產生 ${tex('O2')}`, '陰極得到電子，陽極失去電子。', REDOX), calc(p.giveH ? '氧氣的體積是氫氣的一半' : '氫氣的體積是氧氣的兩倍', p.giveH ? `${p.a}/2` : `${p.a}*2`, `由 ${WATER}，氫氣和氧氣的比是 $2:1$。`, '\\mathrm{mL}')],
      traps: (p) => [[p.giveH ? `${p.a}*2` : `${p.a}/2`, '比例弄反了。氫氣比較多，是氧氣的兩倍。', 'concept'], [`${p.a}`, '兩極的氣體不一樣多，氫氣和氧氣的比是 $2:1$。', 'concept'], [p.giveH ? `${p.a}*8` : `${p.a}/8`, '$1:8$ 是氫氣和氧氣的質量比。題目問的是體積。', 'misread']],
      // 氫原子數：氧原子數要是 2：1。
      check: (p, x) => (p.giveH ? qEq(qDiv(q(p.a * 2), qMul(x, q(2))), q(2)) : qEq(qDiv(qMul(x, q(2)), q(p.a * 2)), q(2))),
      seconds: 40,
    }),
    level<Gas>({
      draw: (r) => ({ a: r.int(1, 80) * 9, giveH: r.pick([true, false]) }),
      fallback: { a: 18, giveH: true },
      ans: (p) => (p.giveH ? `${p.a}/10/18*2` : `${p.a}/10/18/2*32`),
      stem: (p) => `電解水時，有 $${num(q(p.a, 10))}$ 公克的水被分解。${p.giveH ? '陰極' : '陽極'}產生的氣體有幾公克？（原子量：$\\mathrm{H}=1$、$\\mathrm{O}=16$）`,
      hints: () => ['先判斷那一極產生哪一種氣體。', `反應式：${WATER}。係數比是莫耳數的比，所以先把水換成莫耳。`, '水的莫耳數乘上係數比，再乘氣體的莫耳質量。'],
      steps: (p) => {
        const n = num(q(p.a, 180));
        return [
          calc('水換成莫耳', `${num(q(p.a, 10))}/18`, '水的莫耳質量是 $18$。', MOL, MOLE),
          p.giveH ? calc(`陰極是 ${tex('H2')}，莫耳數和水一樣`, `${n}*2/2`, '係數比是 $2:2$。', MOL) : calc(`陽極是 ${tex('O2')}，莫耳數是水的一半`, `${n}*1/2`, '係數比是 $2:1$。', MOL),
          p.giveH ? calc('乘莫耳質量', `${n}*2`, `${tex('H2')} 的莫耳質量是 $2$。`, G, MOLE) : calc('乘莫耳質量', `${num(q(p.a, 360))}*32`, `${tex('O2')} 的莫耳質量是 $32$。`, G, MOLE),
        ];
      },
      traps: (p) => [[p.giveH ? `${p.a}/10/18/2*32` : `${p.a}/10/18*2`, '這是另一極的氣體。陰極產生氫氣，陽極產生氧氣。', 'concept'], [p.giveH ? `${p.a}/10*2/3` : `${p.a}/10/3`, '$2:1$ 是莫耳數的比，不能直接拿來分公克數。', 'concept'], [p.giveH ? `${p.a}/10/18` : `${p.a}/10/18*32`, p.giveH ? '這是莫耳數，題目問公克。' : '每 $2$ 個水分子才產生 $1$ 個氧分子，還要除以 $2$。', p.giveH ? 'misread' : 'concept']],
      // 質量守恆：氫占水的 2/18，氧占 16/18。
      check: (p, x) => qEq(qDiv(x, q(p.a, 10)), q(p.giveH ? 2 : 16, 18)),
      seconds: 75,
    }),
    level<Gas>({
      draw: (r) => ({ a: r.int(1, 100) * 4, giveH: r.pick([true, false]) }),
      fallback: { a: 40, giveH: true },
      ans: (p) => `${p.a}/100/2+${p.a}/100/4`,
      stem: (p) => `用惰性電極電解稀硫酸水溶液，導線上通過 $${num(q(p.a, 100))}$ 莫耳的電子。兩極**一共**產生幾莫耳的氣體？\n\n陰極：$\\mathrm{2H^{+}+2e^-\\rightarrow H_2}$　陽極：$\\mathrm{2H_2O\\rightarrow O_2+4H^{+}+4e^-}$`,
      hints: () => ['兩極串在同一條電路上，通過的電子一樣多。', '看半反應式：產生 $1$ 個氫分子要幾個電子？產生 $1$ 個氧分子呢？', '分別算出兩種氣體的莫耳數，再加起來。'],
      steps: (p) => {
        const e = num(q(p.a, 100));
        return [calc('陰極的氫氣', `${e}/2`, '每 $2$ 個電子產生 $1$ 個氫分子。', MOL, REDOX), calc('陽極的氧氣', `${e}/4`, '每 $4$ 個電子產生 $1$ 個氧分子。', MOL), calc('兩極相加', `${num(q(p.a, 200))}+${num(q(p.a, 400))}`, '題目問的是一共。氫氣剛好是氧氣的兩倍，可以檢查。', MOL)];
      },
      traps: (p) => [[`${p.a}/100/2`, '這只有陰極的氫氣。', 'misread'], [`${p.a}/100/4`, '這只有陽極的氧氣。', 'misread'], [`${p.a}/100/6`, '不是把電子分給兩極。同樣的電子先後通過兩極，兩邊都用到全部的電子。', 'concept'], [`${p.a}/100`, '電子的莫耳數不等於氣體的莫耳數，要看半反應式的係數。', 'concept']],
      // 每 4 個電子對應 3 個氣體分子。
      check: (p, x) => qEq(qMul(qDiv(x, q(3)), q(4)), q(p.a, 100)),
      seconds: 85,
    }),
  ],
});

/** 題目用的電解液，陰極都只析出這個金屬。 */
const METALS = [
  { m: 'Ag', name: '銀', n: 1, bath: '硝酸銀水溶液' },
  { m: 'Cu', name: '銅', n: 2, bath: '硫酸銅水溶液' },
  { m: 'Na', name: '鈉', n: 1, bath: '熔融的氯化鈉' },
  { m: 'Mg', name: '鎂', n: 2, bath: '熔融的氯化鎂' },
  { m: 'Al', name: '鋁', n: 3, bath: '溶在熔融冰晶石裡的氧化鋁' },
] as const;
const half = (i: number): string => {
  const x = METALS[i]!;
  const k = x.n === 1 ? '' : String(x.n);
  return `$\\mathrm{${x.m}^{${k}+}+${k}e^-\\rightarrow ${x.m}}$`;
};
interface Far {
  i: number;
  /** 電子的毫莫耳數。 */
  e: number;
  /** 電流（0.01 安培）、時間（秒）。 */
  I: number;
  t: number;
}
const AMP = [193, 386, 482.5, 579, 772, 965, 1930] as const;
const amps = (x: number): string => num(toQ(String(x / 100)));
/** 由電流與電子數求秒數；要是整分鐘。 */
const run = (e: number, I: number): number => (e * 96.5) / (I / 100);
const faraday = numFamily({
  skill: SKILL,
  family: 'faraday',
  version: 1,
  levels: [
    level<Far>({
      draw(r) {
        const i = r.int(0, METALS.length - 1);
        return { i, e: METALS[i]!.n * r.int(1, 120) * 10, I: 0, t: r.int(0, 1) };
      },
      fallback: { i: 1, e: 400, I: 0, t: 0 },
      // t 只用來分問法：0 由電子求金屬，1 由金屬求電子。
      ans: (p) => (p.t === 0 ? `${p.e}/1000/${METALS[p.i]!.n}` : `${p.e}/1000`),
      stem: (p) => {
        const x = METALS[p.i]!;
        return p.t === 0 ? `電解${x.bath}，陰極的反應是 ${half(p.i)}。通過 $${num(q(p.e, 1000))}$ 莫耳的電子，會析出幾莫耳的${x.name}？` : `電解${x.bath}，陰極的反應是 ${half(p.i)}。要析出 $${num(q(p.e, 1000 * x.n))}$ 莫耳的${x.name}，需要通過幾莫耳的電子？`;
      },
      hints: (p) => ['把電子當成一種反應物，看它在半反應式裡的係數。', `得到 $1$ 個${METALS[p.i]!.name}原子，要用掉幾個電子？`, p.t === 0 ? '電子的莫耳數，除以每個原子用掉的電子數。' : '金屬的莫耳數，乘以每個原子用掉的電子數。'],
      steps: (p) => {
        const x = METALS[p.i]!;
        return [say(`每析出 $1$ 個${x.name}原子，要用掉 $${x.n}$ 個電子`, `離子帶 $${x.n}$ 個正電，要得到 $${x.n}$ 個電子才變成原子。`, REDOX), p.t === 0 ? calc('電子的莫耳數除以係數', `${num(q(p.e, 1000))}/${x.n}`, '係數比就是莫耳數的比。', MOL) : calc('金屬的莫耳數乘以係數', `${num(q(p.e, 1000 * x.n))}*${x.n}`, '係數比就是莫耳數的比。', MOL)];
      },
      traps: (p) => {
        const n = METALS[p.i]!.n;
        return p.t === 0 ? [[`${p.e}/1000*${n}`, '用乘的了。一個離子要好幾個電子，金屬會比電子少。', 'concept'], [`${p.e}/1000`, '沒有看係數。這個離子帶不只 $1$ 個正電。', 'misread'], [`${p.e}/500/${n}`, '多乘了 $2$。半反應式裡金屬的係數是 $1$。', 'careless']] : [[`${p.e}/1000/${n * n}`, '用除的了。每個離子要好幾個電子，電子會比金屬多。', 'concept'], [`${p.e}/1000/${n}`, '沒有看係數。這個離子帶不只 $1$ 個正電。', 'misread'], [`${p.e}/500`, '多乘了 $2$。再看一次半反應式裡電子的係數。', 'careless']];
      },
      // 正電荷要剛好被電子抵消。
      check: (p, x) => (p.t === 0 ? qEq(qMul(x, q(METALS[p.i]!.n * 1000)), q(p.e)) : qEq(qMul(x, q(1000)), q(p.e))),
      seconds: 40,
    }),
    level<Far>({
      draw(r) {
        const p = { i: 0, e: r.int(1, 60) * 10, I: r.pick(AMP), t: 0 };
        const t = run(p.e, p.I);
        return Number.isInteger(t) && t <= 20_000 && t >= 100 ? { ...p, t } : null;
      },
      fallback: { i: 0, e: 100, I: 965, t: 1000 },
      ans: (p) => `${amps(p.I)}*${p.t}/${F}`,
      stem: (p) => `用 $${amps(p.I)}$ 安培的固定電流電解 $${p.t}$ 秒，一共通過幾莫耳的電子？（$1$ 莫耳電子的電量是 $${F}$ 庫侖）`,
      hints: () => ['安培是每秒通過幾庫侖。', '先用電流乘時間求出電量，再看它是幾個 $96500$ 庫侖。', '電量除以每莫耳電子的電量。'],
      steps: (p) => [calc('電量＝電流×時間', `${amps(p.I)}*${p.t}`, '$1$ 安培就是每秒 $1$ 庫侖。', '\\text{庫侖}', sid('f.phy.circuit')), calc('換成莫耳', `${num(val(`${amps(p.I)}*${p.t}`))}/${F}`, `每 $${F}$ 庫侖是 $1$ 莫耳電子。`, MOL)],
      traps: (p) => [[`${amps(p.I)}*${p.t}`, '這是電量，單位是庫侖，還要換成莫耳。', 'misread'], [`${amps(p.I)}*${p.t}/${F}*10`, '小數點差了一位，再除一次。', 'calculation'], [`${amps(p.I)}*${p.t}/${F}/2`, '這裡問的是電子的莫耳數，不用再除以離子的電荷。', 'concept']],
      check: (p, x) => Math.abs(qNum(x) * F - (p.I / 100) * p.t) < 1e-6,
      seconds: 60,
    }),
    level<Far>({
      draw(r) {
        const i = r.int(0, METALS.length - 1);
        const p = { i, e: METALS[i]!.n * r.int(1, 40) * 10, I: r.pick(AMP), t: 0 };
        const t = run(p.e, p.I);
        return Number.isInteger(t) && t <= 40_000 && t >= 100 ? { ...p, t } : null;
      },
      fallback: { i: 1, e: 200, I: 965, t: 2000 },
      ans: (p) => `${amps(p.I)}*${p.t}/${F}/${METALS[p.i]!.n}*${MASS[METALS[p.i]!.m]}`,
      stem: (p) => {
        const x = METALS[p.i]!;
        return `用 $${amps(p.I)}$ 安培的固定電流電解${x.bath} $${p.t}$ 秒，陰極析出幾公克的${x.name}？假設電子全部用在 ${half(p.i)}。（$\\mathrm{${x.m}}=${MASS[x.m]}$，$1$ 莫耳電子的電量是 $${F}$ 庫侖）`;
      },
      hints: () => ['一步一步換：電量、電子的莫耳數、金屬的莫耳數、公克數。', '電流乘時間是電量；除以 $96500$ 是電子的莫耳數。', '看半反應式：電子的莫耳數除以電子的係數，才是金屬的莫耳數；最後乘原子量。'],
      steps: (p) => {
        const x = METALS[p.i]!;
        const Q = num(val(`${amps(p.I)}*${p.t}`));
        return [
          calc('電量＝電流×時間', `${amps(p.I)}*${p.t}`, '$1$ 安培就是每秒 $1$ 庫侖。', '\\text{庫侖}', sid('f.phy.circuit')),
          calc('換成電子的莫耳數', `${Q}/${F}`, `每 $${F}$ 庫侖是 $1$ 莫耳電子。`, MOL),
          calc(`除以係數，得到${x.name}的莫耳數`, `${num(q(p.e, 1000))}/${x.n}`, `析出 $1$ 個${x.name}原子要 $${x.n}$ 個電子。`, MOL, REDOX),
          calc('乘原子量', `${num(q(p.e, 1000 * x.n))}*${MASS[x.m]}`, '莫耳數乘莫耳質量是公克數。', G, MOLE),
        ];
      },
      traps: (p) => {
        const x = METALS[p.i]!;
        const M = MASS[x.m]!;
        return [[`${p.e}/1000*${M}`, `忘了除以電子的係數 $${x.n}$。`, 'concept'], [`${p.e}/1000*${x.n}*${M}`, '係數用乘的了。離子帶的電越多，同樣的電子析出的金屬越少。', 'concept'], [`${p.e}/1000/${x.n}`, '這是莫耳數，題目問公克。', 'misread']];
      },
      // 反推：公克 → 莫耳 → 電子 → 電量，要等於電流乘時間。
      check: (p, x) => Math.abs(((qNum(x) / MASS[METALS[p.i]!.m]!) * METALS[p.i]!.n * F) - (p.I / 100) * p.t) < 1e-6,
      seconds: 120,
    }),
  ],
});
export const ELECTROLYSIS: readonly GeneratorSpec[] = [water, faraday];
