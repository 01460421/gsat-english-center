/**
 * f.geo.wind-belts 氣壓帶與行星風帶。
 * build 用資料表的風帶名稱與風向；judge 不看資料表：由「高壓在 30 度與極地、低壓在赤道與 60 度」推空氣往哪邊流，再依半球偏右或偏左。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.geo.wind-belts');

interface Belt extends TableRow {
  /** 帶的名稱。 */
  name: string;
  kind: 'pressure' | 'wind';
  /** 出題用的緯度（取帶的中間，避開交界）；南北對稱。 */
  lo: number;
  hi: number;
  /** 給學生看的範圍。 */
  range: string;
  /** 地面風從哪裡吹來；氣壓帶沒有。 */
  north?: string;
  south?: string;
  why: string;
}
type Dir = '東北' | '東南' | '西南' | '西北';
const DIRS: readonly Dir[] = ['東北', '東南', '西南', '西北'];

/** 南北向：地面空氣由高壓（30、90 度）流向低壓（0、60 度）。true＝往赤道。 */
const toEquator = (lat: number): boolean => Math.abs(lat) < 30 || Math.abs(lat) > 60;
/** 北半球往運動方向的右邊偏，南半球往左邊偏。 */
function windFrom(lat: number): Dir {
  const north = lat > 0;
  const goesSouth = north === toEquator(lat);
  // 面向南時右手邊是西；面向北時右手邊是東。南半球換成左手邊。
  const goesWest = north ? goesSouth : !goesSouth;
  return `${goesWest ? '東' : '西'}${goesSouth ? '北' : '南'}` as Dir;
}
/** 由緯度推是哪一帶。 */
function zoneOf(lat: number): string {
  const a = Math.abs(lat);
  if (a <= 5) return '赤道低壓帶';
  if (a >= 27 && a <= 33) return '副熱帶高壓帶';
  if (a >= 58 && a <= 62) return '副極地低壓帶';
  return a < 27 ? '信風帶' : a < 58 ? '西風帶' : '極地東風帶';
}
const at = (lat: number): string => (lat === 0 ? '赤道' : `${lat > 0 ? '北緯' : '南緯'} $${Math.abs(lat)}^\\circ$`);
const side = (lat: number): string => (lat > 0 ? '北半球' : '南半球');
const from = (b: Belt, lat: number): string => (lat > 0 ? b.north! : b.south!);

interface P {
  lat: number;
  belt: Belt;
  /** 第 1 級：另外三帶。第 3 級：另外三個緯度。 */
  others: Belt[];
  lats: number[];
  west: boolean;
}
const beltAt = defineGenerator<P, Belt>({
  skill: SKILL,
  family: 'belt-at',
  version: 2,
  source: 'table',
  table: 'wind-belts',
  draw(r, level, rows) {
    const wind = rows.filter((b) => b.kind === 'wind');
    const sign = r.pick([1, -1]);
    const by = (id: string): Belt => rows.find((b) => b.id === id)!;
    if (level === 3) {
      const west = r.pick([true, false]);
      const [good, bad] = west ? [by('trade'), by('westerly')] : [by('westerly'), by('trade')];
      const lat = sign * r.int(good.lo, good.hi);
      const hi = by('sub-high');
      return { lat, belt: good, others: [bad, bad, hi], lats: [r.int(bad.lo, bad.hi), -r.int(bad.lo, bad.hi), -sign * r.int(hi.lo, hi.hi)], west };
    }
    const belt = r.pick(level === 1 ? rows : wind);
    const lat = belt.id === 'eq-low' ? 0 : sign * r.int(belt.lo, belt.hi);
    return { lat, belt, others: r.shuffle(rows.filter((b) => b.id !== belt.id)).slice(0, 3), lats: [], west: false };
  },
  fallback(_level, rows) {
    const by = (id: string): Belt => rows.find((b) => b.id === id)!;
    return { lat: 15, belt: by('trade'), others: [by('westerly'), by('westerly'), by('sub-high')], lats: [45, -45, -30], west: true };
  },
  build(p, level) {
    const { belt, lat } = p;
    if (level === 1) {
      return {
        kind: 'single',
        stem: `只看行星風系，不考慮季風和地形。**${at(lat)}**附近大致屬於哪一帶？`,
        correct: { text: belt.name, note: belt.why },
        wrong: p.others.map((b) => ({ text: b.name, note: `${b.name}大致在${b.range}。`, mistake: 'concept' as const })),
        hints: ['先畫一條緯度線，標出 $0$、$30$、$60$、$90$ 度。', '這四個緯度附近是氣壓帶，由赤道開始依序是低、高、低、高；風帶夾在兩個氣壓帶中間。', lat === 0 || belt.kind === 'pressure' ? '題目的緯度就在其中一條線附近，看那條線是高壓還是低壓。' : `題目的緯度夾在 $${Math.floor(Math.abs(lat) / 30) * 30}$ 度和 $${Math.floor(Math.abs(lat) / 30) * 30 + 30}$ 度之間。`],
        steps: [{ do: `把${at(lat)}標在緯度線上`, why: belt.kind === 'pressure' ? '它在 $0$、$30$、$60$、$90$ 度其中一條線附近，是氣壓帶。' : `它在 $${Math.floor(Math.abs(lat) / 30) * 30}$ 度和 $${Math.floor(Math.abs(lat) / 30) * 30 + 30}$ 度之間，是風帶。` }, { do: `所以大致在**${belt.name}**`, why: belt.why }],
        seconds: 30,
      };
    }
    if (level === 2) {
      const right = from(belt, lat);
      const flow = toEquator(lat) ? '赤道' : '極地';
      const goes = (lat > 0) === toEquator(lat) ? '南' : '北';
      const turn = lat > 0 ? '右' : '左';
      return {
        kind: 'single',
        stem: `只看行星風系，不考慮季風和地形。**${at(lat)}**附近的地面，風主要從哪個方向吹來？`,
        correct: { text: right, note: `這裡是${belt.name}，${side(lat)}吹${right}風。` },
        wrong: DIRS.filter((d) => d !== right).map((d) => ({
          text: d,
          note: d[1] === right[1] ? '南北方向對了，東西方向反了。再看一次偏向力往哪一邊。' : d[0] === right[0] ? '東西方向對了，南北方向反了。是不是把南、北半球弄混了？' : '兩個方向都反了。風向要說「從哪裡吹來」，不是「吹向哪裡」。',
          mistake: d[1] !== right[1] && d[0] !== right[0] ? ('misread' as const) : ('concept' as const),
        })),
        hints: ['先找出它兩側的氣壓帶，空氣由高壓流向低壓。', `這裡的地面空氣往${flow}流，也就是往${goes}流。`, `再看偏向：${side(lat)}往前進方向的${turn}邊偏。最後把「吹向哪裡」換成「從哪裡來」。`],
        steps: [
          { do: `空氣由高壓流向低壓，這裡往${flow}流，也就是往${goes}`, why: '高壓在 $30$ 度和極地附近，低壓在赤道和 $60$ 度附近。' },
          { do: `${side(lat)}往前進方向的${turn}邊偏`, why: '地球自轉造成的偏向力，南、北半球方向相反。' },
          { do: `風從**${right}**方吹來`, why: '風向說的是風的來處。' },
        ],
        seconds: 50,
      };
    }
    const goal = p.west ? '由東往西' : '由西往東';
    const blow = p.west ? '東' : '西';
    return {
      kind: 'single',
      stem: `大航海時代的帆船想**${goal}**橫渡大洋，全程靠行星風帶從背後推。走哪一個緯度附近最合適？`,
      correct: { text: at(lat), note: `這裡是${belt.name}，風從偏${blow}的方向吹來，剛好從船的背後推。` },
      wrong: p.lats.map((x, i) => {
        const b = p.others[i]!;
        return { text: at(x), note: b.kind === 'pressure' ? `這裡是${b.name}，空氣下沉，風又弱又不固定，帆船常常走不動。` : `這裡是${b.name}，風從偏${b.north![0]}的方向吹來，會迎面擋住船。`, mistake: 'concept' as const };
      }),
      hints: [`要讓風從背後推，船${goal}走，風就要從哪一邊吹來？`, '把四個緯度分到風帶：$0$ 到 $30$ 度之間、$30$ 到 $60$ 度之間，還是剛好在 $30$ 度附近？', '風的南北方向，南、北半球相反；東西方向相同。所以先看緯度的數字就夠了。'],
      steps: [
        { do: `船${goal}走，需要從偏${blow}方吹來的風`, why: '風從背後推，船才走得快。' },
        { do: `偏${blow}的風在${belt.name}`, why: belt.why },
        { do: `選項裡在${belt.name}的是 **${at(lat)}**`, why: '另外兩個在相反的風帶，一個在高壓帶。' },
      ],
      seconds: 60,
    };
  },
  judge(p, candidate, level) {
    if (level === 1) return candidate === zoneOf(p.lat);
    if (level === 2) return candidate === windFrom(p.lat);
    const m = /^(北緯|南緯) \$(\d+)\^/.exec(candidate);
    if (!m) return false;
    const lat = Number(m[2]) * (m[1] === '北緯' ? 1 : -1);
    return !zoneOf(lat).includes('壓') && (windFrom(lat)[0] === '東') === p.west;
  },
});

const trait = factFamily({
  skill: SKILL,
  family: 'belt-trait',
  version: 1,
  table: 'wind-facts',
  cats: [
    { key: 'eq-low', name: '赤道低壓帶', about: '空氣受熱上升，雲多、雨多，風常常很弱。' },
    { key: 'trade', name: '信風帶', about: '在赤道和 30 度之間，風穩定地從偏東的方向吹來。' },
    { key: 'sub-high', name: '副熱帶高壓帶', about: '在 30 度附近，空氣下沉，天氣晴朗乾燥。' },
    { key: 'westerly', name: '西風帶', about: '在 30 度和 60 度之間，風主要從偏西的方向吹來。' },
    { key: 'subpolar-low', name: '副極地低壓帶', about: '在 60 度附近，冷暖空氣相遇後上升，天氣常常不穩定。' },
    { key: 'polar', name: '極地東風帶', about: '在 60 度和極地之間，冷空氣往低緯度流，風從偏東的方向吹來。' },
  ],
  ask: [(t) => `「${t}」說的是哪一個氣壓帶或風帶？`, (n) => `下面哪一句在說**${n}**？`, (t) => `「${t}」和下面哪一句，說的是同一個氣壓帶或風帶？`],
  hints: ['先找緯度的線索：靠近 $0$、$30$、$60$ 度，還是在它們中間？', '再看空氣：上升會多雲雨，下沉會晴朗；如果在說風，看它從哪裡吹來。'],
});
export const WIND_BELTS: readonly GeneratorSpec[] = [beltAt, trait];
