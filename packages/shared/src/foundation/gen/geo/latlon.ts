/** f.geo.latlon 時區、經度與正午太陽高度。judge 先換成世界時，或一小時一小時地走。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qMul, qNum, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, say, val } from './kit';

const SKILL = sid('f.geo.latlon');
const INT = sid('f.math.integers');
const H = '\\text{小時}';
const DEG = '\\text{度}';
const lon = (v: number): string => (v === 0 ? '經度 0 度' : `${v > 0 ? '東經' : '西經'} $${Math.abs(v)}$ 度`);
const term = (v: number): string => (v < 0 ? `(${v})` : `${v}`);
interface T { a: number; b: number; h: number; d: number }
const zones = (r: { int(a: number, b: number): number }): [number, number] | null => {
  const a = r.int(-11, 12);
  const b = r.int(-11, 12);
  return a === b ? null : [a, b];
};
const diffStep = (p: T): ReturnType<typeof calc> => calc('先求經度差（東經當正、西經當負）', `${p.b * 15}-${term(p.a * 15)}`, '同一邊相減，不同邊會變成相加。正的代表目的地在東邊。', DEG, INT);
const time = numFamily({
  skill: SKILL,
  family: 'time-zone',
  version: 1,
  levels: [
    level<T>({
      draw: (r) => {
        const z = zones(r);
        return z && { a: z[0], b: z[1], h: 0, d: 0 };
      },
      fallback: { a: 8, b: 0, h: 0, d: 0 },
      ans: (p) => `abs(${p.b * 15}-${term(p.a * 15)})/15`,
      stem: (p) => `甲地用${lon(p.a * 15)}當標準時間，乙地用${lon(p.b * 15)}當標準時間。兩地的時間相差幾小時？`,
      hints: () => ['地球 24 小時轉一圈 360 度。', '所以每 15 度差 1 小時。', '一個在東經、一個在西經時，經度要相加；同一邊時相減。'],
      steps: (p) => [calc('兩地相差幾度', `abs(${p.b * 15}-${term(p.a * 15)})`, (p.a < 0) !== (p.b < 0) && p.a * p.b !== 0 ? '一個東經、一個西經，中間隔著 0 度，所以距離是兩個數字相加。' : '在同一邊，大的減小的。', DEG), calc('每 15 度差 1 小時', `${Math.abs(p.b - p.a) * 15}/15`, '360 度除以 24 小時，每小時轉 15 度。', H)],
      traps: (p) => [...(p.a * p.b < 0 ? [[`abs(${Math.abs(p.b * 15)}-${Math.abs(p.a * 15)})/15`, '一個東經、一個西經，要相加，不是相減。', 'concept'] as const] : [[`(${Math.abs(p.b * 15)}+${Math.abs(p.a * 15)})/15`, '在同一邊，要相減，不是相加。', 'concept'] as const]), [`abs(${p.b * 15}-${term(p.a * 15)})`, '這是經度差，還要除以 15。', 'misread']],
      check: (p, x) => {
        // 從甲的時區一區一區走到乙。
        let z = p.a;
        let n = 0;
        while (z !== p.b) {
          z += z < p.b ? 1 : -1;
          n++;
        }
        return qEq(x, q(n));
      },
      seconds: 40,
    }),
    level<T>({
      draw: (r) => {
        const z = zones(r);
        if (!z) return null;
        const h = r.int(1, 23);
        const v = h + z[1] - z[0];
        return v < 0 || v > 23 ? null : { a: z[0], b: z[1], h, d: 0 };
      },
      fallback: { a: 8, b: 9, h: 10, d: 0 },
      ans: (p) => `${p.h}+(${p.b * 15}-${term(p.a * 15)})/15`,
      stem: (p) => `甲地用${lon(p.a * 15)}當標準時間，乙地用${lon(p.b * 15)}當標準時間。甲地是某一天的 $${p.h}$ 時，乙地同一天是幾時？（用 24 小時制）`,
      hints: () => ['先算相差幾小時。', '再判斷乙地在甲地的東邊還是西邊。', '東邊先看到太陽，時間比較早到，用加的；西邊用減的。'],
      steps: (p) => [diffStep(p), calc('換成小時', `${(p.b - p.a) * 15}/15`, '每 15 度差 1 小時；負的代表比較慢。', H), calc(p.b > p.a ? '乙地在東邊，時間比較快，用加的' : '乙地在西邊，時間比較慢，用減的', `${p.h}${p.b > p.a ? '+' : '-'}${Math.abs(p.b - p.a)}`, '太陽從東邊升起，東邊的時鐘走在前面。', '\\text{時}')],
      traps: (p) => [[`${p.h}-(${p.b * 15}-${term(p.a * 15)})/15`, `加減反了。乙地在甲地的${p.b > p.a ? '東' : '西'}邊，時間比較${p.b > p.a ? '快' : '慢'}。`, 'concept'], [`${Math.abs(p.b - p.a)}`, '這是相差的時數，還要加到甲地的時間上。', 'misread']],
      // 兩地換成世界時，應該一樣。
      check: (p, x) => qEq(qAdd(x, q(-p.b)), q(p.h - p.a)),
      seconds: 60,
    }),
    level<T>({
      draw: (r) => {
        const z = zones(r);
        if (!z) return null;
        const h = r.int(0, 23);
        const d = r.int(2, 14);
        const v = h + d + z[1] - z[0];
        return v < 0 || v > 23 ? null : { a: z[0], b: z[1], h, d };
      },
      fallback: { a: 8, b: -8, h: 20, d: 11 },
      ans: (p) => `${p.h}+${p.d}+(${p.b * 15}-${term(p.a * 15)})/15`,
      stem: (p) => `飛機在甲地時間 $${p.h}$ 時起飛，飛 $${p.d}$ 小時到乙地。甲地用${lon(p.a * 15)}、乙地用${lon(p.b * 15)}當標準時間。到達時，乙地的時鐘是同一個日期的幾時？（用 24 小時制）`,
      hints: () => ['把問題分成兩件事：過了多久，以及時差多少。', '先用甲地的時鐘算到達時間。', '再把那一刻換成乙地的時間。往東加、往西減。'],
      steps: (p) => [calc('用甲地的時鐘算到達時間', `${p.h}+${p.d}`, '先不管時差，只算過了多久。', '\\text{時}'), calc('兩地時差', `(${p.b * 15}-${term(p.a * 15)})/15`, '東經當正、西經當負；正的代表乙地比較快。', H, INT), calc('換成乙地的時間', `${p.h + p.d}${p.b > p.a ? '+' : '-'}${Math.abs(p.b - p.a)}`, p.b > p.a ? '乙地在東邊，用加的。' : '乙地在西邊，用減的。', '\\text{時}')],
      traps: (p) => [[`${p.h}+${p.d}`, '這是甲地時鐘上的時間，還沒換成乙地。', 'misread'], [`${p.h}+(${p.b * 15}-${term(p.a * 15)})/15`, '忘了加上飛行的時間。', 'misread'], [`${p.h}+${p.d}-(${p.b * 15}-${term(p.a * 15)})/15`, '時差加減反了。', 'concept']],
      check: (p, x) => {
        // 換成世界時起飛，一小時一小時飛，再換成乙地時間。
        let utc = p.h - p.a;
        for (let i = 0; i < p.d; i++) utc++;
        return qEq(x, q(utc + p.b));
      },
      seconds: 90,
    }),
  ],
});

interface N { deg: number; east: boolean }
const noon = numFamily({
  skill: SKILL,
  family: 'solar-noon',
  version: 1,
  levels: [
    level<N>({
      draw: (r) => ({ deg: r.int(2, 175), east: r.int(0, 1) === 1 }),
      fallback: { deg: 30, east: true },
      ans: (p) => `${p.deg}*4`,
      stem: (p) => `乙地在甲地${p.east ? '東' : '西'}邊，兩地經度相差 $${p.deg}$ 度。兩地看到太陽在最高點的時刻，相差幾**分鐘**？`,
      hints: () => ['地球 1 小時轉 15 度。', '1 小時是 60 分鐘，那轉 1 度要幾分鐘？', '算出 1 度是 4 分鐘，再乘上相差的度數。'],
      steps: (p) => [calc('轉 1 度要幾分鐘', '60/15', '1 小時（60 分鐘）轉 15 度。', '\\text{分鐘}'), calc(`相差 $${p.deg}$ 度`, `4*${p.deg}`, '每 1 度都差一樣久。', '\\text{分鐘}')],
      traps: (p) => [[`${p.deg}*15`, '15 是「每小時轉的度數」，不是每度的分鐘數。', 'concept'], [`${p.deg}/4`, '用除的了。相差越多度，時間差越久。', 'logic'], [`${p.deg}`, '1 度不是 1 分鐘。', 'concept']],
      check: (p, x) => qEq(qMul(x, q(15)), qMul(q(p.deg), q(60))),
      seconds: 35,
    }),
    level<N>({
      draw: (r) => {
        const east = r.int(0, 1) === 1;
        // 往東最多到東經 180 度。
        return { deg: r.int(1, east ? 59 : 110), east };
      },
      fallback: { deg: 5, east: false },
      ans: (p) => `120${p.east ? '+' : '-'}${p.deg * 4}/4`,
      stem: (p) => {
        const t = 720 + (p.east ? -4 : 4) * p.deg;
        return `使用東經 $120$ 度標準時間的時鐘，在 $${Math.floor(t / 60)}$ 時 $${t % 60}$ 分時，某地看到太陽在最高點（當地正午 12 時）。這個地方的經度是東經幾度？`;
      },
      hints: (p) => ['東經 120 度的地方，太陽在時鐘 12 時整到最高點。', `這個地方${p.east ? '比較早，所以在東邊' : '比較晚，所以在西邊'}。`, '每差 4 分鐘，經度差 1 度。'],
      steps: (p) => [
        say(`和 12 時整相差 $${p.deg * 4}$ 分鐘`, p.east ? '還沒到 12 時就正午，太陽先經過這裡。' : '過了 12 時才正午，太陽後經過這裡。'),
        calc('換成經度差', `${p.deg * 4}/4`, '地球每 4 分鐘轉 1 度。', DEG),
        calc(p.east ? '在東邊，東經變大' : '在西邊，東經變小', `120${p.east ? '+' : '-'}${p.deg}`, '太陽由東往西走，比較早正午的地方在東邊。', DEG),
      ],
      traps: (p) => [[`120${p.east ? '-' : '+'}${p.deg}`, '方向反了。比較早正午的地方在東邊。', 'concept'], [`120${p.east ? '+' : '-'}${p.deg * 4}`, '相差的是分鐘，還要除以 4 才是度數。', 'concept'], [`${p.deg}`, '這是和東經 120 度的經度差。', 'misread']],
      check: (p, x) => {
        // 世界時 = 時鐘 − 8 小時；當地太陽時 = 世界時 + 經度 × 4 分鐘，應該是 720 分。
        const clock = 720 + (p.east ? -4 : 4) * p.deg;
        return qEq(qAdd(q(clock - 480), qMul(x, q(4))), q(720));
      },
      seconds: 65,
    }),
    level<N>({
      draw: (r) => ({ deg: r.int(3, 176), east: r.int(0, 1) === 1 }),
      fallback: { deg: 75, east: false },
      ans: (p) => `${p.deg * 4}/4`,
      stem: (p) => {
        const t = 720 + (p.east ? -4 : 4) * p.deg;
        return `船員把一個鐘調成世界標準時間（經度 0 度）。這個鐘在 $${Math.floor(t / 60)}$ 時 $${t % 60}$ 分時，船上看到太陽在最高點（當地正午 12 時）。船在${p.east ? '東經' : '西經'}幾度？`;
      },
      hints: () => ['當地是 12 時，鐘上是經度 0 度的時間。', '先算兩個時間相差幾分鐘。', '每 4 分鐘是 1 度。相差的度數就是離 0 度多遠。'],
      steps: (p) => {
        const t = 720 + (p.east ? -4 : 4) * p.deg;
        const h = Math.floor(t / 60);
        return [calc('相差幾分鐘', p.east ? `12*60-(${h}*60+${t % 60})` : `(${h}*60+${t % 60})-12*60`, '兩個時間都換成分鐘再相減。', '\\text{分鐘}'), calc('換成經度', `${p.deg * 4}/4`, `地球每 4 分鐘轉 1 度。${p.east ? '當地比較早正午，所以在 0 度的東邊' : '當地比較晚正午，所以在 0 度的西邊'}。`, DEG)];
      },
      traps: (p) => [[`${p.deg}*4`, '這是相差的分鐘數，還要除以 4。', 'misread'], [`${p.deg}*4/15`, '分鐘除以 15 了。15 要配「小時」用。', 'concept'], [`180-${p.deg}`, '從 180 度開始算了。世界標準時間是經度 0 度。', 'concept']],
      check: (p, x) => {
        const clock = 720 + (p.east ? -4 : 4) * p.deg;
        const lonDeg: Q = p.east ? x : qMul(x, q(-1));
        return qEq(qAdd(q(clock), qMul(lonDeg, q(4))), q(720));
      },
      seconds: 80,
    }),
  ],
});

interface S { lat: number; n: boolean }
const LIMIT = 23.5;
/** 直射點在 dec、觀察者在 lat 時的正午仰角。 */
const alt = (lat: number, decl: number): number => 90 - Math.abs(lat - decl);
const sun = numFamily({
  skill: SKILL,
  family: 'noon-altitude',
  version: 1,
  levels: [
    level<S>({
      draw: (r) => ({ lat: r.int(2, 178), n: r.int(0, 1) === 1 }),
      fallback: { lat: 50, n: true },
      ans: (p) => `90-${num(val(`${p.lat}/2`))}`,
      stem: (p) => `春分這一天，太陽直射赤道。在${p.n ? '北緯' : '南緯'} $${num(val(`${p.lat}/2`))}$ 度，正午時太陽的仰角是幾度？`,
      hints: () => ['在太陽直射的地方，仰角是 90 度。', '離直射的地方每遠 1 度，仰角就少 1 度。', '赤道是 0 度，所以離赤道的度數就是緯度。'],
      steps: (p) => [calc('離直射點幾度，就從 90 度減掉幾度', `90-${num(val(`${p.lat}/2`))}`, '離直射點越遠，陽光照得越斜，太陽看起來越低。', DEG)],
      traps: (p) => [[`${num(val(`${p.lat}/2`))}`, '這是緯度，不是仰角。緯度越高，太陽越低。', 'concept'], [`90-${num(val(`${p.lat}/2`))}-23.5`, '春分直射赤道，不用扣 23.5。', 'misread']],
      check: (p, x) => Math.abs(qNum(x) - alt(p.lat / 2, 0)) < 1e-9,
      seconds: 35,
    }),
    level<S>({
      draw: (r) => ({ lat: r.int(48, 130), n: r.int(0, 1) === 1 }),
      fallback: { lat: 80, n: true },
      ans: (p) => `90-(${num(val(`${p.lat}/2`))}${p.n ? '-' : '+'}23.5)`,
      stem: (p) => `在北緯 $${num(val(`${p.lat}/2`))}$ 度，**${p.n ? '夏至' : '冬至'}**（約${p.n ? '6 月 21 日' : '12 月 22 日'}）正午時太陽的仰角是幾度？（回歸線用 $23.5$ 度計算）`,
      hints: (p) => [`這一天太陽直射${p.n ? '北' : '南'}回歸線。`, '先求這個地方離直射的緯線幾度。', '同在北半球用減的；一南一北用加的。最後再用 90 度去減。'],
      steps: (p) => [calc(`離${p.n ? '北' : '南'}回歸線幾度`, `${num(val(`${p.lat}/2`))}${p.n ? '-' : '+'}23.5`, p.n ? '都在北半球，相減。' : '一個在北半球、一個在南半球，相加。', DEG), calc('從 90 度減掉', `90-${num(val(`${p.lat}/2${p.n ? '-' : '+'}23.5`))}`, '離直射點每遠 1 度，仰角少 1 度。', DEG)],
      traps: (p) => [[`90-(${num(val(`${p.lat}/2`))}${p.n ? '+' : '-'}23.5)`, `這是${p.n ? '冬至' : '夏至'}的仰角。先確認直射哪一條回歸線。`, 'misread'], [`90-${num(val(`${p.lat}/2`))}`, '這是春分、秋分的仰角。', 'misread'], [`${num(val(`${p.lat}/2`))}${p.n ? '-' : '+'}23.5`, '這是離直射點的度數，還要用 90 去減。', 'misread']],
      check: (p, x) => Math.abs(qNum(x) - alt(p.lat / 2, p.n ? LIMIT : -LIMIT)) < 1e-9 && qNum(x) >= 0,
      seconds: 65,
    }),
    level<S>({
      draw: (r) => ({ lat: r.int(50, 130), n: r.int(0, 1) === 1 }),
      fallback: { lat: 100, n: true },
      ans: (p) => `90-${num(val(`90-${p.lat}/2`))}`,
      stem: (p) => {
        const a = val(`90-(${p.lat}/2-23.5)`);
        const b = val(`90-${p.lat}/2`);
        return `某地在${p.n ? '北' : '南'}半球中緯度。${p.n ? '夏至' : '冬至'}（當地的夏天）正午，太陽仰角是 $${num(a)}$ 度；春分正午是 $${num(b)}$ 度。這個地方的緯度是幾度？`;
      },
      hints: () => ['兩個條件裡，哪一個比較直接？', '春分太陽直射赤道，離赤道的度數就是緯度。', '仰角加上「離直射點的度數」等於 90 度。'],
      steps: (p) => [calc('用春分的仰角求離赤道幾度', `90-${num(val(`90-${p.lat}/2`))}`, '春分直射赤道，離赤道的度數就是緯度。', DEG), calc('用另一天檢查：仰角應該高 23.5 度', `90-(${num(val(`${p.lat}/2`))}-23.5)`, '當地的夏天，直射點往這個半球移了 23.5 度，和題目給的相同。', DEG), say(`緯度是 $${num(val(`${p.lat}/2`))}$ 度`, '兩個條件都符合。')],
      traps: (p) => [[`90-${num(val(`90-(${p.lat}/2-23.5)`))}`, '這是離回歸線的度數，還要加上 23.5 才是緯度。', 'concept'], [`${num(val(`90-${p.lat}/2`))}`, '這是春分的仰角，不是緯度。', 'misread']],
      check: (p, x) => Math.abs(alt(qNum(x), 0) - (90 - p.lat / 2)) < 1e-9 && Math.abs(alt(qNum(x), LIMIT) - (90 - (p.lat / 2 - 23.5))) < 1e-9,
      seconds: 85,
    }),
  ],
});
export const LATLON: readonly GeneratorSpec[] = [time, noon, sun];
