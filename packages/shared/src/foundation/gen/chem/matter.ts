/** f.chem.matter 物質的分類與分離。judge：純物質用化學式數元素種類；分離方法用「利用的性質」對照。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { some } from './kit';
import { atomsOf } from './util';

const SKILL = sid('f.chem.matter');
type Cls = 'element' | 'compound' | 'homo' | 'hetero';
const NAME: Record<Cls, string> = { element: '元素', compound: '化合物', homo: '均勻混合物', hetero: '非均勻混合物' };
const KEYS = Object.keys(NAME) as Cls[];
interface ItemRow extends TableRow {
  kind: 'item';
  name: string;
  cls: Cls;
  tier: number;
  why: string;
  f?: string;
}
interface SepRow extends TableRow {
  kind: 'sep';
  mix: string;
  method: string;
  prop: string;
  why: string;
  tier: number;
  alt?: string[];
}
type Row = ItemRow | SepRow;
const isItem = (r: Row): r is ItemRow => r.kind === 'item';
const isSep = (r: Row): r is SepRow => r.kind === 'sep';

interface Classify {
  mode: 'which' | 'pick';
  x: ItemRow;
  others: ItemRow[];
}
const classify = defineGenerator<Classify, Row>({
  skill: SKILL,
  family: 'classify',
  version: 1,
  source: 'table',
  table: 'matter',
  draw(r, level, rows) {
    const items = rows.filter(isItem);
    const x = r.pick(items.filter((i) => (level === 1 ? i.tier === 1 : level === 2 ? i.tier <= 2 : i.tier >= 2)));
    if (level < 3 && r.next() < 0.5) return { mode: 'which', x, others: [] };
    // 三個干擾選項要包含最容易弄混的類別。
    const pool = items.filter((i) => i.cls !== x.cls && (level > 1 || i.tier === 1));
    return { mode: 'pick', x, others: some(r, pool, 3) };
  },
  fallback: (_level, rows) => ({ mode: 'which', x: rows.filter(isItem)[0]!, others: [] }),
  build({ mode, x, others }, level) {
    const pure = x.cls === 'element' || x.cls === 'compound';
    if (mode === 'which')
      return {
        kind: 'single',
        stem: `**${x.name}**屬於哪一類：元素、化合物、均勻混合物，還是非均勻混合物？`,
        correct: { text: NAME[x.cls], note: x.why },
        wrong: KEYS.filter((k) => k !== x.cls).map((k) => ({
          text: NAME[k],
          note: (k === 'element' || k === 'compound') !== pure ? (pure ? `它只有一種物質，不是混合物。${x.why}` : `它不只一種物質，是混合物。${x.why}`) : k === 'element' ? `它含有不只一種元素。${x.why}` : k === 'compound' ? `它只有一種元素。${x.why}` : `${k === 'homo' ? '它各處不一樣' : '它各處都一樣'}。${x.why}`,
          mistake: 'concept' as const,
        })),
        hints: ['先問：裡面是一種物質，還是好幾種混在一起？', '一種物質：看有幾種元素。好幾種物質：看是不是每一處都一樣。', pure ? '它只有一種物質。再數有幾種元素。' : '它有不只一種物質。再看各處是不是一樣。'],
        steps: [{ do: pure ? '只有一種物質，是純物質' : '有不只一種物質，是混合物', why: x.why }, { do: `再往下分，屬於${NAME[x.cls]}`, why: pure ? '純物質看元素的種類：一種是元素，兩種以上是化合物。' : '混合物看均不均勻。' }],
        seconds: 25,
      };
    return {
      kind: 'single',
      stem: `下列哪一個屬於**${NAME[x.cls]}**？`,
      correct: { text: x.name, note: x.why },
      wrong: others.map((o) => ({ text: o.name, note: `它是${NAME[o.cls]}。${o.why}`, mistake: 'concept' as const })),
      hints: ['先把選項分成「只有一種物質」和「好幾種物質」兩堆。', pure ? '純物質再看元素的種類。' : '混合物再看每一處是不是都一樣。', { element: '要找只有一種元素的。', compound: '要找兩種以上的元素，以固定比例結合的。', homo: '要找好幾種物質，而且各處都一樣的。', hetero: '要找看得到分層或顆粒，各處不一樣的。' }[x.cls]],
      steps: [{ do: `先刪掉不是的：${others.map((o) => `${o.name}是${NAME[o.cls]}`).join('；')}`, why: '名稱不能決定分類，要看裡面有什麼。' }, { do: `剩下${x.name}`, why: x.why }],
      seconds: level === 3 ? 45 : 35,
    };
  },
  judge(p, candidate) {
    const again = (i: ItemRow): Cls => {
      if (i.f === undefined) return i.cls === 'hetero' ? 'hetero' : 'homo';
      return Object.keys(atomsOf(i.f)).length === 1 ? 'element' : 'compound';
    };
    if (p.mode === 'which') return candidate === NAME[again(p.x)];
    const c = [p.x, ...p.others].find((i) => i.name === candidate);
    return !!c && NAME[again(c)] === NAME[p.x.cls];
  },
});

interface Sep {
  mode: 'method' | 'prop' | 'mix';
  x: SepRow;
  others: SepRow[];
}
const PROP: Readonly<Record<string, string>> = { 過濾: '顆粒大小', 蒸發結晶: '沸點', 蒸餾: '沸點', 用分液漏斗分開: '密度', 用己烷萃取: '溶解度', 用有機溶劑萃取: '溶解度', 濾紙層析: '吸附力', 用磁鐵吸: '磁性', 用熱水溶解後冷卻結晶: '溶解度' };
const separate = defineGenerator<Sep, Row>({
  skill: SKILL,
  family: 'separate',
  version: 1,
  source: 'table',
  table: 'matter',
  draw(r, level, rows) {
    const seps = rows.filter(isSep);
    const x = r.pick(level === 1 ? seps.filter((s) => s.tier <= 2) : seps);
    const clash = (o: SepRow): boolean => o.method === x.method || (x.alt ?? []).includes(o.method) || (o.alt ?? []).includes(x.method) || (/萃取/.test(o.method) && /萃取/.test(x.method));
    const uniq = <K extends 'method' | 'prop'>(k: K): SepRow[] => r.shuffle(seps).filter((o, i, a) => a.findIndex((y) => y[k] === o[k]) === i);
    if (level === 1) return { mode: 'method', x, others: uniq('method').filter((o) => !clash(o) && !/萃取/.test(o.method)).slice(0, 3) };
    if (level === 2) return { mode: 'prop', x, others: uniq('prop').filter((o) => o.prop !== x.prop).slice(0, 3) };
    return { mode: 'mix', x, others: uniq('mix' as 'method').filter((o) => !clash(o)).slice(0, 3) };
  },
  fallback: (_level, rows) => {
    const seps = rows.filter(isSep);
    const by = (id: string): SepRow => seps.find((s) => s.id === id)!;
    return { mode: 'method', x: by('sand-water'), others: [by('ink'), by('iron-sulfur'), by('ethanol-water')] };
  },
  build({ mode, x, others }, level) {
    const line = (o: SepRow): string => `「${o.mix}」適合${o.method}，利用${o.prop}不同`;
    const stem = mode === 'method' ? `要處理「**${x.mix}**」，下列哪一種方法最適合？` : mode === 'prop' ? `處理「**${x.mix}**」時用的方法是「${x.method}」。這主要利用成分的哪一種性質不同？` : `下列哪一個最適合用「**${x.method}**」處理？`;
    const pick = (o: SepRow): string => (mode === 'method' ? o.method : mode === 'prop' ? o.prop : o.mix);
    return {
      kind: 'single',
      stem,
      correct: { text: pick(x), note: x.why },
      wrong: others.map((o) => ({ text: pick(o), note: mode === 'mix' ? `${line(o)}。` : mode === 'method' ? `「${o.method}」是利用${o.prop}不同，例如「${o.mix}」。這裡不適合。` : `利用${o.prop}的方法，例如「${o.method}」。這裡用的不是它。`, mistake: 'concept' as const })),
      hints: ['先想：混合物裡有哪些成分？各是固體、液體還是溶解了？', '分離一定是利用成分之間「某一種性質不同」。', { 顆粒大小: '有一種成分沒有溶解，顆粒比較大。', 沸點: '加熱時，有一種成分比較容易變成蒸氣。', 密度: '兩種液體不互溶，會分成上下兩層。', 溶解度: '想想哪一種成分比較容易溶在某種溶劑裡，或隨溫度變化很大。', 吸附力: '各成分被紙吸住的程度不同，跑得快慢就不同。', 磁性: '有一種成分是鐵。' }[x.prop]!].map((h) => (h.includes(pick(x)) && !stem.includes(pick(x)) ? '想一想：做了什麼動作之後，兩種成分就在不同的地方了？' : h)) as [string, string, string],
      steps: [{ do: `看成分的差別：${x.mix}`, why: x.why }, { do: `${mode === 'mix' ? `「${x.mix}」適合用這個方法` : mode === 'prop' ? `這是利用${x.prop}不同` : `最適合的方法是${x.method}`}`, why: `「${x.method}」利用的是${x.prop}不同。` }],
      seconds: level === 3 ? 45 : 30,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'mix') {
      const c = [p.x, ...p.others].find((o) => o.mix === candidate);
      return !!c && PROP[c.method] === PROP[p.x.method] && c.method === p.x.method;
    }
    return p.mode === 'prop' ? candidate === PROP[p.x.method] : candidate === p.x.method && PROP[candidate] === p.x.prop;
  },
});
export const MATTER: readonly GeneratorSpec[] = [classify, separate];
