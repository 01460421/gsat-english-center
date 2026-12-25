/** f.phy.waves 波長、頻率與波速。 */
import type { GeneratorSpec } from '../../generator';
import { PHY, U, calc, dec, lv, numberFamily, say } from './kit';

const SKILL = PHY.waves;
const CM = '\\mathrm{cm}';

interface Vfl {
  f: number;
  /** 波長以 0.1 公尺為單位。 */
  l: number;
  ask: 'v' | 'f' | 'l';
}
interface Period {
  /** 用哪一種說法出題；只換數字的同一段話看幾次就會背了。 */
  scene: number;
  /** 週期以 0.01 秒為單位，波長以公分為單位。 */
  T: number;
  l: number;
}
interface Travel {
  /** 波長（公分）、頻率、時間。 */
  l: number;
  f: number;
  t: number;
}
interface Enter {
  f: number;
  v1: number;
  v2: number;
}
interface Media {
  f: number;
  l1: number;
  v2: number;
}
const speed = (p: Vfl): string => dec(p.f * p.l);
const relation = numberFamily(SKILL, 'speed-relation', {
  1: lv<Vfl>({
    draw: (r) => ({ f: r.int(2, 60), l: r.int(2, 80), ask: r.pick(['v', 'f', 'l'] as const) }),
    fallback: { f: 5, l: 20, ask: 'v' },
    ans: (p) => (p.ask === 'v' ? `${p.f}*${dec(p.l)}` : p.ask === 'f' ? `${speed(p)}/${dec(p.l)}` : `${speed(p)}/${p.f}`),
    stem: (p) =>
      p.ask === 'v'
        ? `一列波的頻率是 $${p.f}\\ ${U.Hz}$，波長是 $${dec(p.l)}\\ ${U.m}$。波速是多少 $${U.ms}$？`
        : p.ask === 'f'
          ? `一列波的波速是 $${speed(p)}\\ ${U.ms}$，波長是 $${dec(p.l)}\\ ${U.m}$。頻率是多少 $${U.Hz}$？`
          : `一列波的波速是 $${speed(p)}\\ ${U.ms}$，頻率是 $${p.f}\\ ${U.Hz}$。波長是多少 $${U.m}$？`,
    hints: (p) => ['頻率是每秒送出幾個波，波長是一個波有多長。', '每秒前進的距離，等於每秒幾個波乘以每個波的長度。', p.ask === 'v' ? '兩個已知數相乘。' : p.ask === 'f' ? '每秒前進的距離，除以每個波的長度。' : '每秒前進的距離，除以每秒幾個波。'],
    steps: (p) => [
      say('寫下關係：波速＝頻率×波長', '每送出一個波，波就往前推進一個波長。'),
      p.ask === 'v' ? calc('頻率乘以波長', `${p.f}*${dec(p.l)}`, U.ms, '兩個都是已知的，直接相乘。') : p.ask === 'f' ? calc('波速除以波長', `${speed(p)}/${dec(p.l)}`, U.Hz, '兩邊都除以波長。') : calc('波速除以頻率', `${speed(p)}/${p.f}`, U.m, '兩邊都除以頻率。'),
    ],
    traps: (p) =>
      p.ask === 'v'
        ? [
            [`${dec(p.l)}/${p.f}`, '用除的了。每秒幾個波，乘以每個波多長，才是每秒前進多遠。', 'concept'],
            [`${p.f}/${dec(p.l)}`, '用除的了。每秒幾個波，乘以每個波多長，才是每秒前進多遠。', 'concept'],
          ]
        : [
            [`${speed(p)}*${p.ask === 'f' ? dec(p.l) : p.f}`, '用乘的了。波速已經是兩個相乘的結果，要用除的。', 'concept'],
            [`${p.ask === 'f' ? dec(p.l) : p.f}/${speed(p)}`, '除反了，是波速除以另一個量。', 'concept'],
          ],
    verify: (p) => (p.ask === 'v' ? [`x/${p.f}`, dec(p.l)] : p.ask === 'f' ? [`x*${dec(p.l)}`, speed(p)] : [`x*${p.f}`, speed(p)]),
    seconds: 30,
  }),
  2: lv<Period>({
    // 波長要像那個情境：浮標與繩子 20–160 公分；青蛙的波紋 2–15 公分，每秒走 0.2 到 0.6 公尺。其餘的波速每秒 0.1 到 1.6 公尺。
    draw(r) {
      const scene = r.int(0, 3);
      const frog = scene === 3;
      const T = r.pick(frog ? [10, 20, 25, 40, 50] : [10, 20, 25, 40, 50, 80, 100]);
      const l = frog ? r.int(2, 15) : r.int(scene === 2 ? 2 : 20, 160);
      return l * 10 >= T * (frog ? 2 : 1) && l * 10 <= T * (frog ? 6 : 16) ? { T, l, scene } : null;
    },
    fallback: { T: 20, l: 30, scene: 0 },
    digits: 3,
    ans: (p) => `${dec(p.l, 2)}/${dec(p.T, 2)}`,
    stem: (p) =>
      [
        `水面上的一個浮標每 $${dec(p.T, 2)}\\ ${U.s}$ 上下振動一次，相鄰兩個波峰相距 $${p.l}\\ ${CM}$。水波的波速是多少 $${U.ms}$？`,
        `手握著繩子一端上下抖，抖一次要 $${dec(p.T, 2)}\\ ${U.s}$，繩上的波長是 $${p.l}\\ ${CM}$。波沿著繩子前進，每秒走多少公尺？`,
        `某列波的週期是 $${dec(p.T, 2)}\\ ${U.s}$，一個完整的波長 $${p.l}\\ ${CM}$。求波速，單位用 $${U.ms}$。`,
        `池塘裡，青蛙跳水後產生一圈圈波紋。固定看一點，每隔 $${dec(p.T, 2)}\\ ${U.s}$ 有一個波峰經過；用尺量，兩圈波峰相隔 $${p.l}\\ ${CM}$。波紋往外擴散的速率是多少 $${U.ms}$？`,
      ][p.scene]!,
    hints: () => ['振動一次的時間叫週期；相鄰兩個波峰的距離叫什麼？', '一個週期內，波剛好前進一個波長。', '波長先換成公尺，再除以週期。'],
    steps: (p) => [calc('波長換成公尺', `${p.l}/100`, U.m, '答案要用公尺。', PHY.units), calc('一個波長除以一個週期', `${dec(p.l, 2)}/${dec(p.T, 2)}`, U.ms, '一個週期內，波前進一個波長的距離。')],
    traps: (p) => [
      [`${p.l}/${dec(p.T, 2)}`, '波長還沒換成公尺。', 'misread', PHY.units],
      [`${dec(p.l, 2)}*${dec(p.T, 2)}`, '把週期當成頻率了。題目給的是「幾秒一次」，不是「一秒幾次」。', 'concept'],
      [`2*${dec(p.l, 2)}/${dec(p.T, 2)}`, '波峰到下一個波峰就是一個波長，不用乘 2。', 'concept'],
    ],
    verify: (p) => [`x*${dec(p.T, 2)}*100`, String(p.l)],
    seconds: 55,
  }),
  3: lv<Travel>({
    draw(r) {
      const p = { l: r.int(2, 60) * 5, f: r.int(2, 40), t: r.int(2, 20) };
      return p.f !== p.t && p.l * p.f <= 60_000 ? p : null;
    },
    fallback: { l: 50, f: 4, t: 5 },
    ans: (p) => `${dec(p.l * p.f * p.t, 2)}/${p.t}/${dec(p.l, 2)}`,
    stem: (p) => `一列波在 $${p.t}$ 秒內前進了 $${dec(p.l * p.f * p.t, 2)}\\ ${U.m}$，相鄰兩個波峰相距 $${p.l}\\ ${CM}$。這列波的頻率是多少 $${U.Hz}$？`,
    hints: () => ['題目給的是距離和時間，可以先算出哪一個量？', '先求波速，再用波速＝頻率×波長。波長的單位要和波速一致。', '距離除以時間是波速；波長換成公尺；波速除以波長是頻率。'],
    steps: (p) => [calc('先求波速', `${dec(p.l * p.f * p.t, 2)}/${p.t}`, U.ms, '距離除以時間。', PHY.motion), calc('波長換成公尺', `${p.l}/100`, U.m, '波速用的是公尺。', PHY.units), calc('波速除以波長', `${dec(p.l * p.f, 2)}/${dec(p.l, 2)}`, U.Hz, '每秒前進的距離裡，有幾個波長，就是每秒幾個波。')],
    traps: (p) => [
      [`${dec(p.l * p.f, 2)}/${p.l}`, '波長還沒換成公尺。', 'misread', PHY.units],
      [`${dec(p.l * p.f * p.t, 2)}/${dec(p.l, 2)}`, '這是整段時間裡的波數，還要除以秒數。', 'concept'],
      [`${dec(p.l, 2)}/${dec(p.l * p.f, 2)}`, '這是週期（一次幾秒），題目問的是頻率。', 'misread'],
    ],
    verify: (p) => [`x*${dec(p.l, 2)}*${p.t}`, dec(p.l * p.f * p.t, 2)],
    seconds: 75,
  }),
}, 3);

interface Rope {
  n2: number;
  l: number;
}
interface Crests {
  n: number;
  /** 週期以 0.1 秒為單位。 */
  T: number;
}
interface Both {
  n: number;
  l: number;
  times: number;
  sec: number;
}
const snapshot = numberFamily(SKILL, 'count-waves', {
  1: lv<Rope>({
    draw: (r) => ({ n2: r.int(3, 16), l: r.int(2, 60) * 2 }),
    fallback: { n2: 5, l: 40 },
    ans: (p) => `${(p.n2 * p.l) / 2}/${dec(p.n2 * 5)}`,
    stem: (p) => `拍下一條繩子上的波，在 $${(p.n2 * p.l) / 2}\\ ${CM}$ 長的繩子上剛好有 $${dec(p.n2 * 5)}$ 個完整的波。波長是多少 $${CM}$？`,
    hints: () => ['波長是「一個」完整的波有多長。', '一個波峰加上一個波谷，才是一個完整的波。', '全長除以有幾個波。'],
    steps: (p) => [say('一個完整的波＝一個波峰加一個波谷', '從一個點到下一個「動作完全一樣」的點，是一個波長。'), calc('全長除以波的個數', `${(p.n2 * p.l) / 2}/${dec(p.n2 * 5)}`, CM, '平均分給每一個波。')],
    traps: (p) => [
      [`${(p.n2 * p.l) / 2}*${dec(p.n2 * 5)}`, '用乘的了。一個波比全長短，要用除的。', 'concept'],
      [`${(p.n2 * p.l) / 2}/${p.n2}`, '這是半個波的長度。一個波峰加一個波谷才是一個波長。', 'concept'],
    ],
    verify: (p) => [`x*${p.n2}/2`, String((p.n2 * p.l) / 2)],
    seconds: 35,
  }),
  2: lv<Crests>({
    draw: (r) => ({ n: r.int(3, 21), T: r.int(8, 60) }),
    fallback: { n: 6, T: 20 },
    ans: (p) => `${dec((p.n - 1) * p.T)}/(${p.n}-1)`,
    stem: (p) => `站在岸邊看水波通過一根木樁。從第 $1$ 個波峰通過開始計時，到第 $${p.n}$ 個波峰通過時，經過 $${dec((p.n - 1) * p.T)}$ 秒。這列水波的週期是多少 $${U.s}$？`,
    hints: (p) => ['先畫出來：從第 1 個波峰到第 2 個波峰，是幾個週期？', `從第 1 個到第 ${p.n} 個，中間有幾個間隔？間隔數比波峰數少 1。`, '全部的時間除以間隔數。'],
    steps: (p) => [calc('先數間隔', `${p.n}-1`, '', '第 1 個波峰是起點，還沒有經過任何一個週期。'), calc('時間除以間隔數', `${dec((p.n - 1) * p.T)}/${p.n - 1}`, U.s, '每一個間隔就是一個週期。')],
    traps: (p) => [
      [`${dec((p.n - 1) * p.T)}/${p.n}`, `除以波峰的個數了。第 1 個到第 $${p.n}$ 個之間，只有 $${p.n - 1}$ 個間隔。`, 'concept'],
      [`${p.n - 1}/${dec((p.n - 1) * p.T)}`, '這是頻率（一秒幾次），題目問的是週期（一次幾秒）。', 'misread'],
    ],
    verify: (p) => [`x*${p.n}-x`, dec((p.n - 1) * p.T)],
    seconds: 50,
  }),
  3: lv<Both>({
    draw(r) {
      const p = { n: r.int(3, 9), l: r.int(2, 40), times: r.int(3, 40), sec: r.pick([4, 5, 8, 10, 20]) };
      // 水波槽裡的波速大約每秒幾十公分。
      return p.times !== p.sec && p.l * p.times <= 100 * p.sec ? p : null;
    },
    fallback: { n: 5, l: 20, times: 30, sec: 10 },
    ans: (p) => `${(p.n - 1) * p.l}/(${p.n}-1)*${p.times}/${p.sec}`,
    stem: (p) => `水波槽裡，第 $1$ 個波峰到第 $${p.n}$ 個波峰的距離是 $${(p.n - 1) * p.l}\\ ${CM}$，水面上的一片葉子在 $${p.sec}$ 秒內上下振動 $${p.times}$ 次。水波的波速是多少 $\\mathrm{cm/s}$？`,
    hints: () => ['要分別找出波長和頻率。', '波長看波峰之間的間隔；頻率看每秒振動幾次。', '距離除以間隔數是波長，次數除以秒數是頻率，兩個相乘。'],
    steps: (p) => [
      calc('波長：距離除以間隔數', `${(p.n - 1) * p.l}/(${p.n}-1)`, CM, `$${p.n}$ 個波峰之間有 $${p.n - 1}$ 個間隔。`),
      calc('頻率：次數除以秒數', `${p.times}/${p.sec}`, U.Hz, '水面上的東西只跟著上下動，振動的頻率就是波的頻率。'),
      calc('頻率乘以波長', `${p.l}*${p.times}/${p.sec}`, '\\mathrm{cm/s}', '波速＝頻率×波長。'),
    ],
    traps: (p) => [
      [`${(p.n - 1) * p.l}/${p.n}*${p.times}/${p.sec}`, '波長除以波峰的個數了，要除以間隔數。', 'concept'],
      [`${p.l}*${p.sec}/${p.times}`, '把週期當成頻率了。頻率是次數除以秒數。', 'concept'],
      [`${(p.n - 1) * p.l}/${p.sec}`, '用整段距離除以秒數了，但波不是在這段時間剛好走這段距離。', 'concept'],
    ],
    verify: (p) => [`x*${p.sec}/${p.times}*${p.n - 1}`, String((p.n - 1) * p.l)],
    seconds: 85,
  }),
});

/** 換介質時頻率不變：這件事自成一種題型，漏掉它不能算會了。 */
const medium = numberFamily(SKILL, 'medium', {
  1: lv<Enter>({
    draw(r) {
      const p = { f: r.int(2, 90) * 5, v1: r.int(2, 40) * 10, v2: r.int(2, 40) * 10 };
      return p.v1 !== p.v2 && p.f !== p.v1 && p.f !== p.v2 && Number.isInteger((p.v2 * 100) / p.f) ? p : null;
    },
    fallback: { f: 50, v1: 300, v2: 200 },
    ans: (p) => String(p.f),
    stem: (p) => `頻率 $${p.f}\\ ${U.Hz}$ 的波，從介質甲進入介質乙，波速由 $${p.v1}\\ ${U.ms}$ 變成 $${p.v2}\\ ${U.ms}$。在介質乙裡，波的頻率是多少 $${U.Hz}$？`,
    hints: () => ['頻率是由誰決定的：波源，還是介質？', '交界處每秒來幾個波，就送出去幾個波。', '波速變了，跟著變的是波長，不是頻率。'],
    steps: (p) => [calc('跟著波速變的是波長：乙裡的波長', `${p.v2}/${p.f}`, U.m, '波速除以頻率。這是波長，還不是題目要的。'), say(`頻率由波源決定，進入乙也不變，仍是 $${p.f}\\ ${U.Hz}$`, '交界處的介質跟著一起振動，每秒進來幾個波，就出去幾個波。')],
    traps: (p) => [
      [`${p.f}*${p.v2}/${p.v1}`, '以為頻率會跟著波速變。跟著變的是波長。', 'concept'],
      [`${p.f}*${p.v1}/${p.v2}`, '以為頻率會跟著波速變。跟著變的是波長。', 'concept'],
      [`${p.v2}`, '這是波在乙裡的波速，題目問的是頻率。', 'misread'],
    ],
    verify: (p) => [`x/${p.f}`, '1'],
    seconds: 30,
  }),
  2: lv<Enter>({
    draw(r) {
      const p = { f: r.int(2, 100), v1: r.int(2, 60) * 5, v2: r.int(2, 60) * 5 };
      return p.v1 !== p.v2 && Number.isInteger((p.v2 * 100) / p.f) && Number.isInteger((p.v1 * 100) / p.f) ? p : null;
    },
    fallback: { f: 20, v1: 60, v2: 40 },
    ans: (p) => `${p.v2}/${p.f}`,
    stem: (p) => `頻率 $${p.f}\\ ${U.Hz}$ 的波從介質甲傳進介質乙，波速由 $${p.v1}\\ ${U.ms}$ 變成 $${p.v2}\\ ${U.ms}$。在介質乙裡，波長是多少 $${U.m}$？`,
    hints: () => ['進入新的介質，哪一個量不會變？', '頻率不變，所以乙的頻率你已經知道了。', '用乙的波速除以頻率。'],
    steps: (p) => [say('頻率不變，乙裡面也是同一個頻率', '頻率由波源決定。'), calc('乙的波速除以頻率', `${p.v2}/${p.f}`, U.m, '波速＝頻率×波長，兩個都用乙的。')],
    traps: (p) => [
      [`${p.v1}/${p.f}`, '這是在介質甲裡的波長。進入乙之後波速變了，波長也跟著變。', 'misread'],
      [`${p.v2}*${p.f}`, '用乘的了。波長是波速除以頻率。', 'concept'],
    ],
    verify: (p) => [`x*${p.f}`, String(p.v2)],
    seconds: 50,
  }),
  3: lv<Media>({
    draw(r) {
      const p = { f: r.int(2, 50), l1: r.int(2, 60), v2: r.int(2, 200) };
      const v1 = (p.f * p.l1) / 10;
      return v1 !== p.v2 && Number.isInteger((p.v2 * 100) / p.f) && Number.isInteger(v1 * 2) && v1 / p.v2 < 5 && p.v2 / v1 < 5 ? p : null;
    },
    fallback: { f: 10, l1: 6, v2: 4 },
    ans: (p) => `${p.v2}/${p.f}`,
    stem: (p) => `一列波在介質甲中的波速是 $${dec(p.f * p.l1)}\\ ${U.ms}$、波長是 $${dec(p.l1)}\\ ${U.m}$，接著進入介質乙，波速變成 $${p.v2}\\ ${U.ms}$。波在介質乙中的波長是多少 $${U.m}$？`,
    hints: () => ['波從一種介質進入另一種介質，哪一個量不會變？', '頻率由波源決定，進入新的介質也不變。', '先用甲的波速和波長求頻率，再用乙的波速除以頻率。'],
    steps: (p) => [calc('用介質甲求頻率', `${dec(p.f * p.l1)}/${dec(p.l1)}`, U.Hz, '波速除以波長。'), calc('用同一個頻率求乙的波長', `${p.v2}/${p.f}`, U.m, '交界處的介質跟著一起振動，每秒進來幾個波，就出去幾個波，所以頻率不變。')],
    traps: (p) => [
      [dec(p.l1), '以為波長不變。進入新的介質，不變的是頻率。', 'concept'],
      [`${dec(p.f * p.l1)}/${p.v2}*${dec(p.l1)}`, '比例反了。頻率不變時，波速變大，波長就變長；波速變小，波長就變短。', 'concept', PHY.ratio],
      [`${p.v2}/${dec(p.l1)}`, '用乙的波速配甲的波長了，要用同一個介質裡的量。', 'concept'],
    ],
    verify: (p) => [`x/${dec(p.l1)}`, `${p.v2}/${dec(p.f * p.l1)}`],
    seconds: 75,
  }),
}, 2);

export const WAVES: readonly GeneratorSpec[] = [relation, snapshot, medium];
