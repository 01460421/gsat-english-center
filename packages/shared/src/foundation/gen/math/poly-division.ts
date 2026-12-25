/** f.math.poly-division 多項式除法、餘式與因式定理。judge 用「被除式＝除式×商＋餘式」或直接代值，不做長除。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qPow, qSub, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, hints, m, me, mq, par, poly, same, sameExpr, thenEq } from './kit-a';

const SKILL = sid('f.math.poly-division');
const at = (cs: readonly number[], x: Q): Q => cs.reduce<Q>((s, c, i) => qAdd(s, qMul(q(c), qPow(x, cs.length - 1 - i))), q(0));
const mul = (a: readonly number[], b: readonly number[]): number[] => {
  const out = Array.from({ length: a.length + b.length - 1 }, () => 0);
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j]! += x * y)));
  return out;
};
const plug = (cs: readonly number[], x: string): string =>
  cs
    .map((c, i) => [c, cs.length - 1 - i] as const)
    .filter(([c]) => c !== 0)
    .map(([c, e], i) => `${c < 0 ? '-' : i > 0 ? '+' : ''}${e === 0 ? Math.abs(c) : `${Math.abs(c) === 1 ? '' : `${Math.abs(c)}*`}${x}${e > 1 ? `^${e}` : ''}`}`)
    .join('');

interface Re {
  cs: number[];
  /** 除式 px−s。 */
  p: number;
  s: number;
  /** 第 3 級：未知係數的位置與餘式。 */
  k: number;
}
const remainder = defineGenerator<Re>({
  skill: SKILL,
  family: 'remainder',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const deg = level === 1 ? r.pick([2, 3]) : 3;
    const cs = Array.from({ length: deg + 1 }, (_, i) => (i === 0 ? r.nonzero(-3, 5) : r.int(-9, 9)));
    if (level === 2) {
      const p = r.int(2, 3);
      const s = r.nonzero(-3, 3);
      if (s % p === 0) return null;
      cs[0] = p * p * r.nonzero(-2, 2);
      cs[1] = p * r.int(-3, 3);
      if (cs[3] === 0 || at(cs, q(s, p)).d !== 1n) return null;
      return { cs, p, s, k: 0 };
    }
    const s = r.nonzero(-3, 4);
    const v = at(cs, q(s));
    if (cs.filter((c) => c === 0).length > 1 || cs.at(-1) === 0 || v.n > 200n || v.n < -200n) return null;
    if (level === 1) return { cs, p: 1, s, k: 0 };
    const k = r.pick([1, 2]);
    if (cs[k] === 0 || Math.abs(s) === 1 && r.next() < 0.5) return null;
    // 第 3 級：一半是整除。
    if (r.next() < 0.5) {
      cs[3] = cs[3]! - Number(v.n);
      if (cs[3] === 0 || Math.abs(cs[3]!) > 60) return null;
    }
    return { cs, p: 1, s, k };
  },
  fallback: (level) => (level === 1 ? { cs: [1, -2, 0, 5], p: 1, s: 3, k: 0 } : level === 2 ? { cs: [4, -2, 0, 3], p: 2, s: 1, k: 0 } : { cs: [1, 3, -4, -12], p: 1, s: 2, k: 1 }),
  build(p, level) {
    const x = q(p.s, p.p);
    const d = poly([p.p, -p.s]);
    const v = at(p.cs, x);
    const X = x.d > 1n ? `(${qText(x)})` : par(x);
    if (level < 3) {
      const f = poly(p.cs);
      return {
        kind: 'number',
        stem: `${m(f)} 除以 ${m(d)} 的餘式是多少？`,
        answer: qText(v),
        traps: numberTraps(v, [
          T(at(p.cs, q(-p.s, p.p)), `代錯了正負號。要代的是讓 ${m(d)} 等於 $0$ 的 $x$，也就是 ${mq(x)}。`),
          T(p.p > 1 ? at(p.cs, q(p.s)) : null, `除式是 ${m(d)}，讓它等於 $0$ 的是 ${mq(x)}，不是 $${p.s}$。`, 'concept', 'linear-eq'),
          T(p.cs.at(-1)!, '這是常數項，也就是代 $x=0$ 的結果。'),
          T(-Number(v.n), '數字對，正負號反了。次方和負號再算一次。', 'calculation', 'order-ops'),
        ]),
        hints: hints(qText(v), '除式是一次式時，不用真的做長除法。', `找出讓除式 ${m(d)} 等於 $0$ 的 $x$，代進被除式。`, `要代的是 $x=${mq(x).slice(1, -1)}$，次方先算。`, '代進去之後，次方先算、再乘、最後加減。'),
        steps: [S(`${me(d, 0)} 時，$x=${mq(x).slice(1, -1)}$`, eq(poly([p.p, -p.s]), '0', { x }), '被除式等於除式乘商再加餘式。除式變成 $0$，剩下的就是餘式。', p.p > 1 ? 'linear-eq' : undefined), S(`代進被除式，餘式是 ${mq(v)}`, eq(plug(p.cs, X), qText(v)), '這就是餘式定理。', 'order-ops')],
        seconds: level === 1 ? 45 : 70,
      };
    }
    const deg = p.cs.length - 1 - p.k;
    const K = p.cs[p.k]!;
    const rest = p.cs.map((c, i) => (i === p.k ? 0 : c));
    const c0 = at(rest, x);
    const pow = p.s ** deg;
    // 把未知係數寫成 k 的樣子。
    const show = p.cs
      .map((c, i) => (i === p.k ? `+k*x${deg > 1 ? `^${deg}` : ''}` : c === 0 ? '' : `${c < 0 ? '-' : i > 0 ? '+' : ''}${3 - i === 0 ? Math.abs(c) : `${Math.abs(c) === 1 ? '' : `${Math.abs(c)}*`}x${3 - i > 1 ? `^${3 - i}` : ''}`}`))
      .join('');
    const first = eq(poly([pow, Number(c0.n)], 'k'), qText(v), { k: K });
    return {
      kind: 'number',
      stem: v.n === 0n ? `${m(show)} 可以被 ${m(d)} 整除，$k$ 是多少？` : `${m(show)} 除以 ${m(d)} 的餘式是 ${mq(v)}，$k$ 是多少？`,
      answer: `${K}`,
      traps: numberTraps(q(K), [
        T(qDiv(qSub(v, at(rest, q(-p.s))), qPow(q(-p.s), deg)), `代錯了正負號。讓 ${m(d)} 等於 $0$ 的是 $x=${p.s}$。`),
        T(q(v.n + c0.n, BigInt(pow)), '移項時正負號沒有變。兩邊要做同一件事。', 'calculation', 'linear-eq'),
        T(pow === 1 ? null : qSub(v, c0), `還沒除以 $k$ 前面的 $${pow}$。`, 'careless', 'linear-eq'),
        T(-K, '數字對，正負號反了。', 'calculation', 'integers'),
      ]),
      hints: hints(`${K}`, v.n === 0n ? '「整除」就是餘式等於 $0$。' : '餘式已經告訴你了，不用做長除法。', '把讓除式等於 $0$ 的那個數代進去，得到的值就是餘式。', `代進去會得到 ${me(poly([pow, Number(c0.n)], 'k'), qText(v))}，解出 $k$。`, '代進去之後，是一個只有 $k$ 的一次方程式。'),
      steps: [S(`${me(d, 0)} 時 $x=${p.s}$，代進去整理成 $k$ 的方程式`, first, v.n === 0n ? '因式定理：代進去等於 $0$，就代表可以整除。' : '餘式定理：代進去的值就是餘式。', 'order-ops'), S(`解出 $k=${K}$`, thenEq(first, 'k', `${K}`), '一次方程式，兩邊做同一件事。', 'linear-eq')],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level < 3) {
      // f(x)−餘式 要能被除式整除：在除式的根上值是 0（用 Horner 重算）。
      const x = q(p.s, p.p);
      return qEq(p.cs.reduce<Q>((s, k) => qAdd(qMul(s, x), q(k)), q(0)), v);
    }
    const h = (ks: readonly Q[]): Q => ks.reduce<Q>((s, k) => qAdd(qMul(s, q(p.s)), k), q(0));
    return qEq(h(p.cs.map((k, i) => (i === p.k ? v : q(k)))), h(p.cs.map((k) => q(k))));
  },
});

interface Di {
  d: number[];
  quo: number[];
  r: number[];
}
const whole = (p: Di): number[] => {
  const f = mul(p.d, p.quo);
  p.r.forEach((c, i) => (f[f.length - p.r.length + i]! += c));
  return f;
};
/** 用商的第一項乘回去、相減之後剩下的式子。 */
const firstSub = (p: Di): string => {
  const lead = mul(p.d, [p.quo[0]!, ...Array.from({ length: p.quo.length - 1 }, () => 0)]);
  return poly(whole(p).map((c, i) => c - (lead[i] ?? 0)));
};
const diWrong = (p: Di, level: number): DraftOption[] => {
  if (level === 3) {
    const [a, b] = p.r as [number, number];
    const ok = m(poly([a, b]));
    return [W(m(poly([-a, -b])), '最後一次相減時，正負號反了。', 'calculation', 'integers'), W(m(poly([a, -b])), '常數項相減時正負號看錯了。', 'calculation', 'integers'), W(m(poly([-a, b])), '$x$ 項相減時正負號看錯了。', 'calculation', 'integers'), W(m(poly(p.quo)), '這是商，題目問的是餘式。', 'misread'), W(m(poly([a + p.quo.at(-1)!, b])), '最後一次的乘法漏乘了一項。', 'calculation', 'algebra-expr')].filter((w, i, l) => w.text !== ok && l.findIndex((x) => x.text === w.text) === i);
  }
  const ok = m(poly(p.quo));
  const s = -p.d[1]!;
  const bad = p.quo.map((c, i) => (i === 0 ? c : -c));
  // 綜合除法用錯正負號時會得到的商。
  const f = whole(p);
  const syn: number[] = [];
  f.slice(0, -1).forEach((c, i) => syn.push(c + (i ? syn[i - 1]! * -s : 0)));
  const skip = f.filter((c) => c !== 0);
  const syn2: number[] = [];
  skip.slice(0, -1).forEach((c, i) => syn2.push(c + (i ? syn2[i - 1]! * s : 0)));
  return [
    ...(syn2.length === p.quo.length ? [] : [W(m(poly(syn2)), '被除式缺了一項，沒有補 $0$，後面的係數就全部錯位了。')]),
    W(m(poly(syn)), `除式是 ${m(poly(p.d))}，要用 $${s}$ 去算，正負號用反了。`),
    W(m(poly(bad)), '每次相減時，正負號沒有變過來。', 'calculation', 'integers'),
    W(m(poly(p.quo.map((c, i) => (i === p.quo.length - 1 ? -c : c)))), '最後一項的正負號反了。把商乘回除式檢查。', 'calculation', 'integers'),
    W(m(poly(p.quo.map((c, i) => (i === 1 ? c + 1 : c)))), '中間有一次相減算錯了。把商乘回除式檢查。', 'calculation', 'integers'),
  ].filter((w, i, l) => w.text !== ok && l.findIndex((x) => x.text === w.text) === i);
};
/** 只有一個數就不加括號。 */
const wrap = (s: string): string => (/^\d+$/.test(s) ? s : `(${s})`);
const division = defineGenerator<Di>({
  skill: SKILL,
  family: 'division',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const s = r.nonzero(-4, 5);
    let p: Di;
    if (level === 1) p = { d: [1, -s], quo: [r.int(1, 4), r.nonzero(-8, 8)], r: [r.nonzero(-9, 9)] };
    else if (level === 2) {
      p = { d: [1, -s], quo: [r.int(1, 3), r.int(-6, 6), r.nonzero(-8, 8)], r: [r.nonzero(-9, 9)] };
      // 讓被除式缺一項。
      if (r.next() < 0.7) p.quo[1] = p.quo[0]! * s;
    } else p = { d: [1, r.int(-3, 3), r.nonzero(-5, 5)], quo: [r.int(1, 3), r.nonzero(-5, 5)], r: [r.nonzero(-6, 6), r.nonzero(-9, 9)] };
    const f = whole(p);
    if (f.some((c) => Math.abs(c) > 60) || (level === 2 && f.filter((c) => c === 0).length > 1) || f.at(-1) === 0 || (level === 1 && f[1] === 0)) return null;
    // 第一次相減的結果如果剛好含有正解的樣子，提示會洩漏答案。
    if (firstSub(p).includes(poly(level === 3 ? p.r : p.quo))) return null;
    return diWrong(p, level).length < 3 ? null : p;
  },
  fallback: (level) => (level === 1 ? { d: [1, -2], quo: [3, 4], r: [5] } : level === 2 ? { d: [1, -2], quo: [1, 2, -3], r: [4] } : { d: [1, 1, -3], quo: [2, -1], r: [4, -5] }),
  build(p, level) {
    const f = whole(p);
    const [F, D, Qs, R] = [poly(f), poly(p.d), poly(p.quo), poly(p.r)];
    const lead = poly([p.quo[0]!, ...Array.from({ length: p.quo.length - 1 }, () => 0)]);
    const sub1 = firstSub(p);
    const ok = level === 3 ? m(R) : m(Qs);
    const miss = f.includes(0);
    return {
      kind: 'single',
      stem: `${m(F)} 除以 ${m(D)}，${level === 3 ? '餘式' : '商式'}是哪一個？`,
      correct: { text: ok, note: '乘回去檢查：除式乘商，再加餘式，要等於被除式。' },
      wrong: diWrong(p, level),
      hints: [miss ? '被除式有沒有缺哪一次的項？缺的要補 $0$。' : '從最高次項開始，一次消掉一項。', `先看 ${m(D)} 的首項乘以什麼，會等於被除式的首項。`, `第一次相減之後剩下 ${m(sub1)}，再重複一次同樣的動作。`],
      steps: [
        S(`商的第一項是 ${m(lead)}，乘回除式再相減`, same(`${F}-${`(${lead})*(${D})`.replace(/\(1\)\*/, '')}`, sub1), miss ? '缺的項補 $0$，每一欄才會對齊。減的時候，每一項都要變號。' : '這樣最高次項就被消掉了。減的時候，每一項都要變號。', 'algebra-expr'),
        S('重複到剩下的次數比除式低為止', same(F, `(${D})*(${Qs})${p.r[0]! < 0 ? '-' : '+'}${wrap(poly(p.r.map((c) => (p.r[0]! < 0 ? -c : c))))}`), '被除式等於除式乘商，再加餘式。'),
        S(`所以${level === 3 ? '餘式' : '商式'}是 ${ok}`, undefined, level === 3 ? '除式是二次，餘式最多一次。' : `餘式是 ${m(R)}。`),
      ],
      seconds: level === 1 ? 60 : 100,
    };
  },
  judge(p, c, level) {
    const f = whole(p);
    const F = poly(f);
    const D = poly(p.d);
    if (level === 3) return sameExpr(`$${c.replace(/\$/g, '')}$`, `(${F})-(${D})*(${poly(p.quo)})`);
    // F − D×候選 要是常數。
    const g = (x: number): Q => evalExpr(`(${F})-(${D})*(${cToSrc(c)})`, { x: q(x) }) as Q;
    return [1, 2, 5, -4, 9].every((x) => qEq(g(x), g(0)));
  },
});
const cToSrc = (c: string): string =>
  c
    .replace(/\$/g, '')
    .replace(/\^\{(\d)\}/g, '^$1')
    .replace(/(\d)x/g, '$1*x');
export const POLY_DIVISION: readonly GeneratorSpec[] = [remainder, division];
