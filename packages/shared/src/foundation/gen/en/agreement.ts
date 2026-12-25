/** f.en.agreement 長主詞與動詞一致。一般列有單、複數兩種主詞；特別的主詞（each of、the number of…）只有一種。 */
import type { GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { normalizeText } from '../../grade';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';
import { verb } from './verbs';

interface Row extends TableRow {
  /** 單數主詞與複數主詞；特別的主詞只寫會用到的那一個，另一個寫 -。 */
  sg: string;
  pl: string;
  /** 主詞後面的補充：配單數主詞時用複數名詞結尾，反過來也是。 */
  modSg: string;
  modPl: string;
  base: string;
  rest: string;
  /** 特別的主詞為什麼是單數或複數；一般列是空字串。 */
  why: string;
}
interface P {
  row: Row;
  plural: boolean;
  past: boolean;
  near: boolean;
}
const isBe = (p: P): boolean => p.row.base === 'be';
const right = (p: P): string => (isBe(p) ? (p.past ? (p.plural ? 'were' : 'was') : p.plural ? 'are' : 'is') : p.plural ? p.row.base : verb(p.row.base).s);
const wrongNum = (p: P): string => (isBe(p) ? (p.past ? (p.plural ? 'was' : 'were') : p.plural ? 'is' : 'are') : p.plural ? verb(p.row.base).s : p.row.base);
const head = (p: P): string => (p.plural ? p.row.pl : p.row.sg);
const mod = (p: P): string => (p.plural ? p.row.modPl : p.row.modSg);
const nearNoun = (p: P): string => mod(p).split(' ').at(-1)!;
const n = (p: P): string => (p.plural ? '複數' : '單數');
const core: Core<P, Row> = {
  skill: en('agreement'),
  table: 'long-subjects',
  draw(r, level, rows) {
    const special = level === 3 && r.next() < 0.6;
    const row = r.pick(rows.filter((x) => (x.why !== '') === special));
    const plural = row.sg === '-' ? true : row.pl === '-' ? false : r.next() < 0.5;
    return { row, plural, past: row.base === 'be' && level > 1 && r.next() < 0.5, near: level > 1 || special };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.why === '')!, plural: false, past: false, near: level > 1 }),
  frame: (p) => `${cap(head(p))} ${p.near ? `${mod(p)} ` : ''}${BLANK} ${p.row.rest}.`.replace(/ {2,}/g, ' ').replace(/ ,/g, ','),
  cue: (p) => p.row.base,
  ask: (p, how) => (how === 'sentence' ? undefined : `${how === 'fill' ? '填入括號裡動詞的正確形式' : '選出最適合填進空格的字'}（用${p.past ? '過去式' : '現在式'}）。`),
  right: (p) => ({ text: right(p), note: p.row.why || `真正的主詞是 ${head(p)}，${n(p)}${p.near ? `；${nearNoun(p)} 只是補充說明的一部分` : ''}。` }),
  wrong(p) {
    const v = verb(p.row.base);
    return [
      bad(wrongNum(p), p.row.why !== '' ? p.row.why : p.near ? `這是跟著靠近空格的 ${nearNoun(p)} 走了；真正的主詞是 ${head(p)}，${n(p)}。` : `主詞 ${head(p)} 是${n(p)}。`),
      bad(v.ing, `單獨的 ${v.ing} 不能當句子的主要動詞。`, 'sentence-core'),
      bad(isBe(p) ? 'be' : `to ${v.base}`, isBe(p) ? 'be 是原形，要跟著主詞和時間變化。' : 'to 加動詞不能當句子的主要動詞。', 'sentence-core'),
      ...(isBe(p) ? [bad('been', 'been 前面要有 have、has 或 had。')] : []),
    ];
  },
  hints: (p) => ['先找出整個主詞從哪裡到哪裡。', p.row.why !== '' ? '這種主詞有固定的看法：真正被數的是前面那個字，還是後面那一群？' : p.near ? '把介系詞帶的那一串蓋起來，只留最前面的核心名詞。' : '問主詞是一個還是不只一個，看名詞的結尾。', p.row.why !== '' ? `想清楚「${head(p)}」說的是一個、一個數字，還是很多個。` : p.near ? `核心名詞是 ${head(p)}，不是靠近空格的字。` : `主詞是 ${head(p)}，動詞要跟著它。`],
  steps: (p) => [
    step(!p.near ? `看主詞 **${head(p)}**` : p.row.why === '' ? `蓋住補充說明 **${mod(p)}**` : `看主詞 **${head(p)}${` ${mod(p)}`.replace(' ,', ',')}**`, !p.near ? '主詞是一個還是不只一個，決定動詞的樣子。' : p.row.why === '' ? '介系詞後面的名詞不會是主詞。' : '這種寫法要看固定的規則。', 'sentence-core'),
    step(`主詞是${n(p)}，動詞用 **${right(p)}**`, p.row.why || `${head(p)} 是${n(p)}。`),
  ],
  judge(p, c) {
    const w = normalizeText(c);
    if (p.row.base === 'be') return w === { 'false,false': 'is', 'true,false': 'are', 'false,true': 'was', 'true,true': 'were' }[`${p.plural},${p.past}`];
    return p.plural ? w === p.row.base : w !== p.row.base && w === verb(p.row.base).s;
  },
};
export const AGREEMENT: readonly GeneratorSpec[] = families(core, { 'pick-verb': 'pick', 'fill-verb': 'fill', 'right-sentence': 'sentence' });
