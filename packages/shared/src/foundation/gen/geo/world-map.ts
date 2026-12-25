/** f.geo.world-map 地理特徵在哪一洲、海峽與運河連接哪兩片水域。事實全部來自資料表。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.geo.world-map');
const continent = factFamily({
  skill: SKILL,
  family: 'continent',
  version: 1,
  table: 'features',
  cats: [
    { key: 'asia', name: '亞洲', about: '最大的一洲，有最高的山脈與高原，南部是季風區。' },
    { key: 'africa', name: '非洲', about: '赤道從中間穿過，北部有大片沙漠，東部有大裂谷。' },
    { key: 'europe', name: '歐洲', about: '海岸線曲折，南邊是地中海，東邊和最大的一洲相連。' },
    { key: 'north-america', name: '北美洲', about: '西部是高山，中間是廣大的平地，東部是較古老的山地。' },
    { key: 'south-america', name: '南美洲', about: '西岸是長條高山，北部有大片雨林。' },
    { key: 'oceania', name: '大洋洲', about: '包括澳洲、紐西蘭和太平洋的許多島嶼。' },
  ],
  ask: [(t) => `「${t}」在哪一洲？`, (n) => `下面哪一個在**${n}**？`, (t) => `「${t}」和下面哪一個在同一洲？`],
  hints: ['先在腦中畫出六塊大陸，再把名稱放上去。', '想想它附近有哪些國家或海洋。'],
});

interface Strait extends TableRow {
  name: string;
  a: string;
  b: string;
  at: string;
}
interface P {
  t: Strait;
  bad: Strait[];
  flip: boolean;
}
const ends = (s: Strait): string => `${s.a} ／ ${s.b}`;
const strait = defineGenerator<P, Strait>({
  skill: SKILL,
  family: 'strait',
  version: 1,
  source: 'table',
  table: 'straits',
  draw(r, _level, rows) {
    const [t, ...rest] = r.shuffle([...rows]) as [Strait, ...Strait[]];
    // 同一片水域開頭的水道不當錯選項，免得只看一半就能混淆。
    const bad = rest.filter((x) => new Set([x.a, x.b, t.a, t.b]).size === 4).slice(0, 3);
    return bad.length < 3 ? null : { t, bad, flip: r.int(0, 1) === 1 };
  },
  fallback: (_level, rows) => ({ t: rows[0]!, bad: rows.slice(3, 6), flip: false }),
  build({ t, bad, flip }, level) {
    const why = `它在${t.at}，連接${t.a}和${t.b}。`;
    const first = bad[0]!;
    if (level === 1) {
      return {
        kind: 'single',
        stem: `**${t.name}**連接哪兩片水域？`,
        correct: { text: ends(t), note: why },
        wrong: bad.map((x) => ({ text: ends(x), note: `連接這兩片水域的是${x.name}，在${x.at}。`, mistake: 'concept' as const })),
        hints: ['先想它夾在哪兩塊陸地之間。', '再看這兩塊陸地的兩側，各是什麼海。', `它在${t.at}。`],
        steps: [{ do: `找位置：${t.at}`, why: '海峽和運河的位置，要用兩邊的陸地來記。' }, { do: `兩端是 **${ends(t)}**`, why }],
        seconds: 30,
      };
    }
    if (level === 2) {
      const [x, y] = flip ? [t.b, t.a] : [t.a, t.b];
      return {
        kind: 'single',
        stem: `一艘船要從${x}直接開到${y}，中間會經過哪一條水道？`,
        correct: { text: t.name, note: why },
        wrong: bad.map((s) => ({ text: s.name, note: `${s.name}連接的是${s.a}和${s.b}。`, mistake: 'concept' as const })),
        hints: ['先在腦中的地圖找到這兩片水域。', '看它們之間被哪兩塊陸地夾住。', `先刪掉${first.name}，它在${first.at}。`],
        steps: [{ do: `兩片水域之間的陸地：${t.at}`, why: '找到最窄的地方，就是水道。' }, { do: `那裡是 **${t.name}**`, why }],
        seconds: 40,
      };
    }
    return {
      kind: 'single',
      stem: `如果${t.at}的水道不能通行，下面哪一種航行最直接受影響？`,
      correct: { text: `往來${t.a}和${t.b}的船`, note: `那裡是${t.name}。${why}` },
      wrong: bad.map((s) => ({ text: `往來${s.a}和${s.b}的船`, note: `這種船走的是${s.name}，在${s.at}。`, mistake: 'concept' as const })),
      hints: ['先說出這條水道的名稱。', '再想它兩端各接哪一片水域。', `往來${first.a}和${first.b}的船走的是${first.name}，可以先刪掉。`],
      steps: [{ do: `${t.at}的水道是${t.name}`, why: '先由陸地判斷是哪一條水道。' }, { do: `受影響的是 **往來${t.a}和${t.b}的船**`, why }],
      seconds: 55,
    };
  },
  judge({ t, bad }, c, level) {
    const all = [t, ...bad];
    if (level === 2) return all.find((s) => s.name === c)?.id === t.id;
    const hit = all.filter((s) => c.includes(s.a) && c.includes(s.b));
    return hit.length === 1 && hit[0]!.at === t.at;
  },
});
export const WORLD_MAP: readonly GeneratorSpec[] = [continent, strait];
