/** f.bio.cell 細胞的構造與分工。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { factFamily } from './facts';

const SKILL = sid('f.bio.cell');
const jobs = factFamily({
  skill: SKILL,
  family: 'organelle-job',
  version: 1,
  table: 'organelles',
  cats: [
    { key: 'cell-membrane', name: '細胞膜', about: '包在細胞外面的薄膜，管物質進出。' },
    { key: 'nucleus', name: '細胞核', about: '存放遺傳訊息，指揮細胞。' },
    { key: 'mito', name: '粒線體', about: '進行有氧呼吸，供應能量。' },
    { key: 'chloro', name: '葉綠體', about: '吸收光能，製造醣類。' },
    { key: 'ribo', name: '核糖體', about: '組合胺基酸，製造蛋白質。' },
    { key: 'wall', name: '細胞壁', about: '堅韌的外層，負責支撐。' },
    { key: 'vacuole', name: '液胞', about: '儲存水分與養分的大水囊。' },
    { key: 'golgi', name: '高基氏體', about: '包裝與轉運。' },
    { key: 'er', name: '內質網', about: '膜狀通道，合成與運送物質。' },
    { key: 'lyso', name: '溶體（溶酶體）', about: '裝著分解酵素，負責分解與回收。' },
  ],
  ask: [(t) => `細胞裡的一個構造：「${t}」。它是什麼？`, (n) => `下面哪一項說的是**${n}**？`, (t) => `「${t}」說的是細胞裡的某個構造。下面哪一項說的是**同一個**構造？`],
  hints: ['先圈出線索裡的動詞：它在做什麼工作？', '把細胞想成工廠：誰管大門、誰管發電、誰管生產、誰管包裝？'],
});

interface CellRow extends TableRow {
  name: string;
  wall: number;
  nucleus: number;
  mito: number;
  chloro: number;
  why: string;
}
const PARTS = [
  { key: 'wall', name: '細胞壁' },
  { key: 'nucleus', name: '細胞核' },
  { key: 'mito', name: '粒線體' },
  { key: 'chloro', name: '葉綠體' },
] as const;
type Part = (typeof PARTS)[number]['key'];
const partName = (k: Part): string => PARTS.find((p) => p.key === k)!.name;
interface P {
  target: CellRow;
  others: CellRow[];
  /** 題目告訴學生的觀察結果。 */
  seen: Array<[Part, number]>;
  /** 第 3 級：要分辨的兩種細胞。 */
  pair: [CellRow, CellRow] | null;
  part: Part;
}
const has = (c: CellRow, k: Part): string => `${c[k] ? '有' : '沒有'}${partName(k)}`;
const profile = (c: CellRow): string => PARTS.map((p) => has(c, p.key)).join('、');
const tell = defineGenerator<P, CellRow>({
  skill: SKILL,
  family: 'tell-cells',
  version: 1,
  source: 'table',
  table: 'cells',
  draw(r, level, rows) {
    if (level === 3) {
      const a = r.pick(rows);
      const b = r.pick(rows);
      const diff = PARTS.filter((p) => a[p.key] !== b[p.key]);
      // 剛好一個構造不同，答案才唯一。
      return diff.length === 1 ? { target: a, others: [b], seen: [], pair: [a, b], part: diff[0]!.key } : null;
    }
    const target = r.pick(rows);
    const seen = (level === 1 ? r.shuffle(PARTS).slice(0, 1) : r.shuffle(PARTS).slice(0, 3)).map((p) => [p.key, target[p.key]] as [Part, number]);
    const miss = r.shuffle(rows.filter((c) => c.id !== target.id && seen.some(([k, v]) => c[k] !== v)));
    const others: CellRow[] = [];
    for (const c of miss) if (others.length < 3 && !others.some((o) => o.avoid?.includes(c.id))) others.push(c);
    return others.length < 3 ? null : { target, others, seen, pair: null, part: seen[0]![0] };
  },
  fallback(level, rows) {
    const at = (id: string): CellRow => rows.find((c) => c.id === id)!;
    return level === 3
      ? { target: at('onion'), others: [at('cheek')], seen: [], pair: [at('onion'), at('cheek')], part: 'wall' }
      : { target: at('leaf'), others: [at('cheek'), at('onion'), at('ecoli')], seen: [['chloro', 1]], pair: null, part: 'chloro' };
  },
  build(p, level) {
    if (p.pair) {
      const [a, b] = p.pair;
      return {
        kind: 'single',
        stem: `用顯微鏡或染色的方法分辨「${a.name}」和「${b.name}」。看哪一個構造**有沒有出現**，就能分出來？`,
        correct: { text: partName(p.part), note: `${a.name}${has(a, p.part)}，${b.name}${has(b, p.part)}。` },
        wrong: PARTS.filter((x) => x.key !== p.part).map((x) => ({ text: x.name, note: `兩種細胞都${has(a, x.key)}，看它分不出來。`, mistake: 'concept' as const })),
        hints: ['能分辨的構造，要一邊有、一邊沒有。', '先分別寫出兩種細胞有哪些構造。', `${a.name}：看看它是動物、植物、真菌還是細菌；另一種也一樣，再比一比。`],
        steps: [
          { do: `${a.name}：${profile(a)}`, why: a.why },
          { do: `${b.name}：${profile(b)}`, why: b.why },
          { do: `只有一項不同：**${partName(p.part)}**`, why: '兩邊都有或都沒有的構造，不能拿來分辨。' },
        ],
        seconds: 60,
      };
    }
    const seen = p.seen.map(([k]) => has(p.target, k)).join('、');
    return {
      kind: 'single',
      stem: level === 1 ? `下面哪一種細胞**${seen}**？` : `觀察一種細胞，發現它${seen}。它最可能是哪一種？`,
      correct: { text: p.target.name, note: `${profile(p.target)}。${p.target.why}` },
      wrong: p.others.map((o) => {
        const [k] = p.seen.find(([part, v]) => o[part] !== v)!;
        return { text: o.name, note: `${o.name}${has(o, k)}，和題目不合。${o.why}`, mistake: 'concept' as const };
      }),
      hints: ['先分：它是細菌，還是有細胞核的細胞？', '再看：有細胞壁的多半是植物、真菌或細菌；只有會行光合作用的植物細胞和藻類才有葉綠體。', `先檢查「${p.others[0]!.name}」合不合：它${has(p.others[0]!, p.seen.find(([part, v]) => p.others[0]![part] !== v)![0])}。`],
      steps: [
        { do: `題目的線索：${seen}`, why: '一次用一條線索刪選項。' },
        ...p.others.slice(0, 1).map((o) => ({ do: `先刪掉${o.name}`, why: `${profile(o)}。` })),
        { do: `每一條都符合的是 **${p.target.name}**`, why: p.target.why },
      ],
      seconds: level === 1 ? 30 : 45,
    };
  },
  // 第 3 級：把候選構造放回兩種細胞比；其他級：把每一條線索放回候選細胞比。
  judge(p, candidate) {
    if (p.pair) {
      const part = PARTS.find((x) => x.name === candidate);
      return part !== undefined && p.pair[0][part.key] + p.pair[1][part.key] === 1;
    }
    const c = [p.target, ...p.others].find((x) => x.name === candidate);
    return c !== undefined && p.seen.every(([k, v]) => c[k] === v);
  },
});
export const CELL: readonly GeneratorSpec[] = [jobs, tell];
