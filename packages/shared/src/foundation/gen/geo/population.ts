/** f.geo.population 人口成長、年齡結構與密度。數字都是假設的城鎮。judge 用人頭數或反推。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qNum, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, val } from './kit';

const SKILL = sid('f.geo.population');
const RATIO = sid('f.math.ratio');
const MIL = '\\text{（千分率）}';
const PPL = '\\text{人}';
const f1 = (tenths: number): string => num(val(`${tenths}/10`));
interface G { p: number; b: number; d: number; i: number; o: number }
const growth = numFamily({
  skill: SKILL,
  family: 'growth',
  version: 1,
  levels: [
    level<G>({
      draw: (r) => {
        const b = r.int(50, 420);
        const d = r.int(45, 180);
        return b === d ? null : { p: 0, b, d, i: 0, o: 0 };
      },
      fallback: { p: 0, b: 250, d: 80, i: 0, o: 0 },
      ans: (p) => `${f1(p.b)}-${f1(p.d)}`,
      stem: (p) => `某國的出生率是 $${f1(p.b)}$‰，死亡率是 $${f1(p.d)}$‰。自然增加率是多少‰？（減少就寫負數）`,
      hints: () => ['自然增加只看出生和死亡，不看搬家。', '出生讓人口變多，死亡讓人口變少。', '用出生率去減死亡率。出生比較少時，會得到負數。'],
      steps: (p) => [calc('出生率減死亡率', `${f1(p.b)}-${f1(p.d)}`, p.b > p.d ? '出生比死亡多，人口自然增加。' : '死亡比出生多，人口自然減少，所以是負的。', MIL)],
      traps: (p) => [[`${f1(p.d)}-${f1(p.b)}`, '減反了。出生讓人口增加，要放前面。', 'concept'], [`${f1(p.b)}+${f1(p.d)}`, '死亡讓人口減少，不能用加的。', 'concept']],
      check: (p, x) => {
        // 用一萬人去數。
        const after = 10000 + p.b - p.d;
        return qEq(qMul(x, q(10)), q(after - 10000));
      },
      seconds: 25,
    }),
    level<G>({
      draw: (r) => {
        const p = r.int(2, 40) * 10000;
        const k = p / 10000;
        const g = { p, b: k * r.int(6, 30) * 10, d: k * r.int(5, 14) * 10, i: k * r.int(3, 30) * 10, o: k * r.int(3, 30) * 10 };
        return g.b - g.d + g.i - g.o === 0 ? null : g;
      },
      fallback: { p: 50000, b: 500, d: 350, i: 900, o: 600 },
      ans: (p) => `(${p.b}-${p.d}+${p.i}-${p.o})/${p.p}*1000`,
      stem: (p) => `某鎮年初有 $${p.p}$ 人。這一年出生 $${p.b}$ 人、死亡 $${p.d}$ 人、遷入 $${p.i}$ 人、遷出 $${p.o}$ 人。以年初人口計算，這一年的人口總增加率是多少‰？（減少就寫負數）`,
      hints: () => ['把四個數字分成兩組：讓人變多的、讓人變少的。', '自然增加是出生減死亡；社會增加是遷入減遷出。', '兩個相加，除以年初人口，再乘 1000。'],
      steps: (p) => [calc('自然增加的人數', `${p.b}-${p.d}`, '出生減死亡。', PPL), calc('社會增加的人數', `${p.i}-${p.o}`, '遷入減遷出。', PPL), calc('合起來除以年初人口，換成千分比', `(${p.b - p.d}+${p.i - p.o < 0 ? `(${p.i - p.o})` : p.i - p.o})/${p.p}*1000`, '‰ 表示每一千人。', MIL, RATIO)],
      traps: (p) => [[`(${p.b}-${p.d})/${p.p}*1000`, '只算了出生和死亡，漏掉搬進搬出的人。', 'misread'], [`(${p.b}-${p.d}+${p.i}-${p.o})/${p.p}*100`, '這是百分比，題目要千分比。', 'misread'], [`(${p.b}-${p.d}-${p.i}+${p.o})/${p.p}*1000`, '遷入和遷出的加減反了。', 'concept']],
      check: (p, x) => {
        const end = p.p + p.b + p.i - p.d - p.o;
        return qEq(qAdd(q(p.p), qMul(q(p.p / 1000), x)), q(end));
      },
      seconds: 75,
    }),
    level<G>({
      // b、d、i 用千分率的十倍；p 是總增加率的十倍；問遷出率。
      draw: (r) => {
        const b = r.int(60, 180);
        const d = r.int(50, 120);
        const i = r.int(40, 260);
        const o = r.int(40, 260);
        return { p: b - d + i - o, b, d, i, o };
      },
      fallback: { p: 5, b: 80, d: 75, i: 120, o: 120 },
      ans: (p) => `${f1(p.b)}-${f1(p.d)}+${f1(p.i)}-(${f1(p.p)})`,
      stem: (p) => `某縣的出生率是 $${f1(p.b)}$‰、死亡率是 $${f1(p.d)}$‰、遷入率是 $${f1(p.i)}$‰，人口總增加率是 $${f1(p.p)}$‰。遷出率是多少‰？`,
      hints: () => ['先寫出關係：總增加 ＝ 出生 − 死亡 ＋ 遷入 − 遷出。', '前三個已知，可以先合起來。', '合起來的數字，減去遷出率，要等於總增加率。'],
      steps: (p) => [calc('自然增加率', `${f1(p.b)}-${f1(p.d)}`, '出生率減死亡率。', MIL), calc('還沒扣掉遷出時，會增加多少', `${p.b - p.d < 0 ? `(${f1(p.b - p.d)})` : f1(p.b - p.d)}+${f1(p.i)}`, '再加上遷入率。', MIL), calc('和總增加率的差，就是遷出率', `${f1(p.b - p.d + p.i)}-${p.p < 0 ? `(${f1(p.p)})` : f1(p.p)}`, '少掉的部分就是搬出去的人。', MIL)],
      traps: (p) => [[`${f1(p.p)}-(${f1(p.b)}-${f1(p.d)})`, '這是社會增加率（遷入減遷出），還要和遷入率比較。', 'misread'], [`${f1(p.b)}+${f1(p.d)}+${f1(p.i)}-(${f1(p.p)})`, '死亡率要用減的。', 'concept'], [`${f1(p.i)}`, '只有自然增加率等於總增加率時，遷入和遷出才相等。', 'logic']],
      check: (p, x) => {
        const inn = val(`(${p.b}+${p.i})/10`);
        const out = qAdd(val(`${p.d}/10`), x);
        return qEq(inn, qAdd(out, val(`${p.p}/10`)));
      },
      seconds: 85,
    }),
  ],
});

interface A { k: number; w: number; o: number }
const show = (p: A): string => `0–14 歲 $${p.k}$ 萬人、15–64 歲 $${p.w}$ 萬人、65 歲以上 $${p.o}$ 萬人`;
/** 扶養比太高的地方不真實，超過 120 就重抽。 */
const ages = (r: { int(a: number, b: number): number; pick<T>(x: readonly T[]): T }): A | null => {
  const a = { k: r.int(5, 45), w: r.pick([20, 25, 40, 50, 80, 100, 125]), o: r.int(3, 40) };
  return (a.k + a.o) * 100 > a.w * 120 ? null : a;
};
const structure = numFamily({
  skill: SKILL,
  family: 'age-structure',
  version: 1,
  levels: [
    level<A>({
      draw: ages,
      fallback: { k: 20, w: 100, o: 15 },
      ans: (p) => `(${p.k}+${p.o})/${p.w}*100`,
      stem: (p) => `某地的人口：${show(p)}。扶養比是多少？（每 100 位 15–64 歲的人，要扶養幾位其他年齡的人）`,
      hints: () => ['先分出兩群：工作年齡的人、被扶養的人。', '小孩和老人都算被扶養的人。', '被扶養的人放上面，工作年齡的人放下面，再乘 100。'],
      steps: (p) => [calc('被扶養的人', `${p.k}+${p.o}`, '0–14 歲和 65 歲以上都算。', '\\text{萬人}'), calc('除以工作年齡人口，乘 100', `${p.k + p.o}/${p.w}*100`, '換成「每 100 位工作年齡的人」。', undefined, RATIO)],
      traps: (p) => [[`${p.k}/${p.w}*100`, '這只是扶幼比，漏掉老人。', 'misread'], [`${p.o}/${p.w}*100`, '這只是扶老比，漏掉小孩。', 'misread'], [`(${p.k}+${p.o})/(${p.k}+${p.w}+${p.o})*100`, '下面要放工作年齡人口，不是總人口。', 'concept']],
      check: (p, x) => {
        // 每位工作年齡的人分到 x/100 位，全部加起來要等於被扶養的人。
        let n: Q = q(0);
        for (let i = 0; i < p.w; i++) n = qAdd(n, qDiv(x, q(100)));
        return qEq(n, q(p.k + p.o));
      },
      seconds: 50,
    }),
    level<A>({
      draw: (r) => ({ k: r.pick([8, 10, 16, 20, 25, 32, 40, 50]), w: r.int(60, 200), o: r.int(4, 60) }),
      fallback: { k: 25, w: 100, o: 30 },
      ans: (p) => `${p.o}/${p.k}*100`,
      stem: (p) => `某地的人口：${show(p)}。老化指數是多少？（每 100 位 0–14 歲的人，對應幾位 65 歲以上的人）`,
      hints: () => ['老化指數只比較兩群人：老人和小孩。', '「每 100 位小孩」表示小孩放下面。', '15–64 歲的數字用不到，先遮起來。'],
      steps: (p) => [calc('老人除以小孩，再乘 100', `${p.o}/${p.k}*100`, `${p.o > p.k ? '超過 100，表示老人比小孩多' : p.o === p.k ? '剛好 100，表示老人和小孩一樣多' : '不到 100，表示小孩比老人多'}。`, undefined, RATIO)],
      traps: (p) => [[`${p.k}/${p.o}*100`, '上下放反了。題目說「每 100 位小孩」，小孩要放下面。', 'misread'], [`${p.o}/${p.w}*100`, '這是扶老比，下面放的是工作年齡人口。', 'concept'], [`${p.o}/(${p.k}+${p.w}+${p.o})*100`, '這是老年人口占總人口的比例。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(p.k)), q(p.o * 100)),
      seconds: 45,
    }),
    level<A>({
      draw: (r) => {
        const a = ages(r);
        return a && ((a.k + a.o) * 100) % a.w === 0 ? a : null;
      },
      fallback: { k: 20, w: 100, o: 15 },
      ans: (p) => `${p.w}*${((p.k + p.o) * 100) / p.w}/100-${p.k}`,
      stem: (p) => `某地 15–64 歲有 $${p.w}$ 萬人，0–14 歲有 $${p.k}$ 萬人，扶養比是 $${((p.k + p.o) * 100) / p.w}$。65 歲以上有幾萬人？（扶養比：每 100 位 15–64 歲的人，要扶養幾位其他年齡的人）`,
      hints: () => ['扶養比裡面有兩群被扶養的人。', '先用扶養比，求出被扶養的人總共有幾萬。', '總共的人數，減掉小孩，剩下的就是老人。'],
      steps: (p) => [calc('被扶養的人總共有多少', `${p.w}*${((p.k + p.o) * 100) / p.w}/100`, '每 100 位工作年齡的人對應這麼多位。', '\\text{萬人}', RATIO), calc('減掉小孩', `${p.k + p.o}-${p.k}`, '被扶養的人只有小孩和老人兩群。', '\\text{萬人}')],
      traps: (p) => [[`${p.k + p.o}`, '這是小孩和老人的總和，還要減掉小孩。', 'misread'], [`${((p.k + p.o) * 100) / p.w}-${p.k}`, '扶養比是「每 100 人」的數，不能直接減人數。', 'concept']],
      check: (p, x) => qEq(qDiv(qAdd(x, q(p.k)), q(p.w)), q((p.k + p.o) * 100, p.w * 100)),
      seconds: 75,
    }),
  ],
});

interface D { p: number; a: number; r: number; p2: number; a2: number }
const density = numFamily({
  skill: SKILL,
  family: 'density',
  version: 1,
  levels: [
    level<D>({
      draw: (r) => {
        const a = r.pick([20, 25, 40, 50, 80, 100, 125, 200]);
        return { p: a * r.int(3, 90) * 20, a, r: 0, p2: 0, a2: 0 };
      },
      fallback: { p: 60000, a: 100, r: 0, p2: 0, a2: 0 },
      ans: (p) => `${p.p}/${p.a}`,
      stem: (p) => `某鎮有 $${p.p}$ 人，面積 $${p.a}$ 平方公里。人口密度是每平方公里幾人？`,
      hints: () => ['密度是「每 1 平方公里有幾人」。', '把全部的人平均分到每一平方公里。', '人數除以面積。'],
      steps: (p) => [calc('人數除以面積', `${p.p}/${p.a}`, '平均分到每一平方公里。', '\\text{人/平方公里}')],
      traps: (p) => [[`${p.p}*${p.a}`, '用乘的了。密度是平均分，要用除的。', 'concept'], [`${p.p}/${p.a}*10`, '多了一個零，再對一次位數。', 'calculation'], [`${p.p}/${p.a}/10`, '少了一個零，再對一次位數。', 'calculation']],
      check: (p, x) => qEq(qMul(x, q(p.a)), q(p.p)),
      seconds: 30,
    }),
    level<D>({
      draw: (r) => {
        const a = r.pick([100, 200, 400, 500, 1000]);
        const t = r.pick([5, 10, 20, 25, 40, 50]);
        return { p: (a * t * r.int(2, 40) * 10) / 10, a, r: t, p2: 0, a2: 0 };
      },
      fallback: { p: 60000, a: 200, r: 20, p2: 0, a2: 0 },
      ans: (p) => `${p.p}/(${p.a}*${p.r}/100)`,
      stem: (p) => `某地有 $${p.p}$ 人，面積 $${p.a}$ 平方公里，其中 $${p.r}\\%$ 是可以耕種的土地。每平方公里**可耕地**要養活幾人？（這叫生理密度）`,
      hints: () => ['圈出「可耕地」，分母不是全部的面積。', '先求可耕地有幾平方公里。', '再用人數除以可耕地的面積。'],
      steps: (p) => [calc('可耕地的面積', `${p.a}*${p.r}/100`, '全部面積的這個比例。', '\\text{平方公里}', RATIO), calc('人數除以可耕地面積', `${p.p}/${num(val(`${p.a}*${p.r}/100`))}`, '比一般的人口密度高，因為土地變少了。', '\\text{人/平方公里}')],
      traps: (p) => [[`${p.p}/${p.a}`, '這是一般的人口密度，用了全部的面積。', 'misread'], [`${p.p}/${p.a}*${p.r}/100`, '應該除以比例，不是乘以比例。土地變少，密度要變高。', 'logic']],
      check: (p, x) => qEq(qDiv(qMul(qMul(x, q(p.a)), q(p.r)), q(100)), q(p.p)) && qNum(x) > p.p / p.a,
      seconds: 60,
    }),
    level<D>({
      draw: (r) => {
        const a = r.pick([20, 30, 40, 60, 80]);
        const a2 = r.pick([20, 40, 70, 120, 160]);
        const x = r.int(2, 40) * 100;
        const y = r.int(2, 40) * 100;
        return x === y || a === a2 ? null : { p: a * x, a, r: 0, p2: a2 * y, a2 };
      },
      fallback: { p: 80000, a: 40, r: 0, p2: 24000, a2: 120 },
      ans: (p) => `(${p.p}+${p.p2})/(${p.a}+${p.a2})`,
      stem: (p) => `甲區面積 $${p.a}$ 平方公里，人口密度 $${p.p / p.a}$（人/平方公里）；乙區面積 $${p.a2}$ 平方公里，人口密度 $${p.p2 / p.a2}$。兩區合併後，人口密度是每平方公里幾人？`,
      hints: () => ['兩區的面積不同，密度不能直接平均。', '先算出兩區各有幾人。', '全部的人數，除以全部的面積。'],
      steps: (p) => [calc('甲區的人數', `${p.p / p.a}*${p.a}`, '密度乘面積。', PPL), calc('乙區的人數', `${p.p2 / p.a2}*${p.a2}`, '密度乘面積。', PPL), calc('全部的人數除以全部的面積', `(${p.p}+${p.p2})/(${p.a}+${p.a2})`, '合併後要重新平均分。', '\\text{人/平方公里}')],
      traps: (p) => [[`(${p.p / p.a}+${p.p2 / p.a2})/2`, '面積不同，不能把兩個密度直接平均。', 'concept'], [`${p.p / p.a}+${p.p2 / p.a2}`, '密度不能相加。', 'concept'], [`${p.p}+${p.p2}`, '這是總人數，還要除以總面積。', 'misread']],
      check: (p, x) => {
        // 合併後的密度乘上各區面積，合起來要等於兩區原本的人數。
        const total = qAdd(qMul(x, q(p.a)), qMul(x, q(p.a2)));
        return qEq(total, q(p.p + p.p2));
      },
      seconds: 85,
    }),
  ],
});
export const POPULATION: readonly GeneratorSpec[] = [growth, structure, density];
