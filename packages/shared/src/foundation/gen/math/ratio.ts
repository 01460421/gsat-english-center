/** f.math.ratio 比、比例與百分率。先選答案或「一份」再倒推；judge 用交叉相乘或照題意重走一次。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDecimal, qDiv, qEq, qMul, qSub, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, gcd, hints, lcm, mq, thenEq } from './kit-a';

const SKILL = sid('f.math.ratio');
const D = (v: Q): string => qDecimal(v, 4) ?? qText(v);

interface Pr {
  a: number;
  b: number;
  /** 第 1 級：a:b＝c:x 的 c；第 2 級：總量；第 3 級：乙：丙的 c、d 與總量。 */
  c: number;
  d: number;
  total: number;
  scene: number;
}
const SPLIT = [
  { t: '元獎金', who: ['小安', '小宇'], v: '分給', unit: '元' },
  { t: '毫升的調味水', who: ['果汁', '開水'], v: '用', unit: '毫升' },
  { t: '個班級氣球', who: ['紅色', '藍色'], v: '分成', unit: '個' },
] as const;
const proportion = defineGenerator<Pr>({
  skill: SKILL,
  family: 'proportion',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const a = r.int(2, 9);
    const b = r.int(2, 9);
    if (gcd(a, b) > 1) return null;
    if (level === 1) return { a, b, c: a * r.int(2, 12), d: 0, total: 0, scene: 0 };
    if (level === 2) return { a, b, c: 0, d: 0, total: (a + b) * r.int(3, 30), scene: r.int(0, 2) };
    const c = r.int(2, 9);
    const d = r.int(2, 9);
    if (gcd(c, d) > 1 || b === c) return null;
    const L = lcm(b, c);
    const one = (a * L) / b + L + (d * L) / c;
    if (one > 90) return null;
    return { a, b, c, d, total: one * r.int(2, 12), scene: r.int(0, 1) };
  },
  fallback: (level) => (level === 1 ? { a: 3, b: 4, c: 15, d: 0, total: 0, scene: 0 } : level === 2 ? { a: 3, b: 5, c: 0, d: 0, total: 240, scene: 0 } : { a: 2, b: 3, c: 4, d: 5, total: 105, scene: 0 }),
  build(p, level) {
    if (level === 1) {
      const x = q(p.b * p.c, p.a);
      const st = eq(`${p.a}*x`, `${p.b * p.c}`, { x });
      return {
        kind: 'number',
        stem: `$${p.a}:${p.b}=${p.c}:x$，$x$ 等於多少？`,
        answer: qText(x),
        traps: numberTraps(x, [
          T(p.b + (p.c - p.a), `前項從 $${p.a}$ 到 $${p.c}$ 是「乘幾倍」，不是「加多少」。後項也要乘同樣的倍數。`),
          T(q(p.a * p.c, p.b), '倍數乘反了。前項乘前項的倍數，後項也乘同一個倍數。'),
          T(p.b * p.c, `只做到 $${p.a}x=${p.b * p.c}$，還要除以 $${p.a}$。`, 'careless'),
        ]),
        hints: hints(qText(x), `先看前項從 $${p.a}$ 變成 $${p.c}$，乘了幾倍。`, '比的兩邊同乘一個數，比值不變。也可以用「內項乘內項，等於外項乘外項」。', `列成 $${p.a}\\times x=${p.b}\\times ${p.c}$，再除以 $${p.a}$。`, '列出內項相乘等於外項相乘，再用除法求 $x$。'),
        steps: [S('內項相乘等於外項相乘', st, `$${p.a}:${p.b}$ 和 $${p.c}:x$ 的比值相等，交叉相乘就得到這個式子。`), S(`兩邊除以 $${p.a}$，得到 ${mq(x)}`, thenEq(st, 'x', qText(x)), `檢查：$${p.c}$ 是 $${p.a}$ 的 $${p.c / p.a}$ 倍，${mq(x)} 也是 $${p.b}$ 的 $${p.c / p.a}$ 倍。`, 'linear-eq')],
        seconds: 35,
      };
    }
    if (level === 2) {
      const w = SPLIT[p.scene]!;
      const n = p.a + p.b;
      const one = p.total / n;
      const ans = one * p.b;
      const say = p.scene === 0 ? `把 $${p.total}$ 元獎金依 $${p.a}:${p.b}$ 分給${w.who[0]}和${w.who[1]}` : p.scene === 1 ? `果汁和開水依 $${p.a}:${p.b}$ 調成 $${p.total}$ 毫升的飲料` : `紅色和藍色氣球的數量比是 $${p.a}:${p.b}$，一共 $${p.total}$ 個`;
      const ask = p.scene === 0 ? `${w.who[1]}分到多少元` : p.scene === 1 ? '開水要用多少毫升' : '藍色氣球有幾個';
      return {
        kind: 'number',
        stem: `${say}。${ask}？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(one * p.a, `這是${w.who[0]}的量。比的順序是${w.who[0]}在前、${w.who[1]}在後。`, 'misread'),
          T(q(p.total, p.b), `把總量分成 $${p.b}$ 份了。兩個人合起來是 $${p.a}+${p.b}=${n}$ 份。`),
          T(q(p.total * p.b, p.a), `$${p.total}$ 是總量，不是${w.who[0]}那一份。`),
          T(one, '這是一份的量，還沒有乘上份數。', 'careless'),
        ]),
        hints: hints(`${ans}`, `$${p.a}:${p.b}$ 的意思是一個占 $${p.a}$ 份，另一個占 $${p.b}$ 份。`, '先求總共幾份，再求一份是多少。', `一份是 $${p.total}\\div ${n}$，題目問的占 $${p.b}$ 份。`, '求出一份之後，乘上題目問的份數。'),
        steps: [S('求一份是多少', eq(`${p.total}/(${p.a}+${p.b})`, `${one}`), `合起來一共 $${n}$ 份。`), S(`${w.who[1]}占 $${p.b}$ 份，得到 $${ans}$`, eq(`${one}*${p.b}`, `${ans}`), `檢查：另一份是 $${one * p.a}$，加起來剛好 $${p.total}$。`)],
        seconds: 50,
      };
    }
    const L = lcm(p.b, p.c);
    const [A, C] = [(p.a * L) / p.b, (p.d * L) / p.c];
    const n = A + L + C;
    const one = p.total / n;
    const ans = one * C;
    const [u, k] = p.scene === 0 ? ['本', '書'] : ['公斤', '回收紙'];
    return {
      kind: 'number',
      stem: `甲、乙兩班捐${k}的數量比是 $${p.a}:${p.b}$，乙、丙兩班的比是 $${p.c}:${p.d}$。三班一共捐了 $${p.total}$ ${u}，丙班捐了多少${u}？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(q(p.total * p.d, p.a + p.b + p.d), `乙在兩個比裡一次是 $${p.b}$ 份、一次是 $${p.c}$ 份，份的大小不同，不能直接接成 $${p.a}:${p.b}:${p.d}$。`),
        T(q(p.total * p.d, p.a + p.c + p.d), `乙在兩個比裡一次是 $${p.b}$ 份、一次是 $${p.c}$ 份，份的大小不同，不能直接接起來。`),
        T(one * A, '這是甲班的量，題目問丙班。', 'misread'),
        T(one * L, '這是乙班的量，題目問丙班。', 'misread'),
        T(one, '這是一份的量，還沒有乘上丙班的份數。', 'careless'),
      ]),
      hints: hints(`${ans}`, '兩個比裡都有乙，先把乙變成一樣的份數。', `找 $${p.b}$ 和 $${p.c}$ 的最小公倍數。每個比的前後項要同乘一個數。`, `連成 $${A}:${L}:${C}$，一共 $${n}$ 份。`, '連成三個數的比之後，先求一份是多少。'),
      steps: [
        S(`把乙都變成 $${L}$ 份，得到甲：乙：丙 $=${A}:${L}:${C}$`, eq(`${p.a}/${p.b}`, `${A}/${L}`), `$${p.a}:${p.b}=${A}:${L}$，$${p.c}:${p.d}=${L}:${C}$。同乘一個數，比不變。`, 'fractions'),
        S('求一份是多少', eq(`${p.total}/(${A}+${L}+${C})`, `${one}`), `三班合起來 $${n}$ 份。`),
        S(`丙班占 $${C}$ 份，得到 $${ans}$`, eq(`${one}*${C}`, `${ans}`)),
      ],
      seconds: 90,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.n <= 0n) return false;
    if (level === 1) return qEq(qDiv(q(p.a), q(p.b)), qDiv(q(p.c), v));
    if (level === 2) return qEq(qMul(qSub(q(p.total), v), q(p.b)), qMul(v, q(p.a)));
    // 由丙倒推乙、甲，三個加起來要是總量。
    const b = qMul(v, q(p.c, p.d));
    return qEq(qAdd(qAdd(v, b), qMul(b, q(p.a, p.b))), q(p.total));
  },
});

interface Pc {
  n: number;
  p: number;
  r: number;
  scene: number;
}
const fold = (p: number): string => (p % 10 === 0 ? `${p / 10}` : `${p}`);
const percent = defineGenerator<Pc>({
  skill: SKILL,
  family: 'percent',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) {
      const n = r.pick([20, 25, 40, 50, 60, 80, 120, 150, 160, 200, 240, 250, 300, 320, 360, 400, 480, 500, 600, 800]);
      const p = r.int(1, 19) * 5;
      return p === 50 || (n * p) % 100 ? null : { n, p, r: 0, scene: r.int(0, 2) };
    }
    if (level === 2) {
      const p = r.pick([60, 65, 70, 75, 80, 85, 90, 95]);
      const n = r.int(4, 90) * 20;
      return (n * p) % 100 ? null : { n, p, r: 0, scene: 0 };
    }
    const p = r.int(1, 12) * 5;
    const d = r.int(1, 12) * 5;
    return { n: 0, p, r: d, scene: r.int(0, 2) };
  },
  fallback: (level) => (level === 1 ? { n: 240, p: 15, r: 0, scene: 0 } : level === 2 ? { n: 800, p: 85, r: 0, scene: 0 } : { n: 0, p: 20, r: 20, scene: 0 }),
  build(p, level) {
    if (level === 1) {
      const ans = (p.n * p.p) / 100;
      const stem = [`一所學校有 $${p.n}$ 位高一學生，其中 $${p.p}\\%$ 搭公車上學。搭公車的有幾人？`, `一箱水果有 $${p.n}$ 顆，其中 $${p.p}\\%$ 要送人。要送人的有幾顆？`, `一份問卷收回 $${p.n}$ 份，其中 $${p.p}\\%$ 回答「同意」。回答「同意」的有幾份？`][p.scene]!;
      return {
        kind: 'number',
        stem,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(p.n - ans, `這是**剩下**的 $${100 - p.p}\\%$。再看一次題目問哪一部分。`, 'misread'),
          T(q(p.n * p.p, 10), `$\\%$ 是除以 $100$，不是除以 $10$。`, 'calculation'),
          T(q(p.n, p.p), '百分率要用乘的：總量 $\\times$ 百分率。'),
          T(p.n * p.p, '還沒除以 $100$。', 'careless'),
        ]),
        hints: hints(`${ans}`, `先分清楚：$${p.n}$ 是全部，$${p.p}\\%$ 是其中一部分。`, `$${p.p}\\%$ 就是 $${p.p}$ 除以 $100$。`, `列成 $${p.n}\\times \\dfrac{${p.p}}{100}$。`, '全部乘以百分率，就是那一部分。'),
        steps: [S('把百分率寫成分數', eq(`${p.p}/100`, qText(q(p.p, 100))), '百分率的意思是「每一百份占幾份」。', 'fractions'), S(`全部乘以百分率，得到 $${ans}$`, eq(`${p.n}*(${p.p}/100)`, `${ans}`), '部分等於全部乘以它占的比率。')],
        seconds: 35,
      };
    }
    if (level === 2) {
      const pay = (p.n * p.p) / 100;
      const st = eq(`(${p.p}/100)*x`, `${pay}`, { x: p.n });
      return {
        kind: 'number',
        stem: `一件外套打 $${fold(p.p)}$ 折後賣 $${pay}$ 元（$${fold(p.p)}$ 折就是原價的 $${p.p}\\%$）。原價是多少元？`,
        answer: `${p.n}`,
        traps: numberTraps(q(p.n), [
          T(q(pay * p.p, 100), `$${pay}$ 元已經是打完折的價錢，不用再打一次。`, 'misread'),
          T(q(pay * (200 - p.p), 100), `少掉的 $${100 - p.p}\\%$ 是「原價的」$${100 - p.p}\\%$，不是「售價的」$${100 - p.p}\\%$，所以不能把售價加回 $${100 - p.p}\\%$。`),
          T(q(pay * 100, 100 - p.p), `售價是原價的 $${p.p}\\%$，不是原價的 $${100 - p.p}\\%$。`),
        ]),
        hints: hints(`${p.n}`, '百分率一定要問「是誰的百分之幾」。這裡是原價的。', '設原價是 $x$ 元，把「原價乘以折數等於售價」寫成式子。', `式子是 $${D(q(p.p, 100))}x=${pay}$，要把 $x$ 前面的數除掉。`, '寫好式子之後，用除法還原。'),
        steps: [S('設原價 $x$ 元，照題意列式', st, `$${p.p}\\%$ 就是 $\\dfrac{${p.p}}{100}$。`, 'modeling'), S(`兩邊除以 $\\dfrac{${p.p}}{100}$，得到 $${p.n}$`, thenEq(st, 'x', `${p.n}`), `檢查：$${p.n}\\times ${D(q(p.p, 100))}=${pay}$。`, 'linear-eq')],
        seconds: 60,
      };
    }
    const f = (100 + p.p) * (100 - p.r);
    const ans = q(f, 100);
    const stem = [`一種商品先漲價 $${p.p}\\%$，再降價 $${p.r}\\%$。最後的價錢是原價的百分之幾？`, `某地的遊客人數第一年增加 $${p.p}\\%$，第二年比第一年減少 $${p.r}\\%$。第二年的人數是原來的百分之幾？`, `一個帳號的瀏覽次數上週比前一週增加 $${p.p}\\%$，這週又比上週減少 $${p.r}\\%$。這週是最初那一週的百分之幾？`][p.scene]!;
    return {
      kind: 'number',
      stem: `${stem}（答案是 $80\\%$ 就填 $80$）`,
      answer: D(ans),
      traps: numberTraps(ans, [
        T(100 + p.p - p.r, '兩個百分率不能直接加減：第一次是「原來的」百分之幾，第二次是「變化之後的」百分之幾，全部不一樣大。'),
        T(qDiv(q((100 + p.p) * p.r), q(100)), `減少 $${p.r}\\%$ 之後剩下的是 $${100 - p.r}\\%$，不是 $${p.r}\\%$。`, 'misread'),
        T(q((100 - p.p) * (100 - p.r), 100), `第一次是增加，要乘 $${100 + p.p}\\%$。`, 'misread'),
        T(qSub(ans, q(100)), '這是「增加或減少了多少」，題目問的是「是原來的百分之幾」。', 'misread'),
      ]),
      hints: hints(D(ans), '把原來當成 $100$，一步一步算。', '每一次變化都是「乘」：增加就乘比 $1$ 大的數，減少就乘比 $1$ 小的數。', `第一次之後是 $${100 + p.p}$，第二次要從 $${100 + p.p}$ 去減它自己的 $${p.r}\\%$。`, '第二次的百分率，要從第一次之後的量去算。'),
      steps: [S(`原來當成 $100$，第一次之後`, eq(`100*(1+${p.p}/100)`, `${100 + p.p}`), `增加 $${p.p}\\%$，就是變成原來的 $${100 + p.p}\\%$。`), S(`第二次再乘 $${100 - p.r}\\%$，得到 $${D(ans)}$`, eq(`${100 + p.p}*(1-${p.r}/100)`, D(ans)), `這次的「全部」是 $${100 + p.p}$，不是 $100$。`)],
      seconds: 75,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    if (level === 1) return qEq(qDiv(v, q(p.n)), q(p.p, 100));
    if (level === 2) return qEq(qSub(v, qMul(v, q(100 - p.p, 100))), q((p.n * p.p) / 100));
    // 從最後倒推兩次，要回到 100。
    return qEq(qDiv(qDiv(v, q(100 - p.r, 100)), q(100 + p.p, 100)), q(100));
  },
});
export const RATIO: readonly GeneratorSpec[] = [proportion, percent];
