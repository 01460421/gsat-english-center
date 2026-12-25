/** f.en.comparison 原級、比較級、最高級與倍數。 */
import type { GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { normalizeText } from '../../grade';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';

interface Row extends TableRow {
  adj: string;
  er: string;
  est: string;
  /** 兩個同類的東西（主詞、比較對象）與所在的範圍。 */
  a: string;
  b: string;
  group: string;
  /** 倍數句用的說法；不能算倍數的形容詞寫 -。 */
  times: string;
  plural: 'y' | 'n';
}
type Mode = 'er' | 'as' | 'est' | 'times' | 'much';
interface P {
  row: Row;
  mode: Mode;
}
const long = (row: Row): boolean => row.er.startsWith('more ');
const RULE: Record<Mode, string> = {
  er: '後面有 than，是兩個相比，用比較級',
  as: '在 as 和 as 中間，表示一樣，用原級',
  est: '有範圍、是全部裡面第一名，用 the 加最高級',
  times: '倍數寫成「倍數 as 原級 as」，中間用原級',
  much: 'much 可以加強比較級，後面又有 than',
};
const right = ({ row, mode }: P): string => (mode === 'er' || mode === 'much' ? row.er : mode === 'est' ? `the ${row.est}` : row.adj);
const core: Core<P, Row> = {
  skill: en('comparison'),
  table: 'adjectives',
  draw(r, level, rows) {
    const mode = r.pick<Mode>(level === 1 ? ['er', 'as'] : level === 2 ? ['est', 'er', 'much'] : ['times', 'times', 'much', 'est']);
    const row = r.pick(rows.filter((x) => mode !== 'times' || x.times !== '-'));
    return { row, mode };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.times !== '-')!, mode: level === 1 ? 'er' : level === 2 ? 'est' : 'times' }),
  frame({ row, mode }) {
    const be = row.plural === 'y' ? 'are' : 'is';
    const a = cap(row.a);
    if (mode === 'er') return `${a} ${be} ${BLANK} than ${row.b}.`;
    if (mode === 'much') return `${a} ${be} much ${BLANK} than ${row.b}.`;
    if (mode === 'as') return `${a} ${be} as ${BLANK} as ${row.b}.`;
    if (mode === 'times') return `${a} ${be} ${row.times} as ${BLANK} as ${row.b}.`;
    return `${a} ${be} ${BLANK} ${row.group}.`;
  },
  cue: ({ row }) => row.adj,
  ask: ({ mode }, how) => (how === 'fill' ? `把括號裡的形容詞改成正確的形式${mode === 'est' ? '（要不要加 the 也一起想）' : '，不用變就照抄'}。` : undefined),
  right: (p) => ({ text: right(p), note: `${RULE[p.mode]}。` }),
  wrong({ row, mode }) {
    const stem = row.adj.replace(/e$/, '');
    const both = long(row) ? bad(`${stem}er`, `${row.adj} 音節多，不加 -er，前面放 more。`) : bad(`more ${row.er}`, `${row.er} 已經是比較級，前面不再加 more。`);
    const more = long(row) ? bad(`more ${stem}er`, 'more 和 -er 只能用一個。') : row.adj === 'good' || row.adj === 'bad' ? bad(`more ${row.adj}`, `${row.adj} 的比較級是另一個字，不加 more。`) : bad(`more ${row.adj}`, `${row.adj} 是短的形容詞，比較級直接變字尾，不用 more。`);
    const base = bad(row.adj, '這是原級，兩邊一樣時才用。');
    const er = bad(row.er, `這是比較級，後面要有 than；${RULE[mode]}。`);
    const est = bad(`the ${row.est}`, `這是最高級，用在一個範圍裡的第一名；${RULE[mode]}。`);
    if (mode === 'er' || mode === 'much') return [base, more, est, both];
    // 前三個怎麼看都錯；少了 the 或用原級的說法有時也通，只留給自己打字的題目當錯法。
    if (mode === 'est') return [bad(`the ${row.er}`, '後面是一個範圍，比的是全部，不是兩個。'), bad(long(row) ? `the ${stem}est` : `the most ${row.adj}`, long(row) ? '音節多的形容詞用 most，不加 -est。' : row.adj === 'good' || row.adj === 'bad' ? `${row.adj} 的最高級是另一個字，不用 most。` : '短的形容詞加 -est，不用 most。'), bad(long(row) ? `the more ${stem}est` : `the most ${row.est}`, '兩種最高級的寫法不能同時用。'), bad(row.est, '字對了，前面還要加 the。'), bad(row.er, '這裡沒有 than，說的是一個範圍裡的第一名，要用最高級。'), base];
    return [er, est, more, bad(`${row.adj} than`, 'as 要配 as，不配 than。')];
  },
  hints: ({ mode }) => ['看空格前後：有沒有 than？有沒有 as？有沒有說範圍？', '兩個相比、兩個一樣、一群裡第一名，用的形式都不同。', mode === 'est' ? '後面是一個範圍，表示和裡面全部的比。' : mode === 'er' ? '後面有 than，是兩個在比。' : mode === 'much' ? 'much 只是加強語氣，要看後面的 than。' : mode === 'times' ? '前面的倍數不影響形式，要看空格被哪兩個字夾住。' : '空格夾在兩個 as 中間。'],
  steps: (p) => [step(`看線索：${RULE[p.mode]}`, '先決定用哪一級，再想拼法。'), step(`${p.row.adj} 在這裡寫成 **${right(p)}**`, `整組：${p.row.adj}, ${p.row.er}, ${p.row.est}。`)],
  judge({ row, mode }, c) {
    const w = normalizeText(c);
    const grade = w === row.adj ? 0 : w === row.er ? 1 : w === `the ${row.est}` ? 2 : -1;
    return grade === ({ as: 0, times: 0, er: 1, much: 1, est: 2 } as const)[mode];
  },
};
export const COMPARISON: readonly GeneratorSpec[] = families(core, { 'fill-form': 'fill', 'pick-form': 'pick', 'right-sentence': 'sentence' });
