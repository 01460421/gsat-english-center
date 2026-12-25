/** f.math.exponents 指數律與科學記號。judge 把次方真的乘開來比，不用指數律。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qDecimal, qDiv, qEq, qMul, qNum, qPow, qText, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, hints, isValue, m, mq, par } from './kit-a';

const SKILL = sid('f.math.exponents');

interface Law {
  a: number;
  m: number;
  n: number;
  k: number;
  /** 第 1、2 級：乘或除；第 3 級固定。 */
  op: '*' | '/';
}
const pw = (a: number, e: number): string => `${a}^${par(e)}`;
const lawText = (p: Law, level: number): string => {
  if (level === 1) return p.op === '*' ? `${pw(p.a, p.m)}*${pw(p.a, p.n)}` : `${pw(p.a, p.m)}/${pw(p.a, p.n)}`;
  if (level === 2) return p.op === '*' ? `(${pw(p.a, p.m)})^${par(p.n)}*${pw(p.a, p.k)}` : `(${pw(p.a, p.m)})^${par(p.n)}/${pw(p.a, p.k)}`;
  return `${pw(p.a * p.a, p.m)}*${pw(p.a ** 3, p.n)}/${pw(p.a, p.k)}`;
};
const lawExp = (p: Law, level: number): number => (level === 1 ? (p.op === '*' ? p.m + p.n : p.m - p.n) : level === 2 ? p.m * p.n + (p.op === '*' ? p.k : -p.k) : 2 * p.m + 3 * p.n - p.k);
const laws = defineGenerator<Law>({
  skill: SKILL,
  family: 'laws',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const op = r.pick(['*', '/'] as const);
    const p: Law =
      level === 1
        ? { a: r.pick([2, 3, 5, 6, 7, 10, 11, 13]), m: r.int(2, 12), n: r.int(2, 9), k: 0, op }
        : level === 2
          ? { a: r.pick([2, 3, 5, 7, 10]), m: r.nonzero(-4, 6, [1]), n: r.int(2, 5), k: r.nonzero(-7, 9), op }
          : { a: r.pick([2, 3, 5]), m: r.nonzero(-5, 7, [1]), n: r.nonzero(-3, 5, [1]), k: r.nonzero(-6, 12, [1]), op: '/' };
    const e = lawExp(p, level);
    if (e === 0 || e === 1 || (level === 1 && (e < 2 || p.m === p.n))) return null;
    if (level > 1 && p.k === 1) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 2, m: 5, n: 3, k: 0, op: '*' } : level === 2 ? { a: 3, m: 4, n: 2, k: 5, op: '/' } : { a: 2, m: 3, n: 2, k: 4, op: '/' }),
  build(p, level) {
    const src = lawText(p, level);
    const e = lawExp(p, level);
    const stem = `${m(src)} 可以寫成 $${p.a}^{\\,\\square}$，$\\square$ 是多少？`;
    if (level === 1) {
      const mul = p.op === '*';
      return {
        kind: 'number',
        stem,
        answer: `${e}`,
        traps: numberTraps(q(e), [
          T(mul ? p.m * p.n : q(p.m, p.n), mul ? '相乘時指數是相**加**。指數相乘是「次方再次方」才用的。' : '相除時指數是相**減**，不是指數也跟著相除。'),
          T(mul ? p.m - p.n : p.m + p.n, mul ? '相乘是個數變多，指數要加，不是減。' : '相除是約掉一些，指數要減，不是加。'),
          T(p.m, `還沒有處理第二個 ${m(pw(p.a, p.n))}。`, 'careless'),
        ]),
        hints: hints(`${e}`, `底數都是 $${p.a}$，只要數一共有幾個 $${p.a}$ 相乘。`, mul ? `$${p.m}$ 個 $${p.a}$，再乘上 $${p.n}$ 個 $${p.a}$。` : `上面有 $${p.m}$ 個 $${p.a}$，下面有 $${p.n}$ 個 $${p.a}$，可以互相約掉。`, mul ? '同底數相乘，指數相加。' : '同底數相除，指數相減。', '底數不動，只算指數。'),
        steps: [S(mul ? `$${p.m}$ 個 $${p.a}$ 和 $${p.n}$ 個 $${p.a}$ 乘在一起` : `約掉 $${p.n}$ 個 $${p.a}$`, eq(mul ? `${p.m}+${p.n}` : `${p.m}-${p.n}`, `${e}`), mul ? '同底數相乘，個數相加。' : '同底數相除，上下可以約掉一樣多個。'), S(`所以指數是 $${e}$`, eq(src, pw(p.a, e)), '底數從頭到尾沒有變。')],
        seconds: 30,
      };
    }
    if (level === 2) {
      const mn = p.m * p.n;
      const mid = p.op === '*' ? `${pw(p.a, mn)}*${pw(p.a, p.k)}` : `${pw(p.a, mn)}/${pw(p.a, p.k)}`;
      return {
        kind: 'number',
        stem,
        answer: `${e}`,
        traps: numberTraps(q(e), [
          T(p.m + p.n + (p.op === '*' ? p.k : -p.k), `$(a^m)^n$ 是把 $a^m$ 乘 $n$ 次，指數要相**乘**，不是相加。`),
          T(p.op === '*' ? mn - p.k : mn + p.k, p.op === '*' ? '相乘時指數相加，這裡變成相減了。' : p.k < 0 ? '減去負的指數會變成加，再看一次符號。' : '相除時指數相減，這裡變成相加了。', 'calculation', p.k < 0 ? 'integers' : undefined),
          T(p.op === '*' ? mn * p.k : null, '最後的相乘要把指數相加，不是再乘一次。'),
          T(mn, `只處理了括號，還沒處理 ${m(pw(p.a, p.k))}。`, 'careless'),
        ]),
        hints: hints(`${e}`, '先處理括號外面的次方。', '次方再次方，指數相乘；同底數相乘或相除，指數相加或相減。', `括號處理完是 ${m(mid)}。`, '括號處理完，剩下同底數的乘除。'),
        steps: [S('次方再次方，指數相乘', eq(`(${pw(p.a, p.m)})^${par(p.n)}`, pw(p.a, mn)), `把 ${m(pw(p.a, p.m))} 乘 $${p.n}$ 次，指數加了 $${p.n}$ 次，就是乘以 $${p.n}$。`), S(`${p.op === '*' ? '相乘，指數相加' : '相除，指數相減'}，得到 $${e}$`, eq(`${mn}${p.op === '*' ? '+' : '-'}${par(p.k)}`, `${e}`), '負的指數也照同一條規則算。', 'integers')],
        seconds: 50,
      };
    }
    const [A, B] = [p.a * p.a, p.a ** 3];
    return {
      kind: 'number',
      stem,
      answer: `${e}`,
      traps: numberTraps(q(e), [
        T(p.m + p.n - p.k, `$${A}$ 和 $${B}$ 的底數不是 $${p.a}$，要先改寫成 $${p.a}^2$、$${p.a}^3$，指數才能合在一起。`),
        T(2 * p.m + 3 * p.n + p.k, p.k < 0 ? '分母的指數是負的，減去負數會變成加上它的相反數。' : '除以一個次方，指數要減。', 'calculation', 'integers'),
        T(2 + p.m + 3 + p.n - p.k, '次方再次方，指數要相乘，不是相加。'),
        T(2 * p.m + 3 * p.n, '分母還沒有處理。', 'careless'),
      ]),
      hints: hints(`${e}`, `三個底數不同，但都和 $${p.a}$ 有關。`, `$${A}$ 是 $${p.a}$ 的二次方，$${B}$ 是 $${p.a}$ 的三次方。底數一樣，才能用指數律。`, `改寫後的指數依序是 $${2 * p.m}$、$${3 * p.n}$，分母是 $${p.k}$。`, '改寫成同一個底數之後，指數乘的相加、除的相減。'),
      steps: [
        S(`把 $${A}$、$${B}$ 換成 $${p.a}$ 的次方`, eq(`${pw(A, p.m)}*${pw(B, p.n)}`, `${pw(p.a, 2 * p.m)}*${pw(p.a, 3 * p.n)}`), '次方再次方，指數相乘。'),
        S(`乘的相加、除的相減，得到 $${e}$`, eq(`${2 * p.m}+${par(3 * p.n)}-${par(p.k)}`, `${e}`), '底數都一樣了，只要算指數。', 'integers'),
      ],
      seconds: 75,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.d !== 1n || v.n > 200n || v.n < -200n) return false;
    return isValue(qText(qPow(q(p.a), Number(v.n))), lawText(p, level));
  },
});

interface Neg {
  a: number;
  b: number;
  n: number;
  c: number;
  k: number;
}
const negText = (p: Neg, level: number): string => (level === 1 ? pw(p.a, p.n) : level === 2 ? `(${p.a}/${p.b})^${par(p.n)}` : `${pw(p.a, p.n)}*${pw(p.c, p.k)}`);
const negative = defineGenerator<Neg>({
  skill: SKILL,
  family: 'negative',
  version: 1,
  source: 'calc',
  draw(r, level) {
    let p: Neg;
    if (level === 1) p = { a: r.int(2, 30), b: 1, n: -r.int(1, 5), c: 1, k: 0 };
    else if (level === 2) p = { a: r.int(1, 12), b: r.int(2, 12), n: -r.int(1, 3), c: 1, k: 0 };
    else p = { a: r.int(2, 10), b: 1, n: -r.int(1, 3), c: r.int(2, 12), k: r.pick([0, 1, 2, 2, 3]) };
    const v = level === 2 ? qPow(q(p.a, p.b), p.n) : qMul(qPow(q(p.a), p.n), qPow(q(p.c), p.k));
    if (v.d > 1000n || v.n > 1000n || (level === 2 && (p.a === p.b || q(p.a, p.b).d !== BigInt(p.b))) || (level === 3 && (p.a === p.c || (p.k > 0 && q(p.c, p.a).d === BigInt(p.a))))) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 2, b: 1, n: -3, c: 1, k: 0 } : level === 2 ? { a: 2, b: 3, n: -2, c: 1, k: 0 } : { a: 2, b: 1, n: -2, c: 6, k: 2 }),
  build(p, level) {
    const src = negText(p, level);
    const N = -p.n;
    const base = level === 2 ? q(p.a, p.b) : q(p.a);
    const v1 = qPow(base, p.n);
    const v2 = qPow(q(p.c), p.k);
    const ans = level === 3 ? qMul(v1, v2) : v1;
    const flip = `和${level === 1 ? ` $${p.a}$ ` : '原來的分數'}相乘，剛好是 $1$，所以它們互為倒數。`;
    const steps =
      level < 3 && N === 1
        ? [S(`指數是 $-1$，就是倒數，得到 ${mq(ans)}`, eq(src, qText(ans)), `檢查：${flip}`, 'fractions')]
        : level === 1
          ? [S('負的指數代表倒數', eq(src, `1/${pw(p.a, N)}`), `指數每少 $1$，就再除以一次 $${p.a}$；少到負的，就跑到分母。`), S(`算出分母，得到 ${mq(ans)}`, eq(src, qText(ans)), `檢查：和 ${m(pw(p.a, N))} 相乘，剛好是 $1$。`)]
          : level === 2
            ? [S('負的指數代表倒數：分數上下對調，指數變正', eq(src, `(${p.b}/${p.a})^${N}`), '倒數就是分子分母互換。', 'fractions'), S(`分子、分母各自 $${N}$ 次方，得到 ${mq(ans)}`, eq(`(${p.b}/${p.a})^${N}`, qText(ans)), '分數的次方，上下都要乘。')]
            : [S(`${m(pw(p.a, p.n))} 是倒數${p.k === 0 ? `；${m(pw(p.c, 0))} 是 $1$` : ''}`, eq(src, `(1/${p.a ** N})*${p.c ** p.k}`), p.k === 0 ? '不是 $0$ 的數，$0$ 次方都是 $1$：$a^n\\div a^n$ 一定是 $1$。' : '負的指數只管它自己的底數，不影響另一個數。'), S(`相乘，得到 ${mq(ans)}`, eq(`(1/${p.a ** N})*${p.c ** p.k}`, qText(ans)), '能約分就約分。', 'fractions')];
    return {
      kind: 'number',
      stem: `${m(src)} 的值是多少？${ans.d > 1n ? '答案寫成最簡分數。' : ''}`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        T(level === 3 ? qMul(qPow(q(p.a), N), v2) : qPow(base, N), '負號被忽略了。負的指數要取倒數。'),
        T(qMul(q(-1), level === 3 ? qMul(qPow(q(p.a), N), v2) : qPow(base, N)), '負的**指數**不會讓結果變成負數，它的意思是倒數。'),
        T(level === 1 ? p.a * p.n : level === 2 ? qMul(base, q(p.n)) : null, '次方不是相乘。負的指數要取倒數，再自己乘自己。'),
        T(level === 2 && N > 1 ? q(p.b ** N, p.a) : null, '分母也要一起次方。', 'careless'),
        T(level === 3 && p.k === 0 ? 0 : null, '$0$ 次方是 $1$，不是 $0$。'),
      ]),
      hints: hints(qText(ans), '先看指數的正負。底數沒有負號，結果就不會是負的。', '$a^{-n}$ 的意思是 $\\dfrac{1}{a^n}$，也就是倒數。', N === 1 && (level < 3 || qEq(v2, q(1))) ? '指數是 $-1$ 的時候，要找的就是和底數相乘剛好等於 $1$ 的那個數。' : level === 2 ? `上下對調後，變成 ${m(`(${p.b}/${p.a})^${N}`)}。` : `${m(pw(p.a, p.n))} 寫成 ${m(`1/${N === 1 ? p.a : pw(p.a, N)}`)}。`, '先寫成倒數，再算次方。'),
      steps,
      seconds: 25 + 15 * level,
    };
  },
  judge(p, c, level) {
    // 乘回去：答案 × 底數^|n| 要剛好剩下另一個因數。
    let v = cand(c);
    if (!v) return false;
    for (let i = 0; i < -p.n; i++) v = qMul(v, level === 2 ? q(p.a, p.b) : q(p.a));
    let want = q(1);
    for (let i = 0; i < p.k; i++) want = qMul(want, q(p.c));
    return qEq(v, want);
  },
});

interface Sci {
  /** 有效數字，字串；1≤a<10。 */
  a: string;
  m: number;
  b: string;
  n: number;
}
const plain = (v: Q): string => qDecimal(v, 12) ?? qText(v);
const order = (v: Q): number => {
  let e = Math.floor(Math.log10(Math.abs(qNum(v))) + 1e-12);
  if (qNum(qDiv(v, qPow(q(10), e))) >= 10) e++;
  return e;
};
const scientific = defineGenerator<Sci>({
  skill: SKILL,
  family: 'scientific',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const dig = (): string => plain(q(r.int(11, 99), 10));
    if (level === 1) {
      const m0 = r.nonzero(-5, 8, [1, 2]);
      return { a: r.next() < 0.3 ? `${r.int(2, 9)}` : dig(), m: m0, b: '1', n: 0 };
    }
    const a = r.next() < 0.5 ? `${r.int(2, 9)}` : dig();
    const b = `${r.int(2, 9)}`;
    const p = { a, m: r.nonzero(-9, 12, [1]), b, n: r.nonzero(-9, 12, [1]) };
    const v = level === 2 ? qMul(toQ(a), toQ(b)) : qDiv(toQ(a), toQ(b));
    const e = level === 2 ? p.m + p.n : p.m - p.n;
    if (qNum(v) === 10 || qNum(v) === 1 || qDecimal(v, 3) === null || e === 0) return null;
    // 第 3 級要有「商小於 1，得再調一次」的情形；第 2 級多半要進位。
    if (level === 3 ? qNum(v) >= 1 && r.next() < 0.6 : qNum(v) < 10 && r.next() < 0.6) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: '4.7', m: -4, b: '1', n: 0 } : level === 2 ? { a: '3.2', m: 5, b: '4', n: 3 } : { a: '3', m: 8, b: '6', n: -4 }),
  build(p, level) {
    if (level === 1) {
      const v = qMul(toQ(p.a), qPow(q(10), p.m));
      const k = Math.abs(p.m);
      return {
        kind: 'number',
        stem: `把 $${plain(v)}$ 寫成科學記號 $${p.a}\\times 10^{\\,\\square}$，$\\square$ 是多少？`,
        answer: `${p.m}`,
        traps: numberTraps(q(p.m), [
          T(-p.m, p.m < 0 ? '原數比 $1$ 小，指數應該是負的。' : '原數比 $10$ 大，指數應該是正的。'),
          T(p.m < 0 ? p.m + 1 : p.m + 1, p.m < 0 ? '數的是小數點到第一個不是 $0$ 的數字**之間有幾個 $0$**。要數的是小數點移動幾位。' : '數成「一共有幾位數」了。要數的是小數點移動幾位。'),
          T(p.m - 1, '小數點移動的位數少數或多數了一位，再數一次。', 'calculation'),
        ]),
        hints: hints(`${p.m}`, `小數點要移到 $${p.a}$ 的位置。`, '數一數小數點移了幾位。原來的數比 $1$ 小，指數是負的；比 $10$ 大，指數是正的。', '一位一位數：小數點從原來的位置移到新的位置，跨過幾個數字，就是移幾位。', '數好位數之後，再決定正負。'),
        steps: [S(`小數點移到 $${p.a}$，移了 $${k}$ 位`, undefined, p.m < 0 ? '往右移一位等於乘 $10$，所以要用負的指數乘回來。' : '往左移一位等於除以 $10$，所以要用正的指數乘回來。'), S(`所以指數是 $${p.m}$`, eq(plain(v), `${p.a}*10^${par(p.m)}`), `$${p.a}\\times 10^{${p.m}}$ 展開就是原來的數。`)],
        seconds: 30,
      };
    }
    const mul = level === 2;
    const v = mul ? qMul(toQ(p.a), toQ(p.b)) : qDiv(toQ(p.a), toQ(p.b));
    const e = mul ? p.m + p.n : p.m - p.n;
    const adj = order(v);
    const ans = e + adj;
    const c = plain(qDiv(v, qPow(q(10), adj)));
    const A = `${p.a}*10^${par(p.m)}`;
    const B = `${p.b}*10^${par(p.n)}`;
    const src = mul ? `(${A})*(${B})` : `(${A})/(${B})`;
    return {
      kind: 'number',
      stem: `${mul ? `$(${m(A).slice(1, -1)})\\times (${m(B).slice(1, -1)})$` : m(src)} 寫成科學記號是 $c\\times 10^{\\,\\square}$（$1\\le c<10$），$\\square$ 是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(e, `前面的數算出來是 $${plain(v)}$，不在 $1$ 和 $10$ 之間，小數點還要再移，指數也要跟著改。`),
        T(mul ? p.m * p.n : p.m + p.n, mul ? '指數要相加，不是相乘。' : '相除時指數相減；減去負數會變成加。', 'concept', mul ? undefined : 'integers'),
        T(adj ? e - adj : null, `調整小數點的方向反了。$${plain(v)}$ 是 $${c}\\times 10^{${adj}}$。`),
        T(mul ? p.m - p.n : null, '相乘時指數相加，這裡變成相減了。', 'calculation'),
      ]),
      hints: hints(`${ans}`, '數字和數字一組，$10$ 的次方和 $10$ 的次方一組。', mul ? '$10$ 的次方相乘，指數相加。' : '$10$ 的次方相除，指數相減。', `先得到 $${plain(v)}\\times 10^{${e}}$，再看 $${plain(v)}$ 是不是在 $1$ 到 $10$ 之間。`, '最後要檢查前面的數是不是在 $1$ 到 $10$ 之間。'),
      steps: [
        S('數字和 $10$ 的次方分開算', eq(src, `${plain(v)}*10^${par(e)}`), mul ? '乘法可以換順序，同底數相乘，指數相加。' : '同底數相除，指數相減。', 'integers'),
        ...(adj ? [S('把前面的數調到 $1$ 和 $10$ 之間', eq(plain(v), `${c}*10^${par(adj)}`), '小數點移一位，就要補一個 $10$ 或 $\\dfrac{1}{10}$。')] : []),
        S(`指數合起來是 $${ans}$`, eq(src, `${c}*10^${par(ans)}`), adj ? `$${e}${adj > 0 ? '+' : ''}${adj}$ 就是 $${ans}$。` : `$${c}$ 已經在 $1$ 和 $10$ 之間，不用再調。`),
      ],
      seconds: level === 2 ? 60 : 80,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.d !== 1n || v.n > 60n || v.n < -60n) return false;
    const [x, y] = [qMul(toQ(p.a), qPow(q(10), p.m)), qMul(toQ(p.b), qPow(q(10), p.n))];
    const total = level === 3 ? qDiv(x, y) : qMul(x, y);
    const lead = qDiv(total, qPow(q(10), Number(v.n)));
    return qNum(lead) >= 1 && qNum(lead) < 10;
  },
});
export const EXPONENTS: readonly GeneratorSpec[] = [laws, negative, scientific];
