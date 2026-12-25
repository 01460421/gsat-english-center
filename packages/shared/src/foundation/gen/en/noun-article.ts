/** f.en.noun-article 單複數、可數不可數、冠詞。複數拼法用名詞表；冠詞用逐句寫好的表。 */
import { normalizeText } from '../../grade';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { BLANK, clozeFamilies, en, step } from './kit';

interface Noun extends TableRow {
  lv: ItemLevel;
  sg: string;
  /** 不可數寫 -。 */
  pl: string;
  zh: string;
  rule: 's' | 'es' | 'y' | 'f' | 'x' | 'u';
}
const RULE: Record<Noun['rule'], string> = {
  s: '一般名詞直接加 -s；結尾是母音加 y 或 -o 前面是母音時也只加 -s。',
  es: '結尾是 s、x、ch、sh，或這類 -o 結尾的字，加 -es，多念一個音節或念得比較順。',
  y: '結尾是子音加 y：把 y 改成 i，再加 -es。',
  f: '這個字的 -f 或 -fe 要改成 v，再加 -es。',
  x: '不規則複數，拼法要整個記。',
  u: '這是不可數名詞，沒有複數形，前面也不放 a、an 或數字。',
};
/** 可數的句框：空格前一定是複數；不可數的句框只說量。 */
const FRAMES = [`I can see three ${BLANK} in the picture.`, `There are many ${BLANK} in this old photo.`, `She drew two ${BLANK} on the card.`, `How many ${BLANK} are there in the photo?`];
interface P {
  row: Noun;
  frame: number;
}
const plural = defineGenerator<P, Noun>({
  skill: en('noun-article'),
  family: 'write-plural',
  version: 1,
  source: 'table',
  table: 'nouns',
  draw: (r, level, rows) => ({ row: r.pick(rows.filter((x) => x.lv === level && x.rule !== 'u')), frame: r.int(0, FRAMES.length - 1) }),
  fallback: (level, rows) => ({ row: rows.find((x) => x.lv === level && x.rule !== 'u')!, frame: 0 }),
  build({ row, frame }, level) {
    const rule = row.sg === row.pl ? '這個字很特別，單數和複數寫法相同。' : RULE[row.rule];
    const list = [
      { value: row.sg, note: '前面說的是不只一個，名詞要用複數。', mistake: 'grammar' as const },
      { value: `${row.sg}s`, note: `不能直接加 -s。${rule}`, mistake: 'grammar' as const },
      { value: `${row.sg}es`, note: `不能直接加 -es。${rule}`, mistake: 'grammar' as const },
      ...(row.rule === 'x' ? [{ value: `${row.pl}s`, note: `${row.pl} 本身已經是複數，不用再加 -s。`, mistake: 'grammar' as const }] : []),
    ];
    return {
      kind: 'text',
      stem: `把括號裡的名詞改成正確的形式，只填一個字。\n\n${FRAMES[frame]!.replace(BLANK, `${BLANK} (${row.sg})`)}`,
      lang: 'en',
      accepted: [row.pl],
      traps: list.filter((x, i) => x.value !== row.pl && list.findIndex((y) => y.value === x.value) === i),
      hints: ['看空格前面的字，說的是一個還是不只一個？', '再看這個名詞的結尾，或想想它是不是整個字會變。', rule],
      steps: [step('前面的字表示不只一個，要用複數', '數量決定名詞的形式。'), step(`${row.sg} 的複數是 **${row.pl}**`, rule)],
      seconds: [20, 25, 30][level - 1]!,
    };
  },
  judge: ({ row }, c) => normalizeText(c) === row.pl,
});
export const NOUN_ARTICLE: readonly GeneratorSpec[] = [
  plural,
  ...clozeFamilies('noun-article', 'articles', { 'pick-article': 'pick', 'right-sentence': 'sentence' }, {
    ask: '選出最適合填進空格的字。（選項寫 no word 的，表示這裡什麼都不填。）',
    look: '先看後面的名詞：可數還是不可數？說的是一個，還是不只一個？',
    rule: '單數可數名詞前面不能空著；第一次提到用不特定的說法，聽的人知道是哪一個時用特定的說法。',
    first: (r) => `先看空格後面的名詞和整句的意思：${r.s.replace('___', '…')}`,
  }),
];
