/** f.zh.culture 文化常識。同一類的詞互相當選項；意思都查過辭典。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { option, pickRows } from './util';

const SKILL = sid('f.zh.culture');
export interface TermRow extends TableRow {
  group: string;
  term: string;
  meaning: string;
  /** 用情境問這個詞的題目。 */
  ask: string;
  why: string;
}
interface Params {
  mode: 'meaning' | 'term' | 'ask' | 'right' | 'wrong';
  /** 情境題第 1 級從別類找選項。 */
  target: TermRow;
  others: TermRow[];
  /** wrong：拿來換上去的意思，不在其他選項裡出現。 */
  swap: TermRow | null;
  truth: Record<string, string>;
}
const pair = (a: TermRow, b: TermRow): string => `${a.term}：${b.meaning}`;
const make = (family: string, mode: (level: number) => Params['mode']): GeneratorSpec =>
  defineGenerator<Params, TermRow>({
    skill: SKILL,
    family,
    version: 1,
    source: 'table',
    table: 'culture-terms',
    draw(r, level, rows) {
      const target = r.pick(rows);
      const m = mode(level);
      // 只有情境題第 1 級從別類找選項，其他都從同一類找，才要真的分得清楚。
      const easy = m === 'ask' && level === 1;
      const got = pickRows(r, rows.filter((x) => (x.group === target.group) !== easy), m === 'wrong' ? 4 : 3, [target]);
      return got && { mode: m, target, others: got.slice(0, 3), swap: got[3] ?? null, truth: Object.fromEntries(rows.map((x) => [x.term, x.meaning])) };
    },
    fallback(_level, rows) {
      const target = rows[0]!;
      return { mode: 'meaning', target, others: rows.filter((x) => x.id !== target.id && x.group === target.group).slice(0, 3), swap: null, truth: Object.fromEntries(rows.map((x) => [x.term, x.meaning])) };
    },
    build(p) {
      const { target: t, others } = p;
      const seconds = p.mode === 'meaning' ? 25 : p.mode === 'ask' || p.mode === 'term' ? 30 : 50;
      if (p.mode === 'meaning') {
        return {
          kind: 'single',
          stem: `「${t.term}」是什麼意思？`,
          correct: { text: t.meaning, note: t.why },
          wrong: others.map((o) => option(o.meaning, `這是「${o.term}」。${o.why}`, 'concept')),
          hints: ['先想這個詞在哪裡看過：信、賀卡，還是課文？', `它是和「${t.group}」有關的詞。`, `可以先刪掉「${others[0]!.meaning}」，那是「${others[0]!.term}」。`],
          steps: [
            { do: `看詞的由來：${t.term}`, why: t.why },
            { do: `所以意思是 **${t.meaning}**`, why: '知道由來，就不必硬背。' },
          ],
          seconds,
        };
      }
      if (p.mode === 'ask' || p.mode === 'term') {
        return {
          kind: 'single',
          stem: p.mode === 'ask' ? t.ask : `哪一個詞的意思是「${t.meaning}」？`,
          correct: { text: t.term, note: t.why },
          wrong: others.map((o) => option(o.term, `它的意思是「${o.meaning}」。`, 'concept')),
          hints: [p.mode === 'ask' ? '先圈出題目的關鍵：對象是誰？在什麼場合或時候？' : '先用自己的話說一次題目的意思。', '每個選項都先說出意思，再比對。', `可以先刪掉「${others[0]!.term}」，它的意思是「${others[0]!.meaning}」。`],
          steps: [...others.map((o) => ({ do: `「${o.term}」：${o.meaning}`, why: o.why })), { do: `合適的是 **${t.term}**`, why: t.why }],
          seconds,
        };
      }
      if (p.mode === 'right') {
        // 錯的配對：把另外三個詞的意思轉一格。
        const swap = others.map((o, i) => ({ o, m: others[(i + 1) % others.length]! }));
        return {
          kind: 'single',
          stem: '下面哪一組「詞語：意思」是**對**的？',
          correct: { text: pair(t, t), note: t.why },
          wrong: swap.map(({ o, m }) => option(pair(o, m), `「${o.term}」是「${o.meaning}」；${o.why}`, 'concept')),
          hints: ['遮住右邊的意思，自己先說一次。', '從最有把握的詞開始檢查。', `「${others[0]!.term}」真正的意思是「${others[0]!.meaning}」。`],
          steps: [...others.map((o) => ({ do: `「${o.term}」是「${o.meaning}」`, why: o.why })), { do: `對的是 **${pair(t, t)}**`, why: t.why }],
          seconds,
        };
      }
      return {
        kind: 'single',
        stem: '下面哪一組「詞語：意思」是**錯**的？',
        correct: { text: pair(t, p.swap!), note: `「${t.term}」是「${t.meaning}」。${t.why}` },
        wrong: others.map((o) => option(pair(o, o), `配對正確。${o.why}`, 'concept')),
        hints: ['遮住右邊的意思，自己先說一次。', '從最有把握的詞開始檢查，對的就劃掉。', `「${others[1]!.term}」這一組是對的。`],
        steps: [...others.map((o) => ({ do: `「${o.term}」：${o.meaning}，正確`, why: o.why })), { do: `錯的是 **${pair(t, p.swap!)}**`, why: `「${t.term}」應該是「${t.meaning}」。${t.why}` }],
        seconds,
      };
    },
    judge(p, candidate) {
      if (p.mode === 'meaning') return p.truth[p.target.term] === candidate;
      if (p.mode === 'ask' || p.mode === 'term') return p.truth[candidate] === p.target.meaning;
      const i = candidate.indexOf('：');
      const ok = p.truth[candidate.slice(0, i)] === candidate.slice(i + 1);
      return p.mode === 'right' ? ok : !ok;
    },
  });

export const CULTURE: readonly GeneratorSpec[] = [make('term-meaning', (l) => (l === 3 ? 'right' : l === 2 ? 'term' : 'meaning')), make('which-term', (l) => (l === 3 ? 'wrong' : 'ask'))];
