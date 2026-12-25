/**
 * f.earth.seasons 晝夜長短與四季、星空的運行。地點與緯度來自資料表。
 * build 用規則（夏至時北半球晝長夜短……）；judge 用球面公式算實際的晝長與高度。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { clock, num, val } from './kit';
import { q } from '../../rational';
import { numberTraps } from '../util';

const SKILL = sid('f.earth.seasons');
interface Place extends TableRow {
  name: string;
  lat: number;
}
const DAYS = [
  { key: 'spring', name: '春分（3 月下旬）', dec: 0 },
  { key: 'summer', name: '夏至（6 月下旬）', dec: 23.5 },
  { key: 'autumn', name: '秋分（9 月下旬）', dec: 0 },
  { key: 'winter', name: '冬至（12 月下旬）', dec: -23.5 },
] as const;
type Day = (typeof DAYS)[number];
const latText = (p: Place): string => (p.lat === 0 ? '赤道附近' : `${p.lat > 0 ? '北緯' : '南緯'} $${Math.abs(p.lat)}^\\circ$`);
const where = (p: Place): string => `${p.name}（${latText(p)}）`;
const sunAt = (d: Day): string => (d.dec === 0 ? '太陽直射赤道' : d.dec > 0 ? '太陽直射北緯 $23.5^\\circ$' : '太陽直射南緯 $23.5^\\circ$');
/** 晝長（小時），不計大氣折射。 */
const daylight = (lat: number, dec: number): number => {
  const c = -Math.tan((lat * Math.PI) / 180) * Math.tan((dec * Math.PI) / 180);
  return c <= -1 ? 24 : c >= 1 ? 0 : (Math.acos(c) * 24) / Math.PI;
};
const KINDS = { long: '晝長夜短', short: '晝短夜長', equal: '晝夜差不多等長', all: '整天都是白天', none: '整天都是黑夜' } as const;
type Kind = keyof typeof KINDS;
const kindOf = (lat: number, dec: number): Kind => (dec === 0 || lat === 0 ? 'equal' : lat * dec > 0 ? (Math.abs(lat) > 66.5 ? 'all' : 'long') : Math.abs(lat) > 66.5 ? 'none' : 'short');
const why = (p: Place, d: Day): string => {
  const k = kindOf(p.lat, d.dec);
  if (k === 'equal') return d.dec === 0 ? '太陽直射赤道，全球各地晝夜差不多等長。' : '赤道附近整年晝夜都差不多等長。';
  if (k === 'all' || k === 'none') return `緯度超過 $66.5^\\circ$，在極圈以內，${sunAt(d)}時${KINDS[k]}。`;
  return `${sunAt(d)}，${p.lat > 0 ? '北半球' : '南半球'}${k === 'long' ? '傾向太陽，白天比較長' : '背向太陽，白天比較短'}。`;
};
const SPIN = '地軸傾斜 $23.5^\\circ$，傾向太陽的半球白天長、太陽高。';

interface P { d: Day; list: Place[]; mode: 'kind' | 'longest' | 'order' }
const day = defineGenerator<P, Place>({
  skill: SKILL,
  family: 'day-length',
  version: 1,
  source: 'table',
  table: 'places',
  draw(r, level, rows) {
    if (level === 1) return { d: r.pick(DAYS), list: [r.pick(rows)], mode: 'kind' };
    const d = r.pick(DAYS.filter((x) => x.dec !== 0));
    const list: Place[] = [];
    for (const x of r.shuffle(rows)) if (list.length < 4 && list.every((y) => Math.abs(daylight(x.lat, d.dec) - daylight(y.lat, d.dec)) >= (level === 2 ? 1 : 0.7))) list.push(x);
    if (list.length < 4) return null;
    list.sort((a, b) => daylight(b.lat, d.dec) - daylight(a.lat, d.dec));
    // 第 3 級要有南、北半球，才會用到「冬夏相反」。
    return level === 3 && !(list.some((x) => x.lat > 0) && list.some((x) => x.lat < 0)) ? null : { d, list, mode: level === 2 ? 'longest' : 'order' };
  },
  fallback(level, rows) {
    const at = (id: string): Place => rows.find((x) => x.id === id)!;
    return level === 1 ? { d: DAYS[1], list: [at('taipei')], mode: 'kind' } : { d: DAYS[1], list: [at('helsinki'), at('taipei'), at('jakarta'), at('sydney')], mode: level === 2 ? 'longest' : 'order' };
  },
  build(p) {
    const { d, list } = p;
    const me = list[0]!;
    if (p.mode === 'kind') {
      const k = kindOf(me.lat, d.dec);
      const about: Record<Kind, string> = {
        long: '這要在傾向太陽的那個半球，而且在極圈以外。',
        short: '這要在背向太陽的那個半球，而且在極圈以外。',
        equal: '這要在春分、秋分，或赤道附近。',
        all: '這要在極圈以內，而且是那個半球的夏天。',
        none: '這要在極圈以內，而且是那個半球的冬天。',
      };
      const order: Record<Kind, Kind[]> = { long: ['short', 'equal', 'all'], short: ['long', 'equal', 'none'], equal: ['long', 'short', 'all'], all: ['long', 'short', 'none'], none: ['short', 'long', 'all'] };
      return {
        kind: 'single',
        stem: `${d.name}這一天，${where(me)}的晝夜長短如何？`,
        correct: { text: KINDS[k], note: why(me, d) },
        wrong: order[k].map((x) => ({ text: KINDS[x], note: about[x], mistake: 'concept' as const })),
        hints: ['先看日期：太陽直射哪裡？', SPIN, `${sunAt(d)}；再看這個地方在哪個半球、有沒有在極圈以內。`],
        steps: [{ do: `${d.name}，${sunAt(d)}`, why: '直射點一年在南北回歸線之間來回一次。' }, { do: `所以${me.name}**${KINDS[k]}**`, why: why(me, d) }],
        seconds: 35,
      };
    }
    const n = d.dec > 0 ? '北' : '南';
    const rule = `${sunAt(d)}，越往${n}白天越長`;
    if (p.mode === 'longest') {
      return {
        kind: 'single',
        stem: `${d.name}這一天，下面哪個地方的白天最長？`,
        correct: { text: where(me), note: `四個地方裡最${n}邊。${why(me, d)}` },
        wrong: list.slice(1).map((x) => ({ text: where(x), note: why(x, d), mistake: 'concept' as const })),
        hints: ['這一天太陽直射哪一個半球？', SPIN, `這一天${rule.split('，')[1]}，把四個地方由${n}到${n === '北' ? '南' : '北'}排一排。`],
        steps: [{ do: rule, why: '傾向太陽的那一端，照到陽光的時間比較長。' }, { do: `最${n}邊的是 **${where(me)}**`, why: why(me, d) }],
        seconds: 45,
      };
    }
    return {
      kind: 'order',
      stem: `${d.name}這一天，把四個地方按照白天的長度，由**長到短**排列。`,
      entries: list.map(where),
      hints: ['先看太陽直射哪一個半球。', SPIN, `這一天${rule.split('，')[1]}，南半球和北半球要放在同一條線上比。`],
      steps: [{ do: rule, why: '一個半球是夏天時，另一個半球是冬天。' }, { do: `由${n}到${n === '北' ? '南' : '北'}：${list.map((x) => x.name).join(' → ')}`, why: '跨過赤道以後，白天短於 12 小時，而且越遠越短。' }, { do: `所以由長到短：${list.map(where).join(' → ')}`, why: '白天的長度跟著這個順序。' }],
      seconds: 70,
    };
  },
  judge(p, candidate) {
    const hours = (name: string): number => daylight(p.list.find((x) => where(x) === name)!.lat, p.d.dec);
    if (p.mode === 'kind') {
      const h = daylight(p.list[0]!.lat, p.d.dec);
      const k: Kind = h === 24 ? 'all' : h === 0 ? 'none' : Math.abs(h - 12) < 0.05 ? 'equal' : h > 12 ? 'long' : 'short';
      return KINDS[k] === candidate;
    }
    if (p.mode === 'longest') return p.list.every((x) => where(x) === candidate || hours(where(x)) < hours(candidate));
    const h = candidate.split('|').map(hours);
    return h.length === 4 && h.every((x, i) => i === 0 || x < h[i - 1]!);
  },
});

interface S { me: Place; d: Day; mode: 'polar' | 'equinox' | 'solstice' | 'inverse' }
const noonExpr = (lat: number, dec: number): string => {
  const [hi, lo] = lat >= dec ? [lat, dec] : [dec, lat];
  return `90-(${hi}${lo < 0 ? `+${-lo}` : `-${lo}`})`;
};
const sun = defineGenerator<S, Place>({
  skill: SKILL,
  family: 'noon-altitude',
  version: 1,
  source: 'table',
  table: 'places',
  draw(r, level, rows) {
    const me = r.pick(rows);
    if (level === 1) return me.lat === 0 ? null : { me, d: r.pick([DAYS[0], DAYS[2]]), mode: 'equinox' };
    const d = r.pick([DAYS[1], DAYS[3]]);
    const alt = 90 - Math.abs(me.lat - d.dec);
    if (alt <= 0 || me.lat === d.dec) return null;
    // 反推緯度只用北回歸線以北的地方，答案才唯一。
    return level === 3 ? (me.lat <= 23.5 ? null : { me, d, mode: 'inverse' }) : { me, d, mode: 'solstice' };
  },
  fallback(level, rows) {
    const me = rows.find((x) => x.id === 'taipei')!;
    return level === 1 ? { me, d: DAYS[0], mode: 'equinox' } : { me, d: DAYS[3], mode: level === 2 ? 'solstice' : 'inverse' };
  },
  build(p) {
    const { me, d } = p;
    const a = Math.abs(me.lat);
    const dec = d.dec;
    const rule = '正午太陽的高度 ＝ $90^\\circ$ 減去「當地緯度與直射緯度相差幾度」。';
    if (p.mode === 'inverse') {
      const alt = 90 - (me.lat - dec);
      const ans = q(Math.round(me.lat * 10), 10);
      return {
        kind: 'number',
        stem: `${d.name}這一天，在北回歸線以北的某地，測得正午太陽的高度是 $${alt}^\\circ$。這個地方是北緯幾度？`,
        answer: num(ans),
        traps: numberTraps(ans, [
          { v: val(`90-${alt}`), note: '這是和直射點相差的度數，還要換成緯度。', mistake: 'misread' },
          { v: val(`90-${alt}${dec > 0 ? '-23.5' : '+23.5'}`), note: `${sunAt(d)}，方向弄反了。`, mistake: 'concept' },
          { v: val(String(alt)), note: '太陽的高度不是緯度。', mistake: 'concept' },
        ]),
        hints: ['先求當地和直射點相差幾度。', rule, `${sunAt(d)}，當地在它的北邊。`],
        steps: [{ do: '和直射緯度相差幾度', show: { l: `90-${alt}`, op: '=', r: num(val(`90-${alt}`)), unit: '^\\circ' }, why: '每離開直射點 $1^\\circ$，正午的太陽就低 $1^\\circ$。' }, { do: dec > 0 ? '從北緯 $23.5^\\circ$ 再往北' : '從南緯 $23.5^\\circ$ 往北，跨過赤道', show: { l: `${num(val(`90-${alt}`))}${dec > 0 ? '+' : '-'}23.5`, op: '=', r: num(ans), unit: '^\\circ' }, why: dec > 0 ? '當地在直射點的北邊，所以加上去。' : '前面的 $23.5^\\circ$ 在南半球，要扣掉。' }],
        seconds: 70,
      };
    }
    const expr = p.mode === 'equinox' ? `90-${a}` : noonExpr(me.lat, dec);
    const ans = val(expr);
    const gap = num(q(Math.round(Math.abs(me.lat - dec) * 10), 10));
    const same = me.lat * dec > 0;
    return {
      kind: 'number',
      stem: `${d.name}這一天，${where(me)}正午時太陽的高度是幾度？`,
      answer: num(ans),
      traps: numberTraps(ans, [
        { v: q(Math.round(a * 10), 10), note: '這是緯度，不是太陽的高度。', mistake: 'misread' },
        ...(p.mode === 'solstice'
          ? [
              { v: val(`90-${a}`), note: '這是春分、秋分的高度，忘了直射點已經移動。', mistake: 'misread' as const },
              { v: same ? val(`90-${a}-23.5`) : val(`90-${a}+23.5`), note: same ? '同一個半球要相減，不是相加。' : '不同半球，距離要加起來，不是相減。', mistake: 'concept' as const },
              { v: val(gap), note: '這是和直射點相差的度數，還要用 $90^\\circ$ 去減。', mistake: 'misread' as const },
            ]
          : [{ v: val(`90+${a}`), note: '高度不會超過 $90^\\circ$，要用減的。', mistake: 'calculation' as const }]),
      ]),
      hints: ['先看這一天太陽直射哪裡。', rule, p.mode === 'equinox' ? '這一天直射赤道，所以相差的度數就是當地的緯度。' : `${sunAt(d)}；當地和它${same ? '在同一個半球，緯度相減' : me.lat === 0 ? '相差的就是那個緯度' : '在不同半球，緯度相加'}。`],
      steps: [
        ...(p.mode === 'solstice' && me.lat !== 0 ? [{ do: '當地和直射緯度相差幾度', show: { l: same ? `abs(${a}-23.5)` : `${a}+23.5`, op: '=' as const, r: gap, unit: '^\\circ' }, why: `${sunAt(d)}；${same ? '同一個半球，相減。' : '在赤道的兩邊，相加。'}` }] : [{ do: p.mode === 'equinox' ? `${sunAt(d)}，和當地相差 $${a}^\\circ$` : `${sunAt(d)}，和赤道相差 $23.5^\\circ$`, why: '相差的度數就是太陽低下來的度數。' }]),
        { do: '用 $90^\\circ$ 減去相差的度數', show: { l: `90-${gap}`, op: '=', r: num(ans), unit: '^\\circ' }, why: '直射點的太陽在頭頂，是 $90^\\circ$；離得越遠越低。' },
      ],
      seconds: p.mode === 'equinox' ? 35 : 60,
    };
  },
  // 用球面公式：sin(高度) = cos(緯度 − 直射緯度)。
  judge(p, candidate) {
    const x = Number(candidate);
    const rad = (t: number): number => (t * Math.PI) / 180;
    const close = (u: number, v: number): boolean => Math.abs(u - v) < 1e-9;
    if (p.mode !== 'inverse') return x > 0 && x <= 90 && close(Math.sin(rad(x)), Math.sin(rad(p.me.lat)) * Math.sin(rad(p.d.dec)) + Math.cos(rad(p.me.lat)) * Math.cos(rad(p.d.dec)));
    const alt = 90 - (p.me.lat - p.d.dec);
    return x > 23.5 && x <= 90 && close(Math.sin(rad(alt)), Math.cos(rad(x - p.d.dec)));
  },
});

/** 星空：北極星高度＝北緯；星星每小時轉 15 度、每天早 4 分鐘。 */
interface K { me: Place; to: number; hours: number; start: number; days: number; mode: 'polaris' | 'walk' | 'daily' }
const stars = defineGenerator<K, Place>({
  skill: SKILL,
  family: 'star-motion',
  version: 1,
  source: 'table',
  table: 'places',
  draw(r, level, rows) {
    const me = r.pick(rows.filter((x) => x.lat >= 10));
    const start = r.int(0, 8) * 30 + 19 * 60 + 30;
    const days = r.pick([5, 10, 15, 20, 30, 45, 60]);
    if (level === 1) return { me, to: 0, hours: 0, start, days, mode: 'polaris' };
    if (level === 2) {
      const to = r.int(3, 18) * r.pick([1, -1]);
      return me.lat + to < 5 || me.lat + to > 85 ? null : { me, to, hours: 0, start, days, mode: 'walk' };
    }
    // 幾天後的時刻也要是晚上，才看得到星星。
    return start - 4 * days < 18 * 60 + 30 ? null : { me, to: 0, hours: 0, start, days, mode: 'daily' };
  },
  fallback(level, rows) {
    return { me: rows.find((x) => x.id === 'taipei')!, to: 10, hours: 0, start: 1320, days: 15, mode: level === 1 ? 'polaris' : level === 2 ? 'walk' : 'daily' };
  },
  build(p) {
    const { me } = p;
    const rule = '北極星幾乎在地軸的延長線上，它的高度等於當地的北緯度數。';
    if (p.mode === 'polaris') {
      const sum = `90-${me.lat}`;
      return {
        kind: 'single',
        stem: `在${where(me)}看北極星，它在天空的哪裡？`,
        correct: { text: `正北方，高度約 $${me.lat}^\\circ$`, note: rule },
        wrong: [
          { text: `正北方，高度約 $${num(val(sum))}^\\circ$`, note: '用 $90^\\circ$ 去減了。北極星的高度直接等於北緯。', mistake: 'concept' },
          { text: `正南方，高度約 $${me.lat}^\\circ$`, note: '北極星在地球北極的上方，在北半球要向北看。', mistake: 'concept' },
          { text: '頭頂正上方，高度約 $90^\\circ$', note: '只有站在北極，北極星才會在頭頂。', mistake: 'concept' },
        ],
        hints: ['北極星在哪一個方向？名稱就告訴你了。', '站在北極，北極星在頭頂；站在赤道，它在地平線上。', '緯度越高，北極星就越高，而且數字剛好相同。'],
        steps: [{ do: '北極星在正北方', why: '它在地球北極的上方。' }, { do: `高度等於北緯，所以是：正北方，高度約 $${me.lat}^\\circ$`, show: { l: `90-(90-${me.lat})`, op: '=', r: String(me.lat), unit: '^\\circ' }, why: '赤道 $0^\\circ$、北極 $90^\\circ$，中間一度對一度。' }],
        seconds: 30,
      };
    }
    if (p.mode === 'walk') {
      const now = me.lat + p.to;
      const ans = val(`${me.lat}${p.to > 0 ? '+' : ''}${p.to}`);
      return {
        kind: 'number',
        stem: `小組從${where(me)}出發，沿著同一條經線移動後，發現北極星比出發時${p.to > 0 ? '高' : '低'}了 $${Math.abs(p.to)}^\\circ$。現在在北緯幾度？`,
        answer: num(ans),
        traps: numberTraps(ans, [
          { v: val(`${me.lat}-${p.to}`.replace('--', '+')), note: `北極星變${p.to > 0 ? '高' : '低'}，表示往${p.to > 0 ? '北' : '南'}走，方向弄反了。`, mistake: 'concept' },
          { v: val(`90-(${now})`), note: '北極星的高度直接等於北緯，不用再拿 $90^\\circ$ 去減。', mistake: 'concept' },
          { v: val(String(Math.abs(p.to))), note: '這只是變化的度數，還要和出發地合起來。', mistake: 'misread' },
        ]),
        hints: ['北極星變高，是往北走還是往南走？', rule, `出發時北極星的高度就是 $${me.lat}^\\circ$。`],
        steps: [{ do: `出發時北極星的高度是 $${me.lat}^\\circ$`, why: rule }, { do: `現在的高度就是現在的緯度`, show: { l: `${me.lat}${p.to > 0 ? '+' : '-'}${Math.abs(p.to)}`, op: '=', r: num(ans), unit: '^\\circ' }, why: `變${p.to > 0 ? '高表示往北走' : '低表示往南走'}。` }],
        seconds: 45,
      };
    }
    const shift = 4 * p.days;
    const good = p.start - shift;
    return {
      kind: 'single',
      stem: `在${me.name}，今晚 ${clock(p.start)} 某顆星走到正南方最高點。**${p.days} 天後**的晚上，它大約幾點走到同一個位置？（以每天差 4 分鐘計）`,
      correct: { text: clock(good), note: `每天早 4 分鐘，$${p.days}$ 天早 $${shift}$ 分鐘。` },
      wrong: [
        { text: clock(p.start + shift), note: '地球繞太陽公轉，使同一顆星每天提早出現，不是延後。', mistake: 'concept' },
        { text: clock(p.start), note: '以太陽為準的一天，比地球真正自轉一圈長約 4 分鐘，所以時刻會改變。', mistake: 'concept' },
        { text: clock(p.start - 50 * (p.days % 24 || 1)), note: '50 分鐘是月亮每天延後的時間，不是星星的。', mistake: 'misread' },
        { text: clock(p.start - 2 * shift), note: '每天只差 4 分鐘，多算了一倍。', mistake: 'calculation' },
      ],
      hints: ['同一顆星，隔天會早一點還是晚一點到同一個位置？', '地球自轉一圈約 23 小時 56 分，比一天短 4 分鐘。', `把 $${p.days}$ 天的差加起來，再換成小時與分。`],
      steps: [{ do: `$${p.days}$ 天一共差多少`, show: { l: `4*${p.days}`, op: '=', r: String(shift), unit: '\\text{分}' }, why: '地球每天繞太陽走約 $1^\\circ$，相當於 4 分鐘。' }, { do: `${clock(p.start)} 往前 ${shift} 分鐘，是 **${clock(good)}**`, why: '星星每天提早，所以用減的。' }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'polaris') return candidate.startsWith('正北方') && candidate.includes(`$${p.me.lat}^`);
    if (p.mode === 'walk') return Math.abs(Number(candidate) - p.to - p.me.lat) < 1e-9;
    // 真正自轉 N 圈多走的角度：每天 360/365.25 度，換成時間後往回推，誤差在 2 分鐘內。
    const [h, m] = candidate.split(':').map(Number);
    const early = (p.start - (h! * 60 + m!) + 1440) % 1440;
    return Math.abs(early - (p.days * 1440) / 365.25) <= 4;
  },
});
export const SEASONS: readonly GeneratorSpec[] = [day, sun, stars];
