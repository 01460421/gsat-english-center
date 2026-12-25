/** f.phy.motion-graph 讀懂位置圖與速度圖。圖用「點的坐標」描述，學生在紙上畫得出來。 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, lv, neg, numberFamily, say } from './kit';

const SKILL = sid('f.phy.motion-graph');
const FN = sid('f.math.function-graph');
const pt = (a: number, b: number): string => `$(${a},\\ ${b})$`;

interface Line {
  t: number;
  v0: number;
  v1: number;
}
interface Cross {
  k: number;
  t1: number;
  t2: number;
}
const vt = numberFamily(SKILL, 'velocity-graph', {
  1: lv<Line>({
    draw(r) {
      const t = r.int(2, 10);
      const v0 = r.int(0, 20);
      const v1 = r.int(0, 30);
      return v0 !== v1 && v1 !== 0 ? { t, v0, v1 } : null;
    },
    fallback: { t: 6, v0: 4, v1: 16 },
    ans: (p) => `(${p.v1}-${p.v0})/${p.t}`,
    stem: (p) => `一個物體的**速度–時間圖**（橫軸是時間 $\\mathrm{s}$，縱軸是速度 $\\mathrm{m/s}$）是一條直線，通過 ${pt(0, p.v0)} 和 ${pt(p.t, p.v1)}。加速度是多少 $${U.mss}$？`,
    hints: () => ['先看縱軸是什麼：這是速度，不是位置。', '速度圖的斜率，是每一秒速度改變多少。', '縱軸改變多少，除以橫軸改變多少。往下斜的線，斜率是負的。'],
    steps: (p) => [calc('縱軸（速度）改變多少', `${p.v1}-${p.v0}`, U.ms, '後來的減原來的。'), calc('除以經過的時間', `(${p.v1}-${p.v0})/${p.t}`, U.mss, '速度圖的斜率就是加速度。', FN)],
    traps: (p) => [
      [`(${p.v0}-${p.v1})/${p.t}`, '減的順序反了，要用後來的減原來的。', 'careless'],
      [`(${p.v0}+${p.v1})*${p.t}/2`, '這是線下的面積，代表位移。', 'concept'],
      [`${p.v1}/${p.t}`, '直接用終點的速度除以時間，忘了一開始就有速度。', 'concept'],
    ],
    verify: (p) => [`${p.v0}+x*${p.t}`, String(p.v1)],
    seconds: 40,
  }),
  2: lv<Line>({
    draw(r) {
      const t = r.int(2, 12);
      const v0 = r.int(1, 20);
      const v1 = r.int(1, 24);
      return v0 !== v1 && Math.abs(v0 - v1) !== t ? { t, v0, v1 } : null;
    },
    fallback: { t: 6, v0: 4, v1: 10 },
    ans: (p) => `(${p.v0}+${p.v1})*${p.t}/2`,
    stem: (p) => `一個物體的**速度–時間圖**（橫軸是時間 $\\mathrm{s}$，縱軸是速度 $\\mathrm{m/s}$）是一條直線，通過 ${pt(0, p.v0)} 和 ${pt(p.t, p.v1)}。這 $${p.t}$ 秒內的位移是多少 $${U.m}$？`,
    hints: () => ['縱軸是速度。速度乘以時間會得到什麼？', '速度圖和橫軸圍起來的面積，就是位移。', '這塊面積是梯形：上底加下底，乘以高，再除以 2。'],
    steps: (p) => [say(`線下是梯形：兩個底是 $${p.v0}$ 和 $${p.v1}$，高是 $${p.t}$`, '梯形是橫著放的，高是時間。'), calc('算梯形面積', `(${p.v0}+${p.v1})*${p.t}/2`, U.m, '速度圖下的面積就是位移。')],
    traps: (p) => [
      [`(${p.v1}-${p.v0})/${p.t}`, '這是斜率，代表加速度。', 'concept'],
      [`${p.v1}*${p.t}`, '把整段都當成最後的速度來算，但速度是慢慢改變的。', 'concept'],
      [`(${p.v0}+${p.v1})*${p.t}`, '梯形面積忘了除以 2。', 'careless'],
      [`${p.v1}*${p.t}/2`, '當成三角形了。一開始的速度不是 0，下面還有一塊。', 'misread'],
    ],
    verify: (p) => [`2*x/${p.t}-${p.v0}`, String(p.v1)],
    seconds: 55,
  }),
  3: lv<Cross>({
    draw(r) {
      const t1 = r.int(2, 9);
      const t2 = r.int(1, 9);
      return t1 !== t2 ? { k: r.int(1, 5), t1, t2 } : null;
    },
    fallback: { k: 2, t1: 5, t2: 3 },
    ans: (p) => `${p.k * p.t1}*${p.t1}/2-${p.k * p.t2}*${p.t2}/2`,
    stem: (p) => `一個物體沿東西向的直線運動，以向東為正。它的**速度–時間圖**（$\\mathrm{s}$、$\\mathrm{m/s}$）是一條直線，從 ${pt(0, p.k * p.t1)} 往下，在 ${pt(p.t1, 0)} 穿過橫軸，到 ${pt(p.t1 + p.t2, -p.k * p.t2)} 為止。全程的**位移**是多少 $${U.m}$？（向東為正）`,
    hints: () => ['線穿過橫軸，代表速度變成什麼方向？', '橫軸上方的面積是向東走的，下方的面積是向西走的。', '兩塊都是三角形；位移要用上面那塊減下面那塊。'],
    steps: (p) => [
      calc('橫軸上方的三角形', `${p.k * p.t1}*${p.t1}/2`, U.m, '這段時間速度是正的，向東走。'),
      calc('橫軸下方的三角形', `${p.k * p.t2}*${p.t2}/2`, U.m, '這段時間速度是負的，向西走。'),
      calc('位移是兩塊相減', `${p.k * p.t1}*${p.t1}/2-${p.k * p.t2}*${p.t2}/2`, U.m, '向西走的要扣掉。', PHY.motion),
    ],
    traps: (p) => [
      [`${p.k * p.t1}*${p.t1}/2+${p.k * p.t2}*${p.t2}/2`, '兩塊相加是路程。位移要看方向，向西的那塊要扣掉。', 'concept', PHY.motion],
      [`${p.k * p.t1}*${p.t1}/2`, '只算了橫軸上方，後面往回走的那段沒算。', 'misread'],
      [`-${p.k}`, '這是斜率，代表加速度。', 'concept'],
    ],
    // 換一種方法：等速率改變，平均速度＝頭尾速度的平均。
    verify: (p) => [`x/${p.t1 + p.t2}*2`, `${p.k * p.t1}+${neg(-p.k * p.t2)}`],
    seconds: 80,
  }),
});

interface Seg {
  t: number;
  x0: number;
  x1: number;
}
interface Path {
  t: [number, number, number];
  x: [number, number, number];
}
const xt = numberFamily(SKILL, 'position-graph', {
  1: lv<Seg>({
    draw(r) {
      const t = r.int(2, 12);
      const x0 = r.int(0, 30);
      const x1 = r.int(0, 60);
      return x0 !== x1 && x0 !== 0 && x1 !== 0 ? { t, x0, x1 } : null;
    },
    fallback: { t: 5, x0: 10, x1: 25 },
    ans: (p) => `(${p.x1}-${p.x0})/${p.t}`,
    stem: (p) => `一個物體的**位置–時間圖**（橫軸是時間 $\\mathrm{s}$，縱軸是位置 $\\mathrm{m}$）是一條直線，通過 ${pt(0, p.x0)} 和 ${pt(p.t, p.x1)}。速度是多少 $${U.ms}$？`,
    hints: () => ['先看縱軸是什麼：這是位置。', '位置圖的斜率，是每一秒位置改變多少。', '後來的位置減原來的位置，再除以時間。往下斜的線，斜率是負的。'],
    steps: (p) => [calc('位置改變多少', `${p.x1}-${p.x0}`, U.m, '後來的位置減原來的位置。'), calc('除以經過的時間', `(${p.x1}-${p.x0})/${p.t}`, U.ms, '位置圖的斜率就是速度。', FN)],
    traps: (p) => [
      [`(${p.x0}-${p.x1})/${p.t}`, '減的順序反了，要用後來的減原來的。', 'careless'],
      [`${p.x1}/${p.t}`, '直接用最後的位置除以時間，忘了起點不在 0。', 'concept'],
      [`(${p.x0}+${p.x1})*${p.t}/2`, '算成線下的面積了。只有速度圖才看面積。', 'concept'],
    ],
    verify: (p) => [`${p.x0}+x*${p.t}`, String(p.x1)],
    seconds: 40,
  }),
  2: lv<Path>({
    draw(r) {
      const t: [number, number, number] = [r.int(2, 6), 0, 0];
      t[1] = t[0] + r.int(2, 6);
      t[2] = t[1] + r.int(2, 6);
      const x: [number, number, number] = [r.int(2, 30), 0, 0];
      x[1] = x[0];
      x[2] = r.int(0, 40);
      return x[2] !== x[1] ? { t, x } : null;
    },
    fallback: { t: [4, 7, 12], x: [20, 20, 5] },
    ans: (p) => `(${p.x[2]}-${p.x[1]})/(${p.t[2]}-${p.t[1]})`,
    stem: (p) => `一個人沿直線走動，**位置–時間圖**（$\\mathrm{s}$、$\\mathrm{m}$）由三段直線接成，依序通過 ${pt(0, 0)}、${pt(p.t[0], p.x[0])}、${pt(p.t[1], p.x[1])}、${pt(p.t[2], p.x[2])}。**最後一段**的速度是多少 $${U.ms}$？`,
    hints: () => ['先找出最後一段的起點和終點。', '速度是那一段的斜率，不是最後的位置除以總時間。', '橫軸和縱軸都要相減，而且兩個都用「後來的減原來的」。'],
    steps: (p) => [
      calc('最後一段，位置改變多少', `${p.x[2]}-${p.x[1]}`, U.m, '只看這一段的兩個端點。'),
      calc('最後一段經過多久', `${p.t[2]}-${p.t[1]}`, U.s, '時間也要相減。'),
      calc('斜率就是速度', `(${p.x[2]}-${p.x[1]})/(${p.t[2]}-${p.t[1]})`, U.ms, '負的代表往回走。', FN),
    ],
    traps: (p) => [
      [`${p.x[2]}/${p.t[2]}`, '這是用最後的位置除以總時間，得到的是全程的平均速度。', 'misread'],
      [`(${p.x[1]}-${p.x[2]})/(${p.t[2]}-${p.t[1]})`, '位置減反了，要用後來的減原來的。', 'careless'],
      [`(${p.x[2]}-${p.x[1]})/${p.t[2]}`, '時間也要減掉前面兩段。', 'careless'],
    ],
    verify: (p) => [`${p.x[1]}+x*(${p.t[2]}-${p.t[1]})`, String(p.x[2])],
    seconds: 60,
  }),
  3: lv<Path>({
    draw(r) {
      const t: [number, number, number] = [r.int(2, 8), 0, 0];
      t[1] = t[0] + r.int(1, 6);
      t[2] = t[1] + r.int(2, 8);
      const x: [number, number, number] = [r.int(4, 40), 0, 0];
      x[1] = x[0];
      x[2] = r.int(-10, x[0] - 1);
      return x[2] !== 0 ? { t, x } : null;
    },
    fallback: { t: [4, 6, 10], x: [20, 20, 10] },
    ans: (p) => `(${p.x[0]}+${p.x[1]}-${neg(p.x[2])})/${p.t[2]}`,
    stem: (p) => `一個人沿直線走動，**位置–時間圖**（$\\mathrm{s}$、$\\mathrm{m}$）由三段直線接成，依序通過 ${pt(0, 0)}、${pt(p.t[0], p.x[0])}、${pt(p.t[1], p.x[1])}、${pt(p.t[2], p.x[2])}。全程的平均**速率**是多少 $${U.ms}$？`,
    hints: () => ['問的是速率，不是速度。中間有往回走嗎？', '平均速率是總路程除以總時間；停下來的時間也算在內。', '路程是去的長度加上回頭的長度，回頭的長度用兩個位置相減。'],
    steps: (p) => [
      calc('去的時候走了多長', `${p.x[0]}-0`, U.m, '第一段從 0 走到最遠的位置；第二段是水平線，停著沒動。'),
      calc('回頭走了多長', `${p.x[1]}-${neg(p.x[2])}`, U.m, '第三段往回走，長度取正的。'),
      calc('總路程除以總時間', `(${p.x[0]}+${p.x[1]}-${neg(p.x[2])})/${p.t[2]}`, U.ms, '停下來的時間也包含在總時間裡。', PHY.motion),
    ],
    traps: (p) => [
      [`${neg(p.x[2])}/${p.t[2]}`, '這是位移除以時間，是平均速度。速率要用路程。', 'concept', PHY.motion],
      [`(${p.x[0]}+${p.x[1]}-${neg(p.x[2])})/(${p.t[2]}-${p.t[1]}+${p.t[0]})`, '把停下來的時間扣掉了。平均速率要用全部的時間。', 'concept'],
      [`${p.x[0]}/${p.t[2]}`, '只算了去的時候，回頭的路程也要加。', 'misread'],
    ],
    verify: (p) => [`x*${p.t[2]}-${p.x[0]}`, `abs(${p.x[2]}-${p.x[1]})`],
    seconds: 85,
  }),
});

export const MOTION_GRAPH: readonly GeneratorSpec[] = [vt, xt];
