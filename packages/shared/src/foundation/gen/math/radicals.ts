/** f.math.radicals 平方根與根式化簡。judge 用數值比大小，並檢查根號裡沒有還能開出來的平方數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, gcd, hints, joinTerms, m, mono, near, texExpr } from './kit-a';

const SKILL = sid('f.math.radicals');
const FREE = [2, 3, 5, 6, 7, 10, 11, 13, 14, 15, 17, 19, 21, 22, 23];
const rt = (c: number | Q, n: number): string => mono(c, `sqrt(${n})`);
const squarefree = (n: number): boolean => Array.from({ length: 30 }, (_, i) => (i + 2) ** 2).every((s) => n % s !== 0);
/** 值相等，而且每個根號裡都沒有平方因數。 */
const isSimplest = (tex: string, src: string): boolean => {
  const e = texExpr(tex);
  return near(evalExpr(e), evalExpr(src)) && [...e.matchAll(/sqrt\((\d+)\)/g)].every((x) => squarefree(Number(x[1])));
};

const simplify = defineGenerator<{ a: number; b: number; c: number; m: number; s: 1 | -1 }>({
  skill: SKILL,
  family: 'simplify',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const m0 = r.pick(level === 1 ? FREE : FREE.slice(0, 6));
    const p = { a: r.int(2, level === 1 ? 12 : 9), b: r.int(2, 9), c: r.int(2, 6), m: m0, s: r.pick([1, -1] as const) };
    if (p.a * p.a * p.m > 1200) return null;
    if (level === 2 && (p.a === p.b || (p.s < 0 && p.a === p.b + 1) || p.b * p.b * p.m > 500)) return null;
    if (level === 3 && (p.a === p.b || p.b * p.b * p.m > 500 || p.a + p.s * p.b * p.c === 0 || Math.abs(p.a + p.s * p.b * p.c) === 1)) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 6, b: 2, c: 2, m: 2, s: 1 } : { a: 5, b: 2, c: 3, m: 2, s: level === 2 ? 1 : -1 }),
  build(p, level) {
    const A = p.a * p.a * p.m;
    if (level === 1) {
      const big = p.a % 2 === 0 ? 2 : p.a % 3 === 0 ? 3 : 0;
      const half = big && big < p.a ? rt(big, A / (big * big)) : '';
      return {
        kind: 'single',
        stem: `把 ${m(`sqrt(${A})`)} 化成最簡根式（根號裡不能再有大於 $1$ 的平方數因數）。`,
        correct: { text: m(rt(p.a, p.m)), note: `$${A}=${p.a}^2\\times ${p.m}$，$${p.a}^2$ 開出來是 $${p.a}$，$${p.m}$ 留在裡面。` },
        wrong: [
          ...(half ? [W(m(half), `大小相等，但根號裡的 $${A / (big * big)}$ 還有平方數可以拿出來，沒有化到最簡。`, 'careless')] : []),
          W(m(rt(p.a * p.a, p.m)), `$${p.a * p.a}$ 開平方出來是 $${p.a}$，不是把 $${p.a * p.a}$ 整個搬到外面。`),
          W(m(rt(p.m, p.a)), `裡外放反了。能開出來的是 $${p.a}^2$，留在裡面的是 $${p.m}$。`),
          W(m(rt(p.a, p.a * p.m)), `$${p.a}$ 已經拿出來了，根號裡要除以 $${p.a}^2$，不是只除以 $${p.a}$。`, 'calculation'),
          W(m(rt(p.a + 1, p.m)), '平方數找錯了。把外面的數平方再乘回去，檢查等不等於原來的數。', 'calculation'),
        ],
        hints: [`找一個平方數（$4$、$9$、$16$、$25$……），可以整除 $${A}$。`, '$\\sqrt{a^2\\times b}=a\\sqrt{b}$（$a>0$）：平方數開出來，剩下的留在裡面。', `$${A}$ 裡面最大的平方數因數是 $${p.a * p.a}$。`],
        steps: [S(`把 $${A}$ 拆成平方數乘以另一個數`, eq(`${A}`, `${p.a}^2*${p.m}`), '找最大的平方數，可以一次化完。', 'exponents'), S(`平方數開出來，得到 ${m(rt(p.a, p.m))}`, eq(`sqrt(${A})`, rt(p.a, p.m)), '$\\sqrt{ab}=\\sqrt{a}\\sqrt{b}$（$a$、$b$ 都不是負數）。')],
        seconds: 40,
      };
    }
    const B = p.b * p.b * p.m;
    const cc = level === 3 ? p.c : 1;
    const src = joinTerms([rt(1, A), rt(p.s * cc, B)]);
    const k = p.a + p.s * cc * p.b;
    const mid = joinTerms([rt(p.a, p.m), rt(p.s * cc * p.b, p.m)]);
    return {
      kind: 'number',
      stem: `${m(src)} 化簡後是 $k\\sqrt{${p.m}}$，$k$ 是多少？`,
      answer: `${k}`,
      traps: numberTraps(q(k), [
        T(level === 3 ? p.a + p.s * p.b : null, `${m(rt(p.c, B))} 前面還有 $${p.c}$，化簡後要乘進去：$${p.c}\\times ${p.b}$。`, 'careless'),
        T(level === 3 ? p.a + p.s * (p.c + p.b) : null, `前面的 $${p.c}$ 和開出來的 $${p.b}$ 是相乘，不是相加。`),
        T(p.a * p.a + p.s * cc * p.b * p.b, '平方數開出來要變成它的平方根，不是整個搬出來。'),
        T(p.a - p.s * cc * p.b, '中間的加減號看反了。', 'careless'),
        T(p.a * cc * p.b, '同類的根式是係數相加減，不是相乘。', 'concept', 'algebra-expr'),
      ]),
      hints: hints(`${k}`, '根號裡的數不一樣，不能直接加減。先把每一個化到最簡。', `${m(`sqrt(${p.m})`)} 像一個單位：幾個 ${m(`sqrt(${p.m})`)} 加減幾個 ${m(`sqrt(${p.m})`)}。`, `化簡後是 ${m(mid)}，再合併係數。`, '兩個根式化簡後，係數相加減就好。'),
      steps: [
        S('每個根式先化到最簡', eq(src, mid), `$${A}=${p.a}^2\\times ${p.m}$，$${B}=${p.b}^2\\times ${p.m}$。`),
        S(`係數相加減，得到 $k=${k}$`, eq(`${p.a}${p.s > 0 ? '+' : '-'}${cc * p.b}`, `${k}`), '根號裡相同的才是同類，可以合併。', 'algebra-expr'),
      ],
      seconds: level === 2 ? 50 : 70,
    };
  },
  judge(p, c, level) {
    const A = `sqrt(${p.a * p.a * p.m})`;
    if (level === 1) return isSimplest(c, A);
    const k = cand(c);
    return k !== null && near(evalExpr(`k*sqrt(${p.m})`, { k }), evalExpr(`${A}${p.s > 0 ? '+' : '-'}${level === 3 ? p.c : 1}*sqrt(${p.b * p.b * p.m})`));
  },
});

interface Mu {
  a: number;
  b: number;
  c: number;
}
const multiply = defineGenerator<Mu>({
  skill: SKILL,
  family: 'multiply',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      // √a × √b，兩個數有共同的因數，乘完可以開出來。
      const g = r.pick([2, 3, 5, 6, 7, 10]);
      const [x, y] = [r.int(1, 9), r.int(1, 9)];
      const a = g * x;
      const b = g * y;
      if (a === b || !squarefree(x * y) || x * y === 1 || gcd(x, y) > 1 || !squarefree(a) || !squarefree(b)) return null;
      return { a, b, c: 0 };
    }
    const p = { a: r.int(1, 9), b: r.pick(FREE.slice(0, 10)), c: r.pick([1, -1]) };
    return level === 2 ? (p.a * p.a - p.b === 0 ? null : p) : p;
  },
  fallback: (level) => (level === 1 ? { a: 6, b: 10, c: 0 } : { a: 3, b: 2, c: 1 }),
  build(p, level) {
    if (level === 1) {
      const g = gcd(p.a, p.b);
      const n = (p.a * p.b) / (g * g);
      return {
        kind: 'single',
        stem: `計算 $\\sqrt{${p.a}}\\times \\sqrt{${p.b}}$，答案寫成最簡根式。`,
        correct: { text: m(rt(g, n)), note: `$${p.a}\\times ${p.b}=${g}^2\\times ${n}$，$${g}$ 開出來。` },
        wrong: [
          W(m(`sqrt(${p.a + p.b})`), '根號裡的數要相乘，不是相加。'),
          W(m(`sqrt(${p.a * p.b})`), '乘對了，但根號裡還有平方數可以開出來，沒有化到最簡。', 'careless'),
          W(m(rt(g * g, n)), `$${g * g}$ 開出來是 $${g}$。`),
          W(`$${p.a * p.b}$`, '$\\sqrt{a}\\times \\sqrt{b}=\\sqrt{ab}$，根號不會自己消失；只有兩個相同的根號相乘才會。'),
        ],
        hints: ['兩個根號相乘，可以寫成一個根號。', '$\\sqrt{a}\\times \\sqrt{b}=\\sqrt{ab}$。先不要急著乘開，找兩個數共同的因數。', `$${p.a}$ 和 $${p.b}$ 都有因數 $${g}$，乘起來就會有 $${g}^2$。`],
        steps: [S('寫在同一個根號裡，把共同的因數配成平方', eq(`${p.a}*${p.b}`, `${g}^2*${n}`), `$${p.a}=${g}\\times ${p.a / g}$，$${p.b}=${g}\\times ${p.b / g}$。`), S(`平方數開出來，得到 ${m(rt(g, n))}`, eq(`sqrt(${p.a})*sqrt(${p.b})`, rt(g, n)), '開出來的數寫在根號前面。')],
        seconds: 45,
      };
    }
    const R = `sqrt(${p.b})`;
    const A2 = p.a * p.a;
    if (level === 2) {
      const ans = A2 - p.b;
      return {
        kind: 'number',
        stem: `計算 ${m(`(${p.a}+${R})*(${p.a}-${R})`)}。`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(A2 + p.b, '$(a+b)(a-b)$ 是平方**相減**，不是相加。', 'concept', 'factoring'),
          T(A2 - p.b * p.b, `$\\left(\\sqrt{${p.b}}\\right)^2$ 是 $${p.b}$，不是 $${p.b}^2$。`),
          T(2 * p.a, '這是兩個數相加的結果。題目是相乘。', 'misread'),
          T(-ans, '前後順序反了：是第一項的平方減第二項的平方。', 'calculation', 'factoring'),
        ]),
        hints: hints(`${ans}`, '兩個括號只差中間的正負號。', '用平方差：$(a+b)(a-b)=a^2-b^2$。', `第一項平方是 $${A2}$，$\\sqrt{${p.b}}$ 平方是 $${p.b}$。`, '兩個平方都算好之後相減。'),
        steps: [S('用平方差公式', eq(`(${p.a}+${R})*(${p.a}-${R})`, `${p.a}^2-(${R})^2`), '交叉的兩項一正一負，剛好抵消。', 'factoring'), S(`算出平方再相減，得到 $${ans}$`, eq(`${A2}-${p.b}`, `${ans}`), '根號平方後，就是裡面的數。')],
        seconds: 45,
      };
    }
    const sg = p.c > 0 ? '+' : '-';
    const src = `(${p.a}${sg}${R})^2`;
    const ok = joinTerms([`${A2 + p.b}`, rt(2 * p.a * p.c, p.b)]);
    return {
      kind: 'single',
      stem: `展開並化簡 ${m(src)}。`,
      correct: { text: m(ok), note: `$${p.a}^2+${p.b}=${A2 + p.b}$，中間項是 $2\\times ${p.a}\\times \\sqrt{${p.b}}$${p.c < 0 ? '，帶負號' : ''}。` },
      wrong: [
        W(`$${p.c > 0 ? A2 + p.b : A2 - p.b}$`, '只把兩項各自平方，漏了中間的 $2ab$。', 'concept', 'factoring'),
        W(m(joinTerms([`${A2 + p.b}`, rt(p.a * p.c, p.b)])), '中間項少了 $2$。交叉相乘有兩次，要加起來。', 'concept', 'factoring'),
        W(m(joinTerms([`${A2 + p.b * p.b}`, rt(2 * p.a * p.c, p.b)])), `$\\sqrt{${p.b}}$ 平方是 $${p.b}$，不是 $${p.b}^2$。`),
        W(m(joinTerms([`${A2 + p.b}`, rt(-2 * p.a * p.c, p.b)])), '中間項的正負號要跟著括號裡的符號。', 'calculation', 'integers'),
      ],
      hints: ['平方是自己乘自己，會乘出四塊。', '$(a\\pm b)^2=a^2\\pm 2ab+b^2$，中間項不能漏。', `三塊分別是 $${A2}$、$2\\times ${p.a}\\times \\sqrt{${p.b}}$、$${p.b}$，記得看正負號。`],
      steps: [S('用平方公式展開', eq(src, `${A2}${sg}2*${p.a}*${R}+${p.b}`), '$\\sqrt{b}$ 平方後根號消失，中間項還留著根號。', 'factoring'), S(`數字和數字合併，得到 ${m(ok)}`, eq(`${A2}${sg}2*${p.a}*${R}+${p.b}`, ok), '有根號和沒有根號的不是同類，不能再合。', 'algebra-expr')],
      seconds: 65,
    };
  },
  judge(p, c, level) {
    if (level === 1) return isSimplest(c, `sqrt(${p.a * p.b})`);
    if (level === 2) {
      const v = cand(c);
      return v !== null && near(evalExpr(`(${p.a}+sqrt(${p.b}))*(${p.a}-sqrt(${p.b}))-v`, { v }), 0);
    }
    return near(evalExpr(texExpr(c)), evalExpr(`${p.a * p.a}+${2 * p.a * p.c < 0 ? '0-' : ''}${2 * p.a}*sqrt(${p.b})+${p.b}`));
  },
});

interface Ra {
  n: number;
  a: number;
  b: number;
  s: 1 | -1;
}
const raText = (p: Ra, level: number): string => (level === 1 ? `${p.n}/sqrt(${p.a})` : level === 2 ? `${p.n}/(sqrt(${p.a})${p.s > 0 ? '+' : '-'}sqrt(${p.b}))` : `${p.n}/(${p.a}${p.s > 0 ? '+' : '-'}sqrt(${p.b}))`);
const rationalize = defineGenerator<Ra>({
  skill: SKILL,
  family: 'rationalize',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const s = r.pick([1, -1] as const);
    if (level === 1) {
      const p: Ra = { n: r.int(1, 15), a: r.pick(FREE), b: 0, s: 1 };
      return p.n === p.a ? null : p;
    }
    if (level === 2) {
      const b = r.pick(FREE);
      const a = r.pick(FREE);
      if (a <= b || a - b > 12) return null;
      return { n: (a - b) * r.int(1, 5), a, b, s };
    }
    const a = r.int(2, 9);
    const b = r.pick(FREE);
    const d = a * a - b;
    if (d <= 0 || d > 30) return null;
    return { n: d * r.int(1, 4), a, b, s };
  },
  fallback: (level) => (level === 1 ? { n: 6, a: 3, b: 0, s: 1 } : level === 2 ? { n: 6, a: 5, b: 2, s: -1 } : { n: 14, a: 4, b: 2, s: 1 }),
  build(p, level) {
    const src = raText(p, level);
    if (level === 1) {
      const v = q(p.n, p.a);
      const ok = rt(v, p.a);
      return {
        kind: 'single',
        stem: `把 ${m(src)} 的分母有理化（分母不留根號），並化簡。`,
        correct: { text: m(ok), note: `上下同乘 $\\sqrt{${p.a}}$，分母變成 $${p.a}$。` },
        wrong: [
          W(m(rt(p.n, p.a)), `分子乘了 $\\sqrt{${p.a}}$，分母也變成 $${p.a}$，不是 $1$。`, 'careless'),
          W(m(`${v.n}/${v.d === 1n ? p.a : v.d}`), `只把分母的根號拿掉，分子沒有跟著乘 $\\sqrt{${p.a}}$。`),
          W(m(rt(q(p.n, p.a * p.a), p.a)), `$\\sqrt{${p.a}}\\times \\sqrt{${p.a}}$ 是 $${p.a}$，不是 $${p.a}^2$。`),
          W(m(rt(q(1, p.n), p.a)), '分子和分母放反了。', 'careless'),
        ],
        hints: ['想辦法讓分母的根號消失。', '一個根號乘上它自己，就會變成裡面的數。分母乘什麼，分子就乘什麼。', `上下同乘 $\\sqrt{${p.a}}$，再看能不能約分。`],
        steps: [S(`分子、分母同乘 $\\sqrt{${p.a}}$`, eq(src, `${p.n === 1 ? '' : `${p.n}*`}sqrt(${p.a})/${p.a}`), '上下同乘一個不是 $0$ 的數，大小不變。', 'fractions'), S(`能約分就約分，得到 ${m(ok)}`, eq(src, ok), '分母沒有根號，就完成了。')],
        seconds: 40,
      };
    }
    const X = level === 2 ? `sqrt(${p.a})` : `${p.a}`;
    const Y = `sqrt(${p.b})`;
    const d = (level === 2 ? p.a : p.a * p.a) - p.b;
    const k = p.n / d;
    const con = `${X}${p.s > 0 ? '-' : '+'}${Y}`;
    const orig = `${X}${p.s > 0 ? '+' : '-'}${Y}`;
    const put = (c: number, a: number, b: number): string => joinTerms([level === 2 ? rt(c * a, p.a) : `${c * a * p.a}`, rt(c * b, p.b)]);
    const ok = put(k, 1, -p.s);
    const sumD = (level === 2 ? p.a : p.a * p.a) + p.b;
    return {
      kind: 'single',
      stem: `把 ${m(src)} 的分母有理化，並化簡。`,
      correct: { text: m(ok), note: `上下同乘 ${m(con)}，分母變成 $${d}$，再和 $${p.n}$ 約分。` },
      wrong: [
        W(m(put(k, 1, p.s)), `要乘的是只有中間符號相反的 ${m(con)}。乘 ${m(orig)} 自己，分母還是有根號。`),
        W(m(put(p.n, 1, -p.s)), `分子乘對了，但分母變成 $${d}$，還沒有除。`, 'careless'),
        ...(p.n % sumD === 0 || k === 1 ? [] : [W(m(put(1, 1, -p.s)), '約分後前面的倍數不見了。', 'calculation')]),
        W(m(put(-k, 1, -p.s)), '分母是「前面的平方減後面的平方」，順序不能顛倒。', 'calculation', 'integers'),
        W(m(put(k + 1, 1, -p.s)), '約分算錯了。分子的數除以分母的數，再檢查一次。', 'calculation'),
      ],
      hints: ['分母有兩項，只乘其中一個根號，根號不會消失。', '利用 $(x+y)(x-y)=x^2-y^2$：乘上「只有中間符號相反」的那一個。', `分母中間的符號反過來，上下同乘之後，分母會變成 $${level === 2 ? p.a : p.a * p.a}-${p.b}$。`],
      steps: [
        S(`分子、分母同乘 ${m(con)}`, eq(src, `${p.n}*(${con})/(${level === 2 ? p.a : p.a * p.a}-${p.b})`), '平方差會讓根號變成沒有根號的數。', 'factoring'),
        S(`$${p.n}\\div ${d}=${k}$，得到 ${m(ok)}`, eq(src, ok), '約分後把倍數乘進括號的每一項。', 'algebra-expr'),
      ],
      seconds: 75,
    };
  },
  judge(p, c, level) {
    // 選項 × 原來的分母，要等於分子；選項本身的分母不能有根號。
    const e = texExpr(c);
    const den = level === 1 ? `sqrt(${p.a})` : raText({ ...p, n: 1 }, level).slice(2);
    return !/\/[^+-]*sqrt/.test(e) && near(evalExpr(`(${e})*${den}`), q(p.n));
  },
});
export const RADICALS: readonly GeneratorSpec[] = [simplify, multiply, rationalize];
