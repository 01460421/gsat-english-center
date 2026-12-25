/**
 * f.en.verb-forms 動詞三態、第三人稱單數與 -ing。
 * 題目的字形來自 verbs.ts；judge 查的是資料表 verb-list 自己的那一份（已和單字資料比對），兩份不同就會被抓到。
 */
import { normalizeText } from '../../grade';
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, BLANK, en, step } from './kit';
import { verb, type Verb } from './verbs';

type Form = 's' | 'past' | 'pp' | 'ing';
interface Row extends TableRow {
  lv: ItemLevel;
  base: string;
  /** 原形 單三 過去式 過去分詞 -ing，空白分開。 */
  forms: string;
  /** e 去 e、y 改 i、d 重複字尾、r 一般規則、x 不規則、s 三態同形。 */
  rule: 'e' | 'y' | 'd' | 'r' | 'x' | 's';
  /** 句子裡接在動詞後面的字。 */
  obj: string;
}
const FORM_ZH: Record<Form, string> = { s: '第三人稱單數（主詞是 he、she、it 時的現在式）', past: '過去式', pp: '過去分詞', ing: '-ing 形式' };
const RULE_ZH: Record<Row['rule'], string> = {
  e: '結尾是不發音的 e：加 -d，接 -ing 時先去掉 e。',
  y: '結尾是子音加 y：把 y 改成 i 再加 -es 或 -ed，接 -ing 時 y 不變。',
  d: '重音在最後、結尾是「一個母音加一個子音」：加 -ed、-ing 時重複最後一個字母。',
  r: '一般規則動詞：過去式和過去分詞都加 -ed。',
  x: '不規則動詞：過去式和過去分詞要整組記。',
  s: '三態寫法相同的動詞。',
};
/** 照要的形式說拼法：三態看整組，加 s 和 -ing 看字尾。 */
const spell = (v: Verb, row: Row, f: Form): string => {
  if (f === 'past' || f === 'pp') return RULE_ZH[row.rule];
  if (f === 's') {
    if (v.base === 'have') return 'have 不是直接加 -s，這個形式要整個記。';
    if (/[^aeiou]y$/.test(v.base)) return '結尾是子音加 y：把 y 改成 i 再加 -es。';
    return /(s|x|ch|sh|o)$/.test(v.base) ? '結尾是 s、x、ch、sh 或 o：加 -es。' : '這個字直接加 -s。';
  }
  if (v.ing === `${v.base}ing`) return '這個字直接加 -ing。';
  return v.base.endsWith('e') ? '結尾是不發音的 e：先去掉 e，再加 -ing。' : '重音在最後、結尾是「一個母音加一個子音」：重複最後一個字母，再加 -ing。';
};
const COL: Record<Form, number> = { s: 1, past: 2, pp: 3, ing: 4 };
const inTable = (row: Row, f: Form, c: string): boolean => row.forms.split(' ')[COL[f]] === normalizeText(c);
/** 照規則硬加 -ed、-s、-ing 會寫出的字。 */
const naive = (b: string, f: Form): string => (f === 's' ? `${b}s` : f === 'ing' ? `${b}ing` : b.endsWith('e') ? `${b}d` : `${b}ed`);
const traps = (v: Verb, row: Row, f: Form): DraftOption[] => [
  bad(naive(v.base, f), (f === 'past' || f === 'pp') && (row.rule === 'x' || row.rule === 's') ? `${v.base} 不照規則變化，不能直接加字尾。` : `拼法要調整。${spell(v, row, f)}`),
  ...(f === 'pp' ? [bad(v.past, `這是過去式。三態是 ${v.base}, ${v.past}, ${v.pp}，過去分詞是第三個。`)] : []),
  ...(f === 'past' ? [bad(v.pp, `這是過去分詞。三態是 ${v.base}, ${v.past}, ${v.pp}，過去式是第二個。`)] : []),
  bad(v.base, '這是原形，還沒有變化。'),
];
const unique = (list: DraftOption[], right: string): DraftOption[] => list.filter((x, i) => x.text !== right && list.findIndex((y) => y.text === x.text) === i);

interface P {
  row: Row;
  form: Form;
}
const listForm = defineGenerator<P, Row>({
  skill: en('verb-forms'),
  family: 'write-form',
  version: 1,
  source: 'table',
  table: 'verb-list',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level));
    return { row, form: r.pick<Form>(level === 1 ? ['s', 'past', 'ing'] : ['past', 'pp', 'pp']) };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.lv === level)!, form: 'past' }),
  build({ row, form }, level) {
    const v = verb(row.base);
    return {
      kind: 'text',
      stem: `寫出 **${v.base}**（${v.zh}）的${FORM_ZH[form]}。`,
      lang: 'en',
      accepted: [v[form]],
      traps: unique(traps(v, row, form), v[form]).map(({ text, ...x }) => ({ value: text, ...x })),
      hints: form === 's' || form === 'ing' ? ['先看這個動詞的結尾是哪幾個字母。', '想想同樣結尾的字，加字尾時拼法要不要調整。', spell(v, row, form)] : ['先想：這個動詞照規則變化，還是要整組記？', '三態的順序是原形、過去式、過去分詞；看題目要第幾個。', row.rule === 'x' || row.rule === 's' ? `把 ${v.base} 的三態唸一遍，再挑題目要的那一個。` : RULE_ZH[row.rule]],
      steps: [step(`先分類：${spell(v, row, form)}`, '先知道是哪一種，就知道要套規則還是要背。'), step(`${v.base} 的${form === 's' ? '第三人稱單數' : FORM_ZH[form]}是 **${v[form]}**`, form === 'past' || form === 'pp' ? `整組：${v.base}, ${v.past}, ${v.pp}。` : '寫完再看一次字尾。')],
      seconds: [20, 25, 25][level - 1]!,
    };
  },
  judge: ({ row, form }, c) => inTable(row, form, c),
});

const triple = (a: string, b: string, c: string): string => `${a}, ${b}, ${c}`;
const pickTriple = defineGenerator<Row, Row>({
  skill: en('verb-forms'),
  family: 'pick-triple',
  version: 1,
  source: 'table',
  table: 'verb-list',
  draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
  fallback: (level, rows) => rows.find((x) => x.lv === level)!,
  build(row, level) {
    const v = verb(row.base);
    const reg = naive(v.base, 'past');
    const seen = [
      bad(triple(v.base, reg, reg), row.rule === 'x' || row.rule === 's' ? `${v.base} 不照規則變化，不能直接加 -ed。` : `拼法要調整。${RULE_ZH[row.rule]}`),
      bad(triple(v.base, v.pp, v.past), '第二個和第三個放反了：先過去式，再過去分詞。'),
      bad(triple(v.base, v.past, v.past), `過去分詞和過去式不同，第三個要寫 ${v.pp}。`),
      bad(triple(v.base, v.pp, v.pp), `過去式和過去分詞不同，第二個要寫 ${v.past}。`),
      bad(triple(v.base, v.past, v.base), '第三個是過去分詞，不是原形。'),
      bad(triple(v.base, v.base, v.past), '第二個是過去式，不能放原形。'),
      bad(triple(v.base, v.past, v.ing), '第三個是過去分詞，不是 -ing。'),
      bad(triple(v.base, v.s, v.past), '第二個是過去式，不是加 s 的現在式。'),
    ];
    return {
      kind: 'single',
      stem: `**${v.base}**（${v.zh}）的三態，哪一組寫對了？（原形, 過去式, 過去分詞）`,
      lang: 'en',
      correct: { text: triple(v.base, v.past, v.pp), note: RULE_ZH[row.rule] },
      wrong: seen,
      hints: ['先看順序：原形、過去式、過去分詞。', '不規則動詞不能直接加 -ed；規則動詞的後兩個一定相同。', `想一句「昨天……」和一句「已經……」，${v.base} 在兩句裡各怎麼寫？`],
      steps: [step(`先分類：${RULE_ZH[row.rule]}`, '這決定後兩個字要不要一樣。'), step(`正確的是 **${triple(v.base, v.past, v.pp)}**`, '三個一起唸，比分開記容易想起來。')],
      seconds: [25, 25, 30][level - 1]!,
    };
  },
  judge(row, c) {
    const f = row.forms.split(' ');
    return normalizeText(c) === `${f[0]}, ${f[2]}, ${f[3]}`;
  },
});

const USE: Record<Form, { frame: (o: string) => string; why: string }> = {
  s: { frame: (o) => `Leo usually ${BLANK} ${o} on Sundays.`, why: '平常的習慣用現在式；主詞 Leo 是一個人，動詞要加 s。' },
  past: { frame: (o) => `Leo ${BLANK} ${o} yesterday.`, why: 'yesterday 是過去，用過去式。' },
  pp: { frame: (o) => `Leo has already ${BLANK} ${o}.`, why: 'has 後面用過去分詞。' },
  ing: { frame: (o) => `Leo is ${BLANK} ${o} right now.`, why: 'is 加 -ing 表示正在做。' },
};
const inSentence = defineGenerator<P, Row>({
  skill: en('verb-forms'),
  family: 'in-sentence',
  version: 1,
  source: 'table',
  table: 'verb-list',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level && x.obj !== ''));
    return { row, form: r.pick<Form>(level === 1 ? ['s', 'past'] : level === 2 ? ['past', 'pp', 'ing'] : ['past', 'pp', 'pp', 'ing']) };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.lv === level && x.obj !== '')!, form: 'past' }),
  build({ row, form }, level) {
    const v = verb(row.base);
    return {
      kind: 'text',
      stem: `把括號裡的動詞改成正確的形式，只填一個字。\n\n${USE[form].frame(row.obj).replace(BLANK, `${BLANK} (${v.base})`)}`,
      lang: 'en',
      accepted: [v[form]],
      traps: unique([...traps(v, row, form), bad(form === 'pp' ? v.ing : v.pp, USE[form].why)], v[form]).map(({ text, ...x }) => ({ value: text, ...x })),
      hints: ['先看空格前面的字和句子裡的時間。', '前面是 has 或 is 時，動詞不用管時間；前面直接是主詞時，要看時間。', form === 's' ? '是平常的習慣，而主詞是一個人。' : form === 'past' ? '事情在昨天就做完了。' : form === 'pp' ? '前面有 has，要用三態的第三個。' : '前面有 is，說的是正在做。'],
      steps: [step(`線索：${USE[form].why}`, '先決定要哪一種形式，再想怎麼拼。'), step(`${v.base} 要寫成 **${v[form]}**`, spell(v, row, form))],
      seconds: [25, 30, 35][level - 1]!,
    };
  },
  judge: ({ row, form }, c) => inTable(row, form, c),
});
export const VERB_FORMS: readonly GeneratorSpec[] = [listForm, pickTriple, inSentence];
