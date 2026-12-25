/** f.math.graph-solve 用圖讀出方程式與不等式的解。judge 把許多個 x 代進去比大小，不看交點怎麼求。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import { numberTraps, sid } from '../util';
import { pn, range, tex, val } from './kit-b';

const SKILL = sid('f.math.graph-solve');
const INEQ = sid('f.math.inequality');

/** ax+b 的算式，省略 1 與 0。 */
export function lineExpr(a: number, b: number): string {
  const x = a === 0 ? '' : a === 1 ? 'x' : a === -1 ? '-x' : `${a}*x`;
  if (x === '') return String(b);
  return b === 0 ? x : b > 0 ? `${x}+${b}` : `${x}${b}`;
}
/** ax²+bx+c。 */
export function quadExpr(a: number, b: number, c: number): string {
  const lead = a === 1 ? 'x^2' : a === -1 ? '-x^2' : `${a}*x^2`;
  const rest = lineExpr(b, c);
  return b === 0 && c === 0 ? lead : rest.startsWith('-') ? `${lead}${rest}` : `${lead}+${rest}`;
}
/** 把 x 換成數字，負數加括號：-x-1、x=-2 → -(-2)-1。 */
export const plug = (e: string, x: number | string): string => e.replace(/x/g, typeof x === 'number' ? pn(x) : `(${x})`);
/** 兩個一次因式相乘；單獨的 x 放前面。 */
export const factors = (r: number, s: number): string => (s === 0 ? `x*(${lineExpr(1, -r)})` : r === 0 ? `x*(${lineExpr(1, -s)})` : `(${lineExpr(1, -r)})*(${lineExpr(1, -s)})`);
type Op = '<' | '>' | '<=' | '>=';
const TEXOP: Record<Op, string> = { '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ' };
const between = (r: number, s: number, eq: boolean): string => `$${r}${TEXOP[eq ? '<=' : '<']}x${TEXOP[eq ? '<=' : '<']}${s}$`;
const outside = (r: number, s: number, eq: boolean): string => `$x${TEXOP[eq ? '<=' : '<']}${r}$ 或 $x${TEXOP[eq ? '>=' : '>']}${s}$`;
const half = (op: Op, p: number): string => `$x${TEXOP[op]}${p}$`;
/** 選項文字 → 這個 x 在不在範圍裡。 */
export function inRange(text: string, x: number): boolean | null {
  const parts = text.split(' 或 ').map((t) => t.replace(/\$|\s/g, '').replace(/\\le/g, '≤').replace(/\\ge/g, '≥'));
  const cmp = (a: number, op: string, b: number): boolean => (op === '<' ? a < b : op === '>' ? a > b : op === '≤' ? a <= b : a >= b);
  let hit = false;
  for (const t of parts) {
    const two = /^(-?[\d.]+)([<≤])x([<≤])(-?[\d.]+)$/.exec(t);
    const one = /^x([<>≤≥])(-?[\d.]+)$/.exec(t);
    if (two) hit ||= cmp(Number(two[1]), two[2]!, x) && cmp(x, two[3]!, Number(two[4]));
    else if (one) hit ||= cmp(x, one[1]!, Number(one[2]));
    else return null;
  }
  return hit;
}
const holds = (l: number, op: Op, r: number): boolean => (op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l <= r : l >= r);
const GRID = range(401, -200).map((i) => i / 4);

interface Lines {
  a: number;
  b: number;
  c: number;
  d: number;
  op: Op;
}
const PLANS = [
  { say: (a: number, b: number, c: number, d: number) => `印製紀念冊，甲店先收 $${b}$ 元設計費，每本再收 $${a}$ 元；乙店先收 $${d}$ 元設計費，每本再收 $${c}$ 元。`, ask: '印幾本的時候，兩家的費用相同？', x: '印的本數' },
  { say: (a: number, b: number, c: number, d: number) => `甲店租腳踏車先收 $${b}$ 元，每小時再收 $${a}$ 元；乙店先收 $${d}$ 元，每小時再收 $${c}$ 元。`, ask: '租幾小時的時候，兩家的費用相同？', x: '租的小時數' },
] as const;
const twoLines = defineGenerator<Lines & { plan?: number }>({
  skill: SKILL,
  family: 'two-lines',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const op = r.pick(['<', '>', '<=', '>='] as const);
    if (level === 3) {
      const x = r.int(2, 15);
      const [a, c] = [r.int(1, 12) * 5, r.int(1, 12) * 5];
      const d = r.int(0, 6) * 10;
      const b = c * x + d - a * x;
      return a >= c || b < 0 || b > 400 ? null : { a, b, c, d, op, plan: r.int(0, 1) };
    }
    const [a, c] = [r.nonzero(-4, 4), r.nonzero(-4, 4)];
    const [x, y] = [r.nonzero(-6, 6), r.nonzero(-9, 9)];
    const [b, d] = [y - a * x, y - c * x];
    return a === c || x === y || Math.abs(b) > 20 || Math.abs(d) > 20 ? null : { a, b, c, d, op };
  },
  fallback: (level) => (level === 3 ? { a: 10, b: 60, c: 20, d: 0, op: '<', plan: 1 } : { a: 1, b: 1, c: -1, d: 5, op: '>' }),
  build(p, level) {
    const { a, b, c, d, op } = p;
    const x = (d - b) / (a - c);
    const y = a * x + b;
    const [L, M] = [lineExpr(a, b), lineExpr(c, d)];
    const at = { x: String(x) };
    if (level === 1)
      return {
        kind: 'number',
        stem: `在坐標平面上，直線 $y=${L.replace(/\*/g, '')}$ 和直線 $y=${M.replace(/\*/g, '')}$ 相交於點 $(${x},\\ ${y})$。方程式 $${L.replace(/\*/g, '')}=${M.replace(/\*/g, '')}$ 的解是 $x$ 等於多少？`,
        answer: String(x),
        traps: numberTraps(q(x), [
          { v: q(y), note: '這是交點的 $y$ 坐標，也就是兩邊算出來的值。方程式問的是 $x$。', mistake: 'misread' },
          { v: q(-x), note: '正負號寫反了。', mistake: 'careless' },
          { v: q(x + y), note: '把兩個坐標加起來了。解是讓兩邊相等的那個 $x$。', mistake: 'concept' },
        ]),
        hints: ['兩條直線相交的點，同時在兩條線上。', '在交點那裡，兩條線的高度（$y$ 的值）一樣。', '讓兩邊相等的 $x$，就是交點的橫坐標（前面那個數）。'],
        steps: [
          { do: '方程式的兩邊，各是一條直線的高度', why: '解方程式，就是找哪一個 $x$ 讓兩條線一樣高。' },
          { do: `一樣高的地方是交點，所以 $x=${x}$`, show: val(plug(L, x), plug(M, x)), why: `把 $${x}$ 代進去，兩邊都等於 $${y}$。` },
        ],
        seconds: 25,
      };
    if (level === 2) {
      // 左邊的線比較陡（斜率大）時，過了交點就在上面。
      const above = a > c;
      const wantAbove = op[0] === '>';
      const eq = op.length === 2;
      const right = above === wantAbove;
      const o = ((right ? '>' : '<') + (eq ? '=' : '')) as Op;
      const flip = ((right ? '<' : '>') + (eq ? '=' : '')) as Op;
      const loose = ((right ? '>' : '<') + (eq ? '' : '=')) as Op;
      const ans = half(o, x);
      return {
        kind: 'single',
        stem: `直線 $y=${L.replace(/\*/g, '')}$ 和直線 $y=${M.replace(/\*/g, '')}$ 相交於點 $(${x},\\ ${y})$。不等式 $${L.replace(/\*/g, '')}${TEXOP[op]}${M.replace(/\*/g, '')}$ 的解是哪一個？`,
        correct: { text: ans, note: `在交點${right ? '右' : '左'}邊，第一條線比較${wantAbove ? '高' : '低'}。` },
        wrong: [
          { text: half(flip, x), note: `方向反了。拿交點${right ? '左' : '右'}邊的一個數代進去看看，第一條線反而比較${wantAbove ? '低' : '高'}。`, mistake: 'concept' },
          { text: half(o, y), note: '用成交點的 $y$ 坐標了。不等式的解是 $x$ 的範圍。', mistake: 'misread' },
          { text: half(loose, x), note: eq ? '題目有等號，交點那裡剛好相等，也要算進去。' : '題目沒有等號，交點那裡兩邊相等，不能算進去。', mistake: 'careless' },
          { text: half(flip, y), note: '方向反了，而且用成 $y$ 坐標。', mistake: 'misread' },
        ],
        hints: ['不等式問的是：哪些 $x$ 會讓第一條線比第二條線高（或低）？', '兩條線在交點交換高低，所以分界是交點的 $x$ 坐標。', `在交點的一邊挑一個 $x$ 代進去，看兩條線誰比較高。`],
        steps: [
          { do: `分界在交點，$x=${x}$`, show: val(plug(L, x), plug(M, x)), why: '兩條直線只在交點一樣高，過了交點就換另一條在上面。' },
          { do: `用 $x=${x + 1}$ 試：第一條線的高度是 $${a * (x + 1) + b}$，第二條是 $${c * (x + 1) + d}$`, show: { l: plug(L, x + 1), op: above ? '>' : '<', r: plug(M, x + 1) }, why: `所以在交點右邊，第一條線比較${above ? '高' : '低'}。`, skill: INEQ },
          { do: `題目要第一條線比較${wantAbove ? '高' : '低'}${eq ? '或一樣高' : ''}，所以解是 ${ans}`, why: eq ? '有等號，交點也算。' : '沒有等號，交點不算。' },
        ],
        seconds: 50,
      };
    }
    const plan = PLANS[p.plan ?? 0]!;
    return {
      kind: 'number',
      stem: `${plan.say(a, b, c, d)}把${plan.x}當作 $x$、費用當作 $y$ 畫成兩條直線，要讀出它們的交點。${plan.ask}`,
      answer: String(x),
      traps: numberTraps(q(x), [
        { v: q(y), note: '這是費用相同時要付的錢，也就是交點的 $y$ 坐標。題目問的是 $x$。', mistake: 'misread' },
        { v: q(b - d, a + c), note: '每單位的費用要相減，不是相加。兩邊都減掉同樣的一項才對。', mistake: 'calculation', skill: sid('f.math.linear-eq') },
        { v: q(b, a), note: '這是甲的固定費用除以每單位費用，沒有和乙比較。', mistake: 'concept' },
        { v: q(b - d), note: '這是一開始差多少錢，還要除以每單位追回多少。', mistake: 'careless' },
      ]),
      hints: ['先把兩邊的費用各寫成一個式子。', '費用相同，就是兩條直線的交點：讓兩個式子相等。', `解 $${L.replace(/\*/g, '')}=${M.replace(/\*/g, '')}$。`],
      steps: [
        { do: '交點的地方，兩個費用相等', show: val(L, M, { at }), why: '一個方案一條直線：固定費用是起點的高度，每單位費用是斜率。', skill: sid('f.math.modeling') },
        { do: '把 $x$ 移到同一邊', show: val(b - d === 0 ? '0' : String(b - d), `${c - a}*x`, { at }), why: '一開始差這麼多錢，每多 $1$ 單位就追回一些。', skill: sid('f.math.linear-eq') },
        { do: `相除，得到 $x=${x}$`, show: val(`${b - d}/${c - a}`, String(x)), why: '總共的差距除以每單位追回的錢。' },
      ],
      seconds: 85,
    };
  },
  judge(p, candidate, level) {
    if (level !== 2) {
      const v = parseNumber(candidate)?.value;
      if (!v) return false;
      const x = Number(v.n) / Number(v.d);
      return Math.abs(p.a * x + p.b - p.c * x - p.d) < 1e-9;
    }
    return GRID.every((x) => inRange(candidate, x) === holds(p.a * x + p.b, p.op, p.c * x + p.d));
  },
});

interface Parab {
  r: number;
  s: number;
  a: number;
  op: Op;
  /** 第 3 級：右邊是 mx+k。 */
  m: number;
  k: number;
}
const parabola = defineGenerator<Parab>({
  skill: SKILL,
  family: 'parabola-read',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const x1 = r.int(-7, 5);
    const x2 = x1 + r.int(2, 8);
    const op = r.pick(['<', '>', '<=', '>='] as const);
    const a = level === 1 ? r.pick([1, 2, 3]) : r.pick([1, -1, 2, -2]);
    const m = level === 3 ? r.int(-3, 3) : 0;
    const k = level === 3 ? r.int(-6, 6) : 0;
    // 兩個交點不要對稱，否則看不出有沒有寫反正負號。
    return x1 === -x2 ? null : { r: x1, s: x2, a, op, m, k };
  },
  fallback: () => ({ r: -2, s: 3, a: 1, op: '<', m: 0, k: 0 }),
  build(p, level) {
    const { r, s, a, op } = p;
    const eq = op.length === 2;
    const up = a > 0;
    // 開口向上：中間低、兩邊高。
    const inside = up === (op[0] === '<');
    const ans = inside ? between(r, s, eq) : outside(r, s, eq);
    const [B, C] = [-a * (r + s) + p.m, a * r * s + p.k];
    const lhs = quadExpr(a, B, C);
    const rhs = lineExpr(p.m, p.k);
    const moved = quadExpr(a, -a * (r + s), a * r * s);
    const plain = (e: string): string => tex(e).slice(1, -1);
    const word = op[0] === '<' ? '下' : '上';
    const zone = inside ? '兩個交點之間' : '兩個交點的外側';
    const stem =
      level === 3
        ? `解不等式 $${plain(lhs)}${TEXOP[op]}${plain(rhs)}$，$x$ 的範圍是哪一個？`
        : `拋物線 $y=f(x)$ 開口向${up ? '上' : '下'}，和 $x$ 軸相交於 $(${r},\\ 0)$ 與 $(${s},\\ 0)$。不等式 $f(x)${TEXOP[op]}0$ 的解是哪一個？`;
    const probe = Math.round((r + s) / 2);
    const mid = probe === r || probe === s ? (r + s) / 2 : probe;
    const value = a * (mid - r) * (mid - s);
    return {
      kind: 'single',
      stem,
      correct: { text: ans, note: `開口向${up ? '上' : '下'}，在${zone}，圖形位於 $x$ 軸${word}方。` },
      wrong: [
        { text: inside ? outside(r, s, eq) : between(r, s, eq), note: `這是圖形在 $x$ 軸${word === '下' ? '上' : '下'}方的範圍，方向剛好相反。`, mistake: 'concept' },
        { text: inside ? between(r, s, !eq) : outside(r, s, !eq), note: eq ? '題目有等號，兩個交點的高度剛好是 0，也要算進去。' : '題目沒有等號，兩個交點的高度是 0，不能算進去。', mistake: 'careless' },
        { text: half(op, s), note: '只看了一個交點。拋物線會彎回來，和 $x$ 軸有兩個交點，要兩個都看。', mistake: 'concept' },
        { text: half(op, r), note: '只看了一個交點。拋物線會彎回來，和 $x$ 軸有兩個交點，要兩個都看。', mistake: 'concept' },
      ],
      hints:
        level === 3
          ? ['先把所有的項移到同一邊，讓另一邊變成 0。', '變成「一條拋物線在 $x$ 軸的上方還是下方」。先因式分解，找出兩個交點。', `拋物線開口向${up ? '上' : '下'}，和 $x$ 軸交於 $x=${r}$ 與 $x=${s}$。畫一個草圖再看。`]
          : ['先畫草圖：把兩個交點標在 $x$ 軸上，再畫出開口的方向。', `$f(x)${TEXOP[op]}0$ 的意思是：圖形在 $x$ 軸的${word}方${eq ? '，或剛好在軸上' : ''}。`, `開口向${up ? '上' : '下'}時，中間那一段在 $x$ 軸的${up ? '下' : '上'}方。`],
      steps: [
        ...(level === 3
          ? [
              ...(p.m === 0 && p.k === 0 ? [] : [{ do: '全部移到左邊，看成拋物線和 $x$ 軸的關係', show: { l: moved, op, r: '0' } as const, why: '兩邊減掉同樣的式子，不等號的方向不變。', skill: INEQ }]),
              { do: '因式分解，找出和 $x$ 軸的交點', show: val(moved, `${a === 1 ? '' : a === -1 ? '-' : `${a}*`}${factors(r, s)}`, { identity: true }), why: `讓式子等於 0 的 $x$ 是 $${r}$ 和 $${s}$。`, skill: sid('f.math.factoring') },
            ].map((x) => ('show' in x && x.show && 'op' in x.show && x.show.op !== '=' ? { do: x.do + `：$${plain(moved)}${TEXOP[op]}0$`, why: x.why, skill: x.skill } : x))
          : [
              { do: `畫草圖：開口向${up ? '上' : '下'}，和 $x$ 軸交於 $${r}$ 和 $${s}$`, why: `開口向${up ? '上，中間低、兩邊高' : '下，中間高、兩邊低'}。` },
              { do: `挑中間的 $x=${mid}$ 來看：它在兩個交點之間，圖形在 $x$ 軸${up ? '下' : '上'}方`, show: { l: `(${mid}-${pn(r)})*(${mid}-${pn(s)})`, op: '<', r: '0' } as const, why: `在 $${r}$ 的右邊、$${s}$ 的左邊，兩個差一正一負，才是中間那一段。` },
            ]),
        ...(level === 3
          ? [{ do: `用中間的 $x=${mid}$ 檢查：高度是 $${value}$`, show: { l: `${pn(a)}*(${mid}-${pn(r)})*(${mid}-${pn(s)})`, op: value < 0 ? '<' : '>', r: '0' } as const, why: `$x^{2}$ 前面是${up ? '正' : '負'}的，開口向${up ? '上' : '下'}，所以中間那一段在 $x$ 軸${up ? '下' : '上'}方。` }]
          : []),
        { do: `要的是 $x$ 軸${word}方${eq ? '（包含軸上）' : ''}，也就是${zone}：${ans}`, why: eq ? '有等號，交點也算。' : '沒有等號，交點不算。' },
      ],
      seconds: level === 1 ? 35 : level === 2 ? 40 : 95,
    };
  },
  judge(p, candidate) {
    const f = (x: number): number => p.a * x * x + (-p.a * (p.r + p.s) + p.m) * x + p.a * p.r * p.s + p.k;
    return GRID.every((x) => inRange(candidate, x) === holds(f(x), p.op, p.m * x + p.k));
  },
});

export const GRAPH_SOLVE: readonly GeneratorSpec[] = [twoLines, parabola];
