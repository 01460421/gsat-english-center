/** f.math.integers 正負數與四則運算。judge 用倒推（從答案一步一步還原）或反運算，不重算一次原式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qNeg, qSub, qText } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, hints, m, mq, par, sum } from './kit-a';

const SKILL = sid('f.math.integers');

interface Sum {
  /** 第一個數，之後每個數和它前面的符號。 */
  a: number;
  rest: Array<{ s: 1 | -1; v: number }>;
}
const sumText = (p: Sum): string => `${p.a}${p.rest.map((t) => `${t.s > 0 ? '+' : '-'}${par(t.v)}`).join('')}`;
const signedSum = defineGenerator<Sum>({
  skill: SKILL,
  family: 'signed-sum',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const top = level === 1 ? 15 : level === 2 ? 20 : 30;
    const p: Sum = { a: r.nonzero(-top, top), rest: Array.from({ length: level }, () => ({ s: r.pick([1, -1] as const), v: r.nonzero(-top, top) })) };
    // 至少要有一個負數接在符號後面，不然只是平常的加減。
    if (!p.rest.some((t) => t.v < 0) || Math.abs(p.a) === 1) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: -7, rest: [{ s: -1, v: -12 }] } : level === 2 ? { a: 5, rest: [{ s: -1, v: -8 }, { s: 1, v: -20 }] } : { a: -14, rest: [{ s: -1, v: -25 }, { s: 1, v: -9 }, { s: -1, v: 6 }] }),
  build(p) {
    const src = sumText(p);
    const flat = [p.a, ...p.rest.map((t) => t.s * t.v)];
    const flatText = flat.map((v, i) => (i > 0 && v > 0 ? `+${v}` : `${v}`)).join('');
    const pos = flat.filter((v) => v > 0);
    const neg = flat.filter((v) => v < 0);
    const ans = sum(flat);
    const steps: Step[] = [S('先把「符號加括號」改成一個符號', eq(src, flatText), '減去一個負數，等於加上它的相反數；加上一個負數，等於減去它的相反數。')];
    if (pos.length && neg.length) {
      if (flat.length > 2) steps.push(S('正的放一起，負的放一起', eq(flatText, `${sum(pos)}-${-sum(neg)}`), '加法的順序可以換，但每個數要帶著自己的符號一起搬。'));
      steps.push(S(`兩邊的大小相減，正負號跟著比較大的那一邊，得到 ${mq(ans)}`, eq(`${sum(pos)}-${-sum(neg)}`, `${ans}`), ans === 0 ? '兩邊一樣大，剛好抵消。' : ans > 0 ? '正的比較多，答案是正的。' : '負的比較多，答案是負的。'));
    } else steps.push(S(`同號相加，得到 ${mq(ans)}`, eq(flatText, `${ans}`), pos.length ? '每一項都是正的，直接加。' : '每一項都往左走，走的距離加起來，方向還是負的。'));
    const naive = p.a + sum(p.rest.map((t) => t.s * Math.abs(t.v)));
    const allMinus = p.a - sum(p.rest.map((t) => Math.abs(t.v)));
    return {
      kind: 'number',
      stem: `計算 ${m(src)}。`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(naive, '括號裡的負號被漏掉了。括號前的符號和括號裡的符號要一起看。'),
        T(allMinus, '只要看到負號就往下減，把「減去負數」也當成減。減去負數是加。'),
        T(-ans, '數字的大小對，方向反了。想一下正的多還是負的多。', 'calculation'),
        T(sum(flat.map(Math.abs)), '把每個數都當成正的加起來了，正負號沒有算進去。'),
      ]),
      hints: hints(`${ans}`, '先看有沒有「一個符號，後面接著括號裡的負數」。', '減去負數變成加；加上負數變成減。改完就沒有括號了。', `改寫成 ${m(flatText)}，再把正的和負的分開加。`, '改寫後把正的和負的分開加，最後比哪一邊大。'),
      steps,
      seconds: 15 + 15 * p.rest.length,
    };
  },
  judge(p, c) {
    let v = cand(c);
    if (!v) return false;
    for (const t of p.rest.slice().reverse()) v = t.s > 0 ? qSub(v, q(t.v)) : qAdd(v, q(t.v));
    return qEq(v, q(p.a));
  },
});

interface Prod {
  fs: number[];
  /** 除以這個數；1＝沒有除。 */
  by: number;
}
const prodText = (p: Prod): string => {
  const top = p.fs.map((v, i) => (i === 0 && p.fs.length > 1 ? par(v) : p.fs.length === 1 ? `${v}` : par(v))).join('*');
  return p.by === 1 ? top : `(${top})/(${p.by})`;
};
const signedProduct = defineGenerator<Prod>({
  skill: SKILL,
  family: 'signed-product',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const n = (): number => r.nonzero(-12, 12, [1, -1]);
    let p: Prod;
    if (level === 1) {
      const a = n();
      const b = n();
      p = r.next() < 0.5 ? { fs: [a, b], by: 1 } : { fs: [a * b], by: b };
    } else if (level === 2) p = { fs: [r.nonzero(-9, 9, [1, -1]), r.nonzero(-9, 9, [1, -1]), r.nonzero(-6, 6, [1])], by: 1 };
    else {
      const by = r.nonzero(-9, 9, [1, -1]);
      const a = r.nonzero(-9, 9, [1, -1]);
      const b = by * r.nonzero(-6, 6, [1, -1]);
      p = r.next() < 0.5 ? { fs: [a, b], by } : { fs: [b, a], by };
    }
    return p.fs.filter((v) => v < 0).length + (p.by < 0 ? 1 : 0) === 0 ? null : p;
  },
  fallback: (level) => (level === 1 ? { fs: [-6, 7], by: 1 } : level === 2 ? { fs: [-2, 5, -3], by: 1 } : { fs: [-18, 4], by: -6 }),
  build(p) {
    const src = prodText(p);
    const negs = p.fs.filter((v) => v < 0).length + (p.by < 0 ? 1 : 0);
    const absText = prodText({ fs: p.fs.map(Math.abs), by: Math.abs(p.by) });
    const size = Math.abs(p.fs.reduce((x, y) => x * y, 1) / p.by);
    const ans = negs % 2 ? -size : size;
    return {
      kind: 'number',
      stem: `計算 ${m(src)}。`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(-ans, `負號有 $${negs}$ 個。偶數個負號相乘除是正的，奇數個才是負的。`),
        T(p.by === 1 ? sum(p.fs) : p.fs.length === 1 ? p.fs[0]! - p.by : sum(p.fs) - p.by, '用成加減了。這一題要相乘、相除。', 'misread'),
        T(p.by === 1 || p.fs.length === 1 ? null : p.fs[0]! * p.fs[1]!, '分母還沒有除。', 'careless'),
      ]),
      hints: ['先不管數字大小，數一數一共有幾個負號。', '負號兩個兩個抵消：偶數個是正，奇數個是負。', `決定正負號之後，再算 ${m(absText)}。`],
      steps: [
        S(`數負號：一共 $${negs}$ 個，所以結果是${negs % 2 ? '負' : '正'}的`, undefined, '每兩個負號相乘會變成正的。'),
        S(p.by === 1 ? '把大小乘起來' : '再算大小，能約分就先約分', eq(absText, `${size}`), '正負號已經決定好，這一步只算正數，比較不會亂。'),
        S(`合起來是 ${mq(ans)}`, eq(src, `${ans}`)),
      ],
      seconds: 20 + 8 * p.fs.length,
    };
  },
  judge(p, c) {
    // 反運算：乘回分母、再一個一個除掉，要回到 1。
    let v = cand(c);
    if (!v) return false;
    v = qMul(v, q(p.by));
    for (const f of p.fs) v = qDiv(v, q(f));
    return qEq(v, q(1));
  },
});

interface Change {
  kind: 0 | 1 | 2;
  start: number;
  moves: number[];
  /** 第 3 級：拿來比較的另一個高度或溫度。 */
  other: number;
}
const SCENE = [
  { name: '氣溫', start: (v: number) => `山上清晨的氣溫是 ${mq(v)} 度`, up: '上升', down: '下降', unit: '度', ask: '現在是幾度', other: (v: number) => `同一時間平地是 ${mq(v)} 度，平地比山上高幾度` },
  { name: '積分', start: (v: number) => `小安玩遊戲，目前是 ${mq(v)} 分`, up: '得到', down: '扣掉', unit: '分', ask: '現在是幾分', other: (v: number) => `小宇現在是 ${mq(v)} 分，小宇比小安多幾分` },
  { name: '潛水', start: (v: number) => `把海平面當作 $0$ 公尺，潛水員的位置是 ${mq(v)} 公尺`, up: '上升', down: '下降', unit: '公尺', ask: '現在的位置是幾公尺', other: (v: number) => `一隻海鳥在 ${mq(v)} 公尺，海鳥比潛水員高幾公尺` },
] as const;
const change = defineGenerator<Change>({
  skill: SKILL,
  family: 'change',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const kind = r.pick([0, 1, 2] as const);
    const start = kind === 0 ? r.int(-9, 6) : kind === 1 ? r.int(-6, 9) : -r.int(12, 40);
    const step = (): number => r.nonzero(kind === 2 ? -15 : -9, kind === 2 ? 11 : 9, [1, -1]);
    const moves = Array.from({ length: level === 1 ? 1 : 2 }, step);
    if (start === 0 || (level > 1 && moves[0]! > 0 === moves[1]! > 0)) return null;
    const end = start + sum(moves);
    // 潛水員留在水裡，溫度與分數也留在合理的範圍。
    if (kind === 2 && (start + moves[0]! > -2 || end > -2)) return null;
    if (kind === 1 && (Math.min(end, start + moves[0]!) < -8 || Math.max(end, start + moves[0]!) > 20)) return null;
    if (kind === 0 && Math.min(end, start + moves[0]!) < -15) return null;
    if (level < 3 && end * start > 0 && Math.abs(end) > Math.abs(start) && start > 0) return null;
    if (level === 3 && end >= 0) return null;
    const other = level === 3 ? (kind === 0 ? r.int(8, 26) : kind === 1 ? r.int(2, 15) : r.int(3, 20)) : 0;
    return { kind, start, moves, other };
  },
  fallback: (level) => (level === 1 ? { kind: 0, start: -3, moves: [8], other: 0 } : level === 2 ? { kind: 2, start: -18, moves: [7, -5], other: 0 } : { kind: 0, start: 2, moves: [-9, 3], other: 15 }),
  build(p, level) {
    const w = SCENE[p.kind];
    const say = p.moves.map((v) => `${v > 0 ? w.up : w.down} $${Math.abs(v)}$ ${w.unit}`).join('，再');
    const end = p.start + sum(p.moves);
    const src = `${p.start}${p.moves.map((v) => (v > 0 ? `+${v}` : `${v}`)).join('')}`;
    const ans = level === 3 ? p.other - end : end;
    const swap = p.start - sum(p.moves);
    return {
      kind: 'number',
      stem: `${w.start(p.start)}，之後${say}。${level === 3 ? `${w.other(p.other)}？` : `${w.ask}？`}`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(level === 3 ? p.other + end : null, `要算「高多少」是相減：${m(`${p.other}-(${end})`)}。減去負數會變成加。`),
        T(level === 3 ? end : null, `這是變化之後的位置，題目問的是兩個位置相差多少。`, 'misread'),
        T(level === 3 ? p.other - swap : swap, `方向看反了：${w.up}是加，${w.down}是減。`, 'misread'),
        T(level === 3 ? null : Math.abs(p.start) + sum(p.moves), '開始的數是負的，計算時負號不見了。', 'careless'),
        T(-ans, '數字的大小對，正負號反了。畫一條數線確認。', 'calculation'),
      ]),
      hints: hints(`${ans}`, `畫一條直的數線，先標出 ${mq(p.start)}。`, `${w.up}是往上走，用加；${w.down}是往下走，用減。一次走一段。`, level === 3 ? '先算出變化之後的位置，再用高的減低的。低的是負數時要加括號。' : `列成 ${m(src)}，一段一段走。`, '照順序一段一段走，最後看停在哪裡。'),
      steps: [
        S('把變化寫成算式', eq(src, `${end}`), `${w.up}用加，${w.down}用減。變化之後是 ${mq(end)}。`),
        ...(level === 3 ? [S(`高的減低的，得到 ${mq(ans)}`, eq(`${p.other}-(${end})`, `${ans}`), '減去一個負數等於加上它的相反數。')] : [S(`所以答案是 ${mq(ans)}`, undefined, '在數線上走一次，會停在同一個位置。')]),
      ],
      seconds: level === 3 ? 60 : 35,
    };
  },
  judge(p, c, level) {
    // 從終點倒著走回起點。
    const v = cand(c);
    if (!v) return false;
    let at = level === 3 ? qSub(q(p.other), v) : v;
    for (const d of p.moves.slice().reverse()) at = qAdd(at, qNeg(q(d)));
    return qText(at) === String(p.start);
  },
});
export const INTEGERS: readonly GeneratorSpec[] = [signedSum, signedProduct, change];
