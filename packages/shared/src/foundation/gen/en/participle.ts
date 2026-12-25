/** f.en.participle 分詞放在名詞後面說明它，以及分詞構句。 */
import { normalizeText } from '../../grade';
import type { GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';
import { verb } from './verbs';

interface Row extends TableRow {
  lv: ItemLevel;
  /** noun 說明名詞；start 句首的分詞構句；end 句尾的分詞構句。 */
  kind: 'noun' | 'start' | 'end';
  /** 被說明的名詞，或主要子句的主詞。 */
  who: string;
  base: string;
  /** 它自己做這個動作（y）還是被做（n）。 */
  does: 'y' | 'n';
  /** 分詞後面的字。 */
  rest: string;
  /** noun：名詞之後的述語；start、end：主要子句。 */
  main: string;
  /** 這一句裡動詞的中文；沒寫就用動詞表的。 */
  zh?: string;
}
const zh = (r: Row): string => r.zh ?? verb(r.base).zh;
const right = (r: Row): string => (r.does === 'y' ? verb(r.base).ing : verb(r.base).pp);
const other = (r: Row): string => (r.does === 'y' ? verb(r.base).pp : verb(r.base).ing);
const core: Core<Row, Row> = {
  skill: en('participle'),
  table: 'participle-frames',
  draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
  fallback: (level, rows) => rows.find((x) => x.lv === level)!,
  frame: (r) => (r.kind === 'noun' ? `${cap(r.who)} ${BLANK} ${r.rest} ${r.main}.` : r.kind === 'start' ? `${BLANK} ${r.rest}, ${r.main}.` : `${cap(r.main)}, ${BLANK} ${r.rest}.`),
  cue: (r) => r.base,
  ask: (_r, how) => (how === 'fill' ? '把括號裡的動詞改成正確的形式，只填一個字。' : undefined),
  right: (r) => ({ text: r.kind === 'start' ? cap(right(r)) : right(r), note: r.does === 'y' ? `${r.who} 自己做「${zh(r)}」這個動作，用 -ing。` : `${r.who} 是「被」${zh(r)}，用過去分詞。` }),
  wrong(r) {
    const v = verb(r.base);
    const c = (s: string): string => (r.kind === 'start' ? cap(s) : s);
    const second = r.kind === 'noun' ? '句子後面已經有主要動詞，這裡不能再放一個。' : '前後沒有連接詞，不能再放一個隨時間變化的動詞。';
    const many = /(s|children)$/.test(r.who);
    const be = `${many ? 'are' : 'is'} ${right(r)}`;
    return [
      bad(c(other(r)), r.does === 'y' ? `${r.who} 是做動作的一方，過去分詞是「被……的」。` : `${r.who} 是被做的一方，-ing 是自己做動作。`, 'passive'),
      bad(c(r.kind === 'start' || many ? v.base : v.s), second, 'sentence-core'),
      bad(c(be), second, 'sentence-core'),
      bad(c(`to be ${r.does === 'y' ? v.pp : v.ing}`), 'to 帶出目的或還沒發生的事，這裡不是。', 'to-ing'),
    ];
  },
  hints: (r) => [r.kind === 'noun' ? '先找整句的主要動詞，確認空格不是它。' : '先找有主詞和動詞的主要子句，空格那一塊只是補充。', '再問：被說明的那個人或東西，是自己做這個動作，還是被做？', `被說明的是 ${r.who}；「${zh(r)}」是它自己做的嗎？`],
  steps: (r) => [
    step(r.kind === 'noun' ? `主要動詞在後面：**${r.main.split(' ')[0]!}**` : `主要子句是 **${r.main}**`, '所以空格不是主要動詞，只是補充說明。', 'sentence-core'),
    step(`問 ${r.who} 和「${zh(r)}」的關係：${r.does === 'y' ? '自己做' : '被做'}`, r.kind === 'noun' ? '補充說明的是緊接在前面的名詞。' : '沒寫主詞時，主詞和主要子句相同。', 'passive'),
    step(`${r.base} 寫成 **${right(r)}**`, r.does === 'y' ? '自己做，用 -ing。' : '被做，用過去分詞。', 'verb-forms'),
  ],
  judge(r, c) {
    const v = verb(r.base);
    const w = normalizeText(c);
    // 同形字（過去式＝過去分詞）在這個位置只能讀成分詞。
    return (w === v.ing && r.does === 'y') || (w === v.pp && r.does === 'n');
  },
};
export const PARTICIPLE: readonly GeneratorSpec[] = families(core, { 'pick-form': 'pick', 'fill-form': 'fill', 'right-sentence': 'sentence' });
