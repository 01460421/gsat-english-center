/** f.math.vector 平面向量的加減與分點。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDiv, qEq, qMul, qSub, qTex, qText, toQ } from '../../rational';
import { numberTraps, sid } from '../util';
import { pairText, pn, readPair, val, type Pair } from './kit-b';

const SKILL = sid('f.math.vector');
const INT = sid('f.math.integers');
const RATIO = sid('f.math.ratio');
const vec = (s: string): string => `\\overrightarrow{${s}}`;
const pt = (n: string, p: Pair): string => `$${n}(${p[0]},\\ ${p[1]})$`;
const same = (a: Pair | null, b: Pair): boolean => a !== null && a[0] === b[0] && a[1] === b[1];
const coef = (k: number, name: string): string => (k === 1 ? name : k === -1 ? `-${name}` : `${k}${name}`);
const combo = (m: number, n: number): string => `${coef(m, '\\vec{a}')}${n > 0 ? '+' : ''}${coef(n, '\\vec{b}')}`;

interface Two {
  a: Pair;
  b: Pair;
  c?: Pair;
  m: number;
  n: number;
  /** 第 1 級：兩點求向量，或兩個向量相加減。 */
  points?: boolean;
}
const combine = defineGenerator<Two>({
  skill: SKILL,
  family: 'combine',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p = (): Pair => [r.int(-7, 7), r.int(-7, 7)];
    const [a, b, c] = [p(), p(), p()];
    const cross = a[0] * b[1] - a[1] * b[0];
    if (cross === 0 || a.includes(0) || b.includes(0)) return null;
    if (level === 1) return r.next() < 0.6 ? { a, b, m: -1, n: 1, points: true } : { a, b, m: 1, n: r.pick([1, -1]) };
    if (level === 2) return { a, b, m: r.pick([2, 3, 4, -2]), n: r.pick([-3, -2, -1, 2, 3]) };
    // A、B、C 不共線，才圍得出平行四邊形。
    if ((b[0] - a[0]) * (c[1] - a[1]) === (b[1] - a[1]) * (c[0] - a[0])) return null;
    return { a, b, c, m: 1, n: -1 };
  },
  fallback: (level) => (level === 1 ? { a: [2, 1], b: [5, -3], m: -1, n: 1, points: true } : level === 2 ? { a: [2, -1], b: [3, 4], m: 2, n: -3 } : { a: [1, 1], b: [4, 2], c: [5, 6], m: 1, n: -1 }),
  build(p, level) {
    const { a, b, m, n } = p;
    const opt = (v: Pair, note: string, skill?: typeof INT): DraftOption => ({ text: pairText(v), note, mistake: 'concept', ...(skill && { skill }) });
    if (p.points) {
      const d: Pair = [b[0] - a[0], b[1] - a[1]];
      return {
        kind: 'single',
        stem: `坐標平面上 ${pt('A', a)}、${pt('B', b)}。$${vec('AB')}$ 等於哪一個？`,
        correct: { text: pairText(d), note: '終點減起點，兩個坐標都對。' },
        wrong: [
          opt([-d[0], -d[1]], `順序反了，這是 $${vec('BA')}$。從 $A$ 走到 $B$，要用 $B$ 的坐標減 $A$ 的坐標。`),
          opt([a[0] + b[0], a[1] + b[1]], '把兩個點的坐標相加了。向量說的是「要走多少」，要用減的。'),
          opt([d[0], -d[1]], '$y$ 坐標減反了。兩個坐標都要用終點減起點。', INT),
          opt([-d[0], d[1]], '$x$ 坐標減反了。兩個坐標都要用終點減起點。', INT),
          opt([...b], '這是 $B$ 點的坐標，是從原點走到 $B$，不是從 $A$ 走到 $B$。'),
        ],
        hints: [`先看清楚從哪一點走到哪一點：$${vec('AB')}$ 的起點是 $A$。`, '向量等於終點的坐標減起點的坐標。', `水平方向算 $${b[0]}-${a[0] < 0 ? `(${a[0]})` : a[0]}$，鉛直方向也照同樣的順序減。`],
        steps: [
          { do: `水平方向：從 $${a[0]}$ 走到 $${b[0]}$，是 $${d[0]}$`, show: val(`${b[0]}-${pn(a[0])}`, String(d[0])), why: '終點減起點；負的代表往左。', skill: INT },
          { do: `鉛直方向：從 $${a[1]}$ 走到 $${b[1]}$，是 $${d[1]}$，所以 $${vec('AB')}$ 是 ${pairText(d)}`, show: val(`${b[1]}-${pn(a[1])}`, String(d[1])), why: '同樣用終點減起點；負的代表往下。', skill: INT },
        ],
        seconds: 30,
      };
    }
    if (level < 3) {
      const at = (i: 0 | 1, u = m, v = n): number => u * a[i] + v * b[i];
      const ans: Pair = [at(0), at(1)];
      const line = (i: 0 | 1): string => `${m === 1 ? a[i] : `${pn(m)}*${pn(a[i])}`}${n < 0 ? '-' : '+'}${Math.abs(n) === 1 ? '' : `${Math.abs(n)}*`}${pn(b[i])}`;
      return {
        kind: 'single',
        stem: `$\\vec{a}=(${a[0]},\\ ${a[1]})$、$\\vec{b}=(${b[0]},\\ ${b[1]})$。$${combo(m, n)}$ 等於哪一個？`,
        correct: { text: pairText(ans), note: level === 1 ? '兩個坐標分開算，加減都對。' : '兩個坐標分開算，倍數都乘到了。' },
        wrong: [
          opt([at(0), at(1, m, -n)], Math.abs(n) === 1 ? `鉛直方向${n < 0 ? '應該用減的，做成加了' : '應該用加的，做成減了'}。兩個方向的加減要一樣。` : `鉛直方向的正負號弄反了：$\\vec{b}$ 前面是 $${n}$ 倍，兩個坐標都要乘 $${n}$。`, INT),
          opt([at(0, m, -n), at(1)], Math.abs(n) === 1 ? `水平方向${n < 0 ? '應該用減的，做成加了' : '應該用加的，做成減了'}。兩個方向的加減要一樣。` : `水平方向的正負號弄反了：$\\vec{b}$ 前面是 $${n}$ 倍，兩個坐標都要乘 $${n}$。`, INT),
          ...(level === 2 ? [opt([at(0), a[1] + (n < 0 ? -b[1] : b[1])], '倍數只乘了第一個坐標。向量乘以一個數，兩個坐標都要乘。'), opt([at(0, 1, n), at(1, 1, n)], `$\\vec{a}$ 前面的 $${m}$ 倍忘了乘。`)] : []),
          opt([at(0, m, -n), at(1, m, -n)], n < 0 ? '把減做成加了。' : '把加做成減了。', INT),
          opt([at(1), at(0)], '水平和鉛直的位置寫反了。第一個數是水平方向。'),
          opt([at(0, n, m), at(1, n, m)], '兩個向量前面的倍數對調了。'),
        ],
        hints: ['先看每個向量前面乘了多少、是加還是減。', '水平方向和鉛直方向分開算，倍數要乘到兩個坐標。', `水平方向是 $${m === 1 ? a[0] : `${m}\\times(${a[0]})`}$ 再${n < 0 ? '減' : '加'} $${Math.abs(n) === 1 ? pn(b[0]) : `${Math.abs(n)}\\times(${b[0]})`}$；鉛直方向照做。`],
        steps: [
          { do: `水平方向得到 $${ans[0]}$`, show: val(line(0), String(ans[0])), why: '只用兩個向量的第一個坐標。', skill: INT },
          { do: `鉛直方向得到 $${ans[1]}$，所以答案是 ${pairText(ans)}`, show: val(line(1), String(ans[1])), why: '只用第二個坐標，倍數和加減都和水平方向一樣。', skill: INT },
        ],
        seconds: level === 1 ? 30 : 50,
      };
    }
    const c = p.c!;
    const d: Pair = [a[0] + c[0] - b[0], a[1] + c[1] - b[1]];
    const bc: Pair = [c[0] - b[0], c[1] - b[1]];
    return {
      kind: 'single',
      stem: `四邊形 $ABCD$ 是平行四邊形（頂點依序排列），${pt('A', a)}、${pt('B', b)}、${pt('C', c)}。$D$ 點的坐標是哪一個？`,
      correct: { text: pairText(d), note: `$${vec('AD')}=${vec('BC')}$，方向和長度都相同。` },
      wrong: [
        opt([a[0] + b[0] - c[0], a[1] + b[1] - c[1]], `用成 $${vec('AD')}=${vec('CB')}$ 了，方向反了。頂點依序是 $A$、$B$、$C$、$D$，從 $B$ 到 $C$ 和從 $A$ 到 $D$ 同方向。`),
        opt([b[0] + c[0] - a[0], b[1] + c[1] - a[1]], '這一點會讓頂點的順序變成 $A$、$B$、$D$、$C$，不是題目的順序。'),
        opt([...bc], `這是 $${vec('BC')}$，也就是要走的量。還要從 $A$ 點出發，加上 $A$ 的坐標。`),
        opt([a[0] + c[0], a[1] + c[1]], '只把 $A$、$C$ 的坐標相加，沒有減掉 $B$。'),
        opt([a[0] - bc[0], a[1] - bc[1]], '從 $A$ 往反方向走了。'),
      ],
      hints: ['先依序把四個點連起來，看哪一邊和 $AD$ 平行又一樣長。', `平行四邊形的對邊是相等的向量：$${vec('AD')}=${vec('BC')}$。`, `先算出 $${vec('BC')}=(${bc[0]},\\ ${bc[1]})$，再從 $A$ 點照著走一次。`],
      steps: [
        { do: `算出從 $B$ 到 $C$ 要走多少：水平 $${bc[0]}$`, show: val(`${c[0]}-${pn(b[0])}`, String(bc[0])), why: '終點減起點。' },
        { do: `鉛直 $${bc[1]}$`, show: val(`${c[1]}-${pn(b[1])}`, String(bc[1])), why: '終點減起點。' },
        { do: `從 $A$ 走同樣的量，水平坐標是 $${d[0]}$`, show: val(`${a[0]}+${pn(bc[0])}`, String(d[0])), why: `$${vec('AD')}=${vec('BC')}$，所以 $D$ 等於 $A$ 加上這個向量。` },
        { do: `鉛直坐標是 $${d[1]}$，所以 $D$ 是 ${pairText(d)}`, show: val(`${a[1]}+${pn(bc[1])}`, String(d[1])), why: '兩個方向都要走。' },
      ],
      seconds: 80,
    };
  },
  judge(p, candidate, level) {
    const v = readPair(candidate);
    if (!v) return false;
    const { a, b } = p;
    // 從 A 走 AB 會到 B。
    if (p.points) return same([a[0] + v[0], a[1] + v[1]], b);
    // 用兩個向量當尺：候選向量在 a、b 上的份量（克拉瑪公式）要剛好是 m、n。
    if (level < 3) {
      const D = a[0] * b[1] - a[1] * b[0];
      return v[0] * b[1] - v[1] * b[0] === p.m * D && a[0] * v[1] - a[1] * v[0] === p.n * D;
    }
    // 平行四邊形的兩條對角線互相平分。
    const c = p.c!;
    return a[0] + c[0] === b[0] + v[0] && a[1] + c[1] === b[1] + v[1];
  },
});

/** 最簡、不相等的整數比。 */
const coprime = (x: number, y: number): boolean => (y === 0 ? x === 1 : coprime(y, x % y));
const partsUpTo = (k: number): Pair[] => Array.from({ length: k * k }, (_, i): Pair => [1 + (i % k), 1 + Math.floor(i / k)]).filter(([m, n]) => m !== n && coprime(m, n));
const PARTS = partsUpTo(5);
const PARTS9 = partsUpTo(9);

interface Section {
  a: Pair;
  b: Pair;
  m: number;
  n: number;
  p: Pair;
}
const section = defineGenerator<Section>({
  skill: SKILL,
  family: 'section-point',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const a: Pair = [r.int(-8, 8), r.int(-8, 8)];
    const [m, n] = level === 1 ? [1, 1] : r.pick(PARTS);
    if (a.includes(0)) return null;
    // 先選每一份走多少，坐標就一定是整數。
    const u: Pair = [r.nonzero(-3, 3), r.nonzero(-3, 3)];
    const k = level === 1 ? r.int(1, 3) : 1;
    const p: Pair = [a[0] + u[0] * m * k, a[1] + u[1] * m * k];
    const b: Pair = [p[0] + u[0] * n * k, p[1] + u[1] * n * k];
    return p.every((x) => x === 0) ? null : { a, b, m, n, p };
  },
  fallback: (level) => (level === 1 ? { a: [1, 2], b: [7, -4], m: 1, n: 1, p: [4, -1] } : { a: [1, 2], b: [11, -3], m: 2, n: 3, p: [5, 0] }),
  build(s, level) {
    const { a, b, m, n, p } = s;
    const all = m + n;
    const opt = (v: Pair, note: string): DraftOption => ({ text: pairText(v), note, mistake: 'concept', skill: RATIO });
    const plus = (x: Pair, d: Pair, k: number): Pair => [x[0] + d[0] * k, x[1] + d[1] * k];
    const unit: Pair = [(b[0] - a[0]) / all, (b[1] - a[1]) / all];
    if (level === 3) {
      // 已知 A 與分點 P，求 B。
      const ap: Pair = [p[0] - a[0], p[1] - a[1]];
      return {
        kind: 'single',
        stem: `$P$ 在線段 $AB$ 上，$\\overline{AP}:\\overline{PB}=${m}:${n}$。${pt('A', a)}、${pt('P', p)}，$B$ 點的坐標是哪一個？`,
        correct: { text: pairText(b), note: `從 $A$ 到 $P$ 是 $${m}$ 份，再往同方向走 $${n}$ 份就到 $B$。` },
        wrong: [
          opt(plus(p, ap, 1), '這是把 $P$ 當成中點了。題目的比不是 $1:1$。'),
          opt(plus(p, unit, -n), '從 $P$ 往回走了。$P$ 在 $A$、$B$ 中間，要繼續往前走。'),
          opt(plus(a, unit, n), '從 $A$ 走了 $' + String(n) + '$ 份。這 $' + String(n) + '$ 份要從 $P$ 開始走。'),
          opt(plus(p, unit, all), `從 $P$ 又走了全部的 $${all}$ 份。$${all}$ 份是從 $A$ 開始算的。`),
          opt(plus(p, unit, n + 1), '多走了一份。'),
        ],
        hints: ['先畫一條線段，依序標上 $A$、$P$、$B$，再把份數寫上去。', '從 $A$ 走到 $P$ 的量，除以份數，就是一份要走多少。', `一份是水平 $${unit[0]}$、鉛直 $${unit[1]}$。從 $P$ 再往前走 $${n}$ 份。`],
        steps: [
          { do: `$${vec('AP')}$ 占 $${m}$ 份，水平方向一份是 $${unit[0]}$`, show: val(`(${p[0]}-${pn(a[0])})/${m}`, String(unit[0])), why: '全部走的量除以份數。', skill: RATIO },
          { do: `鉛直方向一份是 $${unit[1]}$`, show: val(`(${p[1]}-${pn(a[1])})/${m}`, String(unit[1])), why: '兩個方向的份數一樣。', skill: RATIO },
          { do: `從 $P$ 再走 $${n}$ 份，水平坐標是 $${b[0]}$`, show: val(`${p[0]}+${n}*${pn(unit[0])}`, String(b[0])), why: '$P$ 在 $A$、$B$ 之間，所以繼續往同一個方向走。' },
          { do: `鉛直坐標是 $${b[1]}$，所以 $B$ 是 ${pairText(b)}`, show: val(`${p[1]}+${n}*${pn(unit[1])}`, String(b[1])), why: '兩個坐標都要走。' },
        ],
        seconds: 90,
      };
    }
    const half: Pair = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2];
    return {
      kind: 'single',
      stem: level === 1 ? `${pt('A', a)}、${pt('B', b)}，$P$ 是線段 $AB$ 的中點。$P$ 的坐標是哪一個？` : `$P$ 在線段 $AB$ 上，$\\overline{AP}:\\overline{PB}=${m}:${n}$。${pt('A', a)}、${pt('B', b)}，$P$ 的坐標是哪一個？`,
      correct: { text: pairText(p), note: level === 1 ? '兩個坐標都取平均。' : `從 $A$ 走全程的 $\\dfrac{${m}}{${all}}$。` },
      wrong:
        level === 1
          ? [
              opt([...half] as Pair, `這是 $${vec('AB')}$ 的一半，是「要走多少」。還要從 $A$ 點開始走，加上 $A$ 的坐標。`),
              opt([a[0] + b[0], a[1] + b[1]], '兩個坐標相加之後，還沒有除以 $2$。'),
              opt([b[0] - a[0], b[1] - a[1]], `這是 $${vec('AB')}$，不是中點。`),
              opt([p[0], half[1]], '水平坐標對了，但鉛直坐標只算了差的一半，忘了加上 $A$ 的坐標。'),
              opt([half[0], p[1]], '鉛直坐標對了，但水平坐標只算了差的一半，忘了加上 $A$ 的坐標。'),
            ]
          : [
              opt(plus(a, unit, n), `比例反了：從 $A$ 走了 $${n}$ 份。$\\overline{AP}$ 是 $${m}$ 份，$P$ 離 $${m < n ? 'A' : 'B'}$ 比較近。`),
              opt([unit[0] * m, unit[1] * m], '這是從 $A$ 走到 $P$ 的向量，還要加上 $A$ 的坐標。'),
              opt(plus(b, unit, m), `從 $B$ 再往外走了 $${m}$ 份。$P$ 要在 $A$、$B$ 之間。`),
              opt(plus(a, unit, -m), '從 $A$ 往反方向走了。'),
              opt(plus(a, unit, m + 1), '多走了一份。'),
            ],
      hints: level === 1 ? ['先想 $P$ 在 $A$、$B$ 的哪裡。', '中點的坐標，是兩個端點坐標的平均。', `水平坐標是 $${a[0]}$ 和 $${b[0]}$ 的平均，鉛直坐標照做。`] : [`先看全長一共分成幾份：$${m}+${n}$ 份。`, `從 $A$ 出發，走全程的 $\\dfrac{${m}}{${all}}$ 就到 $P$。`, `全程是 $${vec('AB')}=(${b[0] - a[0]},\\ ${b[1] - a[1]})$，所以一份是水平 $${unit[0]}$、鉛直 $${unit[1]}$。`],
      steps:
        level === 1
          ? [
              { do: `水平坐標取平均，是 $${p[0]}$`, show: val(`(${a[0]}+${pn(b[0])})/2`, String(p[0])), why: '從 $A$ 走一半的路，剛好是兩個坐標的平均。' },
              { do: `鉛直坐標取平均，是 $${p[1]}$，所以 $P$ 是 ${pairText(p)}`, show: val(`(${a[1]}+${pn(b[1])})/2`, String(p[1])), why: '兩個方向都走一半。' },
            ]
          : [
              { do: `全程分成 $${all}$ 份，水平方向一份是 $${unit[0]}$`, show: val(`(${b[0]}-${pn(a[0])})/${all}`, String(unit[0])), why: '終點減起點，再除以份數。', skill: RATIO },
              { do: `鉛直方向一份是 $${unit[1]}$`, show: val(`(${b[1]}-${pn(a[1])})/${all}`, String(unit[1])), why: '兩個方向的份數一樣。', skill: RATIO },
              { do: `從 $A$ 走 $${m}$ 份，水平坐標是 $${p[0]}$`, show: val(`${a[0]}+${m}*${pn(unit[0])}`, String(p[0])), why: `$\\overline{AP}$ 占 $${m}$ 份。` },
              { do: `鉛直坐標是 $${p[1]}$，所以 $P$ 是 ${pairText(p)}`, show: val(`${a[1]}+${m}*${pn(unit[1])}`, String(p[1])), why: '從 $A$ 的坐標開始加，不是從 0 開始。' },
            ],
      seconds: level === 1 ? 35 : 70,
    };
  },
  // n·AP＝m·PB，而且同方向：直接用候選點量兩段。
  judge(s, candidate, level) {
    const v = readPair(candidate);
    if (!v) return false;
    const [p, b] = level === 3 ? [s.p, v] : [v, s.b];
    return s.n * (p[0] - s.a[0]) === s.m * (b[0] - p[0]) && s.n * (p[1] - s.a[1]) === s.m * (b[1] - p[1]);
  },
});

interface Weight {
  m: number;
  n: number;
  /** 第 3 級：E 在 AD 上，AE:ED＝s:t。 */
  s?: number;
  t?: number;
  ask: 'x' | 'y';
  /** 第 2 級：AP＝k AB，k 可以大於 1。 */
  k?: string;
}
const weights = defineGenerator<Weight>({
  skill: SKILL,
  family: 'section-weights',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [m, n] = r.pick(PARTS9);
    const ask = r.pick(['x', 'y'] as const);
    if (level === 1) return { m, n, ask };
    if (level === 2) {
      const k = q(r.nonzero(-9, 15), r.int(2, 7));
      return k.d === 1n ? null : { m, n, ask, k: qText(k) };
    }
    const [s, t] = r.pick([...PARTS, [1, 1] as const]);
    return { m, n, s, t, ask };
  },
  fallback: (level) => ({ m: 2, n: 3, ask: 'x', ...(level === 2 && { k: '3/4' }), ...(level === 3 && { s: 1, t: 2 }) }),
  build(p, level) {
    const all = p.m + p.n;
    if (level === 1) {
      const ans = p.ask === 'x' ? q(p.n, all) : q(p.m, all);
      return {
        kind: 'number',
        stem: `$P$ 在線段 $AB$ 上，$\\overline{AP}:\\overline{PB}=${p.m}:${p.n}$，$O$ 是直線 $AB$ 外一點。把 $${vec('OP')}$ 寫成 $x\\,${vec('OA')}+y\\,${vec('OB')}$，$${p.ask}$ 等於多少？（可以填分數）`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: qSub(q(1), ans), note: `兩個係數對調了。$P$ 離 $${p.m < p.n ? 'A' : 'B'}$ 比較近，那一點的係數要比較大。`, mistake: 'concept' },
          { v: q(p.ask === 'x' ? p.m : p.n, p.ask === 'x' ? p.n : p.m), note: `兩段相比了。係數的分母是全部的份數 $${all}$。`, mistake: 'concept', skill: RATIO },
          { v: q(p.ask === 'x' ? p.n : p.m), note: '這是份數，還要除以全部的份數。', mistake: 'careless', skill: RATIO },
        ]),
        hints: [`先看 $P$ 離 $A$ 比較近，還是離 $B$ 比較近。`, `$${vec('OP')}=${vec('OA')}+${vec('AP')}$，而 $${vec('AP')}$ 是 $${vec('AB')}$ 的 $\\dfrac{${p.m}}{${all}}$。`, `把 $${vec('AB')}$ 換成 $${vec('OB')}-${vec('OA')}$，再把 $${vec(p.ask === 'x' ? 'OA' : 'OB')}$ 的係數整理出來。`],
        steps: [
          { do: `全長 $${all}$ 份，$${vec('AP')}=\\dfrac{${p.m}}{${all}}${vec('AB')}$`, show: val(`${p.m}+${p.n}`, String(all)), why: '從 $A$ 走到 $P$，占全程的幾分之幾。', skill: RATIO },
          { do: `$${vec('OP')}=${vec('OA')}+\\dfrac{${p.m}}{${all}}(${vec('OB')}-${vec('OA')})$，所以 $${vec('OB')}$ 的係數是 $${qTex(q(p.m, all))}$`, why: `先走到 $A$，再往 $B$ 的方向走；$${vec('AB')}=${vec('OB')}-${vec('OA')}$。` },
          ...(p.ask === 'x'
            ? [{ do: `$${vec('OA')}$ 的係數是剩下的 $${qTex(ans)}$`, show: val(`1-${p.m}/${all}`, qText(ans)), why: '原本有 1 個，減掉一部分；兩個係數加起來是 1，可以拿來檢查。' }]
            : [{ do: `所以 $y=${qTex(ans)}$；檢查：兩個係數加起來是 1`, show: val(`1-${p.n}/${all}`, qText(ans)), why: '$P$ 越靠近 $B$，$y$ 越大。' }]),
        ],
        seconds: 60,
      };
    }
    if (level === 2) {
      const k = toQ(p.k!);
      const ans = p.ask === 'x' ? qSub(q(1), k) : k;
      const kt = qTex(k);
      return {
        kind: 'number',
        stem: `$P$ 在直線 $AB$ 上，$${vec('AP')}=${kt}\\,${vec('AB')}$，$O$ 是直線 $AB$ 外一點。把 $${vec('OP')}$ 寫成 $x\\,${vec('OA')}+y\\,${vec('OB')}$，$${p.ask}$ 等於多少？（可以填分數）`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: qSub(q(1), ans), note: '兩個係數對調了。走到 $B$ 的比例，是 $\\overrightarrow{OB}$ 的係數。', mistake: 'concept' },
          { v: p.ask === 'x' ? qAdd(q(1), k) : null, note: `$${vec('AB')}=${vec('OB')}-${vec('OA')}$，前面是減的，所以 $${vec('OA')}$ 要減掉這個比例。`, mistake: 'concept' },
          { v: p.ask === 'x' ? q(1) : null, note: `$${vec('AB')}$ 裡面也有 $${vec('OA')}$，還要合併。`, mistake: 'careless' },
        ]),
        hints: [k.n < 0n ? '比例是負的，表示從 $A$ 往 $B$ 的反方向走。' : k.n > k.d ? '比例大於 1，表示走過頭了，$P$ 在 $B$ 的外面。' : '比例在 0 和 1 之間，表示 $P$ 在 $A$、$B$ 中間。', `先走到 $A$，再走 $${vec('AP')}$：$${vec('OP')}=${vec('OA')}+${vec('AP')}$。`, `把 $${vec('AP')}$ 寫成 $${kt}\\,(${vec('OB')}-${vec('OA')})$，再整理 $${vec(p.ask === 'x' ? 'OA' : 'OB')}$ 的係數。`],
        steps: [
          { do: `$${vec('OP')}=${vec('OA')}${k.n < 0n ? kt : `+${kt}`}\\,(${vec('OB')}-${vec('OA')})$`, why: `$${vec('AB')}$ 等於終點減起點，用 $O$ 當起點來寫。` },
          { do: `$${vec('OB')}$ 的係數是 $${kt}$，$${vec('OA')}$ 的係數是 $${qTex(qSub(q(1), k))}$`, show: val(`1-${k.n < 0n ? `(${p.k})` : p.k}`, qText(qSub(q(1), k))), why: '$\\overrightarrow{OA}$ 原本有 1 個，再減掉比例。' },
          { do: `所以 $${p.ask}=${qTex(ans)}$；檢查：兩個係數加起來是 1`, show: val(p.ask, qText(ans), { at: { [p.ask]: qText(ans) } }), why: '$P$ 在直線 $AB$ 上時，兩個係數的和一定是 1，可以拿來驗算。' },
        ],
        seconds: 70,
      };
    }
    const [s, t] = [p.s!, p.t!];
    const len = q(s, s + t);
    const inner = p.ask === 'x' ? q(p.n, all) : q(p.m, all);
    const ans = qMul(len, inner);
    const side = p.ask === 'x' ? 'AB' : 'AC';
    return {
      kind: 'number',
      stem: `三角形 $ABC$ 中，$D$ 在 $\\overline{BC}$ 上，$\\overline{BD}:\\overline{DC}=${p.m}:${p.n}$；$E$ 在 $\\overline{AD}$ 上，$\\overline{AE}:\\overline{ED}=${s}:${t}$。把 $${vec('AE')}$ 寫成 $x\\,${vec('AB')}+y\\,${vec('AC')}$，$${p.ask}$ 等於多少？（可以填分數）`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: inner, note: `這是 $${vec('AD')}$ 的係數。$E$ 只走到 $\\overline{AD}$ 的 $\\dfrac{${s}}{${s + t}}$，還要再乘。`, mistake: 'careless' },
        { v: qMul(len, qSub(q(1), inner)), note: `$\\overline{BC}$ 上的比例用反了。$D$ 離 $${p.m < p.n ? 'B' : 'C'}$ 比較近，$${vec(p.m < p.n ? 'AB' : 'AC')}$ 的係數要比較大。`, mistake: 'concept', skill: RATIO },
        { v: qMul(q(s, t), inner), note: `$\\overline{AE}$ 占 $\\overline{AD}$ 的 $\\dfrac{${s}}{${s + t}}$，分母是全部的份數，不是另一段的份數。`, mistake: 'concept', skill: RATIO },
        { v: qMul(qSub(q(1), len), inner), note: '$\\overline{AD}$ 上的比例用反了，算成 $\\overline{ED}$ 那一段。', mistake: 'misread' },
      ]),
      hints: ['分兩段看：先處理 $\\overline{BC}$ 上的 $D$，再處理 $\\overline{AD}$ 上的 $E$。', `先用分點把 $${vec('AD')}$ 寫成 $${vec('AB')}$ 和 $${vec('AC')}$ 的組合。`, `$${vec('AD')}$ 裡 $${vec(side)}$ 的係數是 $${qTex(inner)}$，再乘上 $\\overline{AE}$ 占 $\\overline{AD}$ 的比例。`],
      steps: [
        { do: `先看 $D$：$${vec('AD')}$ 裡 $${vec(side)}$ 的係數是 $${qTex(inner)}$`, show: val(`${p.ask === 'x' ? p.n : p.m}/(${p.m}+${p.n})`, qText(inner)), why: `離哪一點近，那一點的係數就大；分母是全部的份數。`, skill: RATIO },
        { do: `再看 $E$：$${vec('AE')}$ 是 $${vec('AD')}$ 的 $${qTex(len)}$ 倍`, show: val(`${s}/(${s}+${t})`, qText(len)), why: '同一條線上，向量的倍數就是長度的比。', skill: RATIO },
        { do: `兩個相乘，$${p.ask}=${qTex(ans)}$`, show: val(`${qText(len)}*${qText(inner)}`.replace(/(\d+\/\d+)\*(\d+\/\d+)/, '($1)*($2)'), qText(ans)), why: '整個向量縮小，係數跟著縮小。', skill: sid('f.math.fractions') },
      ],
      seconds: 110,
    };
  },
  // 把 A、B（和 C）放到具體坐標，真的找出那一點，再看係數。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    if (level < 3) {
      // O＝(0,0)、A＝(1,0)、B＝(0,1)：OP 的兩個坐標就是 x、y。
      const k = p.k ? toQ(p.k) : q(p.m, p.m + p.n);
      const P = { x: qAdd(q(1), qMul(k, q(-1))), y: qMul(k, q(1)) };
      return qEq(v, P[p.ask]);
    }
    // A＝(0,0)、B＝(1,0)、C＝(0,1)。E 是 AD 上的點：D＝E×(s+t)/s 要在 BC 上，而且分成 m:n。
    const D = qDiv(qMul(v, q(p.s! + p.t!)), q(p.s!));
    const other = qSub(q(1), D);
    const [bd, dc] = p.ask === 'x' ? [other, D] : [D, other];
    return qEq(qMul(bd, q(p.n)), qMul(dc, q(p.m)));
  },
});

export const VECTOR: readonly GeneratorSpec[] = [combine, section, weights];
