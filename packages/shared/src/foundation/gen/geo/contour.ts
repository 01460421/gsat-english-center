/** f.geo.contour 等高線的間距、高度與坡度。judge 一條一條數，或把坡度換回高度。 */
import type { GeneratorSpec } from '../../generator';
import { q, qDiv, qEq, qMul, qNum, qSub } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, val } from './kit';

const SKILL = sid('f.geo.contour');
const SCALE = sid('f.geo.map-scale');
const M = '\\text{公尺}';
const GAPS = [5, 10, 20, 50, 100] as const;

interface C { gap: number; base: number; k: number; up: boolean }
const height = numFamily({
  skill: SKILL,
  family: 'line-height',
  version: 1,
  levels: [
    level<C>({
      draw: (r) => {
        const gap = r.pick(GAPS);
        return { gap, base: gap * 5 * r.int(1, 14), k: r.int(2, 5), up: true };
      },
      fallback: { gap: 10, base: 200, k: 5, up: true },
      ans: (p) => `(${p.base + p.gap * p.k}-${p.base})/${p.k}`,
      stem: (p) => `圖上一條粗線標著 $${p.base}$ 公尺。往山頂方向再數 $${p.k}$ 條等高線，那條線標著 $${p.base + p.gap * p.k}$ 公尺。相鄰兩條等高線差幾公尺？`,
      hints: () => ['同一張圖上，相鄰兩條線的高度差都一樣。', '先算兩條標了高度的線差多少。', '再除以中間升了幾次。往上數幾條，就是升了幾次。'],
      steps: (p) => [calc('兩條線的高度差', `${p.base + p.gap * p.k}-${p.base}`, '高的減低的。', M), calc(`分成 $${p.k}$ 次上升`, `${p.gap * p.k}/${p.k}`, '每過一條線就升一樣的高度。', M)],
      traps: (p) => [[`${p.gap * p.k}/${p.k + 1}`, '連起點那條線也算進去了。要數升了幾次，不是有幾條線。', 'concept'], [`${p.gap * p.k}/${p.k - 1}`, '少數了一次。', 'calculation'], [`${p.gap * p.k}`, '這是總共的高度差，還要平分。', 'misread']],
      check: (p, x) => {
        let h = p.base;
        for (let i = 0; i < p.k; i++) h += qNum(x);
        return h === p.base + p.gap * p.k;
      },
      seconds: 35,
    }),
    level<C>({
      draw: (r) => {
        const gap = r.pick(GAPS);
        return { gap, base: gap * 5 * r.int(3, 16), k: r.int(1, 4), up: r.int(0, 1) === 1 };
      },
      fallback: { gap: 20, base: 300, k: 3, up: false },
      ans: (p) => `${p.base}${p.up ? '+' : '-'}${p.gap}*${p.k}`,
      stem: (p) => `等高線間距是 $${p.gap}$ 公尺。從標著 $${p.base}$ 公尺的粗線出發，往${p.up ? '山頂' : '山谷'}方向走，走到第 $${p.k}$ 條細線上。這裡的高度是幾公尺？`,
      hints: (p) => ['每跨過一條線，高度就改變一個間距。', `往${p.up ? '山頂走，高度增加' : '山谷走，高度減少'}。`, '先算總共改變多少，再從粗線的高度加上去或減下來。'],
      steps: (p) => [calc(`${p.up ? '上升' : '下降'}了多少`, `${p.gap}*${p.k}`, '每一條線差一個間距。', M), calc('從粗線的高度算', `${p.base}${p.up ? '+' : '-'}${p.gap * p.k}`, `往${p.up ? '山頂，用加的' : '山谷，用減的'}。`, M)],
      traps: (p) => [[`${p.base}${p.up ? '-' : '+'}${p.gap}*${p.k}`, '方向反了。', 'misread'], [`${p.base}${p.up ? '+' : '-'}${p.gap}*${p.k + 1}`, '粗線自己不用數。', 'concept'], [`${p.base}${p.up ? '+' : '-'}${p.k}`, '每條線代表一個間距，不是 1 公尺。', 'concept']],
      check: (p, x) => {
        let h = qNum(x);
        for (let i = 0; i < p.k; i++) h += p.up ? -p.gap : p.gap;
        return h === p.base;
      },
      seconds: 40,
    }),
    level<C>({
      // base 是最高的封閉等高線；k 是到最低那條線之間有幾個間距。
      draw: (r) => {
        const gap = r.pick(GAPS);
        const k = r.int(4, 18);
        return { gap, base: gap * (k + r.int(2, 30)), k, up: true };
      },
      fallback: { gap: 20, base: 480, k: 12, up: true },
      ans: (p) => `(${p.base}+${p.gap})-(${p.base - p.gap * p.k}-${p.gap})`,
      stem: (p) => `等高線間距是 $${p.gap}$ 公尺。圖上最靠近山頂的一圈是 $${p.base}$ 公尺，圈內沒有別的線；最靠近河谷的一條是 $${p.base - p.gap * p.k}$ 公尺，河谷裡也沒有別的線。山頂和河谷最低處的高度差，一定**小於**幾公尺？（求最小的整數界限）`,
      hints: () => ['山頂在最高那條線的裡面，可能比那條線再高一點。', '高多少？沒有出現下一條線，所以不到一個間距。', '河谷也一樣，可能再低一點。兩端各要多留一個間距。'],
      steps: (p) => [calc('山頂的高度一定小於', `${p.base}+${p.gap}`, '到了這個高度，圖上就會多一條線。', M), calc('河谷最低處一定大於', `${p.base - p.gap * p.k}-${p.gap}`, '低到這個高度，圖上也會多一條線。', M), calc('兩者相減，是高度差的界限', `${p.base + p.gap}-${p.base - p.gap * p.k - p.gap}`, '最高的可能減最低的可能。', M)],
      traps: (p) => [[`${p.gap * p.k}`, '這只是兩條線的差。山頂可能更高，河谷可能更低。', 'concept'], [`${p.gap * (p.k + 1)}`, '只留了一端。山頂和河谷都要各留一個間距。', 'concept'], [`${p.base + p.gap}`, '這是山頂的界限，題目問的是高度差。', 'misread']],
      check: (p, x) => {
        // 每次升 1 公尺去找：山頂、河谷最多能離開等高線幾公尺，圖上才不會多一條線。
        let top = p.base;
        while ((top + 1) % p.gap !== 0) top++;
        let low = p.base - p.gap * p.k;
        while ((low - 1) % p.gap !== 0) low--;
        // 高度可以是小數，所以界限是整數極值的外側各 1 公尺。
        return qEq(x, q(top + 1 - (low - 1)));
      },
      seconds: 80,
    }),
  ],
});

interface G { rise: number; run: number; gap: number; k: number; cm: number; n: number }
const gradient = numFamily({
  skill: SKILL,
  family: 'gradient',
  version: 1,
  levels: [
    level<G>({
      draw: (r) => ({ rise: r.int(1, 20) * 10, run: r.pick([200, 250, 400, 500, 800, 1000, 2000]), gap: 0, k: 0, cm: 0, n: 0 }),
      fallback: { rise: 50, run: 500, gap: 0, k: 0, cm: 0, n: 0 },
      ans: (p) => `${p.rise}/${p.run}*100`,
      stem: (p) => `一段山路上升 $${p.rise}$ 公尺，水平距離 $${p.run}$ 公尺。平均坡度是百分之幾？（坡度 ＝ 高度差 ÷ 水平距離 × 100%）`,
      hints: () => ['坡度比較的是「升多少」和「水平走多遠」。', '兩個數字的單位要一樣，這裡都是公尺。', '高度差放上面，水平距離放下面，再換成百分比。'],
      steps: (p) => [calc('高度差除以水平距離，再換成百分比', `${p.rise}/${p.run}*100`, '每走 100 公尺水平距離，升幾公尺。', '\\%')],
      traps: (p) => [[`${p.run}/${p.rise}`, '上下放反了。高度差要在上面。', 'concept'], [`${p.rise}/${p.run}`, '還沒換成百分比，要再乘 100。', 'misread']],
      check: (p, x) => qEq(qMul(qDiv(q(p.run), q(100)), x), q(p.rise)),
      seconds: 40,
    }),
    level<G>({
      draw: (r) => {
        const p = { rise: 0, run: 0, gap: r.pick([10, 20, 50]), k: r.int(2, 10), cm: r.pick([1, 2, 4, 5, 8, 10]), n: r.pick([10000, 25000, 50000]) }; // 平均坡度超過 60% 的不用
        return p.gap * p.k * 100 > (p.cm * p.n / 100) * 60 ? null : p;
      },
      fallback: { rise: 0, run: 0, gap: 10, k: 5, cm: 2, n: 25000 },
      ans: (p) => `${p.gap * p.k}/(${p.cm}*${p.n}/100)*100`,
      stem: (p) => `在 $1:${p.n}$ 的地圖上，等高線間距是 $${p.gap}$ 公尺。甲、乙兩點各在一條等高線上，從甲到乙一路上升，共升了 $${p.k}$ 個間距，圖上相距 $${p.cm}$ 公分。平均坡度是百分之幾？`,
      hints: () => ['坡度需要兩個量：高度差、水平距離。', '高度差用等高線求；水平距離用比例尺求。', '兩個都換成公尺，再相除、乘 100。'],
      steps: (p) => [calc('高度差', `${p.gap}*${p.k}`, '每過一條線升一個間距。', M), calc('水平距離', `${p.cm}*${p.n}/100`, '圖上長度乘後項，得到公分，再除以 100 換成公尺。', M, SCALE), calc('坡度', `${p.gap * p.k}/${(p.cm * p.n) / 100}*100`, '高度差除以水平距離，再換成百分比。', '\\%')],
      traps: (p) => [[`${p.gap}/(${p.cm}*${p.n}/100)*100`, '只算了一個間距的高度差。', 'misread'], [`${p.gap * p.k}/(${p.cm}*${p.n}/1000)*100`, '公分換公尺除錯了，1 公尺是 100 公分。', 'calculation'], [`${p.gap * p.k}/${p.cm}`, '水平距離還沒用比例尺換成實際長度。', 'concept']],
      check: (p, x) => {
        // 用這個坡度走完全程，升的高度要等於 k 個間距。
        const run = val(`${p.cm}*${p.n}/100`);
        return qEq(qMul(qDiv(x, q(100)), run), q(p.gap * p.k));
      },
      seconds: 75,
    }),
    level<G>({
      draw: (r) => ({ rise: 0, run: r.pick([4, 5, 8, 10, 20]), gap: r.pick([5, 10, 20, 50]), k: r.int(3, 14), cm: 0, n: r.pick([5000, 10000, 25000, 50000]) }),
      fallback: { rise: 0, run: 8, gap: 10, k: 4, cm: 0, n: 25000 },
      ans: (p) => `${p.gap * p.k}/(${p.run}/100)*100/${p.n}`,
      stem: (p) => `要在山坡上開一條路，坡度不可以超過 $${p.run}\\%$。起點和終點差 $${p.k}$ 個等高線間距，間距是 $${p.gap}$ 公尺。在 $1:${p.n}$ 的地圖上，這條路最少要畫幾公分長？（把路的長度當作水平距離）`,
      hints: () => ['坡度固定時，要升得越高，路就要越長。', '先求高度差，再求最短的水平距離。', '水平距離 ＝ 高度差 ÷ 坡度。求出來以後，用比例尺換到圖上。'],
      steps: (p) => [calc('總共要升多少', `${p.gap}*${p.k}`, '每個間距一樣高。', M), calc('最短的水平距離', `${p.gap * p.k}/${p.run}*100`, `坡度 $${p.run}\\%$ 表示每 100 公尺升 $${p.run}$ 公尺。`, M), calc('換成圖上的公分', `${num(val(`${p.gap * p.k}/${p.run}*100`))}*100/${p.n}`, '先換成公分，再除以比例尺的後項。', '\\text{公分}', SCALE)],
      traps: (p) => [[`${p.gap * p.k}*(${p.run}/100)*100/${p.n}`, '用乘的了。坡度小於 100%，路要比高度差長得多。', 'concept'], [`${p.gap * p.k}/(${p.run}/100)/${p.n}`, '公尺沒有換成公分。', 'calculation'], [`${p.gap}/(${p.run}/100)*100/${p.n}`, '只算了一個間距。', 'misread']],
      check: (p, x) => {
        const run = qDiv(qMul(x, q(p.n)), q(100));
        // 坡度剛好等於上限。
        return qEq(qSub(qDiv(qMul(q(p.gap * p.k), q(100)), run), q(p.run)), q(0));
      },
      seconds: 95,
    }),
  ],
});
export const CONTOUR: readonly GeneratorSpec[] = [height, gradient];
