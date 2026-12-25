/** f.geo.landform 地形的樣子 → 形成它的力量與作用。事實全部來自資料表。 */
import type { GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { defineGenerator } from '../../generator';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.geo.landform');
const cause = factFamily({
  skill: SKILL,
  family: 'landform-cause',
  version: 1,
  table: 'landforms',
  cats: [
    { key: 'river-erosion', name: '河流侵蝕', about: '流水帶走岩石和泥沙，坡陡、水快的地方最明顯。' },
    { key: 'river-deposit', name: '河流堆積', about: '水流變慢，先放下粗的，再放下細的。' },
    { key: 'ice-erosion', name: '冰河侵蝕', about: '厚重的冰往下滑，把谷底和兩側一起磨掉。' },
    { key: 'wind-deposit', name: '風力堆積', about: '風速變慢時放下沙或粉土，多在乾燥地區或它的下風處。' },
    { key: 'wave-erosion', name: '海浪侵蝕', about: '浪集中打在突出的岩岸，把陸地往後推。' },
    { key: 'wave-deposit', name: '海浪堆積', about: '浪和沿岸流變弱，把沙放下來。' },
    { key: 'karst', name: '石灰岩溶蝕與沉澱', about: '帶弱酸的水溶掉石灰岩，或讓碳酸鈣再沉澱下來。' },
  ],
  ask: [(t) => `「${t}」，主要是怎麼形成的？`, (n) => `下面哪一種地形，主要是**${n}**造成的？`, (t) => `「${t}」和下面哪一種地形，形成的方式相同？`],
  hints: ['先判斷地點：山地、河邊、海邊，還是乾燥地區？', '再判斷是「被挖掉」還是「堆起來」。'],
});

interface Row extends TableRow {
  text: string;
  name: string;
  cat: string;
  why: string;
}
interface P {
  t: Row;
  bad: Row[];
}
const names = defineGenerator<P, Row>({
  skill: SKILL,
  family: 'landform-name',
  version: 1,
  source: 'table',
  table: 'landforms',
  draw(r, level, rows) {
    const t = r.pick(rows);
    const others = r.shuffle(rows.filter((x) => x.id !== t.id && !t.avoid?.includes(x.id)));
    const near = others.filter((x) => x.cat.split('-')[0] === t.cat.split('-')[0]);
    // 第 3 級用同一種力量的地形當錯選項，比較像。
    const far = others.filter((x) => !near.includes(x));
    return { t, bad: (level === 3 ? [...near, ...far] : far).slice(0, 3) };
  },
  fallback: (_level, rows) => ({ t: rows[0]!, bad: rows.slice(4, 7) }),
  build({ t, bad }, level) {
    const out = bad.find((x) => !`${x.name}${x.why}`.includes(t.name));
    const what = `${t.name}：${t.text}。`;
    if (level === 2) {
      return {
        kind: 'single',
        stem: `下面哪一句在描述**${t.name}**？`,
        correct: { text: t.text, note: t.why },
        wrong: bad.map((x) => ({ text: x.text, note: `這是「${x.name}」。${x.why}`, mistake: 'word_meaning' as const })),
        hints: ['從名稱拆字，想想它在哪裡、像什麼。', '先判斷它是被挖掉的，還是堆起來的。', `形成的原因是：${t.why}`],
        steps: [{ do: `先想形成的原因`, why: t.why }, { do: `符合的是 **${t.text}**`, why: what }],
        seconds: 40,
      };
    }
    return {
      kind: 'single',
      stem: level === 1 ? `「${t.text}」是哪一種地形？` : `某地形的成因是：「${t.why}」這最可能是哪一種地形？`,
      correct: { text: t.name, note: level === 1 ? t.why : what },
      wrong: bad.map((x) => ({ text: x.name, note: `${x.name}是「${x.text}」。`, mistake: 'word_meaning' as const })),
      hints: ['先找地點和形狀的線索。', '想想是流水、冰、風、海浪還是地下水造成的。', out ? `先刪掉「${out.name}」，它的成因不同：${out.why}` : '看成因裡的動詞，和選項的名稱一個一個比。'],
      steps: [{ do: level === 1 ? `形狀的線索：${t.text}` : `成因的線索：${t.why.replace(/。$/, '')}`, why: level === 1 ? t.why : '把成因的動作（挖、堆、溶）圈出來。' }, { do: `這是 **${t.name}**`, why: what }],
      seconds: level === 1 ? 30 : 55,
    };
  },
  judge({ t, bad }, c, level) {
    const all = [t, ...bad];
    if (level === 2) return all.find((x) => x.text === c)?.name === t.name;
    const hit = all.find((x) => x.name === c);
    return hit !== undefined && (level === 1 ? hit.text === t.text : hit.why === t.why);
  },
});
export const LANDFORM: readonly GeneratorSpec[] = [cause, names];
