/**
 * f.geo.climate-chart 由月均溫與月雨量判斷氣候類型。
 * 資料是各測站的實際紀錄。judge 不看資料表的 type，直接用數字套判斷規則（classify）。
 */
import { defineGenerator, type GeneratorSpec, type ItemDraft, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { q } from '../../rational';
import { numberTraps, sid } from '../util';

const SKILL = sid('f.geo.climate-chart');
interface Station extends TableRow {
  name: string;
  country: string;
  lat: number;
  type: string;
  temp: number[];
  rain: number[];
}
type Key = 'rainforest' | 'monsoon' | 'savanna' | 'desert' | 'mediterranean' | 'oceanic' | 'subtropical' | 'temperate-monsoon' | 'continental' | 'tundra';
const TYPES: Readonly<Record<Key, { name: string; sign: string; not: readonly Key[] }>> = {
  rainforest: { name: '熱帶雨林氣候', sign: '每個月都熱，每個月都多雨', not: [] },
  monsoon: { name: '熱帶季風氣候', sign: '每個月都熱，雨季的月雨量極大，乾季又很乾', not: ['savanna'] },
  savanna: { name: '熱帶莽原氣候', sign: '每個月都熱，一半時間多雨、一半時間乾燥，全年雨量中等', not: ['monsoon'] },
  desert: { name: '熱帶沙漠氣候', sign: '全年雨量不到 250 毫米', not: [] },
  mediterranean: { name: '地中海型氣候', sign: '夏天乾燥，雨集中在冬天', not: [] },
  oceanic: { name: '溫帶海洋性氣候', sign: '冬天不冷、夏天不熱，每個月都有雨', not: [] },
  subtropical: { name: '副熱帶季風氣候', sign: '最冷月在 0 度以上，夏天又熱又多雨', not: [] },
  'temperate-monsoon': { name: '溫帶季風氣候', sign: '最冷月在 0 度以下，一半以上的雨下在夏天', not: ['continental'] },
  continental: { name: '溫帶大陸性氣候', sign: '年溫差很大，雨量不多，夏天稍多', not: ['temperate-monsoon'] },
  tundra: { name: '極地苔原氣候', sign: '最熱的月份也不到 10 度', not: [] },
};
const KEYS = Object.keys(TYPES) as Key[];
const sum = (x: readonly number[]): number => x.reduce((a, b) => a + b, 0);
/** 夏季三個月的索引：北半球 6–8 月，南半球 12–2 月。 */
const summerOf = (temp: readonly number[]): number[] => (temp[0]! + temp[1]! < temp[6]! + temp[7]! ? [5, 6, 7] : [11, 0, 1]);
/** 純看數字的判斷規則，和短課的順序一樣。 */
function classify(temp: readonly number[], rain: readonly number[]): Key {
  const hot = Math.max(...temp);
  const cold = Math.min(...temp);
  const year = sum(rain);
  const summer = sum(summerOf(temp).map((i) => rain[i]!));
  if (hot < 10) return 'tundra';
  if (year < 250) return 'desert';
  if (cold >= 18) return Math.min(...rain) >= 60 ? 'rainforest' : Math.max(...rain) >= 500 ? 'monsoon' : 'savanna';
  if (summer / year < 0.15) return 'mediterranean';
  if (cold < 0) return summer / year >= 0.5 ? 'temperate-monsoon' : 'continental';
  return hot < 21 ? 'oceanic' : 'subtropical';
}
const NUM = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const deg = (t: number): string => `$${t}$ 度`;
const at = (x: readonly number[], v: number): string => `${NUM[x.indexOf(v) + 1]} 月`;
/** 最熱、最冷與最多雨、最少雨的一句摘要。 */
const brief = (s: Station): string => {
  const [hot, cold, wet, dry] = [Math.max(...s.temp), Math.min(...s.temp), Math.max(...s.rain), Math.min(...s.rain)];
  return `最熱 ${at(s.temp, hot)} ${deg(hot)}，最冷 ${at(s.temp, cold)} ${deg(cold)}；雨最多 ${at(s.rain, wet)} $${wet}$ 毫米，最少 ${at(s.rain, dry)} $${dry}$ 毫米；全年 $${sum(s.rain)}$ 毫米`;
};
const PAIRS = [11, 0, 1, 5, 6, 7];
const list = (s: Station): string => `\n\n- 月均溫（攝氏）：${PAIRS.map((i) => `${i + 1} 月 $${s.temp[i]}$`).join('、')}\n- 月雨量（毫米）：${PAIRS.map((i) => `${i + 1} 月 $${s.rain[i]}$`).join('、')}\n- 全年雨量：$${sum(s.rain)}$ 毫米`;

interface P {
  s: Station;
  keys: Key[];
  bad: Station[];
}
const key = (s: Station): Key => s.type as Key;
const drawP = (r: Rand, rows: readonly Station[]): P => {
  const s = r.pick(rows);
  const keys = r.shuffle(KEYS.filter((k) => k !== key(s) && !TYPES[key(s)].not.includes(k))).slice(0, 3);
  return { s, keys, bad: keys.map((k) => r.pick(rows.filter((x) => x.type === k))) };
};
const clue = (s: Station): string => {
  const cold = Math.min(...s.temp);
  if (cold >= 18) return `最冷月也有 ${cold} 度，全年 ${sum(s.rain)} 毫米，最多雨的月 ${Math.max(...s.rain)} 毫米、最少雨的月 ${Math.min(...s.rain)} 毫米`;
  const dry = summerOf(s.temp).map((i) => s.rain[i]!);
  const share = Math.round((sum(dry) / sum(s.rain)) * 100);
  return `最冷月 ${cold} 度、最熱月 ${Math.max(...s.temp)} 度，全年 ${sum(s.rain)} 毫米，夏季三個月約占 ${share}%`;
};
const type = defineGenerator<P, Station>({
  skill: SKILL,
  family: 'type-from-data',
  version: 1,
  source: 'table',
  table: 'climate-stations',
  draw: (r, _level, rows) => drawP(r, rows),
  fallback(_level, rows) {
    const s = rows[0]!;
    const keys: Key[] = ['desert', 'oceanic', 'tundra'];
    return { s, keys, bad: keys.map((k) => rows.find((x) => x.type === k)!) };
  },
  build({ s, keys, bad }, level) {
    const me = TYPES[key(s)];
    const south = s.lat < 0;
    if (level === 3) {
      return {
        kind: 'single',
        stem: `下面四個測站，哪一個是**${me.name}**？`,
        correct: { text: brief(s), note: `這是${s.name}（${s.country}）。${me.sign}。` },
        wrong: bad.map((x) => ({ text: brief(x), note: `這是${x.name}（${x.country}），${TYPES[key(x)].name}：${TYPES[key(x)].sign}。`, mistake: 'misread' as const })),
        hints: ['先說出這種氣候的特徵：溫度怎樣？雨下在什麼時候？', '先用最冷月的溫度刪選項，再看雨。', `它的特徵是：${me.sign}。1 月比 7 月熱的地方在南半球。`],
        steps: [{ do: `要找的特徵：${me.sign}`, why: '先知道要找什麼，再看數字。' }, { do: `符合的測站是：**${brief(s)}**`, why: `${clue(s)}。` }],
        seconds: 80,
      };
    }
    return {
      kind: 'single',
      stem: level === 1 ? `某測站的紀錄：${brief(s)}。這是哪一種氣候？` : `某測站的紀錄如下。這是哪一種氣候？${list(s)}`,
      correct: { text: me.name, note: `${me.sign}。這是${s.name}（${s.country}）的紀錄。` },
      wrong: keys.map((k) => ({ text: TYPES[k].name, note: `${TYPES[k].name}的特徵是${TYPES[k].sign}，和數字不合。`, mistake: 'concept' as const })),
      hints: ['照順序問：最熱月有沒有 10 度？全年雨量有沒有 250 毫米？最冷月有沒有 18 度？', '再看雨：平均、集中在夏天，還是集中在冬天？', Math.min(...s.temp) >= 18 ? `最冷的月份也有 ${Math.min(...s.temp)} 度，一年都是夏天，所以只看雨怎麼分布。` : south ? '1 月比 7 月熱，所以是南半球，夏天是 12 到 2 月。' : '7 月比 1 月熱，所以是北半球，夏天是 6 到 8 月。'],
      steps: [{ do: `整理數字：${clue(s)}`, why: Math.min(...s.temp) >= 18 ? '每個月都在 18 度以上，沒有真正的冬天。' : south ? '1 月比 7 月熱，是南半球，夏天是 12 到 2 月。' : '7 月比 1 月熱，是北半球，夏天是 6 到 8 月。' }, { do: `符合「${me.sign}」，所以是 **${me.name}**`, why: '溫度和下雨的季節兩個線索都要符合。' }],
      seconds: level === 1 ? 45 : 65,
    };
  },
  judge({ s, bad }, c, level) {
    const want = classify(s.temp, s.rain);
    if (level === 3) {
      const hit = [s, ...bad].find((x) => brief(x) === c);
      return hit !== undefined && classify(hit.temp, hit.rain) === want;
    }
    return KEYS.find((k) => TYPES[k].name === c) === want;
  },
});

interface R {
  s: Station;
}
const round1 = (x: number): string => `${Math.round(x * 10) / 10}`;
const paren = (x: number): string => (x < 0 ? `(${x})` : `${x}`);
const number = defineGenerator<R, Station>({
  skill: SKILL,
  family: 'chart-number',
  version: 1,
  source: 'table',
  table: 'climate-stations',
  draw(r, level, rows) {
    // 要比較夏天和冬天，就不用沒有明顯冬夏的地方。
    const s = r.pick(rows.filter((x) => level === 1 || (Math.min(...x.temp) < 18 && Math.max(...x.temp) - Math.min(...x.temp) >= 6)));
    return level === 3 && sum(s.rain) < 60 ? null : { s };
  },
  fallback: (_level, rows) => ({ s: rows.find((x) => x.type === 'mediterranean')! }),
  build({ s }, level): ItemDraft {
    const hot = Math.max(...s.temp);
    const cold = Math.min(...s.temp);
    if (level === 1) {
      return {
        kind: 'number',
        stem: `某測站最熱的月份平均 $${hot}$ 度，最冷的月份平均 $${cold}$ 度。年溫差是幾度？`,
        answer: round1(hot - cold),
        traps: [
          ...(cold < 0 ? [{ value: round1(hot + cold), note: '最冷月在零度以下，減掉負數要變成相加。', mistake: 'calculation' as const }] : []),
          { value: round1((hot + cold) / 2), note: '這是兩個月的平均，不是相差。', mistake: 'concept' as const },
        ],
        hints: ['年溫差是「最熱月」和「最冷月」相差幾度。', '用高的減低的。', cold < 0 ? '最冷月在零度以下。先算到 0 度差多少，再往上加。' : '兩個都在零度以上，直接相減。'],
        steps: [{ do: '最熱月減最冷月', show: { l: `${hot}-${paren(cold)}`, op: '=', r: round1(hot - cold), unit: '\\text{度}' }, why: cold < 0 ? '減掉負數等於加上它的大小。' : '兩個月的平均溫度相差多少。' }],
        seconds: 30,
      };
    }
    const idx = summerOf(s.temp);
    const south = idx[0] === 11;
    const [a, b, c] = idx.map((i) => s.rain[i]!) as [number, number, number];
    const other = (south ? [5, 6, 7] : [11, 0, 1]).map((i) => s.rain[i]!);
    const add = { do: `${south ? '12、1、2' : '6、7、8'} 月是當地的夏天，把雨量相加`, show: { l: `${a}+${b}+${c}`, op: '=' as const, r: `${a + b + c}`, unit: '\\text{毫米}' }, why: south ? '1 月比 7 月熱，所以在南半球。' : '7 月比 1 月熱，所以在北半球。' };
    const hints2 = ['先看溫度，判斷哪三個月是夏天。', '1 月比較熱的是南半球，7 月比較熱的是北半球。', `這裡 1 月 $${s.temp[0]}$ 度、7 月 $${s.temp[6]}$ 度。比較熱的那一邊，三個月相加。`] as [string, string, string];
    if (level === 2) {
      return {
        kind: 'number',
        stem: `某測站的紀錄如下。**夏季**三個月（北半球 6–8 月，南半球 12–2 月）總共下多少毫米的雨？${list(s)}`,
        answer: `${a + b + c}`,
        traps: numberTraps(q(a + b + c), [{ v: q(sum(other)), note: '這是冬天三個月的雨量。先看哪一邊比較熱。', mistake: 'misread' }, { v: q(a + b), note: '少加了一個月。', mistake: 'careless' }]),
        hints: hints2,
        steps: [add],
        seconds: 60,
      };
    }
    const year = sum(s.rain);
    const share = ((a + b + c) / year) * 100;
    return {
      kind: 'number',
      stem: `某測站的紀錄如下。**夏季**三個月的雨量，占全年的百分之幾？（四捨五入到整數）${list(s)}`,
      answer: `${Math.round(share)}`,
      digits: 0,
      traps: numberTraps(q(Math.round(share)), [{ v: q(Math.round((sum(other) / year) * 100)), note: '這是冬天三個月的比例。先看哪一邊比較熱。', mistake: 'misread' }, { v: q(a + b + c), note: '這是夏季的雨量，還要除以全年雨量。', mistake: 'misread' }]),
      hints: [hints2[0], '找出夏天的三個月，先加起來。', '再除以全年雨量，乘 100，最後四捨五入。'],
      steps: [add, { do: '除以全年雨量，換成百分比', show: { l: `${a + b + c}/${year}*100`, op: '~=', r: `${Math.round(share)}`, unit: '\\%', tol: '0.5' }, why: share < 15 ? '比例很低，表示夏天乾燥。' : share >= 50 ? '一半以上的雨下在夏天。' : '雨沒有特別集中在夏天。' }],
      seconds: 90,
    };
  },
  judge({ s }, c, level) {
    const x = Number(c);
    const sorted = [...s.temp].sort((p, r) => p - r);
    if (level === 1) return Math.abs(sorted[0]! + x - sorted[11]!) < 1e-6;
    // 不看溫度，改用緯度決定夏天是哪三個月。
    const warm = s.lat < 0 ? [11, 0, 1] : [5, 6, 7];
    const wet = warm.reduce((n, i) => n + s.rain[i]!, 0);
    return level === 2 ? x === wet : Math.abs((wet * 100) / s.rain.reduce((p, r) => p + r, 0) - x) <= 0.5;
  },
});
export const CLIMATE_CHART: readonly GeneratorSpec[] = [type, number];
