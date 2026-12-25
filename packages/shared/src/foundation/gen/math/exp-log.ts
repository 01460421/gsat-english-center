/** f.math.exp-log 指數與對數的意義。只用以 10 為底的 log（兩卷共同）；其他底數用「幾次方」來問。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qCmp, qDecimal, qDiv, qEq, qMul, qNeg, qPow, qSub, qTex, qText, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { val } from './kit-b';

const SKILL = sid('f.math.exp-log');
const EXP = sid('f.math.exponents');
const EQ = sid('f.math.linear-eq');

interface Same {
  /** 左邊的底數 b＝c^m，右邊＝c^n；指數是 px+s。 */
  c: number;
  m: number;
  n: number;
  p: number;
  s: number;
  x: string;
}
const lin = (p: number, s: number, x = 'x'): string => `${p === 1 ? '' : `${p}*`}${x}${s === 0 ? '' : s > 0 ? `+${s}` : `-${-s}`}`;
const numTex = (c: number, n: number): string => (n >= 0 ? String(c ** n) : `\\dfrac{1}{${c ** -n}}`);
const numExpr = (c: number, n: number): string => (n >= 0 ? String(c ** n) : `1/${c ** -n}`);
const expTex = (p: number, s: number): string => `${p === 1 ? '' : p}x${s === 0 ? '' : s > 0 ? `+${s}` : s}`;
const sameBase = defineGenerator<Same>({
  skill: SKILL,
  family: 'same-base',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const c = r.pick([2, 3, 5, 7, 10]);
    const max = c === 2 ? 10 : c === 3 ? 6 : c === 10 ? 6 : 4;
    if (level === 1) {
      const b = r.int(2, 12);
      const n = r.int(2, b === 2 ? 10 : b === 3 || b === 10 ? 6 : b < 7 ? 4 : b < 10 ? 3 : 2);
      return { c: b, m: 1, n, p: 1, s: 0, x: String(n) };
    }
    if (level === 2) {
      // 負次方，或底數本身是次方（4、8、9、25…）。
      if (r.next() < 0.4) {
        const n = -r.int(2, max);
        return { c, m: 1, n, p: 1, s: 0, x: String(n) };
      }
      const m = r.pick(c === 2 ? [2, 3, 4] : [2]);
      const n = r.nonzero(-max, max);
      return n % m === 0 && r.next() < 0.7 ? null : { c, m, n, p: 1, s: 0, x: qText(q(n, m)) };
    }
    const m = r.pick(c === 2 ? [1, 2, 3] : [1, 2]);
    const p = r.int(1, 3);
    const s = r.nonzero(-5, 5);
    const n = r.nonzero(-max, max, [1, -1]);
    const x = qDiv(qSub(q(n, m), q(s)), q(p));
    return x.n === 0n || x.d > 6n ? null : { c, m, n, p, s, x: qText(x) };
  },
  fallback: (level) => (level === 1 ? { c: 2, m: 1, n: 5, p: 1, s: 0, x: '5' } : level === 2 ? { c: 2, m: 2, n: 3, p: 1, s: 0, x: '3/2' } : { c: 3, m: 2, n: 3, p: 2, s: -1, x: '5/4' }),
  build(p, level) {
    const x = toQ(p.x);
    const base = p.c ** p.m;
    const right = numTex(p.c, p.n);
    const steps: Step[] = [];
    if (p.m > 1) steps.push({ do: `把左邊的底數 $${base}$ 寫成 $${p.c}$ 的次方`, show: val(`${p.c}^${p.m}`, String(base)), why: '兩邊的底數要一樣，才能直接比次方。', skill: EXP });
    steps.push({ do: `右邊也寫成 $${p.c}$ 的次方，是 $${p.c}^{${p.n}}$`, show: val(`${p.c}^${p.n < 0 ? `(${p.n})` : p.n}`, numExpr(p.c, p.n)), why: p.n < 0 ? '分數代表負的次方：$1$ 除以幾個相乘。' : p.n === 1 ? '任何數都是自己的 1 次方。' : `$${p.c}$ 連乘 $${p.n}$ 次，剛好是這個數。`, skill: EXP });
    const inner = lin(p.p, p.s);
    if (level === 1 || (level === 2 && p.m === 1)) steps.push({ do: `底數相同，次方就相等，所以 $x=${p.x}$`, show: val('x', p.x, { at: { x: p.x } }), why: `$${p.c}$ 的次方越大，數就越大，不會有兩個不同的次方得到同一個數。` });
    else {
      const eq = val(p.m === 1 ? inner : p.s === 0 && p.p === 1 ? `${p.m}*x` : `${p.m}*(${inner})`, String(p.n), { at: { x: p.x } });
      steps.push({ do: '底數相同，次方就相等', show: eq, why: p.m > 1 ? `左邊是 $${p.c}$ 的 $${p.m}$ 次方再乘方，次方相乘。` : '只要比次方就好，變成一次方程式。', skill: EXP });
      steps.push({ do: `解出 $x=${qTex(x)}$`, show: val('x', p.x, { at: { x: p.x }, iff: { l: eq.l, op: '=', r: eq.r } }), why: '用解一次方程式的方法，兩邊做同一件事。', skill: EQ });
    }
    const div = (n: Q): Q => qDiv(qSub(n, q(p.s)), q(p.p));
    return {
      kind: 'number',
      stem: `$${base}^{${expTex(p.p, p.s)}}=${right}$，$x$ 等於多少？${x.d === 1n ? '' : '（可以填分數）'}`,
      answer: p.x,
      traps: numberTraps(x, [
        ...(p.m > 1 ? [{ v: div(q(p.n)), note: `只看右邊是 $${p.c}$ 的幾次方，忘了左邊的底數是 $${p.c}^{${p.m}}$，次方要乘 $${p.m}$。`, mistake: 'concept' as const, skill: EXP }] : []),
        ...(p.n < 0 ? [{ v: div(q(-p.n, p.m)), note: '分母裡的次方搬上來要變成負的。正的次方只會越乘越大，不會變成分數。', mistake: 'concept' as const, skill: EXP }] : []),
        ...(p.s !== 0 ? [{ v: qDiv(q(p.n, p.m), q(p.p)), note: `漏掉了次方裡的 $${p.s > 0 ? '+' : ''}${p.s}$。整個次方 $${expTex(p.p, p.s)}$ 才等於右邊的次方。`, mistake: 'careless' as const }, { v: qDiv(qAdd(q(p.n, p.m), q(p.s)), q(p.p)), note: '移項時沒有變號。', mistake: 'concept' as const, skill: EQ }] : []),
        ...(p.n > 1 && level < 3 ? [{ v: q(p.c ** p.n, base), note: '用除的了。次方問的是「連乘幾次」，不是「幾倍」。', mistake: 'concept' as const }] : []),
      ]),
      hints: [
        p.m > 1 ? `$${base}$ 和右邊的數，都可以寫成同一個比較小的數的次方。` : `想一想：右邊的數是幾個 $${p.c}$ 連乘？`,
        p.n < 0 ? '分母裡的次方，寫成負的次方。底數相同時，次方就相等。' : '兩邊寫成同一個底數之後，次方就相等。',
        level === 3 || p.m > 1 ? `兩邊都換成 $${p.c}$ 的次方之後，寫出次方的等式，再解一次方程式。` : `一個一個乘乘看：$${p.c}$、$${p.c ** 2}$、…，數一數乘了幾次${p.n < 0 ? '，再加上負號' : ''}。`,
      ],
      steps,
      seconds: level === 1 ? 25 : level === 2 ? 45 : 80,
    };
  },
  // 把候選值代回原式：兩邊同乘方消掉分母，用整數比較，不用解方程式。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const e = qAdd(qMul(q(p.p), v), q(p.s));
    const k = Number(e.d);
    if (Math.abs(Number(e.n)) > 80 || k > 40) return false;
    return qEq(qPow(q(p.c ** p.m), Number(e.n)), qPow(toQ(numExpr(p.c, p.n)), k));
  },
});

interface Log {
  /** 第 1 級：10^k；第 2 級：已知 log a，求 log(a×10^k)；第 3 級：base^n 是幾位數。 */
  k: number;
  a?: number;
  given?: string;
  n?: number;
  ask?: 'log' | 'number' | 'pair';
  /** pair：log 10^k ± log 10^j。 */
  j?: number;
  minus?: boolean;
}
const LOGS: Readonly<Record<number, string>> = { 2: '0.3010', 3: '0.4771', 5: '0.6990', 6: '0.7782', 7: '0.8451' };
const ten = (k: number): string => (k >= 0 ? `1${'0'.repeat(k)}` : `0.${'0'.repeat(-k - 1)}1`);
const shift = (a: number, k: number): string => qDecimal(qMul(q(a), qPow(q(10), k)), 12)!;
const commonLog = defineGenerator<Log>({
  skill: SKILL,
  family: 'common-log',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const ask = r.pick(['log', 'number', 'pair', 'pair'] as const);
      if (ask !== 'pair') return { k: r.nonzero(-5, 7, [1]), ask };
      const [k, j] = [r.nonzero(-3, 6), r.nonzero(-3, 6)];
      return k === j ? null : { k, j, ask, minus: r.next() < 0.5 };
    }
    if (level === 2) {
      const a = r.pick([2, 3, 5, 6, 7]);
      return { k: r.nonzero(-5, 6), a, given: LOGS[a]! };
    }
    const a = r.pick([2, 3, 7]);
    const n = r.int(12, a === 2 ? 200 : 100);
    const v = qMul(q(n), toQ(LOGS[a]!));
    const frac = Number(v.n % v.d) / Number(v.d);
    // 小數部分太靠近 0 或 1 時，四位小數的近似值不夠準，就不考。
    return n % 10 === 0 || (frac > 0.05 && frac < 0.95) ? { k: Number(v.n / v.d), a, given: LOGS[a]!, n } : null;
  },
  fallback: (level) => (level === 1 ? { k: 3, ask: 'log' } : level === 2 ? { k: 2, a: 3, given: '0.4771' } : { k: 6, a: 2, given: '0.3010', n: 20 }),
  build(p, level) {
    if (level === 1 && p.ask === 'pair') {
      const j = p.j!;
      const [N, M] = [ten(p.k), ten(j)];
      const op = p.minus ? '-' : '+';
      const ans = p.minus ? p.k - j : p.k + j;
      const say = (x: number): string => (x < 0 ? `(${x})` : String(x));
      return {
        kind: 'number',
        stem: `$\\log ${N}${op}\\log ${M}$ 等於多少？（$\\log$ 是以 $10$ 為底的對數）`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(p.k * j), note: `把兩個次方相乘了。題目是把兩個對數${p.minus ? '相減' : '相加'}。`, mistake: 'concept' },
          { v: q(p.minus ? p.k + j : p.k - j), note: `題目是${p.minus ? '相減' : '相加'}，看反了。`, mistake: 'misread' },
          { v: q(p.minus ? Math.abs(p.k) - Math.abs(j) : Math.abs(p.k) + Math.abs(j)), note: '比 $1$ 小的數，對數是負的，負號要留著。', mistake: 'concept' },
        ]),
        hints: ['兩個對數分開看，各自問：「$10$ 的幾次方會等於這個數？」', `先求出 $\\log ${N}$ 和 $\\log ${M}$，再${p.minus ? '相減' : '相加'}。`, `$\\log ${N}$ 的值是 $${p.k}$，另一個照做。`],
        steps: [
          { do: `$10$ 的 $${p.k}$ 次方是 $${N}$`, show: val(`log(${N})`, String(p.k)), why: '對數問的就是「幾次方」。', skill: EXP },
          { do: `$10$ 的 $${j}$ 次方是 $${M}$`, show: val(`log(${M})`, String(j)), why: j < 0 ? '比 $1$ 小的數，次方是負的。' : '數一數 $1$ 後面有幾個 $0$。', skill: EXP },
          { do: `兩個${p.minus ? '相減' : '相加'}，得到 $${ans}$`, show: val(`${p.k}${op}${say(j)}`, String(ans)), why: `對數${p.minus ? '相減' : '相加'}，只是把兩個次方${p.minus ? '相減' : '相加'}。`, skill: sid('f.math.integers') },
        ],
        seconds: 35,
      };
    }
    if (level === 1) {
      const N = ten(p.k);
      const back = p.ask === 'number';
      const ans = back ? toQ(N) : q(p.k);
      return {
        kind: 'number',
        stem: back ? `$\\log x=${p.k}$，$x$ 等於多少？（$\\log$ 是以 $10$ 為底的對數）` : `$\\log ${N}$ 等於多少？（$\\log$ 是以 $10$ 為底的對數）`,
        answer: back ? N : String(p.k),
        traps: numberTraps(ans, [
          ...(back
            ? [
                { v: q(10 * p.k), note: `算成 $10$ 乘以 $${p.k}$ 了。$\\log x=${p.k}$ 說的是 $10$ 的 $${p.k}$ **次方**。`, mistake: 'concept' as const },
                { v: toQ(ten(-p.k)), note: '次方的正負看反了。正的次方是大於 $1$ 的數，負的次方是小於 $1$ 的正數。', mistake: 'concept' as const, skill: EXP },
                { v: p.k < 0 ? qNeg(toQ(N)) : null, note: '負的次方不會讓答案變成負數，只會變成很小的正數。', mistake: 'concept' as const, skill: EXP },
              ]
            : [
                { v: q(-p.k), note: '正負號反了。大於 $1$ 的數，對數是正的；$0$ 和 $1$ 之間的數，對數是負的。', mistake: 'concept' as const },
                { v: q(p.k > 0 ? p.k + 1 : p.k + 1), note: p.k > 0 ? '數成幾位數了。要數的是 $10$ 連乘幾次，也就是後面有幾個 $0$。' : '少數了一位。$0.1$ 是 $10^{-1}$，從這裡開始數。', mistake: 'calculation' as const },
                { v: qMul(toQ(N), q(1, 10)), note: '算成除以 $10$ 了。對數問的是「$10$ 的幾次方」。', mistake: 'concept' as const },
              ]),
        ]),
        hints: ['$\\log$ 問的是：「$10$ 的幾次方會等於這個數？」', back ? '把它改寫成 $10$ 的次方，再把數寫出來。' : p.k > 0 ? '數一數這個數裡有幾個 $0$。' : '先寫成分數，分母是 $10$ 的幾次方？', back ? `要算的就是 $10^{${p.k}}$。` : `要填的是 $10^{\\square}=${N}$ 的那個空格。`],
        steps: [
          { do: back ? `把對數改寫成指數：$x=10^{${p.k}}$` : `問自己：$10$ 的幾次方是 $${N}$？`, why: '「$\\log N=k$」和「$10^k=N$」說的是同一件事。' },
          { do: back ? `所以 $x=${N}$` : `因為 $10^{${p.k}}=${N}$，所以答案是 $${p.k}$`, show: back ? val(`10^${p.k < 0 ? `(${p.k})` : p.k}`, N) : val(`log(${N})`, String(p.k)), why: p.k > 0 ? `$${p.k}$ 個 $10$ 連乘，$1$ 後面有 $${p.k}$ 個 $0$。` : `負的次方是 $1$ 除以 $10^{${-p.k}}$。`, skill: EXP },
        ],
        seconds: 25,
      };
    }
    const a = p.a!;
    const la = toQ(p.given!);
    if (level === 2) {
      const N = shift(a, p.k);
      const ans = qAdd(la, q(p.k));
      const dec = qDecimal(ans, 4)!;
      return {
        kind: 'number',
        stem: `已知 $\\log ${a}\\approx ${p.given}$。$\\log ${N}$ 大約是多少？（寫到小數第四位）`,
        answer: dec,
        traps: numberTraps(ans, [
          { v: qSub(la, q(p.k)), note: `方向反了。$${N}$ 比 $${a}$ ${p.k > 0 ? '大，對數也要變大' : '小，對數也要變小'}。`, mistake: 'concept' },
          { v: qMul(la, qPow(q(10), p.k)), note: '數乘 $10$，對數不是跟著乘 $10$，而是加 $1$。', mistake: 'concept' },
          { v: qMul(la, q(p.k)), note: `把加 $${p.k}$ 做成乘 $${p.k}$ 了。`.replace(/加 \$-(\d+)\$/, '減 $$$1$$'), mistake: 'concept' },
        ]),
        hints: [`先看 $${N}$ 是 $${a}$ 的幾倍。`, '數每乘一次 $10$，次方就多 $1$，所以對數加 $1$；每除一次 $10$，對數就減 $1$。', `$${N}$ 是 $${a}$ 乘以 $10^{${p.k}}$，把 $${p.given}$ 和 $${p.k}$ 合起來。`],
        steps: [
          { do: `把 $${N}$ 寫成 $${a}$ 乘以 $10$ 的次方`, show: val(`${a}*10^${p.k < 0 ? `(${p.k})` : p.k}`, N), why: '只差 $10$ 的幾次方，前面的數字相同。', skill: EXP },
          { do: `$${a}$ 大約是 $10^{${p.given}}$，再乘 $10^{${p.k}}$，次方相加，得到 $${dec}$`, show: val(`${p.given}${p.k < 0 ? '-' : '+'}${Math.abs(p.k)}`, dec), why: '同底數相乘，次方相加，所以對數也是相加。', skill: EXP },
        ],
        seconds: 45,
      };
    }
    const n = p.n!;
    const v = qMul(q(n), la);
    const dec = qDecimal(v, 4)!;
    return {
      kind: 'number',
      stem: `已知 $\\log ${a}\\approx ${p.given}$。$${a}^{${n}}$ 乘開來是幾位數？`,
      answer: String(p.k + 1),
      traps: numberTraps(q(p.k + 1), [
        { v: q(p.k), note: `$10^{${p.k}}$ 是 $1$ 後面 $${p.k}$ 個 $0$，本身就有 $${p.k + 1}$ 位。位數要比次方的整數部分多 $1$。`, mistake: 'concept' },
        { v: q(p.k + 2), note: '多加了一次 $1$。次方的整數部分加 $1$ 就是位數。', mistake: 'calculation' },
        { v: q(n), note: `$${n}$ 是連乘的次數，不是位數。`, mistake: 'misread' },
        { v: q(n * a), note: `算成 $${a}$ 乘以 $${n}$ 了。`, mistake: 'concept', skill: EXP },
      ]),
      hints: ['想把它換成 $10$ 的次方，看看落在哪兩個整數次方之間。', `$${a}$ 大約是 $10^{${p.given}}$，再乘方 $${n}$ 次，次方相乘。`, `算出來大約是 $10^{${dec}}$。想一想 $10^{1}$ 是幾位數、$10^{2}$ 是幾位數，找出規律。`],
      steps: [
        { do: `換成 $10$ 的次方：$${a}^{${n}}$ 大約是 $10^{${dec}}$`, show: val(`${n}*${p.given}`, dec), why: '次方的次方，次方相乘。', skill: EXP },
        { do: `次方在 $${p.k}$ 和 $${p.k + 1}$ 之間，所以這個數在 $10^{${p.k}}$ 和 $10^{${p.k + 1}}$ 之間`, show: { l: dec, op: '<', r: String(p.k + 1) }, why: `$10^{${p.k}}$ 是最小的 $${p.k + 1}$ 位數，$10^{${p.k + 1}}$ 就多一位了。` },
        { do: `所以是 $${p.k + 1}$ 位數`, show: val(`${p.k}+1`, String(p.k + 1)), why: '位數等於次方的整數部分加 $1$。' },
      ],
      seconds: 80,
    };
  },
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    // 對數相加＝裡面相乘：10^候選值 要等於 N×M（或 N÷M）。
    if (p.ask === 'pair') return v.d === 1n && Math.abs(Number(v.n)) < 60 && qEq(qPow(q(10), Number(v.n)), (p.minus ? qDiv : qMul)(toQ(ten(p.k)), toQ(ten(p.j!))));
    if (level === 1) return p.ask === 'number' ? qEq(qMul(v, qPow(q(10), 8 - p.k)), qPow(q(10), 8)) : v.d === 1n && Math.abs(Number(v.n)) < 60 && qEq(qPow(q(10), Number(v.n)), toQ(ten(p.k)));
    // 真的乘開來數位數。
    if (level === 3) return qEq(v, q(String(BigInt(p.a!) ** BigInt(p.n!)).length));
    return Math.abs(Number(v.n) / Number(v.d) - Math.log10(Number(shift(p.a!, p.k)))) < 0.0001;
  },
});

interface Growth {
  thing: number;
  a: number;
  /** 每 t 單位時間乘 r。 */
  r: string;
  t: number;
  n: number;
  /** 第 3 級：第二次觀察在幾個週期之後。 */
  gap?: number;
}
const THINGS = [
  { what: '一種細菌', unit: '隻', time: '小時', verb: '數量' },
  { what: '一池浮萍', unit: '平方公尺', time: '天', verb: '面積' },
  { what: '一個影片', unit: '次', time: '天', verb: '觀看次數' },
  { what: '一種放射性物質', unit: '毫克', time: '年', verb: '質量' },
  { what: '身體裡的某種藥物', unit: '毫克', time: '小時', verb: '含量' },
] as const;
const times = (r: Q): string => (qEq(r, q(1, 2)) ? '變成原來的一半' : r.d !== 1n ? `變成原來的 $${qTex(r)}$` : `變成原來的 $${qText(r)}$ 倍`);
const growth = defineGenerator<Growth>({
  skill: SKILL,
  family: 'growth',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const thing = r.int(0, THINGS.length - 1);
    const down = thing >= 3;
    const rate = down ? q(1, r.pick([2, 2, 3])) : q(r.pick([2, 2, 3, 4]));
    const t = r.int(level === 1 ? 1 : 2, 8);
    const n = r.int(level === 1 ? 2 : 3, 5);
    const base = Number(down ? rate.d : rate.n);
    const unit = r.int(1, 12) * (level === 1 ? 10 : 5);
    // 遞減時先選最後的量再往回乘，才會一路整除。
    const a = down ? unit * base ** n : unit;
    if (a > 20000 || unit * base ** n > 60000) return null;
    return { thing, a, r: qText(rate), t, n, ...(level === 3 && { gap: r.int(1, n - 1) }) };
  },
  fallback: (level) => ({ thing: 0, a: 50, r: '2', t: 3, n: 4, ...(level === 3 && { gap: 2 }) }),
  build(p, level) {
    const it = THINGS[p.thing]!;
    const r = toQ(p.r);
    const at = (k: number): Q => qMul(q(p.a), qPow(r, k));
    const end = at(p.n);
    const T = p.t * p.n;
    const power = `${r.d === 1n ? p.r : `(${p.r})`}^`;
    const rule = `每過 $${p.t}$ ${it.time}，${it.verb}就${times(r)}`;
    if (level === 1)
      return {
        kind: 'number',
        stem: `${it.what}現在的${it.verb}是 $${p.a}$ ${it.unit}，${rule}。$${T}$ ${it.time}後，${it.verb}是多少${it.unit}？`,
        answer: qText(end),
        traps: numberTraps(end, [
          { v: qMul(q(p.a), qMul(r, q(p.n))), note: `用「倍數乘以次數」算了。每一次都是從**變過之後**的量再乘，所以是連乘 $${p.n}$ 次。`, mistake: 'concept' },
          { v: at(p.n - 1), note: '少乘了一次。', mistake: 'calculation' },
          { v: at(p.n + 1), note: '多乘了一次。', mistake: 'calculation' },
          { v: at(1), note: '只變了一次。先算這段時間裡一共變了幾次。', mistake: 'misread' },
        ]),
        hints: [`先算 $${T}$ ${it.time}裡面有幾個 $${p.t}$ ${it.time}。`, '每過一段時間，就在前一次的結果上再乘一次同樣的倍數。', `一共變 $${p.n}$ 次，所以要乘 $${p.n}$ 次 $${qTex(r)}$。`],
        steps: [
          { do: `一共變了 $${p.n}$ 次`, show: val(`${T}/${p.t}`, String(p.n)), why: '總時間除以變一次要的時間。' },
          { do: `從 $${p.a}$ 開始連乘 $${p.n}$ 次，得到 $${qText(end)}$`, show: val(`${p.a}*${power}${p.n}`, qText(end)), why: '重複乘同一個倍數，就是次方。', skill: EXP },
        ],
        seconds: 40,
      };
    if (level === 2)
      return {
        kind: 'number',
        stem: `${it.what}現在的${it.verb}是 $${p.a}$ ${it.unit}，${rule}。要經過多少${it.time}，才會是 $${qText(end)}$ ${it.unit}？`,
        answer: String(T),
        traps: numberTraps(q(T), [
          { v: q(p.n), note: `$${p.n}$ 是變的次數。每一次要 $${p.t}$ ${it.time}，還要再乘。`, mistake: 'misread' },
          { v: q(p.t * (p.n - 1)), note: '次數少數了一次。', mistake: 'calculation' },
          { v: q(p.t * (p.n + 1)), note: '次數多數了一次。', mistake: 'calculation' },
          { v: r.d === 1n ? qMul(qDiv(q(r.n ** BigInt(p.n)), r), q(p.t)) : null, note: `用總倍數除以 $${qText(r)}$ 了。要找的是 $${qText(r)}$ **連乘幾次**，不是幾倍。`, mistake: 'concept' },
        ]),
        hints: ['先看後來的量是現在的幾倍。', `再看這個倍數是幾個 $${qTex(r)}$ 連乘出來的。`, `算出變了幾次之後，每一次要 $${p.t}$ ${it.time}。`],
        steps: [
          { do: '算出一共變成原來的幾倍', show: val(`${qText(end)}/${p.a}`, qText(qPow(r, p.n))), why: '把現在的量除掉，只看倍數。' },
          { do: `這是 $${qTex(r)}$ 連乘 $${p.n}$ 次`, show: val(`${power}${p.n}`, qText(qPow(r, p.n))), why: '問「幾次方」，就是對數的想法。', skill: EXP },
          { do: `每次 $${p.t}$ ${it.time}，一共 $${T}$ ${it.time}`, show: val(`${p.n}*${p.t}`, String(T)), why: '次數乘以每一次要的時間。' },
        ],
        seconds: 55,
      };
    const g = p.gap!;
    const [t1, t2] = [p.t * g, T];
    const between = p.n - g;
    const ratio = qPow(r, between);
    return {
      kind: 'number',
      stem: `${it.what}的${it.verb}，每過 $${p.t}$ ${it.time}都乘上同一個倍數。從開始觀察算起，第 $${t1}$ ${it.time}是 $${qText(at(g))}$ ${it.unit}，第 $${t2}$ ${it.time}是 $${qText(end)}$ ${it.unit}。開始時是多少${it.unit}？`,
      answer: String(p.a),
      traps: numberTraps(q(p.a), [
        { v: qSub(at(g), qMul(qDiv(qSub(end, at(g)), q(between)), q(g))), note: '當成每次**加**一樣多了。題目說的是每次**乘**同一個倍數。', mistake: 'concept' },
        { v: at(g - 1), note: g === 1 ? '還沒往回推。' : '往回推的次數不夠，還沒推到開始的時候。', mistake: 'calculation' },
        { v: qDiv(at(g), ratio), note: `把兩次觀察之間的總倍數，當成一個 $${p.t}$ ${it.time}的倍數用了。`, mistake: 'concept' },
        { v: at(2 * g), note: '方向反了。要往前推回開始的時候，是用除的。', mistake: 'misread' },
      ]),
      hints: [`先比較兩次觀察：中間隔了幾個 $${p.t}$ ${it.time}？`, '總倍數是「每一次的倍數」連乘出來的，先找出每一次的倍數。', `每過 $${p.t}$ ${it.time}乘 $${qTex(r)}$。從第 $${t1}$ ${it.time}往回推，要除回去 $${g}$ 次。`],
      steps: [
        { do: `兩次觀察中間隔了 $${between}$ 個 $${p.t}$ ${it.time}`, show: val(`(${t2}-${t1})/${p.t}`, String(between)), why: '時間差除以變一次要的時間。' },
        { do: '算出這段時間的總倍數', show: val(`${qText(end)}/${qText(at(g))}`, qText(ratio)), why: '後來的量除以原來的量。' },
        ...(between > 1 ? [{ do: `每一次的倍數是 $${qTex(r)}$`, show: val(`${power}${between}`, qText(ratio)), why: `$${between}$ 次連乘得到總倍數。`, skill: EXP }] : []),
        { do: `從第 $${t1}$ ${it.time}往回推 $${g}$ 次，開始時是 $${p.a}$ ${it.unit}`, show: val(`${qText(at(g))}/${power}${g}`, String(p.a)), why: '往後是乘，往前就是除。' },
      ],
      seconds: 100,
    };
  },
  // 從候選值開始一段一段模擬，看會不會走到題目給的數字。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const r = toQ(p.r);
    const run = (from: Q, k: number): Q => Array.from({ length: k }).reduce<Q>((x) => qMul(x, r), from);
    const end = run(q(p.a), p.n);
    if (level === 1) return qEq(v, end);
    if (level === 2) return v.d === 1n && v.n > 0n && Number(v.n) % p.t === 0 && Number(v.n) / p.t < 60 && qEq(run(q(p.a), Number(v.n) / p.t), end);
    return qCmp(v, q(0)) > 0 && qEq(run(v, p.gap!), run(q(p.a), p.gap!)) && qEq(run(v, p.n), end);
  },
});

export const EXP_LOG: readonly GeneratorSpec[] = [sameBase, commonLog, growth];
