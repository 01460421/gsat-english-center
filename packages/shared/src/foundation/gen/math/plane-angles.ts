/** f.math.plane-angles 角度、平行線與三角形內角。judge 另外用「外角」「轉一圈是 360 度」等方法加總檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, hints, linear, m, me, mq, thenEq } from './kit-a';

const SKILL = sid('f.math.plane-angles');
const deg = (v: number): string => `$${v}^\\circ$`;

interface Li {
  a: number;
  b: number;
  c: number;
  d: number;
  kind: number;
}
const lines = defineGenerator<Li>({
  skill: SKILL,
  family: 'lines',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const a = r.int(21, 159);
      return a === 90 ? null : { a, b: 0, c: 0, d: 0, kind: r.int(0, 2) };
    }
    if (level === 2) {
      // 同側內角 (ax+b)+(cx+d)＝180；內錯角 ax+b＝cx+d
      const kind = r.int(0, 1);
      const x = r.int(8, 40);
      const [a, c] = [r.int(1, 5), r.int(1, 5)];
      const b = r.nonzero(-20, 40);
      const d = kind === 0 ? 180 - a * x - c * x - b : a * x + b - c * x;
      const u = a * x + b;
      if (d === 0 || Math.abs(d) > 60 || u < 25 || u > 155 || u === 90 || (kind === 1 && a === c)) return null;
      return { a, b, c, d, kind };
    }
    const [a, b] = [r.int(18, 75), r.int(18, 75)];
    return a === b ? null : { a, b, c: 0, d: 0, kind: r.int(0, 1) };
  },
  fallback: (level) => (level === 1 ? { a: 65, b: 0, c: 0, d: 0, kind: 0 } : level === 2 ? { a: 3, b: 10, c: 2, d: 20, kind: 0 } : { a: 35, b: 48, c: 0, d: 0, kind: 0 }),
  build(p, level) {
    if (level === 1) {
      const same0 = p.kind === 0;
      const ans = same0 ? p.a : 180 - p.a;
      const stem = [
        `兩條直線相交，其中一個角是 ${deg(p.a)}，它的對頂角是幾度？`,
        `兩條直線相交，其中一個角是 ${deg(p.a)}，和它相鄰的角是幾度？`,
        `兩條平行線被一條直線所截，一個同側內角是 ${deg(p.a)}，另一個同側內角是幾度？`,
      ][p.kind]!;
      return {
        kind: 'number',
        stem,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(same0 ? 180 - p.a : p.a, same0 ? '相鄰的角才是加起來 $180$ 度。對頂角在正對面，兩個一樣大。' : p.kind === 1 ? '相等的是正對面的對頂角。相鄰的兩個角合成一條直線。' : '同位角和內錯角才相等。同側內角在同一側，加起來是 $180$ 度。'),
          T(90 - p.a, '合起來是 $180$ 度，不是 $90$ 度。', 'careless'),
          T(360 - p.a, '合起來是 $180$ 度。$360$ 度是繞一整圈。', 'careless'),
        ]),
        hints: hints(`${ans}`, '先在紙上畫出來，把已知的角標上去。', p.kind === 2 ? '兩個同側內角都在兩條平行線中間，而且在截線的同一側。' : '一條直線上的角，合起來是 $180$ 度。', p.kind === 0 ? '兩個對頂角，都和中間那個鄰角合成 $180$ 度。' : `用 $180$ 減去 $${p.a}$。`, '用平角 $180$ 度來想。'),
        steps: same0
          ? [S('和它相鄰的角', eq(`180-${p.a}`, `${180 - p.a}`), '一條直線是 $180$ 度。', 'integers'), S(`對頂角也和這個鄰角合成 $180$ 度，所以是 $${ans}$ 度`, eq(`180-${180 - p.a}`, `${ans}`), '兩個角都等於「$180$ 度減去同一個角」，當然一樣大。', 'integers')]
          : [S(`合起來是 $180$ 度，所以是 $${ans}$ 度`, eq(`180-${p.a}`, `${ans}`), p.kind === 1 ? '相鄰的兩個角合成一條直線。' : '把其中一個角沿著截線搬到另一條平行線，兩個角就合成一條直線。', 'integers')],
        seconds: 25,
      };
    }
    if (level === 2) {
      const [f, g] = [linear(q(p.a), q(p.b)), linear(q(p.c), q(p.d))];
      const x = p.kind === 0 ? (180 - p.b - p.d) / (p.a + p.c) : (p.d - p.b) / (p.a - p.c);
      const angle = p.a * x + p.b;
      const at = { x };
      const first = p.kind === 0 ? eq(`${f}+(${g})`.replace(/\+\((\d*\*?x[^)]*)\)/, '+$1'), '180', at) : eq(f, g, at);
      return {
        kind: 'number',
        stem: `兩條平行線被一條直線所截，一組${p.kind === 0 ? '同側內角' : '內錯角'}分別是 ${paren(f)} 度和 ${paren(g)} 度，$x$ 是多少？`,
        answer: `${x}`,
        traps: numberTraps(q(x), [
          T(p.kind === 0 ? (p.a === p.c ? null : q(p.d - p.b, p.a - p.c)) : q(180 - p.b - p.d, p.a + p.c), p.kind === 0 ? '同側內角是相加等於 $180$ 度，不是相等。' : '內錯角是相等，不是相加等於 $180$ 度。'),
          T(angle, '這是角的度數，題目問的是 $x$。', 'misread'),
          T(p.kind === 0 ? q(180 + p.b + p.d, p.a + p.c) : null, '移項時正負號沒有變。', 'calculation', 'linear-eq'),
          T(p.kind === 0 ? q(90 - p.b - p.d, p.a + p.c) : null, '同側內角合起來是 $180$ 度，不是 $90$ 度。', 'careless'),
        ]),
        hints: hints(`${x}`, `先想清楚：${p.kind === 0 ? '同側內角' : '內錯角'}是相等，還是相加等於 $180$ 度？`, p.kind === 0 ? '同側內角在截線同一側，把一個搬過去就和另一個合成直線。' : '內錯角在截線的兩側，像字母 Z 的兩個轉角。', `列成 $${me(first.l, first.r).slice(1, -1)}$，再解方程式。`, '列出方程式，再合併同類項。'),
        steps: [S(p.kind === 0 ? '同側內角相加等於 $180$' : '內錯角相等', first, p.kind === 0 ? '平行時才成立。' : '平行時才成立，像字母 Z 的兩個轉角。'), S(`解出 $x=${x}$`, thenEq(first, 'x', `${x}`), `代回去，第一個角是 $${angle}$ 度。`, 'linear-eq')],
        seconds: 55,
      };
    }
    const sum = p.a + p.b;
    return {
      kind: 'number',
      stem: p.kind === 0 ? `直線 $L$ 和 $M$ 平行。$A$ 在 $L$ 上，$B$ 在 $M$ 上，$P$ 在兩條線中間。$\\overline{PA}$ 和 $L$ 向右的那一邊夾 ${deg(p.a)}，$\\overline{PB}$ 和 $M$ 向右的那一邊夾 ${deg(p.b)}，而且 $P$ 在 $A$、$B$ 的右側，$\\angle APB$ 是幾度？` : `直線 $L$ 和 $M$ 平行。$A$ 在 $L$ 上，$B$ 在 $M$ 上，$P$ 在兩條線中間。$\\overline{PA}$ 和 $L$ 向右的那一邊夾 ${deg(180 - p.a)}，$\\overline{PB}$ 和 $M$ 向右的那一邊夾 ${deg(180 - p.b)}，而且 $P$ 在 $A$、$B$ 的左側，三角形 $PAB$ 裡面的 $\\angle APB$ 是幾度？`,
      answer: `${sum}`,
      traps: numberTraps(q(sum), [
        T(180 - sum, '這是把三個角當成三角形的內角了。過 $P$ 畫一條平行線再看。'),
        T(Math.abs(p.a - p.b), '兩個內錯角在平行線的兩側，要相加，不是相減。', 'logic'),
        T(p.kind === 1 ? 360 - sum : null, '這是往外繞的那個大角。三角形裡面的角小於 $180$ 度。', 'misread'),
        T(p.a, '只算到上半部，還有下半部要加。', 'careless'),
      ]),
      hints: hints(`${sum}`, '中間的轉角不好看，過 $P$ 畫一條和兩條線都平行的線。', '這條線把轉角切成上下兩個，各自和一條平行線有關係。', p.kind === 0 ? `上面那一塊是 $${p.a}$ 度的內錯角，下面也用同樣的方法。` : `上面那一塊和 $${180 - p.a}$ 度是同側內角，下面也用同樣的方法。`, '把上下兩塊各求出來再相加。'),
      steps: [
        ...(p.kind === 1 ? [S('過 $P$ 畫平行線，上面那一塊', eq(`180-${180 - p.a}`, `${p.a}`), '和 $L$ 夾的角是同側內角，相加等於 $180$ 度。', 'integers'), S('下面那一塊', eq(`180-${180 - p.b}`, `${p.b}`), '和 $M$ 夾的角也是同側內角。', 'integers')] : [S('過 $P$ 畫一條平行線，把轉角切成上下兩塊', undefined, `上面那一塊和 $${p.a}$ 度是內錯角，下面那一塊和 $${p.b}$ 度是內錯角，都相等。`)]),
        S(`兩塊相加，$\\angle APB$ 是 $${sum}$ 度`, eq(`${p.a}+${p.b}`, `${sum}`), '畫輔助線，是把看不出關係的角變成看得出來的角。', 'integers'),
      ],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const n = Number(v.n) / Number(v.d);
    if (level === 1) return p.kind === 0 ? n + (180 - p.a) === 180 : 2 * n + 2 * p.a === 360;
    if (level === 2) {
      const [u, w] = [p.a * n + p.b, p.c * n + p.d];
      return u > 0 && w > 0 && Math.abs(p.kind === 0 ? u + w - 180 : u - w) < 1e-9;
    }
    // 直接擺坐標：P 在原點，L 在 y＝1、M 在 y＝−1，用三角函數算夾角。
    const s = p.kind === 0 ? -1 : 1;
    const rad = Math.PI / 180;
    const A = [s / Math.tan(p.a * rad), 1] as const;
    const B = [s / Math.tan(p.b * rad), -1] as const;
    const cos = (A[0] * B[0] + A[1] * B[1]) / (Math.hypot(...A) * Math.hypot(...B));
    return Math.abs(Math.acos(cos) / rad - n) < 1e-6;
  },
});
const paren = (f: string): string => `$(${m(f).slice(1, -1)})$`;

interface Tr {
  a: number;
  b: number;
  kind: number;
}
const triangle = defineGenerator<Tr>({
  skill: SKILL,
  family: 'triangle',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const p = { a: r.int(20, 110), b: r.int(20, 110), kind: 0 };
      return p.a + p.b > 165 || p.a === p.b || 180 - p.a - p.b === p.a || 180 - p.a - p.b === p.b ? null : p;
    }
    if (level === 2) {
      const kind = r.int(0, 2);
      if (kind === 0) {
        // 等腰三角形頂角 a → 底角
        const a = 2 * r.int(8, 75);
        return a === 60 ? null : { a, b: 0, kind };
      }
      const p = { a: r.int(20, 85), b: r.int(20, 85), kind };
      return p.a === p.b || p.a + p.b === 90 ? null : p;
    }
    const kind = r.int(0, 2);
    if (kind === 0) return { a: 2 * r.int(12, 75), b: 0, kind };
    if (kind === 1) return { a: r.int(5, 20), b: 0, kind };
    const p = { a: r.int(20, 65), b: r.int(10, 60), kind };
    return p.a === p.b || p.a + p.b > 84 ? null : p;
  },
  fallback: (level) => (level === 1 ? { a: 50, b: 70, kind: 0 } : level === 2 ? { a: 40, b: 0, kind: 0 } : { a: 80, b: 0, kind: 0 }),
  build(p, level) {
    if (level === 1) {
      const ans = 180 - p.a - p.b;
      return {
        kind: 'number',
        stem: `三角形的兩個內角是 ${deg(p.a)} 和 ${deg(p.b)}，第三個內角是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(p.a + p.b, '這是第三個角的外角。內角要再用 $180$ 去減。', 'misread'),
          T(360 - p.a - p.b, '三角形的內角和是 $180$ 度，$360$ 度是四邊形。'),
          T(180 - p.a, '只減了一個角，另一個也要減。', 'careless'),
        ]),
        hints: hints(`${ans}`, '把三角形的三個角撕下來拼在一起，會拼成什麼？', '三個內角合起來是 $180$ 度。', `已知的兩個角合起來是 $${p.a + p.b}$ 度，剩下的就是第三個角。`, '用 $180$ 減去已知的兩個角。'),
        steps: [S('先把兩個已知的角加起來', eq(`${p.a}+${p.b}`, `${p.a + p.b}`), '三個內角合起來是 $180$ 度。', 'integers'), S(`剩下的就是第三個角：$${ans}$ 度`, eq(`180-${p.a + p.b}`, `${ans}`), '過一個頂點畫對邊的平行線，三個角正好拼成一條直線。', 'integers')],
        seconds: 25,
      };
    }
    if (level === 2) {
      const ans = p.kind === 0 ? (180 - p.a) / 2 : p.kind === 1 ? p.a + p.b : p.b;
      if (p.kind === 0)
        return {
          kind: 'number',
          stem: `等腰三角形的頂角是 ${deg(p.a)}，一個底角是幾度？`,
          answer: `${ans}`,
          traps: numberTraps(q(ans), [
            T(180 - p.a, '這是兩個底角的和，還要平分。', 'careless'),
            T(p.a, '相等的是兩個底角，不是頂角和底角。'),
            T(180 - 2 * p.a > 0 ? 180 - 2 * p.a : null, '把頂角當成底角了。頂角只有一個，夾在兩條等長的邊中間。', 'misread'),
          ]),
          hints: hints(`${ans}`, '等腰三角形有兩條邊一樣長，哪兩個角會一樣大？', '兩個底角一樣大，三個內角合起來是 $180$ 度。', `兩個底角合起來是 $${180 - p.a}$ 度，平分給兩個。`, '先扣掉頂角，再平分。'),
          steps: [S('兩個底角的和', eq(`180-${p.a}`, `${180 - p.a}`), '內角和是 $180$ 度。', 'integers'), S(`兩個底角相等，各是 $${ans}$ 度`, eq(`${180 - p.a}/2`, `${ans}`), '等長的邊所對的角一樣大。', 'integers')],
          seconds: 40,
        };
      if (p.kind === 1)
        return {
          kind: 'number',
          stem: `三角形 $ABC$ 中，$\\angle A=${p.a}^\\circ$，$\\angle B=${p.b}^\\circ$，$C$ 的外角是幾度？`,
          answer: `${ans}`,
          traps: numberTraps(q(ans), [
            T(180 - p.a - p.b, '這是 $C$ 的內角。外角是把邊延長之後，外面的那個角。', 'misread'),
            T(360 - p.a - p.b, '外角和相鄰的內角合起來是 $180$ 度，不是 $360$ 度。'),
            T(180 - p.a, '這是 $A$ 的外角。', 'misread'),
          ]),
          hints: hints(`${ans}`, '把 $\\overline{BC}$ 延長，看看外角在哪裡。', '外角和旁邊的內角，合起來是一條直線。', `先求 $\\angle C$：$180$ 減去 $${p.a}$ 和 $${p.b}$。`, '內角加外角等於 $180$ 度。'),
          steps: [S('$C$ 的內角', eq(`180-${p.a}-${p.b}`, `${180 - p.a - p.b}`), '三個內角合起來是 $180$ 度。', 'integers'), S(`外角是 $${ans}$ 度`, eq(`180-${180 - p.a - p.b}`, `${ans}`), '你會發現：外角正好等於另外兩個內角的和。', 'integers')],
          seconds: 40,
        };
      const ex = p.a + p.b;
      return {
        kind: 'number',
        stem: `三角形 $ABC$ 中，$\\angle A=${p.a}^\\circ$，$C$ 的外角是 ${deg(ex)}，$\\angle B$ 是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(180 - ex, '這是 $\\angle C$，題目問的是 $\\angle B$。', 'misread'),
          T(180 - p.a - ex > 0 ? 180 - p.a - ex : null, '把外角當成內角了。先換成內角，再用內角和。', 'misread'),
          T(ex + p.a, '外角等於另外兩個內角的「和」，要用減的求其中一個。', 'logic'),
        ]),
        hints: hints(`${ans}`, '外角和旁邊的內角，合起來是一條直線。', '先求 $\\angle C$，再用三角形的內角和。', `$\\angle C$ 是 $${180 - ex}$ 度，$\\angle A$ 是 $${p.a}$ 度。`, '用 $180$ 減去另外兩個內角。'),
        steps: [S('先求 $\\angle C$', eq(`180-${ex}`, `${180 - ex}`), '內角和外角合成一條直線。', 'integers'), S(`$\\angle B$ 是 $${ans}$ 度`, eq(`180-${p.a}-${180 - ex}`, `${ans}`), '也可以直接用外角減去 $\\angle A$，結果一樣。', 'integers')],
        seconds: 45,
      };
    }
    if (p.kind === 0) {
      const half = (180 - p.a) / 2;
      const ans = 180 - half;
      return {
        kind: 'number',
        stem: `三角形 $ABC$ 中，$\\angle A=${p.a}^\\circ$，$\\angle B$ 和 $\\angle C$ 的角平分線交於 $I$，$\\angle BIC$ 是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(half, '這是兩個「半角」的和，還要用 $180$ 去減。', 'careless'),
          T(p.a, '內部的角和 $\\angle A$ 不會一樣大，會更大。', 'guess'),
          T(180 - p.a, '這是 $\\angle B$ 加 $\\angle C$。角平分線只取一半。', 'careless'),
          T(2 * p.a < 360 ? 2 * p.a : null, '兩倍的關係是圓心角和圓周角，這裡沒有圓。', 'concept', 'circle-basic'),
        ]),
        hints: hints(`${ans}`, '看小三角形 $BIC$，它的三個角合起來也是 $180$ 度。', '$\\angle B$ 和 $\\angle C$ 各是多少不重要，重要的是它們的和。', `$\\angle B+\\angle C=${180 - p.a}^\\circ$，各取一半再相加。`, '先求兩個半角的和，再用 $180$ 去減。'),
        steps: [S('$\\angle B+\\angle C$', eq(`180-${p.a}`, `${180 - p.a}`), '三角形 $ABC$ 的內角和。', 'integers'), S('兩個半角的和', eq(`${180 - p.a}/2`, `${half}`), '兩個角都平分，和也變成一半。', 'integers'), S(`三角形 $BIC$ 裡，$\\angle BIC$ 是 $${ans}$ 度`, eq(`180-${half}`, `${ans}`), '再用一次內角和。', 'integers')],
        seconds: 90,
      };
    }
    if (p.kind === 1) {
      const n = p.a;
      const sum = (n - 2) * 180;
      const each = q(sum, n);
      return {
        kind: 'number',
        stem: `正 $${n}$ 邊形的一個內角是幾度？${each.d > 1n ? '（可以寫分數）' : ''}`,
        answer: qText(each),
        traps: numberTraps(each, [
          T(q(360, n), '這是一個外角。內角要再用 $180$ 去減。', 'misread'),
          T(sum, '這是全部內角的和，還要平均分給每一個角。', 'careless'),
          T(180, '三角形的內角和才是 $180$ 度。'),
          T(q((n - 1) * 180, n), `從一個頂點連對角線，會切成 $${n - 2}$ 個三角形，不是 $${n - 1}$ 個。`),
        ]),
        hints: hints(qText(each), '從一個頂點往其他頂點連線，可以把它切成很多三角形。', `可以切成 $${n - 2}$ 個三角形。`, `內角和是 $${sum}$ 度，平均分給 $${n}$ 個角。`, '求出內角和，再平均分。'),
        steps: [S('全部內角的和', eq(`(${n}-2)*180`, `${sum}`), `從一個頂點連線，切成 $${n - 2}$ 個三角形。`, 'order-ops'), S(`平均分給 $${n}$ 個角，一個是 ${mq(each)} 度`, eq(`180-360/${n}`, qText(each)), `「正」多邊形的每一個內角都一樣大。檢查：一個外角是 $360\\div${n}$ 度，用 $180$ 減掉它，結果一樣。`, 'fractions')],
        seconds: 70,
      };
    }
    const base = p.a + p.b;
    const top = 180 - 2 * base;
    const ans = top + p.b;
    return {
      kind: 'number',
      stem: `三角形 $ABC$ 中，$\\overline{AB}=\\overline{AC}$，$\\angle ABC=${base}^\\circ$。$D$ 在 $\\overline{AC}$ 上，$\\angle ABD=${p.b}^\\circ$，$\\angle BDC$ 是幾度？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(top, '這是 $\\angle A$。外角還要再加上 $\\angle ABD$。', 'careless'),
        T(180 - ans, '這是 $\\angle ADB$，在 $D$ 的另一邊。', 'misread'),
        T(180 - base, '只看到一個底角，還沒用到 $D$ 把角分開。', 'careless'),
        T(180 - p.a, '漏了 $\\angle C$。看三角形 $BDC$ 的三個角。', 'careless'),
      ]),
      hints: hints(`${ans}`, '兩條邊一樣長，$\\angle C$ 就和 $\\angle ABC$ 一樣大。', '$\\angle BDC$ 是三角形 $ABD$ 的外角。', `$\\angle A$ 是 $${top}$ 度，再看三角形 $ABD$。`, '先求 $\\angle A$，再用外角的關係。'),
      steps: [S('$\\angle C$ 和 $\\angle ABC$ 相等，先求 $\\angle A$', eq(`180-2*${base}`, `${top}`), '等腰三角形的兩個底角相等。', 'order-ops'), S(`$\\angle BDC$ 是三角形 $ABD$ 的外角，是 $${ans}$ 度`, eq(`${top}+${p.b}`, `${ans}`), '外角等於不相鄰的兩個內角的和。', 'integers')],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const near0 = (x: number): boolean => Math.abs(x) < 1e-9;
    const n = num(v);
    if (level === 1) return near0(n + p.a + p.b - 180);
    if (level === 2) return p.kind === 0 ? near0(p.a + n + n - 180) : p.kind === 1 ? near0(180 - n + p.a + p.b - 180) : near0(n + p.a + (180 - (p.a + p.b)) - 180);
    // 正多邊形：沿邊走一圈，每個轉角轉 180−內角，總共轉 360。
    if (p.kind === 1) return near0(p.a * (180 - n) - 360);
    // 內心：任選 ∠B 驗算。
    if (p.kind === 0) return [10, 7].every((k) => near0(k / 2 + (180 - p.a - k) / 2 + n - 180));
    // 三角形 BDC：∠DBC＝a，∠C＝a+b。
    return near0(n + p.a + (p.a + p.b) - 180);
  },
});
const num = (v: Q): number => Number(v.n) / Number(v.d);
export const PLANE_ANGLES: readonly GeneratorSpec[] = [lines, triangle];
