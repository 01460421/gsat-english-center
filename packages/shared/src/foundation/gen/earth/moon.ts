/**
 * f.earth.moon 月相與潮汐。時刻都用「日出 6 時、日落 18 時」的理想情形。
 * build 查表；judge 用月球在太陽東邊幾度重新算。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { clock } from './kit';

const SKILL = sid('f.earth.moon');
interface Phase extends TableRow {
  name: string;
  day: string;
  angle: number;
  lit: string;
  rise: number;
  top: number;
  set: number;
}
type Spot = 'rise' | 'top' | 'set';
const WHERE: Record<Spot, string> = { rise: '剛從東方地平線升起', top: '在最高的位置（偏南方）', set: '正要從西方地平線落下' };
const NOUN: Record<Spot, string> = { rise: '升起', top: '走到最高點', set: '落下' };
const hour = (h: number): string => ({ 0: '半夜 0 時', 3: '凌晨 3 時', 6: '早上 6 時', 9: '上午 9 時', 12: '中午 12 時', 15: '下午 3 時', 18: '傍晚 6 時', 21: '晚上 9 時' })[h]!;
/** 月球在太陽東邊 a 度，就比太陽晚 a/15 小時；反推角度。 */
const angleOf = (h: number, s: Spot): number => ((h - (s === 'rise' ? 6 : s === 'top' ? 12 : 18) + 24) % 24) * 15;
const FACT = '月球每比太陽偏東 $15^\\circ$，就晚 1 小時升起、過最高點、落下。';
const late = (p: Phase): string => (p.angle === 0 ? `${p.name}和太陽在同一方向，和太陽同時升落` : `${p.name}在太陽東邊 $${p.angle}^\\circ$，比太陽晚 $${p.angle / 15}$ 小時`);

interface P { me: Phase; others: Phase[]; spot: Spot; mode: 'day' | 'lit' | 'time' | 'see' }
const phase = defineGenerator<P, Phase>({
  skill: SKILL,
  family: 'phase-time',
  version: 1,
  source: 'table',
  table: 'moon-phases',
  draw(r, level, rows) {
    const me = r.pick(rows);
    const others = r.shuffle(rows.filter((x) => x.id !== me.id)).slice(0, 3);
    const spot = r.pick(['rise', 'top', 'set'] as const);
    if (level === 1) return { me, others, spot, mode: r.pick(['day', 'lit']) };
    // 新月看不到，不出「看到它在哪裡」；白天太陽下也看不清楚的時刻不出。
    if (level === 3) {
      const h = me[spot];
      return me.id === 'new' || (h > 6 && h < 15) ? null : { me, others, spot, mode: 'see' };
    }
    return { me, others: others.filter((o) => o[spot] !== me[spot]), spot, mode: 'time' };
  },
  fallback(level, rows) {
    const me = rows.find((x) => x.id === 'first')!;
    return { me, others: rows.filter((x) => ['full', 'last', 'wax-c'].includes(x.id)), spot: 'top', mode: level === 1 ? 'day' : level === 2 ? 'time' : 'see' };
  },
  build(p) {
    const { me, others, spot } = p;
    if (p.mode === 'day' || p.mode === 'lit') {
      const day = p.mode === 'day';
      return {
        kind: 'single',
        stem: day ? `農曆${me.day}前後，在臺灣看到的月相最接近哪一種？` : `在臺灣面向南方看月亮，看到「${me.lit}」。這是哪一種月相？`,
        correct: { text: me.name, note: `農曆${me.day}前後，${me.lit}。` },
        wrong: others.map((o) => ({ text: o.name, note: `${o.name}在農曆${o.day}前後，${o.lit}。`, mistake: 'concept' as const })),
        hints: ['農曆初一是新月，十五前後是滿月，中間慢慢變化。', '月初到十五，亮面由右邊慢慢變大；十五以後，由右邊開始變暗。', day ? `先判斷農曆${me.day}在十五之前、當天，還是之後。` : '先看亮的是右邊、左邊，還是全部；再看亮多少。'],
        steps: [{ do: day ? `農曆${me.day}：${me.angle === 0 ? '月球和太陽在同一方向' : me.angle === 180 ? '月球在太陽的正對面' : me.angle < 180 ? '還在變圓的半個月' : '已經過了滿月，正在變小'}` : `亮面：${me.lit}`, why: '月相由太陽、地球、月球的相對位置決定。' }, { do: `所以是 **${me.name}**`, why: `農曆${me.day}前後，${me.lit}。` }],
        seconds: 25,
      };
    }
    if (p.mode === 'time') {
      const hours = [me[spot], (me[spot] + 12) % 24, (me[spot] + 6) % 24, (me[spot] + 18) % 24];
      const sun = { rise: 6, top: 12, set: 18 }[spot];
      return {
        kind: 'single',
        stem: `以日出 6 時、日落 18 時計算，**${me.name}**大約在什麼時候${NOUN[spot]}？`,
        correct: { text: hour(hours[0]!), note: `${late(me)}。` },
        wrong: hours.slice(1).map((h) => ({ text: hour(h), note: angleOf(h, spot) === 0 ? `這時${NOUN[spot]}的，是和太陽同方向的新月。` : `這時${NOUN[spot]}的，是在太陽東邊 $${angleOf(h, spot)}^\\circ$ 的月相。`, mistake: 'concept' as const })),
        hints: ['先想這個月相時，月球在太陽的哪一邊、差幾度。', FACT, `太陽${NOUN[spot]}是 ${sun} 時，再加上月球晚的時數；${me.name}在太陽東邊 $${me.angle}^\\circ$。`],
        steps: [{ do: late(me), why: FACT }, { do: `太陽在 ${sun} 時${NOUN[spot]}，所以${me.name}在 **${hour(me[spot])}** ${NOUN[spot]}`, ...(me.angle > 0 && { show: { l: `${me.angle}/15`, op: '=' as const, r: String(me.angle / 15), unit: '\\text{小時}' } }), why: '算出來超過 24 時，就減掉 24。' }],
        seconds: 50,
      };
    }
    return {
      kind: 'single',
      stem: `某天${hour(me[spot])}，看到月亮${WHERE[spot]}。以日出 6 時、日落 18 時計算，這時的月相最接近哪一種？`,
      correct: { text: me.name, note: `${late(me)}，${hour(me[spot])}剛好${NOUN[spot]}。` },
      wrong: others.map((o) => ({ text: o.name, note: `${o.name}大約在${hour(o[spot])}${NOUN[spot]}。`, mistake: 'concept' as const })),
      hints: ['先想這時太陽在哪裡。', FACT, `太陽在 ${{ rise: 6, top: 12, set: 18 }[spot]} 時${NOUN[spot]}；月亮晚了幾小時才${NOUN[spot]}？`],
      steps: [
        { do: `太陽在 ${{ rise: 6, top: 12, set: 18 }[spot]} 時${NOUN[spot]}，月亮在${hour(me[spot])}${NOUN[spot]}，晚了 $${me.angle / 15}$ 小時`, why: '算出來是負的，就加上 24 小時。' },
        { do: '換成角度', show: { l: `${me.angle / 15}*15`, op: '=', r: String(me.angle), unit: '^\\circ' }, why: FACT },
        { do: `在太陽東邊 $${me.angle}^\\circ$ 的是 **${me.name}**`, why: `農曆${me.day}前後，${me.lit}。` },
      ],
      seconds: 70,
    };
  },
  judge(p, candidate) {
    const all = [p.me, ...p.others];
    if (p.mode === 'time') return candidate === hour((({ rise: 6, top: 12, set: 18 }[p.spot] + p.me.angle / 15) % 24));
    const c = all.find((x) => x.name === candidate);
    if (!c) return false;
    return p.mode === 'day' ? c.day === p.me.day : p.mode === 'lit' ? c.lit === p.me.lit : angleOf(p.me[p.spot], p.spot) === c.angle;
  },
});

/** 半日潮的地方：連續兩次滿潮隔 12 小時 25 分，滿潮到乾潮約 6 小時 13 分。 */
const HALF = 745;
const RANGE: Record<string, 'big' | 'small' | 'mid'> = { new: 'big', full: 'big', first: 'small', last: 'small' };
interface T { me: Phase; list: Phase[]; mode: 'range' | 'next' | 'day'; at: number; days: number; want: 'big' | 'small' }
const drawTime = (r: Rand): number => r.int(0, 142) * 10;
/** 一天的第一次滿潮：兩次滿潮差 12 小時 25 分，所以一定在 12:25 以前。 */
const drawFirst = (r: Rand): number => r.int(0, 74) * 10;
const tides = defineGenerator<T, Phase>({
  skill: SKILL,
  family: 'tides',
  version: 1,
  source: 'table',
  table: 'moon-phases',
  draw(r, level, rows) {
    const me = r.pick(rows);
    if (level === 1) {
      const want = r.pick(['big', 'small'] as const);
      const good = r.pick(rows.filter((x) => RANGE[x.id] === want));
      const rest = r.shuffle(rows.filter((x) => RANGE[x.id] !== want)).slice(0, 3);
      return { me: good, list: rest, mode: 'range', at: 0, days: 0, want };
    }
    return level === 2 ? { me, list: [], mode: 'next', at: drawTime(r), days: 0, want: 'big' } : { me, list: [], mode: 'day', at: drawFirst(r), days: r.int(1, 6), want: 'big' };
  },
  fallback(level, rows) {
    const at = (id: string): Phase => rows.find((x) => x.id === id)!;
    return { me: at('full'), list: [at('first'), at('last'), at('wax-c')], mode: level === 1 ? 'range' : level === 2 ? 'next' : 'day', at: 480, days: 1, want: 'big' };
  },
  build(p) {
    if (p.mode === 'range') {
      const big = p.want === 'big';
      const label = (x: Phase): string => `農曆${x.day}`;
      return {
        kind: 'single',
        stem: `只考慮太陽與月球的位置，下面哪個日子前後的潮差最${big ? '大' : '小'}？`,
        correct: { text: label(p.me), note: `${p.me.name}，太陽、地球、月球${big ? '在一直線上，兩者的引潮力相加' : '成直角，兩者的引潮力互相抵消一部分'}。` },
        wrong: p.list.map((x) => ({ text: label(x), note: `${x.name}，${RANGE[x.id] === 'big' ? '三者在一直線上，是大潮，潮差最大' : RANGE[x.id] === 'small' ? '三者成直角，是小潮，潮差最小' : '在大潮與小潮之間，潮差不是最大也不是最小'}。`, mistake: 'concept' as const })),
        hints: ['先把每個日子換成月相。', '太陽、地球、月球在一直線上時是大潮；成直角時是小潮。', big ? '一直線的位置，是看不到月亮和月亮最圓的時候。' : '成直角的位置，是月亮剛好亮一半的時候。'],
        steps: [{ do: big ? '潮差最大是大潮，發生在三者一直線：新月與滿月' : '潮差最小是小潮，發生在三者成直角：上弦與下弦', why: big ? '太陽和月球的引潮力方向相同，加在一起。' : '太陽和月球的引潮力方向垂直，抵消一部分。' }, { do: `選 **${label(p.me)}**`, why: `這時是${p.me.name}。` }],
        seconds: 40,
      };
    }
    const head = `某海邊每天有兩次滿潮、兩次乾潮。農曆${p.me.day.split('、')[0]}那天，`;
    if (p.mode === 'next') {
      const good = p.at + HALF;
      return {
        kind: 'single',
        stem: `${head}${clock(p.at)} 滿潮。下一次**滿潮**大約在什麼時候？`,
        correct: { text: clock(good), note: '相隔約 12 小時 25 分。' },
        wrong: [
          { text: clock(p.at + 720), note: '忘了月球也在公轉，要多等大約 25 分鐘。', mistake: 'concept' },
          { text: clock(p.at + 373), note: '這是下一次乾潮。', mistake: 'misread' },
          { text: clock(p.at + 695), note: '多出來的 25 分鐘要加，不是減。', mistake: 'calculation' },
          { text: clock(p.at + 1490), note: '這是再下一次滿潮。', mistake: 'misread' },
        ],
        hints: ['一天大約有兩次滿潮，間隔大約半天。', '地球自轉的時候，月球也往前走了一點，所以半天要再多一點。', '一次滿潮到下一次滿潮，約 12 小時 25 分。'],
        steps: [{ do: '一個潮汐日約 24 小時 50 分，平分成兩次滿潮', show: { l: '1490/2', op: '=', r: '745', unit: '\\text{分}' }, why: '月球每天東移，所以同一個地方再次對準月球，要多花約 50 分鐘。' }, { do: `${clock(p.at)} 再過 12 小時 25 分，是 **${clock(good)}**`, why: '超過 24:00 就是隔天。' }],
        seconds: 45,
      };
    }
    const good = p.at + 50 * p.days;
    return {
      kind: 'single',
      stem: `${head}第一次滿潮在 ${clock(p.at)}。以每天晚 50 分鐘估計，**${p.days} 天後**對應的那一次滿潮大約在什麼時候？`,
      correct: { text: clock(good), note: `每天晚約 50 分鐘，$${p.days}$ 天晚 $${50 * p.days}$ 分鐘。` },
      wrong: [
        { text: clock(p.at - 50 * p.days), note: '月球往東移，所以是越來越晚，不是越來越早。', mistake: 'concept' },
        { text: clock(p.at), note: '每天的時刻不會一樣，因為月球也在公轉。', mistake: 'concept' },
        { text: clock(p.at + 25 * p.days), note: '25 分鐘是相鄰兩次滿潮多出來的，一天有兩次，要算 50 分鐘。', mistake: 'calculation' },
      ],
      hints: ['先想每天是變早還是變晚。', '月球每天往東移，同一次滿潮每天晚約 50 分鐘。', `把 $${p.days}$ 天的延遲加起來，再換成小時與分。`],
      steps: [{ do: `$${p.days}$ 天一共晚多少`, show: { l: `50*${p.days}`, op: '=', r: String(50 * p.days), unit: '\\text{分}' }, why: '地球要多轉大約 50 分鐘，才能再次對準月球。' }, { do: `${clock(p.at)} 加上 ${50 * p.days} 分鐘，是 **${clock(good)}**`, why: '60 分鐘進位成 1 小時。' }],
      seconds: 60,
    };
  },
  // 大小潮：用夾角的倍數重算；時刻：反推回題目的時刻。
  judge(p, candidate) {
    if (p.mode === 'range') {
      const c = [p.me, ...p.list].find((x) => `農曆${x.day}` === candidate);
      // cos(2θ)：1 是大潮，−1 是小潮。
      return c !== undefined && Math.round(Math.cos((2 * c.angle * Math.PI) / 180)) === (p.want === 'big' ? 1 : -1);
    }
    const [h, m] = candidate.split(':').map(Number);
    const gap = p.mode === 'next' ? 12 * 60 + 25 : 50 * p.days;
    return (h! * 60 + m! - gap + 2880) % 1440 === p.at;
  },
});
export const MOON: readonly GeneratorSpec[] = [phase, tides];
