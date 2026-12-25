/** f.math.area-under 圖形下的面積（有正負）：積分的起步。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qMul, qText, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { lineExpr, plug, quadExpr } from './graph-solve';
import { pn, range, tex, val } from './kit-b';

const SKILL = sid('f.math.area-under');
const GRAPH = sid('f.math.function-graph');
const plain = (e: string): string => tex(e).slice(1, -1);
const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);

interface Under {
  m: number;
  k: number;
  a: number;
  b: number;
}
const underLine = defineGenerator<Under>({
  skill: SKILL,
  family: 'under-line',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return r.next() < 0.4 ? { m: 0, k: r.int(2, 12), a: r.int(-4, 5), b: r.int(6, 12) } : { m: r.int(1, 6), k: 0, a: 0, b: r.int(2, 14) };
    const m = r.nonzero(-4, 4);
    if (level === 2) {
      const [a, k] = [r.int(-3, 5), r.int(-6, 14)];
      const b = a + r.int(2, 7);
      const [h1, h2] = [m * a + k, m * b + k];
      return h1 <= 0 || h2 <= 0 || h1 > 30 || h2 > 30 ? null : { m, k, a, b };
    }
    const z = r.int(-3, 5);
    const a = z - r.int(1, 6);
    const b = z + r.int(1, 6);
    // 兩塊一樣大時答案是 0，偶爾出現就好。
    return b - z === z - a && r.next() < 0.8 ? null : { m, k: -m * z, a, b };
  },
  fallback: (level) => (level === 1 ? { m: 2, k: 0, a: 0, b: 5 } : level === 2 ? { m: 2, k: 1, a: 0, b: 4 } : { m: 1, k: -2, a: 0, b: 6 }),
  build(p, level) {
    const { m, k, a, b } = p;
    const F = (x: number): number => m * x + k;
    const w = b - a;
    const [h1, h2] = [F(a), F(b)];
    const line = plain(lineExpr(m, k));
    const span = `$x=${a}$ 到 $x=${b}$`;
    if (level === 1) {
      const flat = m === 0;
      const ans = flat ? q(k * w) : q(b * h2, 2);
      return {
        kind: 'number',
        stem: `直線 $y=${line}$、$x$ 軸${flat ? '和兩條鉛直線 ' : '和鉛直線 '}${flat ? `$x=${a}$、$x=${b}$` : `$x=${b}$`} 圍成的區域，面積是多少？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: flat ? q(k * b) : q(b * h2), note: flat ? `寬度算錯了。從 $${a}$ 到 $${b}$ 的寬是兩個數相減。` : '這是長方形的面積。這塊區域是三角形，還要除以 $2$。', mistake: flat ? 'careless' : 'concept' },
          { v: flat ? q(k + w) : q(b * m, 2), note: flat ? '用加的了。面積是寬乘以高。' : `高要用 $x=${b}$ 時的 $y$ 值 $${h2}$，不是直線的斜率。`, mistake: 'concept' },
          { v: flat ? q(2 * (k + w)) : q(h2), note: flat ? '這是周長。' : `這是直線在 $x=${b}$ 的高度，不是面積。`, mistake: 'misread' },
        ]),
        hints: ['先畫草圖，看圍出來的是什麼圖形。', flat ? '水平線和 $x$ 軸之間是長方形，寬和高各是多少？' : '這條直線通過原點，圍出來的是直角三角形。', flat ? `寬從 $${a}$ 到 $${b}$，高是 $${k}$。` : `底是 $${b}$，高是右端那條鉛直線上的 $y$ 值。`],
        steps: flat
          ? [
              { do: '求寬度', show: val(`${b}-${pn(a)}`, String(w)), why: '右邊的坐標減左邊的坐標。' },
              { do: `寬乘以高，面積是 $${dec(ans)}$`, show: val(`${w}*${k}`, dec(ans)), why: '圖形是長方形，每個地方都一樣高。' },
            ]
          : [
              { do: `求 $x=${b}$ 時的高度`, show: val(`${m}*${b}`, String(h2)), why: '代入直線的式子，得到三角形的高。', skill: GRAPH },
              { do: `底乘高除以 $2$，面積是 $${dec(ans)}$`, show: val(`${b}*${h2}/2`, dec(ans)), why: '圖形是直角三角形。' },
            ],
        seconds: 40,
      };
    }
    if (level === 2) {
      const ans = q((h1 + h2) * w, 2);
      return {
        kind: 'number',
        stem: `直線 $y=${line}$ 在 ${span} 之間都在 $x$ 軸上方。這一段直線和 $x$ 軸之間的面積是多少？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: q((h1 + h2) * w), note: '忘了除以 $2$。梯形面積是上底加下底，乘以高，再除以 $2$。', mistake: 'careless' },
          { v: q(h2 * w), note: '用右邊的高度當成整段的高度了。高度一直在變，要用兩端的平均。', mistake: 'concept' },
          { v: q(h1 * w), note: '用左邊的高度當成整段的高度了。高度一直在變，要用兩端的平均。', mistake: 'concept' },
          { v: q((h1 + h2) * b, 2), note: `寬度算錯了。從 $${a}$ 到 $${b}$ 的寬是兩個數相減。`, mistake: 'careless' },
        ]),
        hints: ['先畫草圖，看左右兩邊各有多高。', '圍出來的是橫放的梯形：左右兩邊的高度是上底和下底。', `左端的高度是 $${h1}$，右端的高度是 $${h2}$，寬是兩個 $x$ 坐標的差。`],
        steps: [
          { do: `兩端的高度：$x=${a}$ 時是 $${h1}$，$x=${b}$ 時是 $${h2}$`, show: val(plug(lineExpr(m, k), b), String(h2)), why: '代入直線的式子。', skill: GRAPH },
          { do: '寬度', show: val(`${b}-${pn(a)}`, String(w)), why: '右邊的坐標減左邊的坐標。' },
          { do: `梯形面積是 $${dec(ans)}$`, show: val(`(${h1}+${h2})*${w}/2`, dec(ans)), why: '高度均勻地變化，所以用兩端的平均高度乘以寬。' },
        ],
        seconds: 65,
      };
    }
    const z = -k / m;
    const s1 = q((z - a) * h1, 2);
    const s2 = q((b - z) * h2, 2);
    const ans = qAdd(s1, s2);
    const abs = (v: Q): Q => (v.n < 0n ? qMul(v, q(-1)) : v);
    return {
      kind: 'number',
      stem: `直線 $y=${line}$ 從 ${span}，和 $x$ 軸圍出兩塊三角形。規定 $x$ 軸上方的面積算正、下方的面積算負，兩塊合起來是多少？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: qAdd(abs(s1), abs(s2)), note: '把兩塊的大小直接相加了。那是真正的面積；這題規定下方要算負的。', mistake: 'misread' },
        { v: qMul(ans, q(-1)), note: '正負弄反了。圖形在 $x$ 軸上方的那一塊才是正的。', mistake: 'concept' },
        { v: s1, note: '只算了左邊那一塊。', mistake: 'careless' },
        { v: s2, note: '只算了右邊那一塊。', mistake: 'careless' },
        { v: qMul(ans, q(2)), note: '三角形面積忘了除以 $2$。', mistake: 'careless' },
      ]),
      hints: ['先找直線在哪裡穿過 $x$ 軸，把圖形分成兩塊。', `讓 $${line}$ 等於 0，得到穿過的位置。左右各是一個三角形。`, `穿過的位置是 $${z}$。左邊的三角形在 $x$ 軸${h1 > 0 ? '上' : '下'}方，右邊的在${h2 > 0 ? '上' : '下'}方。`],
      steps: [
        { do: `在 $x=${z}$ 穿過 $x$ 軸`, show: val(plug(lineExpr(m, k), z), '0'), why: '$y=0$ 的地方就是分界，正負在這裡交換。', skill: GRAPH },
        { do: `左邊：底 $${z - a}$，在 $x=${a}$ 的 $y$ 值是 $${h1}$，算成 $${dec(s1)}$`, show: val(`${z - a}*${pn(h1)}/2`, dec(s1)), why: `在 $x$ 軸${h1 > 0 ? '上方，是正的' : '下方，是負的'}。` },
        { do: `右邊：底 $${b - z}$，在 $x=${b}$ 的 $y$ 值是 $${h2}$，算成 $${dec(s2)}$`, show: val(`${b - z}*${pn(h2)}/2`, dec(s2)), why: `在 $x$ 軸${h2 > 0 ? '上方，是正的' : '下方，是負的'}。` },
        { do: `合起來是 $${dec(ans)}$`, show: val(`${s1.n < 0n ? `(${dec(s1)})` : dec(s1)}+${s2.n < 0n ? `(${dec(s2)})` : dec(s2)}`, dec(ans)), why: '有正有負，相加時會互相抵銷。', skill: sid('f.math.integers') },
      ],
      seconds: 100,
    };
  },
  // 切成一萬條細長方形，每一條用正中間的高度；直線的誤差剛好互相抵銷。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const n = 2000;
    const w = (p.b - p.a) / n;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (p.m * (p.a + (i + 0.5) * w) + p.k) * w;
    return Math.abs(sum - Number(v.n) / Number(v.d)) < 1e-6;
  },
});

interface Rects {
  /** f(x)=px²+c，從 a 開始，每條寬 w（"1"、"1/2"、"2"），共 n 條，用左端或右端的高度。 */
  p: number;
  c: number;
  a: number;
  n: number;
  w: string;
  side: 'left' | 'right';
}
const rectSum = defineGenerator<Rects>({
  skill: SKILL,
  family: 'rect-sum',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const side = r.pick(['left', 'right'] as const);
    if (level === 1) return { p: r.pick([1, 1, 2]), c: r.int(0, 6), a: r.int(0, 3), n: r.int(3, 4), w: '1', side };
    if (level === 2) {
      const x = { p: r.pick([1, 2, 3, -1]), c: r.int(0, 30), a: r.int(0, 3), n: r.int(3, 5), w: r.pick(['1', '2']), side };
      // 開口向下時，整段都要留在 x 軸上方；高度也不要太大。
      const far = x.p * (x.a + x.n * Number(x.w)) ** 2 + x.c;
      return far <= 0 || far > 200 ? null : x;
    }
    return { p: r.pick([1, 2, 4]), c: r.int(0, 8), a: r.int(0, 3), n: r.pick([2, 4]), w: '0.5', side };
  },
  fallback: (level) => ({ p: 1, c: 1, a: 0, n: 4, w: level === 3 ? '0.5' : '1', side: 'left' }),
  build(p, level) {
    const w = toQ(p.w);
    const F = (x: Q): Q => qAdd(qMul(q(p.p), qMul(x, x)), q(p.c));
    const at = (i: number): Q => qAdd(q(p.a), qMul(w, q(i)));
    const first = p.side === 'left' ? 0 : 1;
    const xs = range(p.n).map((i) => at(i + first));
    const hs = xs.map(F);
    const total = hs.reduce(qAdd);
    const ans = qMul(total, w);
    const other = range(p.n).map((i) => F(at(i + 1 - first))).reduce(qAdd);
    const end = at(p.n);
    const f = plain(quadExpr(p.p, 0, p.c));
    const S = p.side === 'left' ? '左' : '右';
    const list = hs.map((h) => dec(h));
    if (level === 1)
      return {
        kind: 'number',
        stem: `想估計一條曲線下面的面積，從 $x=${p.a}$ 開始切成 $${p.n}$ 個長方形，每個寬 $1$。用每一格**${S}端**的高度，依序是 ${list.map((h) => `$${h}$`).join('、')}。這些長方形的面積和是多少？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: qAdd(total, q(p.n)), note: '寬是用乘的，不是用加的。', mistake: 'concept' },
          { v: qMul(hs[p.n - 1]!, q(p.n)), note: '全部都用最後一個高度了。每一格有自己的高度。', mistake: 'concept' },
          { v: qMul(total, q(1, p.n)), note: '這是平均高度，還要乘以總寬。', mistake: 'misread' },
        ]),
        hints: ['每一個長方形的面積是寬乘以高。', '每一格的寬都是 $1$，所以面積就等於高度。', '把每一格的高度加起來。'],
        steps: [{ do: `每一格寬 $1$，面積和是 $${dec(ans)}$`, show: val(list.join('+'), dec(ans)), why: '寬是 1，每一塊的面積就等於它的高度，全部加起來。' }],
        seconds: 30,
      };
    return {
      kind: 'number',
      stem: `用長方形估計 $y=${f}$ 和 $x$ 軸之間、從 $x=${p.a}$ 到 $x=${dec(end)}$ 的面積。平均切成 $${p.n}$ 格，每一格用**${S}端**的高度。這些長方形的面積和是多少？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: qMul(other, w), note: `用成${S === '左' ? '右' : '左'}端的高度了。`, mistake: 'misread' },
        { v: total, note: `每一格的寬是 $${dec(w)}$，還要乘上去。`, mistake: 'careless' },
        { v: qMul(F(end), qMul(w, q(p.n))), note: '把整段都當成一樣高了。每一格要用自己的高度。', mistake: 'concept' },
        { v: qMul(range(p.n).map((i) => F(q(p.a + i + first))).reduce(qAdd), w), note: `每一格的寬是 $${dec(w)}$，端點不是一次加 $1$。`, mistake: 'concept' },
      ]),
      hints: ['先算每一格有多寬，寫出每一格的端點。', `每一格用${S}端的 $x$ 代入，得到高度。`, `每一格寬 $${dec(w)}$，${S}端依序是 ${xs.map((x) => `$${dec(x)}$`).join('、')}。`],
      steps: [
        { do: `每一格的寬是 $${dec(w)}$`, show: val(`(${dec(end)}-${p.a})/${p.n}`, dec(w)), why: '總寬平分給每一格。' },
        { do: `${S}端的高度依序是 ${list.map((h) => `$${h}$`).join('、')}`, show: val(plug(quadExpr(p.p, 0, p.c), dec(xs[p.n - 1]!)), list[p.n - 1]!), why: `把每一格${S}端的 $x$ 代入 $${f}$。`, skill: GRAPH },
        { do: `高度加起來再乘以寬，面積和是 $${dec(ans)}$`, show: val(`(${list.join('+')})*${dec(w)}`, dec(ans)), why: '每一格的寬相同，先把高度加完再乘一次就好。' },
      ],
      seconds: level === 2 ? 80 : 110,
    };
  },
  // 用平方和的展開式：Σ p(x0+iw)² + c ＝ p(n·x0² + 2x0·w·Σi + w²·Σi²) + nc。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const w = Number(p.w);
    const x0 = p.a + (p.side === 'right' ? w : 0);
    const n = p.n;
    const s1 = (n * (n - 1)) / 2;
    const s2 = ((n - 1) * n * (2 * n - 1)) / 6;
    const sum = p.p * (n * x0 * x0 + 2 * x0 * w * s1 + w * w * s2) + n * p.c;
    return Math.abs(sum * w - Number(v.n) / Number(v.d)) < 1e-9;
  },
});

export const AREA_UNDER: readonly GeneratorSpec[] = [underLine, rectSum];
