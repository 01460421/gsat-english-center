/**
 * f.earth.quake 地震波、規模與震度。波速都由題目給定。
 * build 用公式；judge 把候選答案代回去，分別算 P 波與 S 波的到達時刻。
 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qDiv, qEq, qMul, qSub, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, say } from './kit';

const SKILL = sid('f.earth.quake');
const EQ = sid('f.math.linear-eq');
const KM = '\\mathrm{km}';
const S = '\\text{秒}';
const SPEEDS = [[6, 3], [6, 4], [7, 4], [8, 4], [5, 3], [8, 5]] as const;
const TOWNS = ['甲站', '乙站', '丙站', '某測站'] as const;
interface W { p: number; s: number; d: number; who: string; wave: 'P' | 'S'; at: number }
/** 距離 d 的兩種到達時間（秒）。 */
const lag = (w: W, d: Q): Q => qSub(qDiv(d, q(w.s)), qDiv(d, q(w.p)));
const speeds = (w: W): string => `P 波速度 $${w.p}\\ ${KM}/\\text{秒}$、S 波速度 $${w.s}\\ ${KM}/\\text{秒}$`;
const draw = (r: Parameters<Parameters<typeof level<W>>[0]['draw']>[0]): W => {
  const [p, s] = r.pick(SPEEDS);
  return { p, s, d: p * s * r.int(1, 14), who: r.pick(TOWNS), wave: r.pick(['P', 'S']), at: r.int(5, 40) };
};
const base: W = { p: 6, s: 4, d: 120, who: '甲站', wave: 'P', at: 10 };
/** 每公里慢幾秒，寫成分數算式。 */
const per = (w: W): string => `(1/${w.s}-1/${w.p})`;
const spTime = numFamily({
  skill: SKILL,
  family: 'sp-time',
  version: 1,
  levels: [
    level<W>({
      draw,
      fallback: base,
      ans: (w) => `${w.d}/${w.wave === 'P' ? w.p : w.s}`,
      stem: (w) => `${w.who}距離震源 $${w.d}\\ ${KM}$。${speeds(w)}。**${w.wave} 波**從震源傳到${w.who}要幾秒？`,
      hints: (w) => [`先圈出題目問的是哪一種波。`, '時間 ＝ 距離 ÷ 速度。', `${w.wave} 波每秒走 $${w.wave === 'P' ? w.p : w.s}$ 公里，看 $${w.d}$ 公里裡有幾個 $${w.wave === 'P' ? w.p : w.s}$。`],
      steps: (w) => [calc(`用 ${w.wave} 波的速度去除距離`, `${w.d}/${w.wave === 'P' ? w.p : w.s}`, '每秒走這麼多公里，走完全程要的秒數就是兩者相除。', S)],
      traps: (w) => [[`${w.d}/${w.wave === 'P' ? w.s : w.p}`, `用了另一種波的速度。題目問的是 ${w.wave} 波。`, 'misread'], [`${w.d}*${w.wave === 'P' ? w.p : w.s}`, '用乘的了。時間是距離除以速度。', 'concept']],
      check: (w, x) => qEq(qMul(x, q(w.wave === 'P' ? w.p : w.s)), q(w.d)),
      seconds: 30,
    }),
    level<W>({
      draw,
      fallback: base,
      ans: (w) => `${w.d}/${w.s}-${w.d}/${w.p}`,
      stem: (w) => `${w.who}距離震源 $${w.d}\\ ${KM}$。${speeds(w)}。${w.who}收到 P 波之後，再過幾秒會收到 S 波？`,
      hints: () => ['兩種波同時出發，誰先到？', '各自算出到達的時間，再相減。', '題目問的是「差幾秒」，不是「第幾秒」。'],
      steps: (w) => [calc('P 波要走多久', `${w.d}/${w.p}`, '時間是距離除以速度。', S), calc('S 波要走多久', `${w.d}/${w.s}`, 'S 波比較慢，花的時間比較長。', S), calc('相差幾秒', `${w.d / w.s}-${w.d / w.p}`, '兩種波同時從震源出發，所以直接相減。', S)],
      traps: (w) => [[`${w.d}/${w.s}`, '這是 S 波走的總時間，還要減掉 P 波的。', 'misread'], [`${w.d}/(${w.p}-${w.s})`, '不能先把速度相減再除。要分別算時間。', 'concept'], [`${w.d}/${w.p}`, '這是 P 波走的時間。', 'misread']],
      check: (w, x) => {
        // 一秒一秒看：P 波到達後再過 x 秒，S 波剛好走完全程。
        const t = qAdd(qDiv(q(w.d), q(w.p)), x);
        return qEq(qMul(t, q(w.s)), q(w.d));
      },
      seconds: 55,
    }),
    level<W>({
      draw,
      fallback: base,
      ans: (w) => `${num(lag(w, q(w.d)))}/${per(w)}`,
      stem: (w) => `${w.who}收到 P 波後，過了 $${num(lag(w, q(w.d)))}$ 秒才收到 S 波。${speeds(w)}。${w.who}距離震源幾公里？`,
      hints: (w) => ['設距離是 $x$ 公里，分別寫出兩種波要走幾秒。', `$\\dfrac{x}{${w.s}}-\\dfrac{x}{${w.p}}$ 就是相差的秒數。`, `每多 $${w.p * w.s}$ 公里，兩種波就多差 $${w.p - w.s}$ 秒。`],
      steps: (w) => [
        say(`設距離是 $x$ 公里：$\\dfrac{x}{${w.s}}-\\dfrac{x}{${w.p}}=${num(lag(w, q(w.d)))}$`, 'S 波的時間減 P 波的時間，就是相差的秒數。', EQ),
        calc(`每 $${w.p * w.s}$ 公里會差幾秒`, `${w.p * w.s}/${w.s}-${w.p * w.s}/${w.p}`, '用兩個速度的公倍數當一段，算起來都是整數。', S),
        calc('看有幾段，再換成公里', `${num(lag(w, q(w.d)))}/${w.p - w.s}*${w.p * w.s}`, '相差的秒數和距離成正比。', KM),
      ],
      traps: (w) => [[`${num(lag(w, q(w.d)))}*(${w.p}-${w.s})`, '不能用速度差去乘。兩種波不是同時到達的。', 'concept'], [`${num(lag(w, q(w.d)))}*${w.p}`, '這樣算是把相差的秒數當成 P 波走的時間了。', 'concept'], [`${num(lag(w, q(w.d)))}*${w.s}`, '這樣算是把相差的秒數當成 S 波走的時間了。', 'concept']],
      check: (w, x) => qEq(lag(w, x), lag(w, q(w.d))) && x.n > 0n,
      seconds: 85,
    }),
  ],
});

interface A { p: number; s: number; near: number; far: number; proc: number; city: string }
const drawA = (r: Parameters<typeof draw>[0]): A | null => {
  const [p, s] = r.pick(SPEEDS);
  const near = p * r.int(2, 6);
  const far = s * r.int(12, 45);
  const proc = r.int(5, 12);
  return far / s - near / p - proc < 3 ? null : { p, s, near, far, proc, city: r.pick(['甲市', '乙市', '丙鎮', '丁校']) };
};
const aBase: A = { p: 6, s: 4, near: 30, far: 120, proc: 10, city: '甲市' };
const alarm = numFamily({
  skill: SKILL,
  family: 'early-warning',
  version: 1,
  levels: [
    level<A>({
      draw: drawA,
      fallback: aBase,
      ans: (a) => `${a.near}/${a.p}+${a.proc}`,
      stem: (a) => `離震源最近的測站距離 $${a.near}\\ ${KM}$，P 波速度 $${a.p}\\ ${KM}/\\text{秒}$。測站收到 P 波後，再用 $${a.proc}$ 秒計算並發出警報。地震發生後第幾秒會發出警報？`,
      hints: (a) => ['把過程拆成兩段：波走路的時間、電腦計算的時間。', '走路的時間 ＝ 距離 ÷ 速度。', `先算 P 波走 $${a.near}$ 公里要幾秒，再加上計算的時間。`],
      steps: (a) => [calc('P 波傳到測站', `${a.near}/${a.p}`, '時間是距離除以速度。', S), calc('加上計算的時間', `${a.near / a.p}+${a.proc}`, '兩段是一前一後，所以相加。', S)],
      traps: (a) => [[`${a.near}/${a.p}`, '忘了加計算的時間。', 'misread'], [`${a.proc}`, '忘了 P 波傳到測站也要時間。', 'misread']],
      check: (a, x) => qEq(qMul(qSub(x, q(a.proc)), q(a.p)), q(a.near)),
      seconds: 40,
    }),
    level<A>({
      draw: drawA,
      fallback: aBase,
      ans: (a) => `${a.far}/${a.s}-${a.near / a.p + a.proc}`,
      stem: (a) => `地震發生後第 $${a.near / a.p + a.proc}$ 秒發出警報。${a.city}距離震源 $${a.far}\\ ${KM}$，S 波速度 $${a.s}\\ ${KM}/\\text{秒}$。${a.city}從收到警報到 S 波抵達，有幾秒可以應變？`,
      hints: () => ['主要的搖晃是哪一種波帶來的？', '先算 S 波在第幾秒到。', '應變時間 ＝ S 波到達的時刻 − 發出警報的時刻。'],
      steps: (a) => [calc(`S 波傳到${a.city}`, `${a.far}/${a.s}`, 'S 波比較慢，但搖晃通常比較大。', S), calc('減掉發出警報的時刻', `${a.far / a.s}-${a.near / a.p + a.proc}`, '警報用電波傳，幾乎馬上收到。', S)],
      traps: (a) => [[`${a.far}/${a.s}`, '這是 S 波到達的時刻，還要減掉發出警報的時刻。', 'misread'], [`${a.far}/${a.s}+${a.near / a.p + a.proc}`, '應變時間是兩個時刻相差，不是相加。', 'concept']],
      check: (a, x) => qEq(qMul(qAdd(x, q(a.near / a.p + a.proc)), q(a.s)), q(a.far)),
      seconds: 50,
    }),
    level<A>({
      draw: drawA,
      fallback: aBase,
      ans: (a) => `${a.far}/${a.s}-(${a.near}/${a.p}+${a.proc})`,
      stem: (a) => `最近的測站距離震源 $${a.near}\\ ${KM}$，收到 P 波後再用 $${a.proc}$ 秒計算並發出警報。${a.city}距離震源 $${a.far}\\ ${KM}$。P 波速度 $${a.p}\\ ${KM}/\\text{秒}$、S 波速度 $${a.s}\\ ${KM}/\\text{秒}$，警報傳送的時間不計。${a.city}在 S 波抵達前有幾秒可以應變？`,
      hints: () => ['畫一條時間線，把「地震發生」放在 0 秒。', '線上要標兩個時刻：發出警報、S 波到達。', '發出警報的時刻要包含 P 波走路和計算兩段。'],
      steps: (a) => [calc('發出警報的時刻', `${a.near}/${a.p}+${a.proc}`, 'P 波先傳到測站，再加上計算的時間。', S), calc(`S 波到${a.city}的時刻`, `${a.far}/${a.s}`, '時間是距離除以速度。', S), calc('兩個時刻相差', `${a.far / a.s}-${a.near / a.p + a.proc}`, '收到警報到 S 波抵達之間，就是應變時間。', S)],
      traps: (a) => [[`${a.far}/${a.s}-${a.proc}`, '漏掉 P 波傳到測站的時間。', 'misread'], [`${a.far}/${a.s}-${a.near}/${a.p}`, '漏掉計算的時間。', 'misread'], [`${a.far}/${a.p}-(${a.near}/${a.p}+${a.proc})`, '主要搖晃是 S 波，要用 S 波的速度。', 'concept'], [`${a.far}/${a.s}`, '這是 S 波到達的時刻，不是應變時間。', 'misread']],
      check: (a, x) => {
        const issue = qAdd(qDiv(q(a.near), q(a.p)), q(a.proc));
        return qEq(qMul(qAdd(issue, x), q(a.s)), q(a.far));
      },
      seconds: 100,
    }),
  ],
});

interface M { lo: number; k: number; n: number }
const mag = (x: number): string => (x / 10).toFixed(1);
/** 一級一級乘上去。 */
const climb = (k: number, by: number): Q => Array.from({ length: k }).reduce<Q>((a) => qMul(a, q(by)), q(1));
const magnitude = numFamily({
  skill: SKILL,
  family: 'magnitude',
  version: 1,
  levels: [
    level<M>({
      draw: (r) => ({ lo: r.int(30, 60), k: r.int(1, 3), n: 0 }),
      fallback: { lo: 40, k: 2, n: 0 },
      ans: (m) => `10^${m.k}`,
      stem: (m) => `規模每增加 1，同一個距離測到的地震波振幅約變成 10 倍。規模 $${mag(m.lo + 10 * m.k)}$ 的地震，振幅大約是規模 $${mag(m.lo)}$ 的幾倍？`,
      hints: () => ['先算規模相差多少。', '每差 1，就乘一次 10。', '是連續相乘，不是相加。'],
      steps: (m) => [calc('規模相差', `${mag(m.lo + 10 * m.k)}-${mag(m.lo)}`, '倍數由相差多少決定，和從幾開始無關。'), calc('每差 1 乘一次 10', `10^${m.k}`, '一級一級往上乘。', '\\text{倍}')],
      traps: (m) => [[`${m.k}`, '這是規模相差多少，還要換成倍數。', 'misread'], [`10*${m.k}`, '每差 1 是「再乘 10」，不是「再加 10」。', 'concept'], [`1000^${m.k}`, '這比較像能量的倍數，題目問的是振幅。', 'misread']],
      check: (m, x) => qEq(x, climb(m.k, 10)),
      seconds: 30,
    }),
    level<M>({
      draw: (r) => ({ lo: r.int(25, 55), k: r.pick([2, 4]), n: 0 }),
      fallback: { lo: 40, k: 2, n: 0 },
      ans: (m) => `1000^(${m.k}/2)`,
      stem: (m) => `規模每增加 2，釋放的能量約變成 1000 倍。規模 $${mag(m.lo + 10 * m.k)}$ 的地震，釋放的能量大約是規模 $${mag(m.lo)}$ 的幾倍？`,
      hints: () => ['先算規模相差多少。', '每差 2，就乘一次 1000。', '看相差的數字裡有幾個 2。'],
      steps: (m) => [calc('規模相差', `${mag(m.lo + 10 * m.k)}-${mag(m.lo)}`, '倍數由相差多少決定。'), calc('每差 2 乘一次 1000', `1000^${m.k / 2}`, `相差 $${m.k}$，裡面有 $${m.k / 2}$ 個 2。`, '\\text{倍}')],
      traps: (m) => [[`10^${m.k}`, '這是振幅的倍數，題目問的是能量。', 'misread'], [`1000*${m.k}`, '每差 2 是再乘一次 1000，不是把 1000 乘上相差的數。', 'concept'], [`1000^${m.k}`, '每差 2 才乘一次，不是每差 1。', 'misread']],
      check: (m, x) => qEq(x, climb((m.k / 2) * 3, 10)),
      seconds: 45,
    }),
    level<M>({
      draw: (r) => ({ lo: r.int(25, 60), k: r.pick([2, 2, 4]), n: r.pick([1, 2, 3, 4, 5, 6, 8]) }),
      fallback: { lo: 40, k: 2, n: 1 },
      ans: (m) => `1000^(${m.k}/2)*${m.n}`,
      stem: (m) => `規模每增加 2，釋放的能量約變成 1000 倍。${m.n === 1 ? '一次' : `$${m.n}$ 次`}規模 $${mag(m.lo + 10 * m.k)}$ 的地震，釋放的總能量大約等於幾次規模 $${mag(m.lo)}$ 的地震？`,
      hints: () => ['先只看一次大地震。', '一次大地震的能量是一次小地震的幾倍，就等於幾次小地震。', '算出一次的倍數，再乘上大地震的次數。'],
      steps: (m) => [calc('規模相差', `${mag(m.lo + 10 * m.k)}-${mag(m.lo)}`, '倍數由相差多少決定。'), calc('一次大地震等於幾次小地震', `1000^${m.k / 2}`, `相差 $${m.k}$，裡面有 $${m.k / 2}$ 個 2。`, '\\text{次}'), calc('乘上大地震的次數', `${1000 ** (m.k / 2)}*${m.n}`, '總能量是一次一次加起來的。', '\\text{次}')],
      traps: (m) => [[`10^${m.k}*${m.n}`, '用了振幅的倍數，題目問的是能量。', 'misread'], [`${m.k}*${m.n}`, '規模的差不能直接當成能量的倍數。', 'concept'], [`1000^(${m.k}/2)`, '這是一次大地震的，還要乘上次數。', 'misread']],
      check: (m, x) => qEq(qDiv(x, q(m.n)), climb((m.k / 2) * 3, 10)),
      seconds: 60,
    }),
  ],
});
export const QUAKE: readonly GeneratorSpec[] = [spTime, alarm, magnitude];
