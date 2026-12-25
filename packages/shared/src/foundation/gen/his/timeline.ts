/**
 * f.his.timeline 年代換算與先後順序：世紀、年號與民國、相隔幾年。
 * build 用公式；judge 用另一條路（檢查年份是否落在那個世紀、一年一年數、天文紀年）。
 */
import type { GeneratorSpec } from '../../generator';
import { q, qEq, qNum, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, say, val } from './kit';

const SKILL = sid('f.his.timeline');
const YEAR = '\\text{年}';
const up = (y: number): number => Math.ceil(y / 100) * 100;
const whole = (x: Q): number | null => (x.d === 1n ? qNum(x) : null);

interface Y { y: number; c: number; k: number }
interface S { a: number; b: number }
const century = numFamily({
  skill: SKILL,
  family: 'century',
  version: 1,
  levels: [
    level<Y>({
      // 四分之一的題目用整百年，那是最容易錯的地方。
      draw: (r) => ({ y: r.int(1, 4) === 1 ? r.int(2, 20) * 100 : r.int(201, 2020), c: 0, k: 0 }),
      fallback: { y: 1624, c: 0, k: 0 },
      ans: (p) => `${up(p.y)}/100`,
      stem: (p) => `西元 $${p.y}$ 年是第幾世紀？`,
      hints: () => ['第 1 世紀是哪一年到哪一年？從 1 年開始數 100 年。', '每個世紀的最後一年是整百年。例如第 5 世紀結束在 500 年。', '把年份往後找，碰到的第一個整百年是多少？本身就是整百年的，不必再往後。'],
      steps: (p) => [say(`從 $${p.y}$ 年往後找整百年：$${up(p.y)}$ 年`, p.y % 100 === 0 ? '它自己就是整百年，正好是那個世紀的最後一年。' : '這是它所在世紀的最後一年。'), calc('整百年除以 100，就是第幾世紀', `${up(p.y)}/100`, '每個世紀都是 100 年。')],
      traps: (p) => [[`${Math.floor(p.y / 100)}`, '直接拿前面的數字了。第 1 世紀是 1 到 100 年，所以前面的數字要再加 1。', 'concept'], [`${Math.floor(p.y / 100) + 1}`, '整百年是那個世紀的最後一年，還沒進入下一個世紀。', 'concept']],
      check: (p, x) => {
        const n = whole(x);
        return n !== null && 100 * (n - 1) < p.y && p.y <= 100 * n;
      },
      seconds: 25,
    }),
    level<Y>({
      draw: (r) => ({ y: 0, c: r.int(3, 21), k: r.pick([1, 100, r.int(2, 99)]) }),
      fallback: { y: 0, c: 17, k: 1 },
      ans: (p) => `(${p.c}-1)*100+${p.k}`,
      stem: (p) => `第 $${p.c}$ 世紀的${p.k === 1 ? '第一年' : p.k === 100 ? '最後一年' : `第 $${p.k}$ 年`}，是西元幾年？`,
      hints: (p) => [`先想：第 ${p.c} 世紀之前，已經過完幾個世紀？`, '過完的每個世紀都是 100 年。', `前面過完了 $${p.c - 1}$ 個世紀，再往後數 $${p.k}$ 年。`],
      steps: (p) => [calc(`前面過完 $${p.c - 1}$ 個世紀`, `(${p.c}-1)*100`, '一個世紀 100 年。', YEAR), calc(`再往後數 $${p.k}$ 年`, `${(p.c - 1) * 100}+${p.k}`, p.k === 1 ? '下一年就是新世紀的第一年。' : '從這個世紀的第一年開始數。', YEAR)],
      traps: (p) => [[`${p.c}*100+${p.k}`, `第 ${p.c} 世紀不是從 ${p.c}00 年開始。前面只過完 ${p.c - 1} 個世紀。`, 'concept'], [`(${p.c}-1)*100+${p.k}-1`, '紀年從 1 開始，沒有第 0 年，所以少算了一年。', 'concept'], [`(${p.c}-2)*100+${p.k}`, '多減了一個世紀。', 'calculation']],
      check: (p, x) => {
        const n = whole(x);
        // 從世紀的第一年往後數：第 k 年和第一年相差 k−1，而且要落在這個世紀。
        return n !== null && Math.ceil(n / 100) === p.c && ((n - 1) % 100) + 1 === p.k;
      },
      seconds: 40,
    }),
    level<S>({
      draw: (r) => ({ a: r.int(101, 900), b: r.int(101, 1900) }),
      fallback: { a: 221, b: 220 },
      ans: (p) => `${up(p.a)}/100+${up(p.b)}/100`,
      stem: (p) => `某個文明從西元前 $${p.a}$ 年延續到西元 $${p.b}$ 年。它一共跨到幾個世紀？（只沾到一年也算一個）`,
      hints: () => ['把西元前和西元後分開數。', '西元前也是每 100 年一個世紀，數字越大離現在越遠。', '先看起點在西元前第幾世紀，再看終點在西元第幾世紀；中間沒有「第 0 世紀」。'],
      steps: (p) => [calc(`西元前 $${p.a}$ 年在西元前第幾世紀`, `${up(p.a)}/100`, '往離現在更遠的方向找整百年，再除以 100。從這裡到西元前 1 世紀，剛好就是這麼多個。', '\\text{個}'), calc(`西元 $${p.b}$ 年在第幾世紀`, `${up(p.b)}/100`, '從第 1 世紀數到這裡，也是這麼多個。', '\\text{個}'), calc('合起來', `${up(p.a) / 100}+${up(p.b) / 100}`, '沒有第 0 世紀，直接相加。', '\\text{個}')],
      traps: (p) => [[`${up(p.a)}/100+${up(p.b)}/100-1`, '沒有第 0 世紀，不必扣掉。', 'concept'], [`${Math.floor(p.a / 100)}+${Math.floor(p.b / 100)}`, '直接拿前面的數字相加，兩邊都少算了。', 'concept'], [`abs(${up(p.b)}-${up(p.a)})/100`, '跨過西元元年時要相加，不是相減。', 'concept']],
      check: (p, x) => {
        // 一年一年走過去，記下經過的世紀。
        const seen = new Set<string>();
        for (let y = p.a; y >= 1; y--) seen.add(`b${Math.floor((y - 1) / 100)}`);
        for (let y = 1; y <= p.b; y++) seen.add(`a${Math.floor((y - 1) / 100)}`);
        return whole(x) === seen.size;
      },
      seconds: 70,
    }),
  ],
});

/** 年號的元年與最後一年。 */
const ERAS = [
  { name: '康熙', first: 1662, last: 61 },
  { name: '乾隆', first: 1736, last: 60 },
  { name: '道光', first: 1821, last: 30 },
  { name: '同治', first: 1862, last: 13 },
  { name: '光緒', first: 1875, last: 34 },
  { name: '明治', first: 1868, last: 45 },
  { name: '大正', first: 1912, last: 15 },
  { name: '昭和', first: 1926, last: 64 },
] as const;
type Era = (typeof ERAS)[number];
interface R { n: number; back: boolean }
interface EraP { e: Era; n: number; back: boolean }
interface Two { e: Era; n: number; roc: number }
const era = numFamily({
  skill: SKILL,
  family: 'era-year',
  version: 1,
  levels: [
    level<R>({
      draw: (r) => ({ n: r.int(2, 115), back: r.int(0, 1) === 1 }),
      fallback: { n: 76, back: false },
      ans: (p) => (p.back ? `${1911 + p.n}-1911` : `${p.n}+1911`),
      stem: (p) => (p.back ? `西元 $${1911 + p.n}$ 年是民國幾年？` : `民國 $${p.n}$ 年是西元幾年？`),
      hints: (p) => ['民國元年是西元 1912 年。', '元年就是第 1 年，所以兩種年份永遠相差 $1912-1$。', p.back ? '從西元換成民國，數字會變小，用減的。' : '從民國換成西元，數字會變大，用加的。'],
      steps: (p) => [calc('先求兩種年份相差多少', '1912-1', '民國 1 年對到西元 1912 年。'), p.back ? calc('西元換民國要減掉', `${1911 + p.n}-1911`, '民國的數字比較小。', YEAR) : calc('民國換西元要加上', `${p.n}+1911`, '西元的數字比較大。', YEAR)],
      traps: (p) => (p.back ? [[`${1911 + p.n}-1912`, '減成 1912 了。民國「元年」是 1，不是 0，所以相差 1911。', 'concept']] : [[`${p.n}+1912`, '加成 1912 了。民國「元年」是 1，不是 0，所以相差 1911。', 'concept'], [`${p.n}+1900`, '相差的是 1911，不是 1900。', 'careless']]),
      check: (p, x) => {
        const v = whole(x);
        if (v === null) return false;
        const [roc, ad] = p.back ? [v, 1911 + p.n] : [p.n, v];
        // 一年一年數。
        let y = 1912;
        for (let i = 1; i < roc; i++) y++;
        return roc >= 1 && y === ad;
      },
      seconds: 25,
    }),
    level<EraP>({
      draw: (r) => {
        const e = r.pick(ERAS);
        return { e, n: r.int(2, e.last), back: r.int(0, 1) === 1 };
      },
      fallback: { e: ERAS[7], n: 12, back: false },
      ans: (p) => (p.back ? `${p.e.first + p.n - 1}-${p.e.first}+1` : `${p.e.first}+${p.n}-1`),
      stem: (p) => `${p.e.name}元年是西元 $${p.e.first}$ 年。${p.back ? `西元 $${p.e.first + p.n - 1}$ 年是${p.e.name}幾年？` : `${p.e.name} $${p.n}$ 年是西元幾年？`}`,
      hints: (p) => ['「元年」就是第 1 年。', `所以${p.e.name}二年是西元 $${p.e.first + 1}$ 年，不是 $${p.e.first + 2}$ 年。`, p.back ? '先算離元年過了幾年，再把元年自己算進去。' : '從元年往後走的年數，比年號的數字少 1。'],
      steps: (p) =>
        p.back
          ? [calc('離元年過了幾年', `${p.e.first + p.n - 1}-${p.e.first}`, '兩個西元年相減。', YEAR), calc('把元年自己算進去', `${p.n - 1}+1`, '元年是第 1 年，不是第 0 年。', YEAR)]
          : [calc('從元年往後走幾年', `${p.n}-1`, '元年自己已經是第 1 年。', YEAR), calc('加到元年的西元年份', `${p.e.first}+${p.n - 1}`, '往後走，所以用加的。', YEAR)],
      traps: (p) => (p.back ? [[`${p.e.first + p.n - 1}-${p.e.first}`, '少算了元年自己。', 'concept'], [`${p.e.first + p.n - 1}-${p.e.first}+2`, '元年只要算進去一次，多加了一年。', 'concept']] : [[`${p.e.first}+${p.n}`, '多走了一年。元年自己就是第 1 年。', 'concept'], [`${p.n}+1911`, '這是民國的換算，題目用的是別的年號。', 'misread']]),
      check: (p, x) => {
        const v = whole(x);
        if (v === null) return false;
        const [n, ad] = p.back ? [v, p.e.first + p.n - 1] : [p.n, v];
        let y: number = p.e.first;
        for (let i = 1; i < n; i++) y++;
        return n >= 1 && y === ad;
      },
      seconds: 45,
    }),
    level<Two>({
      draw: (r) => {
        const e = r.pick(ERAS.slice(4));
        const n = r.int(2, e.last);
        const roc = r.int(1, 90);
        const gap = 1911 + roc - (e.first + n - 1);
        return gap < 5 || gap > 95 ? null : { e, n, roc };
      },
      fallback: { e: ERAS[4], n: 21, roc: 34 },
      ans: (p) => `(1911+${p.roc})-(${p.e.first}+${p.n}-1)`,
      stem: (p) => `某人出生在${p.e.name} $${p.n}$ 年（${p.e.name}元年是西元 $${p.e.first}$ 年）。到了民國 $${p.roc}$ 年，離他出生過了幾年？（用年份相減）`,
      hints: () => ['兩個不同的紀年不能直接相減。', '先都換成西元。', '年號換西元：元年的西元年份加上「數字減 1」；民國換西元：加 1911。'],
      steps: (p) => [calc(`${p.e.name} $${p.n}$ 年是西元幾年`, `${p.e.first}+${p.n}-1`, '元年自己是第 1 年，所以少加 1。', YEAR), calc(`民國 $${p.roc}$ 年是西元幾年`, `${p.roc}+1911`, '民國元年是西元 1912 年。', YEAR), calc('兩個西元年份相減', `${1911 + p.roc}-${p.e.first + p.n - 1}`, '同一種紀年才能相減。', YEAR)],
      traps: (p) => [[`(1911+${p.roc})-(${p.e.first}+${p.n})`, '年號多加了 1 年。元年自己就是第 1 年。', 'concept'], [`(1912+${p.roc})-(${p.e.first}+${p.n}-1)`, '民國多加了 1 年。要加 1911。', 'concept'], [`abs(${p.roc}-${p.n})`, '兩個年號的起點不同，不能直接相減。', 'concept']],
      check: (p, x) => {
        // 從出生那一年開始，一年一年走到民國那一年。
        let y = 1912 + (p.roc - 1);
        let steps = 0;
        const birth = p.e.first + (p.n - 1);
        while (y > birth) {
          y--;
          steps++;
        }
        return whole(x) === steps;
      },
      seconds: 80,
    }),
  ],
});

/** 60 年輪一次的干支，附一個大家熟悉的年份。 */
const CYCLES = [
  { name: '甲午', y: 1894 },
  { name: '戊戌', y: 1898 },
  { name: '庚子', y: 1900 },
  { name: '辛丑', y: 1901 },
  { name: '辛亥', y: 1911 },
  { name: '戊辰', y: 1868 },
] as const;
interface Z { name: string; y: number; from: number; back: boolean }
const gap = numFamily({
  skill: SKILL,
  family: 'years-between',
  version: 1,
  levels: [
    level<S>({
      draw: (r) => {
        const a = r.int(201, 1900);
        return { a, b: a + r.int(12, 120) };
      },
      fallback: { a: 1624, b: 1662 },
      ans: (p) => `${p.b}-${p.a}`,
      stem: (p) => `甲事件在西元 $${p.a}$ 年，乙事件在西元 $${p.b}$ 年。兩件事相隔幾年？`,
      hints: () => ['兩個年份都在西元後。', '相隔幾年 ＝ 後面的年份 − 前面的年份。', '先跳到整百年，再補剩下的，比較不會算錯。'],
      steps: (p) => [calc('後面的年份減前面的年份', `${p.b}-${p.a}`, '同樣是西元後，直接相減。', YEAR)],
      traps: (p) => [[`${p.b}-${p.a}+1`, '頭尾都算進去了。問「相隔」時，出發的那一年不算。', 'concept'], [`${p.b}-${p.a}-10`, '借位時少了 10。', 'calculation'], [`${p.b}-${p.a}+100`, '百位沒有借位。', 'calculation']],
      check: (p, x) => {
        const n = whole(x);
        return n !== null && p.a + n === p.b;
      },
      seconds: 25,
    }),
    level<S>({
      draw: (r) => ({ a: r.int(5, 500), b: r.int(5, 500) }),
      fallback: { a: 27, b: 14 },
      ans: (p) => `${p.a}+${p.b}-1`,
      stem: (p) => `甲事件在西元前 $${p.a}$ 年，乙事件在西元 $${p.b}$ 年。兩件事相隔幾年？（西元前 1 年的下一年就是西元 1 年）`,
      hints: () => ['畫一條時間線，標出西元前 1 年和西元 1 年。', '把路程分成兩段：先走到西元前 1 年，再走到終點。', '相加以後，記得沒有「西元 0 年」。'],
      steps: (p) => [calc('從甲走到西元前 1 年', `${p.a}-1`, '西元前的數字越來越小。', YEAR), say(`從西元前 1 年走到西元 $${p.b}$ 年，要走 $${p.b}$ 年`, '下一年就是西元 1 年，所以走的年數和西元的數字相同。'), calc('兩段相加', `${p.a - 1}+${p.b}`, '兩段接起來就是全部。', YEAR)],
      traps: (p) => [[`${p.a}+${p.b}`, '多算了一年。沒有西元 0 年。', 'concept'], [`abs(${p.b}-${p.a})`, '一個在西元前、一個在西元後，要相加，不是相減。', 'concept']],
      check: (p, x) => {
        // 天文紀年：西元前 a 年寫成 1−a，中間就沒有缺口。
        const n = whole(x);
        return n !== null && 1 - p.a + n === p.b;
      },
      seconds: 50,
    }),
    level<Z>({
      draw: (r) => {
        const c = r.pick(CYCLES);
        const back = r.int(0, 1) === 1;
        const from = back ? r.int(1650, c.y - 61) : r.int(c.y + 5, 2090);
        return (from - c.y) % 60 === 0 ? null : { ...c, from, back };
      },
      fallback: { name: '甲午', y: 1894, from: 2000, back: false },
      ans: (p) => `${p.y}${p.back ? '-' : '+'}60*${p.back ? Math.ceil((p.y - p.from) / 60) - 1 : Math.ceil((p.from - p.y) / 60)}`,
      stem: (p) => `干支每 60 年輪一次。西元 $${p.y}$ 年是${p.name}年。西元 $${p.from}$ 年**之後**的第一個${p.name}年，是西元幾年？`,
      hints: (p) => ['同一個干支，年份相差一定是 60 的倍數。', `從 $${p.y}$ 年開始，每次${p.back ? '減' : '加'} 60，列出幾個年份。`, `在列出的年份裡，找比 $${p.from}$ 大的最小的一個。`],
      steps: (p) => {
        const k = p.back ? Math.ceil((p.y - p.from) / 60) - 1 : Math.ceil((p.from - p.y) / 60);
        const v = p.back ? p.y - 60 * k : p.y + 60 * k;
        return [calc(`從 $${p.y}$ 年${p.back ? '往前退' : '往後走'} $${k}$ 輪`, `60*${k}`, '一輪是 60 年。', YEAR), calc(`得到比 $${p.from}$ 年晚的${p.name}年`, `${p.y}${p.back ? '-' : '+'}${60 * k}`, `前一個${p.name}年是 $${v - 60}$ 年，已經不在 $${p.from}$ 年之後。`, YEAR)];
      },
      traps: (p) => {
        const v = val(p.back ? `${p.y}-60*${Math.ceil((p.y - p.from) / 60) - 1}` : `${p.y}+60*${Math.ceil((p.from - p.y) / 60)}`);
        return [[`${num(v)}-60`, `這一年在 $${p.from}$ 年之前，題目要的是之後。`, 'misread'], [`${num(v)}+60`, '這也是同一個干支，但不是第一個。', 'misread'], [`${p.from}+60`, '要從已知的干支年開始加，不是從題目給的年份加。', 'concept']];
      },
      check: (p, x) => {
        // 從題目給的年份往後，一年一年找，直到和已知年份差 60 的倍數。
        let y = p.from + 1;
        while (Math.abs(y - p.y) % 60 !== 0) y++;
        return qEq(x, q(y));
      },
      seconds: 75,
    }),
  ],
});
export const TIMELINE: readonly GeneratorSpec[] = [century, era, gap];
