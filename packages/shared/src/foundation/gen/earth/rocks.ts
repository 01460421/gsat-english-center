/** f.earth.rocks 礦物、岩石與地質構造。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.earth.rocks');
const types = factFamily({
  skill: SKILL,
  family: 'rock-type',
  version: 1,
  table: 'rock-types',
  cats: [
    { key: 'vol', name: '火成岩（噴出地表）', about: '岩漿在地表很快冷卻，顆粒很細。' },
    { key: 'plu', name: '火成岩（在地底冷卻）', about: '岩漿在地底慢慢冷卻，顆粒粗大。' },
    { key: 'sed', name: '沉積岩', about: '泥沙或生物遺骸堆積、壓緊、膠結，常有層次。' },
    { key: 'met', name: '變質岩', about: '原來的岩石受高溫高壓改變，但沒有熔化。' },
  ],
  ask: [(t) => `「${t}」屬於哪一類？`, (n) => `下面哪一項屬於**${n}**？`, (t) => `「${t}」和下面哪一項屬於**同一類**？`],
  hints: ['先問：它是怎麼形成的？', '三個關鍵：是岩漿冷卻、是泥沙堆積，還是舊岩石被加熱擠壓？'],
});

interface Mineral extends TableRow {
  name: string;
  h: number;
}
interface P {
  /** 第 1、2 級：題目給的礦物。 */
  me: Mineral;
  list: Mineral[];
  mode: 'can' | 'cannot' | 'range' | 'order';
  /** 未知礦物：能刻劃 lo、會被 hi 刻劃。 */
  gaps: Array<{ tag: string; lo: Mineral; hi: Mineral }>;
}
const scale = (l: readonly Mineral[]): string => [...l].sort((a, b) => a.h - b.h).map((m) => `${m.name} ${m.h}`).join('、');
const scratch = defineGenerator<P, Mineral>({
  skill: SKILL,
  family: 'scratch-test',
  version: 1,
  source: 'table',
  table: 'minerals',
  draw(r, level, rows) {
    if (level === 1) {
      const mode = r.pick(['can', 'cannot'] as const);
      const me = r.pick(rows);
      const soft = r.shuffle(rows.filter((m) => m.h < me.h));
      const hard = r.shuffle(rows.filter((m) => m.h > me.h));
      const [one, three] = mode === 'can' ? [hard, soft] : [soft, hard];
      return one.length < 1 || three.length < 3 ? null : { me, list: [one[0]!, ...three.slice(0, 3)], mode, gaps: [] };
    }
    if (level === 2) {
      const i = r.int(1, 7);
      const lo = rows[i]!;
      const hi = rows[i + 1]!;
      return { me: lo, list: [], mode: 'range', gaps: [{ tag: '甲', lo, hi }] };
    }
    const at = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 4);
    return { me: rows[0]!, list: [], mode: 'order', gaps: at.map((i, k) => ({ tag: '甲乙丙丁'[k]!, lo: rows[i]!, hi: rows[i + 1]! })) };
  },
  fallback(level, rows) {
    if (level === 1) return { me: rows[4]!, list: [rows[6]!, rows[0]!, rows[1]!, rows[2]!], mode: 'can', gaps: [] };
    if (level === 2) return { me: rows[4]!, list: [], mode: 'range', gaps: [{ tag: '甲', lo: rows[4]!, hi: rows[5]! }] };
    return { me: rows[0]!, list: [], mode: 'order', gaps: [6, 1, 3, 8].map((i, k) => ({ tag: '甲乙丙丁'[k]!, lo: rows[i]!, hi: rows[i + 1]! })) };
  },
  build(p) {
    const rule = '較硬的礦物可以在較軟的礦物上留下刻痕，反過來不行。';
    if (p.mode === 'can' || p.mode === 'cannot') {
      const [good, ...bad] = p.list;
      const can = p.mode === 'can';
      return {
        kind: 'single',
        stem: `摩氏硬度：${scale([p.me, ...p.list])}。下面哪一種礦物${can ? '**可以**刻劃' : '**會被**'}${p.me.name}${can ? '' : '刻劃'}？`,
        correct: { text: good!.name, note: `硬度 $${good!.h}$，比${p.me.name}的 $${p.me.h}$ ${can ? '大' : '小'}。` },
        wrong: bad.map((m) => ({ text: m.name, note: `硬度 $${m.h}$，比${p.me.name}的 $${p.me.h}$ ${can ? '小，刻不動它' : '大，不會被它刻劃'}。`, mistake: 'concept' as const })),
        hints: ['先在題目給的數字裡找到主角的硬度。', rule, `${p.me.name}是 $${p.me.h}$，要找${can ? '比它大' : '比它小'}的。`],
        steps: [{ do: `${p.me.name}的硬度是 $${p.me.h}$`, why: '這是比較的標準。' }, { do: `找硬度${can ? '大於' : '小於'} $${p.me.h}$ 的：**${good!.name}**`, show: { l: String(can ? good!.h : p.me.h), op: '>', r: String(can ? p.me.h : good!.h) }, why: rule }],
        seconds: 30,
      };
    }
    if (p.mode === 'range') {
      const { lo, hi } = p.gaps[0]!;
      const text = (a: number, b: number): string => `在 $${a}$ 和 $${b}$ 之間`;
      return {
        kind: 'single',
        stem: `未知礦物甲可以在${lo.name}上留下刻痕，但是會被${hi.name}刻劃。已知${lo.name}的摩氏硬度是 $${lo.h}$，${hi.name}是 $${hi.h}$。甲的硬度最可能是多少？`,
        correct: { text: text(lo.h, hi.h), note: `比 $${lo.h}$ 硬、比 $${hi.h}$ 軟。` },
        wrong: [
          { text: `小於 $${lo.h}$`, note: `小於 $${lo.h}$ 就刻不動${lo.name}。`, mistake: 'concept' },
          { text: `大於 $${hi.h}$`, note: `大於 $${hi.h}$ 就不會被${hi.name}刻劃。`, mistake: 'concept' },
          { text: `剛好等於 $${lo.h}$`, note: `一樣硬的兩種礦物，不會只有一方留下刻痕。`, mistake: 'logic' },
        ],
        hints: ['一次看一個實驗，每個實驗給你一個大小關係。', rule, `甲刻得動${lo.name}，表示甲比 $${lo.h}$ 大；再看第二個實驗。`],
        steps: [{ do: `甲刻得動${lo.name}，所以甲大於 $${lo.h}$`, why: rule }, { do: `甲會被${hi.name}刻劃，所以甲小於 $${hi.h}$`, why: '會留下刻痕的那一方比較軟。' }, { do: `合起來：甲${text(lo.h, hi.h)}`, why: '兩個條件要同時成立。' }],
        seconds: 40,
      };
    }
    const sorted = [...p.gaps].sort((a, b) => a.lo.h - b.lo.h);
    return {
      kind: 'order',
      stem: `四種未知礦物做刻劃測試（括號是標準礦物的硬度）：\n\n${p.gaps.map((g) => `- ${g.tag}：能刻劃${g.lo.name}（${g.lo.h}），會被${g.hi.name}（${g.hi.h}）刻劃`).join('\n')}\n\n把四種礦物由**軟到硬**排列。`,
      entries: sorted.map((g) => g.tag),
      hints: ['先寫出每一種的硬度在哪兩個數字之間。', rule, `例如${p.gaps[0]!.tag}：比 $${p.gaps[0]!.lo.h}$ 硬、比 $${p.gaps[0]!.hi.h}$ 軟。`],
      steps: [{ do: `寫出範圍：${p.gaps.map((g) => `${g.tag}在 ${g.lo.h} 和 ${g.hi.h} 之間`).join('；')}`, why: rule }, { do: `由軟到硬：${sorted.map((g) => g.tag).join(' → ')}`, why: '範圍都不重疊，直接比大小。' }],
      seconds: 70,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'can' || p.mode === 'cannot') {
      const m = p.list.find((x) => x.name === candidate);
      return m !== undefined && (p.mode === 'can' ? m.h - p.me.h > 0 : p.me.h - m.h > 0);
    }
    if (p.mode === 'range') {
      // 用中間值試：符合兩個實驗的硬度，要落在候選敘述的範圍裡。
      const { lo, hi } = p.gaps[0]!;
      const x = (lo.h + hi.h) / 2;
      const n = [...candidate.matchAll(/\$(\d+)\$/g)].map((m) => Number(m[1]));
      return candidate.startsWith('小於') ? x < n[0]! : candidate.startsWith('大於') ? x > n[0]! : n.length === 2 ? x > n[0]! && x < n[1]! : x === n[0];
    }
    const mid = candidate.split('|').map((t) => p.gaps.find((g) => g.tag === t)!).map((g) => g.lo.h + g.hi.h);
    return mid.length === 4 && mid.every((x, i) => i === 0 || x > mid[i - 1]!);
  },
});
export const ROCKS: readonly GeneratorSpec[] = [types, scratch];
