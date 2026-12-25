/** f.geo.map-scale 比例尺與方位。judge 用換單位或逐格的方式，不用 build 的算式。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qNum, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, val } from './kit';

const SKILL = sid('f.geo.map-scale');
const RATIO = sid('f.math.ratio');
const KM = '\\text{公里}';
const CM = '\\text{公分}';
const DEG = '\\text{度}';
const SCALES = [10000, 25000, 50000, 100000, 200000, 250000, 500000, 1000000] as const;
const dec = (tenths: number): string => (tenths % 10 === 0 ? `${tenths / 10}` : (tenths / 10).toFixed(1));
/** 圖上 1 公分是幾公里（精確值的文字）。 */
const perCm = (n: number): string => num(val(`${n}/100000`));

interface D { n: number; t: number; m: number }
const distance = numFamily({
  skill: SKILL,
  family: 'distance',
  version: 1,
  levels: [
    level<D>({
      draw: (r) => ({ n: r.pick(SCALES), t: r.int(4, 40) * 5, m: 0 }),
      fallback: { n: 50000, t: 60, m: 0 },
      ans: (p) => `${dec(p.t)}*${p.n}/100000`,
      stem: (p) => `一張地圖的比例尺是 $1:${p.n}$。圖上兩地相距 $${dec(p.t)}$ 公分，實際相距幾**公里**？`,
      hints: () => ['比例尺的意思是：圖上 1 公分，實際就是幾公分？', '1 公里是 $100000$ 公分。', '先把「圖上 1 公分」換成幾公里，再乘上圖上的長度。'],
      steps: (p) => [calc('圖上 1 公分是實際幾公里', `${p.n}/100000`, '1 公里 = 1000 公尺 = 100000 公分，去掉五個零。', KM, RATIO), calc(`圖上有 $${dec(p.t)}$ 公分`, `${perCm(p.n)}*${dec(p.t)}`, '每 1 公分都代表一樣長的距離。', KM)],
      traps: (p) => [[`${dec(p.t)}*${p.n}/1000`, '少去掉兩個零。公分換公里要去掉五個零。', 'calculation'], [`${dec(p.t)}*${p.n}/10000`, '少去掉一個零。1 公里是 100000 公分。', 'calculation'], [`${dec(p.t)}*${p.n}/100`, '這是公尺，題目問公里。', 'misread']],
      // 把候選的公里數換回公分，看縮小後是不是圖上的長度。
      check: (p, x) => qEq(qDiv(qMul(x, q(100000)), q(p.n)), val(dec(p.t))),
      seconds: 40,
    }),
    level<D>({
      draw: (r) => ({ n: r.pick(SCALES), t: r.int(2, 30) * 10, m: 0 }),
      fallback: { n: 25000, t: 80, m: 0 },
      ans: (p) => `${num(val(`${p.t / 10}*${p.n}/100000`))}*100000/${p.t / 10}`,
      stem: (p) => `實際長 $${num(val(`${p.t / 10}*${p.n}/100000`))}$ 公里的道路，在地圖上量到 $${p.t / 10}$ 公分。這張地圖的比例尺是 $1:n$，$n$ 是多少？`,
      hints: (p) => ['比例尺兩邊的單位要一樣，都用公分。', '先把實際的公里數換成公分。', `換好以後除以 $${p.t / 10}$，看圖上 1 公分代表幾公分。`],
      steps: (p) => {
        const km = num(val(`${p.t / 10}*${p.n}/100000`));
        return [calc('實際距離換成公分', `${km}*100000`, '1 公里是 100000 公分。', CM), calc('除以圖上的長度', `${p.t / 10 * p.n}/${p.t / 10}`, '得到圖上 1 公分代表的長度，就是比例尺的後項。')];
      },
      traps: (p) => {
        const km = num(val(`${p.t / 10}*${p.n}/100000`));
        return [[`${km}*1000/${p.t / 10}`, '只換成公尺。兩邊都要用公分。', 'concept'], [`${km}*10000/${p.t / 10}`, '少一個零。1 公里是 100000 公分。', 'calculation'], [`${km}*100000`, '這是圖上全長代表的公分數，還要除以圖上的長度。', 'misread']];
      },
      check: (p, x) => qEq(qMul(x, q(p.t / 10)), val(`${p.t / 10 * p.n}`)),
      seconds: 55,
    }),
    level<D>({
      draw: (r) => ({ n: r.pick(SCALES), t: r.int(2, 24) * 10, m: r.pick(SCALES) }),
      fallback: { n: 25000, t: 80, m: 50000 },
      ans: (p) => (p.n === p.m ? '1/3' : `${p.t / 10}*${p.n}/${p.m}`),
      stem: (p) => `甲地圖的比例尺是 $1:${p.n}$，乙地圖是 $1:${p.m}$。同一條步道在甲圖上長 $${p.t / 10}$ 公分，在乙圖上長幾公分？`,
      hints: () => ['步道的實際長度不會變。', '先用甲圖算出實際長度，再換到乙圖。', '比例尺後項越大，同一條步道在圖上就越短。用這個檢查答案。'],
      steps: (p) => [calc('用甲圖求實際長度', `${p.t / 10}*${p.n}/100000`, '圖上的長度乘後項，再換成公里。', KM), calc('再除以乙圖每公分代表的公里數', `${num(val(`${p.t / 10}*${p.n}/100000`))}/${perCm(p.m)}`, '看實際長度裡有幾個「乙圖的 1 公分」。', CM)],
      traps: (p) => [[`${p.t / 10}*${p.m}/${p.n}`, `倍數乘反了。乙圖的後項${p.m > p.n ? '比較大，步道應該變短' : '比較小，步道應該變長'}。`, 'logic'], [`${p.t / 10}`, '比例尺不同，圖上長度就不同。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(p.m)), qMul(q(p.t / 10), q(p.n))),
      seconds: 75,
    }),
  ],
});

interface Ar { a: number; b: number; k: number; m: number }
const area = numFamily({
  skill: SKILL,
  family: 'area',
  version: 1,
  levels: [
    level<Ar>({
      draw: (r) => ({ a: r.int(2, 12), b: r.int(2, 12), k: r.int(2, 6), m: 0 }),
      fallback: { a: 4, b: 3, k: 2, m: 0 },
      ans: (p) => `(${p.a}*${p.k})*(${p.b}*${p.k})`,
      stem: (p) => `地圖上 1 公分代表實際 $${p.k}$ 公里。圖上一塊長 $${p.a}$ 公分、寬 $${p.b}$ 公分的長方形農地，實際面積是幾平方公里？`,
      hints: () => ['長和寬都要換成實際的長度。', '先換長度，再算面積，不要先算面積。', '圖上 1 平方公分，是邊長幾公里的正方形？'],
      steps: (p) => [calc('實際的長', `${p.a}*${p.k}`, '圖上每 1 公分都代表一樣長的距離。', KM), calc('實際的寬', `${p.b}*${p.k}`, '寬也要換。', KM), calc('相乘得到面積', `${p.a * p.k}*${p.b * p.k}`, '長乘寬。', '\\text{平方公里}')],
      traps: (p) => [[`${p.a}*${p.b}*${p.k}`, '只換了一邊。長和寬都要乘，所以面積要乘兩次。', 'concept'], [`${p.a}*${p.b}`, '這是圖上的面積（平方公分）。', 'misread'], [`(${p.a}+${p.b})*2*${p.k}`, '這是周長，題目問面積。', 'misread']],
      check: (p, x) => {
        // 一格一格數：每個圖上 1 平方公分是 k×k 個 1 平方公里。
        let n = 0;
        for (let i = 0; i < p.a * p.k; i++) for (let j = 0; j < p.b * p.k; j++) n++;
        return qEq(x, q(n));
      },
      seconds: 45,
    }),
    level<Ar>({
      draw: (r) => ({ a: r.int(2, 60), b: 1, k: r.pick([10000, 20000, 50000, 200000, 300000, 400000, 500000, 1000000]), m: 0 }),
      fallback: { a: 8, b: 1, k: 50000, m: 0 },
      ans: (p) => `${p.a}*(${p.k}/100000)^2`,
      stem: (p) => `在 $1:${p.k}$ 的地圖上，一座湖的面積是 $${p.a}$ 平方公分。實際面積是幾平方公里？`,
      hints: () => ['先問：圖上 1 公分是幾公里？', '再問：圖上 1 平方公分是幾平方公里？那是一個小正方形。', '正方形的面積是邊長乘邊長，所以倍數也要乘兩次。'],
      steps: (p) => [calc('圖上 1 公分是幾公里', `${p.k}/100000`, '公分換公里，去掉五個零。', KM), calc('圖上 1 平方公分是幾平方公里', `${perCm(p.k)}*${perCm(p.k)}`, '邊長乘邊長。', '\\text{平方公里}'), calc(`共有 $${p.a}$ 個 1 平方公分`, `${p.a}*${num(val(`(${p.k}/100000)^2`))}`, '每一格都一樣大。', '\\text{平方公里}')],
      traps: (p) => [[`${p.a}*${p.k}/100000`, '長度的倍數只乘了一次。面積有兩個方向，要乘兩次。', 'concept'], [`${p.a}*(${p.k}/100000)*2`, '是乘兩次，不是乘以 2。', 'concept'], [`${p.a}`, '這是圖上的面積。', 'misread']],
      check: (p, x) => {
        // 想成寬 1 公分的長條：實際的長乘實際的寬。
        const u = val(`${p.k}/100000`);
        return qEq(qDiv(x, u), qMul(q(p.a), u));
      },
      seconds: 65,
    }),
    level<Ar>({
      draw: (r) => {
        const b = r.pick([5000, 10000, 25000, 50000, 100000, 200000]);
        const m = r.pick([2, 4, 5, 10]);
        const big = r.int(0, 1) === 1;
        return { a: r.int(2, 30) * (big ? m * m : 1), b: big ? b : b * m, k: m, m: big ? b * m : b };
      },
      fallback: { a: 100, b: 10000, k: 5, m: 50000 },
      ans: (p) => `${p.a}*(${p.b}/${p.m})^2`,
      stem: (p) => `一座公園在 $1:${p.b}$ 的地圖上占 $${p.a}$ 平方公分。換成 $1:${p.m}$ 的地圖，它會占幾平方公分？`,
      hints: (p) => ['先想長度：同一條邊在新地圖上變成原來的幾倍？', '面積的倍數，是長度倍數再乘一次自己。', `新地圖的後項比較${p.m > p.b ? '大，公園會畫得更小' : '小，公園會畫得更大'}。`],
      steps: (p) => [
        { do: '長度變成原來的幾倍', show: { l: `${p.b}/${p.m}`, op: '=', r: p.b > p.m ? `${p.b / p.m}` : `1/${p.m / p.b}` }, why: '圖上長度和比例尺後項成反比。' },
        calc('面積要乘這個倍數兩次', `${p.a}*(${p.b > p.m ? p.b / p.m : `1/${p.m / p.b}`})^2`, '長和寬都變了同樣的倍數。', '\\text{平方公分}'),
      ],
      traps: (p) => [[`${p.a}*${p.b}/${p.m}`, '只乘了一次。長和寬都會變。', 'concept'], [`${p.a}*(${p.m}/${p.b})^2`, '倍數反了，想想新地圖上會變大還是變小。', 'logic'], [`${p.a}`, '比例尺變了，圖上的面積也會變。', 'concept']],
      // 兩張圖換算出的實際面積要一樣。
      check: (p, x) => qEq(qMul(x, qMul(q(p.m), q(p.m))), qMul(q(p.a), qMul(q(p.b), q(p.b)))),
      seconds: 85,
    }),
  ],
});

interface B { t: number; a: number; b: number; right: boolean }
const turn = (x: Q): Q => q(((qNum(x) % 360) + 360) % 360);
const bearing = numFamily({
  skill: SKILL,
  family: 'bearing',
  version: 1,
  levels: [
    level<B>({
      draw: (r) => ({ t: r.int(1, 358), a: 0, b: 0, right: true }),
      fallback: { t: 60, a: 0, b: 0, right: true },
      ans: (p) => (p.t < 180 ? `${p.t}+180` : `${p.t}-180`),
      stem: (p) => `方位角從正北開始，順時針量到目標，範圍是 0 到 360 度。從甲看乙，方位角是 $${p.t}$ 度。從乙看甲，方位角是幾度？`,
      hints: () => ['從乙看甲，剛好是相反的方向。', '相反方向要轉半圈。', '半圈是 180 度。加完如果超過 360，就改用減的。'],
      steps: (p) => [calc('轉半圈', p.t < 180 ? `${p.t}+180` : `${p.t}-180`, p.t < 180 ? '相反方向差 180 度，加了以後還在 360 度以內。' : '加 180 會到 360 度以上，所以用減的。', DEG)],
      traps: (p) => [[`360-${p.t}`, '這是左右對調，不是反方向。', 'concept'], [`${p.t}+90`, '只轉了四分之一圈。', 'concept'], [`${p.t}+180-${p.t < 180 ? 360 : 0}`, '方位角要在 0 到 360 度之間。', 'concept']],
      check: (p, x) => {
        // 兩個方向的向量要互相抵消。
        const at = (d: number): [number, number] => [Math.sin((d * Math.PI) / 180), Math.cos((d * Math.PI) / 180)];
        const [a, b] = at(p.t);
        const [c, d] = at(qNum(x));
        return x.n >= 0n && qNum(x) < 360 && Math.abs(a + c) < 1e-9 && Math.abs(b + d) < 1e-9;
      },
      seconds: 35,
    }),
    level<B>({
      draw: (r) => ({ t: r.int(0, 71) * 5, a: r.int(2, 34) * 5, b: 0, right: r.int(0, 1) === 1 }),
      fallback: { t: 300, a: 90, b: 0, right: true },
      ans: (p) => {
        const s = p.right ? p.t + p.a : p.t - p.a;
        return `${p.t}${p.right ? '+' : '-'}${p.a}${s >= 360 ? '-360' : s < 0 ? '+360' : ''}`;
      },
      stem: (p) => `登山隊朝方位角 $${p.t}$ 度前進，在岔路口向${p.right ? '右' : '左'}轉 $${p.a}$ 度。現在朝方位角幾度前進？（答案寫 0 以上、小於 360 的數）`,
      hints: (p) => ['方位角是順時針增加的。', '面向前方時，向右轉是順時針，向左轉是逆時針。', `所以這題要用${p.right ? '加' : '減'}的；超出範圍時，用一圈 360 度調整回來。`],
      steps: (p) => {
        const s = p.right ? p.t + p.a : p.t - p.a;
        const first = calc(`向${p.right ? '右轉，用加的' : '左轉，用減的'}`, `${p.t}${p.right ? '+' : '-'}${p.a}`, `${p.right ? '右轉是順時針，方位角變大' : '左轉是逆時針，方位角變小'}。`, DEG);
        if (s >= 360) return [first, calc('超過一圈，減掉 360', `${s}-360`, '轉滿一圈會回到同一個方向。', DEG)];
        if (s < 0) return [first, calc('小於 0，加上 360', `${s}+360`, '轉滿一圈會回到同一個方向。', DEG)];
        return [first];
      },
      traps: (p) => {
        const other = p.right ? p.t - p.a : p.t + p.a;
        return [[`${((other % 360) + 360) % 360}`, '左右弄反了。面向前方，右手邊是順時針方向。', 'concept'], [`${p.right ? p.t + p.a : p.t - p.a}`, '超出 0 到 360 度的範圍，要用一圈調整回來。', 'careless'], [`${p.a}`, '這是轉的角度，不是新的方向。', 'misread']];
      },
      check: (p, x) => {
        // 從新方向轉回去，應該回到原來的方向。
        const back = p.right ? qAdd(x, q(-p.a)) : qAdd(x, q(p.a));
        return x.n >= 0n && qNum(x) < 360 && qEq(turn(back), q(p.t));
      },
      seconds: 45,
    }),
    level<B>({
      draw: (r) => ({ t: r.int(0, 35) * 10, a: r.int(2, 14) * 10, b: r.int(2, 14) * 10, right: r.int(0, 1) === 1 }),
      fallback: { t: 40, a: 60, b: 30, right: true },
      ans: (p) => {
        const s = p.t + (p.right ? 1 : -1) * p.a - (p.right ? 1 : -1) * p.b + 180;
        return `${p.t}${p.right ? '+' : '-'}${p.a}${p.right ? '-' : '+'}${p.b}+180-360*${Math.floor(s / 360)}`;
      },
      stem: (p) => `小隊先朝方位角 $${p.t}$ 度走，向${p.right ? '右' : '左'}轉 $${p.a}$ 度走一段，再向${p.right ? '左' : '右'}轉 $${p.b}$ 度走最後一段。如果要從終點**沿最後一段原路退回**，要朝方位角幾度走？（答案寫 0 以上、小於 360 的數）`,
      hints: () => ['一段一段記下方位角。', '右轉用加，左轉用減，超過一圈就用 360 調整。', '原路退回，是最後一段的相反方向，再轉半圈。'],
      steps: (p) => {
        const g = p.right ? 1 : -1;
        const m = p.t + g * p.a;
        const l = m - g * p.b;
        const s = l + 180;
        return [calc('第一次轉彎後', `${p.t}${p.right ? '+' : '-'}${p.a}`, '右轉加、左轉減。先不調整範圍，最後再一起處理。', DEG), calc('第二次轉彎後', `${m}${p.right ? '-' : '+'}${p.b}`, '這是最後一段的方向。', DEG), calc('退回是相反方向', `${l}+180`, '相反方向轉半圈。', DEG), ...(s >= 360 || s < 0 ? [calc('調整到 0 到 360 度之間', `${s}${s < 0 ? '+360' : '-360'}`, '轉滿一圈會回到同一個方向。', DEG)] : [])];
      },
      traps: (p) => {
        const g = p.right ? 1 : -1;
        const w = (v: number): string => `${((v % 360) + 360) % 360}`;
        return [[w(p.t + g * p.a - g * p.b), '這是最後一段前進的方向，退回還要再轉半圈。', 'misread'], [w(p.t - g * p.a + g * p.b + 180), '左右轉弄反了。', 'concept'], [w(p.t + 180), '這是第一段的反方向，沒有把轉彎算進去。', 'misread']];
      },
      check: (p, x) => {
        // 一次轉 10 度，慢慢模擬。
        let d = p.t / 10;
        const spin = (n: number, cw: boolean): void => {
          for (let i = 0; i < n; i++) d = (d + (cw ? 1 : 35)) % 36;
        };
        spin(p.a / 10, p.right);
        spin(p.b / 10, !p.right);
        spin(18, true);
        return qEq(x, q(d * 10));
      },
      seconds: 80,
    }),
  ],
});
export const MAP_SCALE: readonly GeneratorSpec[] = [distance, area, bearing];
