/** f.math.change-rate 平均變化率與它靠近的數（極限與導數的起步）。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qDiv, qEq, qMul, qSub, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { factors, lineExpr, plug, quadExpr } from './graph-solve';
import { pn, tex, val } from './kit-b';

const SKILL = sid('f.math.change-rate');
const LINE = sid('f.math.coord-line');
const FACT = sid('f.math.factoring');
const plain = (e: string): string => tex(e).slice(1, -1);
const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);

const SCENES = [
  { at: (n: number) => `第 $${n}$ 分鐘結束時`, x: '時間', y: '走的距離', ux: '分鐘', uy: '公尺', rate: '每分鐘平均走幾公尺' },
  { at: (n: number) => `第 $${n}$ 小時結束時`, x: '時間', y: '水位', ux: '小時', uy: '公分', rate: '水位每小時平均上升幾公分' },
  { at: (n: number) => `第 $${n}$ 分鐘結束時`, x: '時間', y: '溫度', ux: '分鐘', uy: '度', rate: '溫度每分鐘平均上升幾度' },
  { at: (n: number) => `生產 $${n}$ 個時`, x: '生產的數量', y: '成本', ux: '個', uy: '元', rate: '每多生產一個，成本平均增加幾元' },
] as const;
interface Avg {
  ctx: number;
  /** 第 1 級：兩個點；第 2、3 級：f(x)=ax²+bx+c。 */
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  a: number;
  b: number;
  c: number;
}
const average = defineGenerator<Avg>({
  skill: SKILL,
  family: 'average',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const none = { ctx: r.int(0, SCENES.length - 1), y1: 0, y2: 0, a: 0, b: 0, c: 0 };
    if (level === 1) {
      const x1 = r.int(1, 10);
      const x2 = x1 + r.int(2, 8);
      const y1 = r.int(5, 60);
      const rate = q(r.int(1, 24), 2);
      const y2 = qAdd(q(y1), qMul(rate, q(x2 - x1)));
      return y2.d !== 1n ? null : { ...none, x1, x2, y1, y2: Number(y2.n) };
    }
    const [a, b, c] = [r.pick(level === 2 ? [1, 1, 2, -1] : [1, 1, 2, 3, -1, -2]), r.int(-5, 5), r.int(-6, 6)];
    const x1 = r.int(-3, 4);
    const x2 = x1 + r.int(2, 4);
    if (level === 2 && a * (x1 + x2) + b === 0) return null;
    return { ...none, x1, x2, a, b, c };
  },
  fallback: (level) => (level === 1 ? { ctx: 0, x1: 2, x2: 6, y1: 10, y2: 50, a: 0, b: 0, c: 0 } : { ctx: 0, x1: 1, x2: 3, y1: 0, y2: 0, a: 1, b: 0, c: 0 }),
  build(p, level) {
    const { x1, x2 } = p;
    const dx = x2 - x1;
    if (level === 1) {
      const s = SCENES[p.ctx]!;
      const ans = q(p.y2 - p.y1, dx);
      return {
        kind: 'number',
        stem: `${s.at(x1)}，${s.y}是 $${p.y1}$ ${s.uy}；${s.at(x2)}，${s.y}是 $${p.y2}$ ${s.uy}。在這一段裡，${s.rate}？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: q(p.y2, x2), note: `直接用最後的數相除了。平均變化率看的是**這一段的變化**，兩個都要先相減。`, mistake: 'concept' },
          { v: q(dx, p.y2 - p.y1), note: '分子和分母放反了。', mistake: 'concept', skill: LINE },
          { v: q(p.y2 - p.y1), note: `這是一共變化多少，還要除以經過的 $${dx}$ ${s.ux}。`, mistake: 'careless' },
          { v: q(p.y1 + p.y2, x1 + x2), note: '要用相減，不是相加。變化是「後來的減去原來的」。', mistake: 'concept' },
        ]),
        hints: ['先看這一段裡，兩個量各變了多少。', `平均變化率是「${s.y}的變化」除以「${s.x}的變化」。`, `${s.x}變了 $${dx}$ ${s.ux}，${s.y}變了 $${p.y2 - p.y1}$ ${s.uy}。`],
        steps: [
          { do: `${s.y}變了 $${p.y2 - p.y1}$ ${s.uy}，${s.x}變了 $${dx}$ ${s.ux}`, show: val(`${p.y2}-${p.y1}`, String(p.y2 - p.y1)), why: '變化是後來的減去原來的。' },
          { do: `相除，得到 $${dec(ans)}$`, show: val(`${p.y2 - p.y1}/${dx}`, dec(ans)), why: `平均分給每一${s.ux === '個' ? '個' : s.ux}。這也是連接兩個點的直線斜率。`, skill: LINE },
        ],
        seconds: 40,
      };
    }
    const f = quadExpr(p.a, p.b, p.c);
    const F = (x: number): number => p.a * x * x + p.b * x + p.c;
    if (level === 2) {
      const ans = q(F(x2) - F(x1), dx);
      return {
        kind: 'number',
        stem: `函數 $f(x)=${plain(f)}$。$x$ 從 $${x1}$ 變到 $${x2}$，$f(x)$ 的平均變化率是多少？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: q(F(x2) - F(x1)), note: `這是函數值一共變了多少，還要除以 $x$ 的變化 $${dx}$。`, mistake: 'careless' },
          { v: q(F(x2) + F(x1), 2), note: '這是兩個函數值的平均，不是變化率。變化率要用相減再相除。', mistake: 'concept' },
          { v: q(-(F(x2) - F(x1)), dx), note: '減的先後不一致。分子和分母都要用「後來的減去原來的」。', mistake: 'careless', skill: LINE },
        ]),
        hints: ['先算兩個端點的函數值。', '平均變化率是「函數值的變化」除以「$x$ 的變化」。', `左邊的函數值 $f(${x1})$ 是 $${F(x1)}$。再算 $f(${x2})$，然後相減、相除。`],
        steps: [
          { do: `$f(${x2})=${F(x2)}$，$f(${x1})=${F(x1)}$`, show: val(plug(f, x2), String(F(x2))), why: '把 $x$ 換成數字，負數要加括號。', skill: sid('f.math.order-ops') },
          { do: `函數值的變化除以 $x$ 的變化，得到 $${qText(ans)}$`, show: val(`(${F(x2)}-${pn(F(x1))})/(${x2}-${pn(x1)})`, qText(ans)), why: '這就是圖形上兩點連線的斜率。', skill: LINE },
        ],
        seconds: 65,
      };
    }
    // 第 3 級：x 從 t 變到 t+h，h 越來越接近 0。
    const t = x1;
    const lead = 2 * p.a * t + p.b;
    const ans = q(lead);
    const mean = lineExprH(p.a, lead);
    const T = t === 0 ? 'h' : `${t}+h`;
    return {
      kind: 'number',
      stem: `函數 $f(x)=${plain(f)}$。$x$ 從 $${t}$ 變到 $${T}$（$h\\ne 0$），先求平均變化率。當 $h$ 越來越接近 $0$ 時，它會越來越接近哪一個數？`,
      answer: String(lead),
      traps: numberTraps(ans, [
        { v: q(F(t)), note: `這是 $f(${t})$，是高度。題目問的是變化的快慢。`, mistake: 'misread' },
        { v: q(0), note: '分子和分母都接近 0，不代表相除之後也接近 0。要先約掉 $h$ 再看。', mistake: 'concept' },
        { v: q(lead + p.a), note: `這是 $h=1$ 時的平均變化率。$h$ 接近 0 時，含 $h$ 的那一項會不見。`, mistake: 'concept' },
        { v: q(p.a * t + p.b), note: `展開平方時，中間那一項漏乘了 $2$。`, mistake: 'calculation', skill: FACT },
      ]),
      hints: [`先寫出 $f(${T})$ 並展開，再減掉 $f(${t})$。`, '相減之後每一項都有 $h$，和分母的 $h$ 約掉。', `約掉之後是 $${plain(mean)}$。想想看 $h$ 很小的時候，它會是多少。`],
      steps: [
        { do: `寫出 $f(${T})-f(${t})$，化簡`, show: val(`${t === 0 ? f.replace(/x/g, 'h') : plug(f, t < 0 ? `h${t}` : T)}-${pn(F(t))}`, hQuad(p.a, lead), { identity: true }), why: '用乘法公式展開，沒有 $h$ 的項會全部消掉。', skill: FACT },
        { do: `除以 $h$，平均變化率是 $${plain(mean)}$`, show: val(`(${hQuad(p.a, lead)})/h`, mean, { at: { h: '1/10' } }), why: '$h$ 不是 0，可以約掉。' },
        { do: `$h$ 接近 0 時，含 $h$ 的項也接近 0，所以接近 $${lead}$`, show: val(mean.replace(/h/g, '0').replace(/^-0/, '0-0'), String(lead)), why: '約掉之後，分母沒有 $h$ 了，就可以看它靠近哪裡。' },
      ],
      seconds: 110,
    };
  },
  // 第 3 級用對稱的兩點 (t-1, t+1)：二次函數在這兩點之間的平均變化率，剛好等於 h→0 的值。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    if (level === 1) return qEq(qAdd(q(p.y1), qMul(v, q(p.x2 - p.x1))), q(p.y2));
    const F = (x: number): Q => q(p.a * x * x + p.b * x + p.c);
    return level === 2 ? qEq(qAdd(F(p.x1), qMul(v, q(p.x2 - p.x1))), F(p.x2)) : qEq(qDiv(qSub(F(p.x1 + 1), F(p.x1 - 1)), q(2)), v);
  },
});
const lineExprH = (a: number, k: number): string => lineExpr(a, k).replace(/x/g, 'h');
/** a·h²+k·h */
const hQuad = (a: number, k: number): string => quadExpr(a, k, 0).replace(/x/g, 'h');

interface Near {
  a: number;
  /** 分子的另一個根、分母的另一個根（第 3 級）、分子的係數。 */
  b: number;
  c?: number;
  k: number;
}
const approach = defineGenerator<Near>({
  skill: SKILL,
  family: 'approach',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const a = r.nonzero(-5, 5);
    const b = r.int(-6, 6);
    const k = level === 3 ? r.pick([1, 1, 2, 3]) : level === 2 ? 1 : r.pick([1, 2, 3, -1, -2]);
    if (a === b || (level > 1 && a === -b && b === 0)) return null;
    if (level < 3) return { a, b, k };
    const c = r.int(-6, 6);
    return c === a || c === b ? null : { a, b, c, k };
  },
  fallback: (level) => (level === 3 ? { a: 2, b: 5, c: -1, k: 1 } : { a: 2, b: 5, k: 1 }),
  build(p, level) {
    const { a, b, k } = p;
    if (level === 1) {
      // f(x)=k(x-b)，用表格看趨勢；x=a 沒有定義。
      const F = (x: Q): Q => qMul(q(k), qSub(x, q(b)));
      const ans = F(q(a));
      const xs = [q(a * 10 - 1, 10), q(a * 100 - 1, 100), q(a * 1000 - 1, 1000), q(a * 1000 + 1, 1000), q(a * 100 + 1, 100), q(a * 10 + 1, 10)];
      const cell = xs.map((x) => `$x=${dec(x)}$ 時是 $${dec(F(x))}$`);
      return {
        kind: 'number',
        stem: `有一個式子在 $x=${a}$ 時分母是 0，不能代入。附近的值如下：${cell.slice(0, 3).join('、')}；${cell.slice(3).join('、')}。當 $x$ 越來越接近 $${a}$ 時，這個式子的值越來越接近哪一個整數？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: q(a), note: '這是 $x$ 接近的數。題目問的是**式子的值**接近哪裡。', mistake: 'misread' },
          { v: q(0), note: '不能代入，不代表它靠近 0。看附近的值往哪裡走。', mistake: 'concept' },
          { v: F(q(a - 1)), note: '這是 $x$ 差了 $1$ 的值。要看離得最近的那幾個。', mistake: 'evidence' },
        ]),
        hints: ['分兩邊看：比它小的一邊，和比它大的一邊。', '往中間靠的時候，兩邊的值有沒有往同一個數靠近？', `最靠近的兩個值是 $${dec(F(xs[2]!))}$ 和 $${dec(F(xs[3]!))}$。`],
        steps: [
          { do: `看左邊：$${dec(F(xs[0]!))}$、$${dec(F(xs[1]!))}$、$${dec(F(xs[2]!))}$`, why: '離得越近，值就越靠近同一個數。' },
          { do: `看右邊：最近的是 $${dec(F(xs[3]!))}$，和左邊往同一個數靠`, why: '兩邊要靠近同一個數，才算「接近」。' },
          { do: `兩邊差距越來越小，都靠近 $${qText(ans)}$`, show: { l: dec(F(xs[2]!)), op: '~=', r: qText(ans), tol: '0.005' }, why: '在那一點不能代入沒關係，看的是附近往哪裡走。' },
        ],
        seconds: 40,
      };
    }
    const top = quadExpr(k, -k * (a + b), k * a * b);
    const KF = k === 1 ? '' : `${k}*`;
    const fa = lineExpr(1, -a);
    const fb = lineExpr(1, -b);
    if (level === 2) {
      const ans = q(a - b);
      return {
        kind: 'number',
        stem: `當 $x$ 越來越接近 $${a}$（但不等於 $${a}$）時，$\\dfrac{${plain(top)}}{${plain(fa)}}$ 越來越接近哪一個數？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: q(0), note: '分子接近 0，但分母也接近 0，不能直接說結果是 0。要先約分。', mistake: 'concept' },
          { v: q(a + b), note: `約分之後剩下 $${plain(fb)}$，代入 $${a}$ 時正負號弄錯了。`, mistake: 'calculation' },
          { v: q(b), note: '這是另一個讓分子等於 0 的 $x$，不是式子的值。', mistake: 'misread' },
          { v: q(a), note: '這是 $x$ 接近的數，不是式子的值。', mistake: 'misread' },
        ]),
        hints: [`把 $${a}$ 直接代進去會變成 0 除以 0，看不出答案。先想辦法把分子拆開。`, `分子可以因式分解，其中一個因式是 $${plain(fa)}$。`, `分子是 $${plain(factors(a, b))}$，和分母約掉一個。`],
        steps: [
          { do: '分子因式分解', show: val(top, factors(a, b), { identity: true }), why: `$x=${a}$ 代進分子是 0，所以一定有因式 $${plain(fa)}$。`, skill: FACT },
          { do: `約掉 $${plain(fa)}$，剩下 $${plain(fb)}$`, show: val(`(${top})/(${fa})`, fb, { at: { x: `${a + 1}` } }), why: `$x$ 不等於 $${a}$，所以約掉的不是 0。` },
          { do: `$x$ 接近 $${a}$ 時，接近 $${qText(ans)}$`, show: val(fb.replace('x', pn(a)), qText(ans)), why: '約分之後分母不再是 0，就可以看它靠近哪裡。' },
        ],
        seconds: 65,
      };
    }
    const c = p.c!;
    const bottom = quadExpr(1, -(a + c), a * c);
    const ans = q(k * (a - b), a - c);
    return {
      kind: 'number',
      stem: `當 $x$ 越來越接近 $${a}$（但不等於 $${a}$）時，$\\dfrac{${plain(top)}}{${plain(bottom)}}$ 越來越接近哪一個數？`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: q(0), note: '分子接近 0，但分母也接近 0，不能直接說結果是 0。要先約分。', mistake: 'concept' },
        { v: q(k), note: '只看了最高次的係數。那是 $x$ 變得很大時的情形，這裡 $x$ 接近的是一個固定的數。', mistake: 'concept' },
        { v: q(k * (a + b), a + c === 0 ? 1 : a + c), note: '約分之後代入時，正負號弄錯了。', mistake: 'calculation' },
        { v: q(a - c, k * (a - b)), note: '分子和分母放反了。', mistake: 'careless' },
        { v: k === 1 ? null : q(a - b, a - c), note: `分子前面的 $${k}$ 漏掉了。`, mistake: 'careless', skill: FACT },
      ]),
      hints: [`先把 $${a}$ 代進去看看，分子和分母各是多少？`, `都是 0，表示分子和分母都有因式 $${plain(fa)}$。把它們各自因式分解。`, `分母是 $${plain(factors(a, c))}$。分子也分解，再約掉相同的因式。`],
      steps: [
        { do: '分子因式分解', show: val(top, `${KF}${factors(a, b)}`, { identity: true }), why: `$x=${a}$ 時分子是 0，所以有因式 $${plain(fa)}$。`, skill: FACT },
        { do: '分母因式分解', show: val(bottom, factors(a, c), { identity: true }), why: '分母也是 0，同樣有這個因式。', skill: FACT },
        { do: `約掉相同的因式，$x$ 接近 $${a}$ 時，接近 $${qText(ans).replace(/^(-?)(\d+)\/(\d+)$/, '$1\\dfrac{$2}{$3}')}$`, show: val(`${KF}(${a}-${pn(b)})/(${a}-${pn(c)})`, qText(ans)), why: '約分之後分母不再是 0，就可以代進去看。' },
      ],
      seconds: 100,
    };
  },
  // 真的代兩個離得很近的數進原式，看候選值是不是夾在旁邊。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const e = 1e-4;
    const F = (x: number): number => {
      if (level === 1) return p.k * (x - p.b);
      const top = p.k * x * x - p.k * (p.a + p.b) * x + p.k * p.a * p.b;
      return top / (level === 2 ? x - p.a : x * x - (p.a + p.c!) * x + p.a * p.c!);
    };
    return Math.abs((F(p.a + e) + F(p.a - e)) / 2 - Number(v.n) / Number(v.d)) < 1e-4;
  },
});

export const CHANGE_RATE: readonly GeneratorSpec[] = [average, approach];
