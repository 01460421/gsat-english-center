/** f.math.similarity 相似形與面積比。judge 用坐標或交叉相乘檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qEq, qMul, qText, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, gcd, hints, mq, thenEq } from './kit-a';

const SKILL = sid('f.math.similarity');
const seg = (s: string): string => `$\\overline{${s}}$`;

interface Le {
  /** 比 m:n；k 是另一組邊的「一份」；d 是題目中間的距離等。 */
  m: number;
  n: number;
  k: number;
  j: number;
  kind: number;
}
const length = defineGenerator<Le>({
  skill: SKILL,
  family: 'length',
  version: 1,
  source: 'calc',
  draw(r) {
    const [m, n] = [r.int(2, 9), r.int(2, 9)];
    if (m >= n || gcd(m, n) > 1) return null;
    const p = { m, n, k: r.int(2, 9), j: r.int(1, 6), kind: r.int(0, 1) };
    return p.k === p.j ? null : p;
  },
  fallback: () => ({ m: 2, n: 5, k: 3, j: 4, kind: 0 }),
  build(p, level) {
    const { m: a, n: b, k, j } = p;
    if (level === 1) {
      // AB:DE＝a:b 份；BC＝a·k，求 EF＝b·k（kind 1 反過來）
      const [x, y] = p.kind === 0 ? [a, b] : [b, a];
      const ans = y * k;
      const st = eq(`${x * j}*x`, `${y * j}*${x * k}`, { x: ans });
      return {
        kind: 'number',
        stem: `三角形 $ABC$ 和三角形 $DEF$ 相似，$A$、$B$、$C$ 依序對應 $D$、$E$、$F$。${seg('AB')} 長 $${x * j}$，${seg('DE')} 長 $${y * j}$，${seg('BC')} 長 $${x * k}$，${seg('EF')} 長是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(x * k + (y - x) * j, '相似是「放大相同的倍數」，不是「加上相同的長度」。'),
          T(q(x * k * x, y), '倍數乘反了。先看 $DEF$ 是比較大還是比較小。', 'logic', 'ratio'),
          T(y * j, `這是 ${seg('DE')}，題目問的是 ${seg('EF')}。`, 'misread'),
        ]),
        hints: hints(`${ans}`, `先找對應邊：${seg('AB')} 對 ${seg('DE')}，${seg('BC')} 對 ${seg('EF')}。`, '對應邊的比都一樣。', `從 $ABC$ 到 $DEF$，邊長的比是 $${x * j}:${y * j}$。`, '列出比例式，再交叉相乘。'),
        steps: [S(`設 ${seg('EF')} 是 $x$，對應邊的比相等，交叉相乘`, st, `$${x * j}:${y * j}=${x * k}:x$。`, 'ratio'), S(`解出 $x=${ans}$`, thenEq(st, 'x', `${ans}`), '兩邊除以 $x$ 前面的數。', 'linear-eq')],
        seconds: 45,
      };
    }
    if (level === 2) {
      // D 在 AB、E 在 AC、DE∥BC；AD＝a·j，DB＝(b−a)·j
      if (p.kind === 0) {
        const [ad, db, de, ans] = [a * j, (b - a) * j, a * k, b * k];
        return {
          kind: 'number',
          stem: `三角形 $ABC$ 中，$D$ 在 ${seg('AB')} 上，$E$ 在 ${seg('AC')} 上，${seg('DE')} 和 ${seg('BC')} 平行。${seg('AD')} 長 $${ad}$，${seg('DB')} 長 $${db}$，${seg('DE')} 長 $${de}$，${seg('BC')} 長是多少？`,
          answer: `${ans}`,
          traps: numberTraps(q(ans), [
            T(q(de * db, ad), `${seg('DB')} 不是大三角形的邊。要用整條 ${seg('AB')}，也就是 $${ad}+${db}$。`),
            T(q(de * ad, ad + db), '倍數乘反了。大三角形的邊一定比較長。', 'logic', 'ratio'),
            T(de + db, '相似是放大相同的倍數，不是加上相同的長度。'),
          ]),
          hints: hints(`${ans}`, '平行，所以小三角形 $ADE$ 和大三角形 $ABC$ 的角都一樣，兩個相似。', `和 ${seg('DE')} 對應的是 ${seg('BC')}；和 ${seg('AD')} 對應的是整條 ${seg('AB')}。`, `${seg('AB')} 長是 $${ad + db}$，所以比是 $${ad}:${ad + db}$。`, '用整條邊的比來算。'),
          steps: [S(`先求整條 ${seg('AB')}`, eq(`${ad}+${db}`, `${ad + db}`), '小三角形的邊要和「大三角形的整條邊」對應。', 'integers'), S(`照比例放大，${seg('BC')} 長是 $${ans}$`, eq(`${de}*${ad + db}/${ad}`, `${ans}`), `$${ad}:${ad + db}=${de}:$ ${seg('BC')}。`, 'ratio')],
          seconds: 60,
        };
      }
      const [de, bc, ad, ans] = [a * k, b * k, a * j, (b - a) * j];
      return {
        kind: 'number',
        stem: `三角形 $ABC$ 中，$D$ 在 ${seg('AB')} 上，$E$ 在 ${seg('AC')} 上，${seg('DE')} 和 ${seg('BC')} 平行。${seg('DE')} 長 $${de}$，${seg('BC')} 長 $${bc}$，${seg('AD')} 長 $${ad}$，${seg('DB')} 長是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(b * j, `這是整條 ${seg('AB')}，還要減去 ${seg('AD')}。`, 'misread'),
          T(q(ad * de, bc), '倍數乘反了。', 'logic', 'ratio'),
          T(bc - de, '相似是放大相同的倍數，不是相差相同的長度。'),
        ]),
        hints: hints(`${ans}`, '小三角形 $ADE$ 和大三角形 $ABC$ 相似。', `先求整條 ${seg('AB')}，再減去 ${seg('AD')}。`, `邊長的比是 $${de}:${bc}$，所以整條 ${seg('AB')} 是 $${b * j}$。`, '先求整條，再減去已知的一段。'),
        steps: [S(`先求整條 ${seg('AB')}`, eq(`${ad}*${bc}/${de}`, `${b * j}`), `$${de}:${bc}=${ad}:$ ${seg('AB')}。`, 'ratio'), S(`減去 ${seg('AD')}，${seg('DB')} 長是 $${ans}$`, eq(`${b * j}-${ad}`, `${ans}`), `${seg('DB')} 是整條減去小三角形的那一段。`, 'integers')],
        seconds: 65,
      };
    }
    // 路燈：人高 a·h、燈高 b·h；人離燈 d、影長 s：s/(s+d)＝a/b → s＝a·d/(b−a)
    const [hp, hl] = [a, b];
    const dist = (b - a) * k;
    const s = a * k;
    if (p.kind === 0)
      return {
        kind: 'number',
        stem: `一盞燈離地面 $${hl * 50}$ 公分，一根直立的木棒高 $${hp * 50}$ 公分，立在離燈柱底 $${dist * 10}$ 公分的地面上。燈光照出的木棒影子長幾公分？`,
        answer: `${s * 10}`,
        traps: numberTraps(q(s * 10), [
          T(q(dist * 10 * hp, hl), `大三角形的底是「距離加影長」，不是只有 $${dist * 10}$。`),
          T((s + dist) * 10, '這是影子末端到燈柱底的距離，還要減去木棒到燈柱的距離。', 'misread'),
          T(q(dist * 10 * hl, hp), '比例用反了，而且底邊要包含影子。', 'logic', 'ratio'),
        ]),
        hints: hints(`${s * 10}`, '從側面畫圖：燈頂、木棒頂、影子末端在同一條直線上。', '影子末端是兩個相似三角形共用的頂點。小的底是影長，大的底是影長加距離。', `設影長是 $x$，列成 $${hp * 50}:${hl * 50}=x:(x+${dist * 10})$。`, '列出比例式，再解方程式。'),
        steps: [
          S('設影長是 $x$，用相似三角形列式', eq(`${hl * 50}*x`, `${hp * 50}*(x+${dist * 10})`, { x: s * 10 }), '高的比等於底的比，交叉相乘。', 'ratio'),
          S(`解出影長是 $${s * 10}$`, thenEq(eq(`${hl * 50}*x`, `${hp * 50}*(x+${dist * 10})`, { x: s * 10 }), 'x', `${s * 10}`), '展開後把 $x$ 移到同一邊。', 'linear-eq'),
        ],
        seconds: 100,
      };
    // 梯形對角線交點：AD∥BC，AD＝a·j，BC＝b·j，AC＝(a+b)·k，求 AO
    return {
      kind: 'number',
      stem: `梯形 $ABCD$ 中，${seg('AD')} 和 ${seg('BC')} 平行，兩條對角線交於 $O$。${seg('AD')} 長 $${a * j}$，${seg('BC')} 長 $${b * j}$，${seg('AC')} 長 $${(a + b) * k}$，${seg('AO')} 長是多少？`,
      answer: `${s}`,
      traps: numberTraps(q(s), [
        T(b * k, `這是 ${seg('OC')}。${seg('AO')} 在比較短的 ${seg('AD')} 那一側。`, 'misread'),
        T(q((a + b) * k * a, b), `全長要分成 $${a}+${b}$ 份，不是 $${b}$ 份。`, 'concept', 'ratio'),
        T(q((a + b) * k, 2), '交點不會在正中間，除非上下底一樣長。', 'guess'),
      ]),
      hints: hints(`${s}`, '平行線造成內錯角相等，三角形 $AOD$ 和 $COB$ 相似。', `${seg('AO')} 和 ${seg('OC')} 是對應邊，比等於上底比下底。`, `比是 $${a}:${b}$，所以把 ${seg('AC')} 分成 $${a + b}$ 份。`, '照比例把整條對角線分開。'),
      steps: [S(`${seg('AO')} 和 ${seg('OC')} 的比是 $${a}:${b}$，全長是 $${a + b}$ 份，一份是`, eq(`${(a + b) * k}/${a + b}`, `${k}`), '三角形 $AOD$ 和 $COB$ 相似，對應邊的比等於上底比下底。', 'ratio'), S(`${seg('AO')} 是 $${a}$ 份，長 $${s}$`, eq(`${a}*${k}`, `${s}`), '短的那一側對應短的底。', 'integers')],
      seconds: 85,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const { m: a, n: b, k, j } = p;
    const x = num(v);
    const ok = (l: number, r: number): boolean => Math.abs(l - r) < 1e-9 * Math.max(1, Math.abs(l));
    if (level === 1) return p.kind === 0 ? ok(a * j * x, b * j * a * k) : ok(b * j * x, a * j * b * k);
    // 擺坐標：A(0,0)、B(0,−AB)，DE 在 y＝−AD；用寬度和深度成正比檢查。
    if (level === 2) return p.kind === 0 ? ok((a * k) / (a * j), x / (b * j)) : ok((a * k) / (a * j), (b * k) / (a * j + x));
    // 燈頂 (0,H)、影子末端 (d+x,0) 的直線，在 d 的高度要等於木棒高。
    if (p.kind === 0) return x > 0 && ok(b * 50 * (1 - ((b - a) * k * 10) / ((b - a) * k * 10 + x)), a * 50);
    return ok(x * b, ((a + b) * k - x) * a);
  },
});
const num = (v: Q): number => Number(v.n) / Number(v.d);

interface Ar {
  m: number;
  n: number;
  k: number;
  kind: number;
}
const area = defineGenerator<Ar>({
  skill: SKILL,
  family: 'area',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [m, n] = [r.int(1, 7), r.int(2, 9)];
    if (m >= n || gcd(m, n) > 1) return null;
    const p = { m, n, k: r.int(1, 12), kind: r.int(0, level === 1 ? 2 : 1) };
    return n * n * p.k > 900 ? null : p;
  },
  fallback: () => ({ m: 2, n: 3, k: 5, kind: 0 }),
  build(p, level) {
    const { m: a, n: b, k } = p;
    const [A, B] = [a * a * k, b * b * k];
    if (level === 1) {
      if (p.kind === 2) {
        const v = q(a * a, b * b);
        return {
          kind: 'number',
          stem: `兩個相似三角形的對應邊長比是 $${a}:${b}$，小三角形的面積是大三角形的幾倍？（寫成分數）`,
          answer: qText(v),
          traps: numberTraps(v, [T(q(a, b), '這是邊長的比。面積有長和寬兩個方向，倍數要乘兩次。'), T(q(b * b, a * a), '方向反了。小的除以大的，會小於 $1$。', 'misread'), T(q(2 * a, 2 * b), '平方是自己乘自己，不是乘以 $2$。', 'concept', 'exponents')]),
          hints: hints(qText(v), '底變成幾倍、高也變成幾倍，面積會變成幾倍？', '面積比是邊長比的平方。', `把 $${a}$ 和 $${b}$ 各自平方。`, '把邊長比的兩個數各自平方。'),
          steps: [S(`底和高都是大的 ${mq(q(a, b))} 倍，面積是 ${mq(v)} 倍`, eq(`(${a}/${b})^2`, qText(v)), '面積是底乘高（再除以 $2$），所以倍數要乘兩次。', 'exponents')],
          seconds: 35,
        };
      }
      const [from, to, ans] = p.kind === 0 ? [a, b, B] : [b, a, A];
      const given = p.kind === 0 ? A : B;
      return {
        kind: 'number',
        stem: `兩個相似三角形的對應邊長比是 $${a}:${b}$，${p.kind === 0 ? '小' : '大'}三角形的面積是 $${given}$，${p.kind === 0 ? '大' : '小'}三角形的面積是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(q(given * to, from), '這樣是用邊長的比。面積比是邊長比的平方。'),
          T(q(given * from * from, to * to), '方向反了。先看要求的是大的還是小的。', 'logic', 'ratio'),
          T(q(given * 2 * to, from), '平方是自己乘自己，不是乘以 $2$。', 'concept', 'exponents'),
        ]),
        hints: hints(`${ans}`, '面積比和邊長比不一樣。底和高都會跟著放大。', '面積比是邊長比的平方。', `面積比是 $${a * a}:${b * b}$。`, '先寫出面積比，再照比例算。'),
        steps: [S('面積比是邊長比的平方', eq(`(${to}/${from})^2`, qText(q(to * to, from * from))), '底和高都乘了同樣的倍數，所以面積要乘兩次。', 'exponents'), S(`面積是 $${ans}$`, eq(`${given}*${to * to}/${from * from}`, `${ans}`), '照面積的比放大或縮小。', 'ratio')],
        seconds: 45,
      };
    }
    if (level === 2) {
      // 由面積比求邊長：A:B，已知一邊 a·k2
      const [e, f] = [a * (k + 1), b * (k + 1)];
      const [from, to, ans] = p.kind === 0 ? [a, b, f] : [b, a, e];
      const given = p.kind === 0 ? e : f;
      return {
        kind: 'number',
        stem: `兩個相似三角形的面積是 $${A}$ 和 $${B}$，${p.kind === 0 ? '小' : '大'}三角形的一邊長是 $${given}$，${p.kind === 0 ? '大' : '小'}三角形的對應邊長是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [
          T(q(given * to * to, from * from), '這樣是用面積的比。邊長比要把面積比開根號。', 'concept', 'radicals'),
          T(q(given * from, to), '方向反了。大三角形的邊比較長。', 'logic', 'ratio'),
          T(given + Math.abs(B - A), '相似看的是倍數，不是相差多少。'),
        ]),
        hints: hints(`${ans}`, '先把兩個面積的比化成最簡。', '面積比是邊長比的平方，倒回來就要開根號。', `面積比是 $${a * a}:${b * b}$，開根號得到邊長比。`, '把面積比的兩個數各自開根號。'),
        steps: [S('面積比化簡', eq(`${A}/${B}`, qText(q(a * a, b * b))), '兩個面積同除以公因數。', 'fractions'), S('開根號，得到邊長比', eq(`sqrt(${a * a}/${b * b})`, qText(q(a, b))), '邊長比的平方是面積比，所以要倒回去。', 'radicals'), S(`對應邊長是 $${ans}$`, eq(`${given}*${to}/${from}`, `${ans}`), '照邊長比放大或縮小。', 'ratio')],
        seconds: 65,
      };
    }
    const trap = B - A;
    const ans = p.kind === 0 ? trap : A;
    return {
      kind: 'number',
      stem: `三角形 $ABC$ 中，$D$ 在 ${seg('AB')} 上，$E$ 在 ${seg('AC')} 上，${seg('DE')} 和 ${seg('BC')} 平行，$\\overline{AD}:\\overline{DB}=${a}:${b - a}$。${p.kind === 0 ? `三角形 $ADE$ 的面積是 $${A}$，梯形 $DBCE$` : `梯形 $DBCE$ 的面積是 $${trap}$，三角形 $ADE$`} 的面積是多少？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [
        T(p.kind === 0 ? B : q(trap * a * a, b * b), p.kind === 0 ? '這是整個三角形 $ABC$，還要減去上面的小三角形。' : `$${b * b}$ 份是整個大三角形，梯形只有 $${b * b - a * a}$ 份。`, p.kind === 0 ? 'misread' : 'concept'),
        T(p.kind === 0 ? q(A * (b - a) ** 2, a * a) : q(trap * a * a, (b - a) ** 2), `梯形和小三角形不相似，不能用 $${a}:${b - a}$ 的平方。`),
        T(p.kind === 0 ? q(A * (b - a), a) : q(trap * a, b - a), '面積比不等於邊長比，要先換成整條邊再平方。'),
      ]),
      hints: hints(`${ans}`, '相似的是小三角形 $ADE$ 和整個三角形 $ABC$，不是和梯形。', `$\\overline{AD}:\\overline{AB}$ 是 $${a}:${b}$，面積比就是它們的平方比。`, `小三角形 $${a * a}$ 份，整個三角形 $${b * b}$ 份，梯形就是相減的份數。`, '用份數來想：整個減去小的就是梯形。'),
      steps: [S('梯形的份數', eq(`${b}^2-${a}^2`, `${b * b - a * a}`), `$\\overline{AD}:\\overline{AB}=${a}:${b}$，面積比是 $${a * a}:${b * b}$，相減就是梯形。`, 'exponents'), S(`${p.kind === 0 ? '梯形' : '三角形 $ADE$ '}的面積是 $${ans}$`, eq(p.kind === 0 ? `${A}*${b * b - a * a}/${a * a}` : `${trap}*${a * a}/${b * b - a * a}`, `${ans}`), '照份數的比來算。', 'ratio')],
      seconds: 95,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const { m: a, n: b, k } = p;
    const Z = (n: number): Q => q(n);
    if (level === 1) return p.kind === 2 ? qEq(qMul(v, Z(b * b)), Z(a * a)) : p.kind === 0 ? qEq(qMul(v, Z(a * a)), Z(a * a * k * b * b)) : qEq(qMul(v, Z(b * b)), Z(b * b * k * a * a));
    // 邊長平方的比＝面積比。
    if (level === 2) return p.kind === 0 ? qEq(qMul(qMul(v, v), Z(a * a * k)), Z((a * (k + 1)) ** 2 * b * b * k)) && v.n > 0n : qEq(qMul(qMul(v, v), Z(b * b * k)), Z((b * (k + 1)) ** 2 * a * a * k)) && v.n > 0n;
    // 用底和高直接算：大三角形高 b、底 b（單位面積 2k）。小三角形高 a 底 a；梯形上底 a、下底 b、高 b−a。
    const [tri, trap] = [a * a * k, (a + b) * (b - a) * k];
    return qEq(qMul(v, Z(p.kind === 0 ? tri : trap)), Z(p.kind === 0 ? trap * a * a * k : tri * (b * b - a * a) * k));
  },
});
export const SIMILARITY: readonly GeneratorSpec[] = [length, area];
