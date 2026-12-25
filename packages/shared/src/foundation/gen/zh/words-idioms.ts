/** f.zh.words-idioms 詞語與成語用得對。成語的意思查過辭典，好句、壞句都寫在表裡。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { fill, option, pickRows, plainText } from './util';

const SKILL = sid('f.zh.words-idioms');
export interface IdiomRow extends TableRow {
  word: string;
  meaning: string;
  /** 用得對的句子，＿＿＿＿ 是空格。 */
  good: string;
  /** 填進 good 一定不通的成語。 */
  wrong: { word: string; why: string }[];
  /** 常見的誤用。 */
  bad: string;
  badWhy: string;
}
interface Params {
  mode: 'meaning' | 'word' | 'right' | 'told' | 'blank' | 'misuse';
  target: IdiomRow;
  others: IdiomRow[];
  meanings: Record<string, string>;
  goods: string[];
}
const good = (x: IdiomRow): string => fill(x.good, x.word);
const goodPlain = (x: IdiomRow): string => plainText(good(x));
const base = (target: IdiomRow, others: IdiomRow[], rows: readonly IdiomRow[]): Omit<Params, 'mode'> => ({ target, others, meanings: Object.fromEntries(rows.map((x) => [x.word, x.meaning])), goods: rows.map(goodPlain) });

const meaning = defineGenerator<Params, IdiomRow>({
  skill: SKILL,
  family: 'meaning',
  version: 1,
  source: 'table',
  table: 'idioms',
  draw(r, level, rows) {
    const target = r.pick(rows);
    const others = pickRows(r, rows, 3, [target]);
    return others && { mode: level === 1 ? 'meaning' : level === 2 ? 'word' : 'right', ...base(target, others, rows) };
  },
  fallback(_level, rows) {
    return { mode: 'meaning', ...base(rows[0]!, rows.slice(1, 4), rows) };
  },
  build(p) {
    const { target: t, others } = p;
    if (p.mode === 'meaning') {
      return {
        kind: 'single',
        stem: `「${t.word}」是什麼意思？`,
        correct: { text: t.meaning, note: `例如：${good(t)}` },
        wrong: others.map((o) => option(o.meaning, `這是「${o.word}」的意思。`, 'word_meaning')),
        hints: ['先看成語裡有沒有你認識的關鍵字。', '小心字面的意思：很多成語不能照字面解釋。', `看它在句子裡怎麼用：${good(t)}`],
        steps: [
          { do: `看用法：${good(t)}`, why: '放在句子裡，意思比較清楚。' },
          { do: `所以意思是 **${t.meaning}**`, why: `常見的誤用是「${t.bad}」${t.badWhy}` },
        ],
        seconds: 30,
      };
    }
    if (p.mode === 'word') {
      return {
        kind: 'single',
        stem: `哪一個成語的意思是「${t.meaning}」？`,
        correct: { text: t.word, note: `例如：${good(t)}` },
        wrong: others.map((o) => option(o.word, `它的意思是「${o.meaning}」。`, 'word_meaning')),
        hints: ['先把題目的意思用自己的話說一次。', '每個成語都試著造一個短句，看意思合不合。', `可以先刪掉「${others[0]!.word}」，它的意思是「${others[0]!.meaning}」。`],
        steps: [...others.map((o) => ({ do: `「${o.word}」：${o.meaning}`, why: '和題目的意思不同。' })), { do: `符合的是 **${t.word}**`, why: `例如：${good(t)}` }],
        seconds: 35,
      };
    }
    return {
      kind: 'single',
      stem: '下面哪一句的成語用得**正確**？',
      correct: { text: goodPlain(t), note: `「${t.word}」的意思是「${t.meaning}」。` },
      wrong: others.map((o) => option(o.bad, o.badWhy, 'word_meaning')),
      hints: ['先找出每一句的成語，說出它真正的意思。', '再看句子在說誰、是好事還是壞事，和成語合不合。', `例如「${others[0]!.word}」的意思是「${others[0]!.meaning}」，放回句子裡看看。`],
      steps: [...others.map((o) => ({ do: `「${o.word}」用錯了：${o.meaning}`, why: o.badWhy })), { do: `正確的是 **${goodPlain(t)}**`, why: `「${t.word}」：${t.meaning}。` }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'meaning') return p.meanings[p.target.word] === candidate;
    if (p.mode === 'word') return p.meanings[candidate] === p.target.meaning;
    return p.goods.includes(candidate);
  },
});

const usage = defineGenerator<Params, IdiomRow>({
  skill: SKILL,
  family: 'fit-blank',
  version: 1,
  source: 'table',
  table: 'idioms',
  draw(r, level, rows) {
    const target = r.pick(rows);
    if (level < 3) return { mode: level === 1 ? 'told' : 'blank', ...base(target, [], rows) };
    const others = pickRows(r, rows, 3, [target]);
    return others && { mode: 'misuse', ...base(target, others, rows) };
  },
  fallback(_level, rows) {
    return { mode: 'told', ...base(rows[0]!, [], rows) };
  },
  build(p) {
    const { target: t, others } = p;
    if (p.mode !== 'misuse') {
      const told = p.mode === 'told';
      return {
        kind: 'single',
        stem: `${told ? `空格要表示「${t.meaning}」，` : ''}填哪一個成語最合適？\n\n${t.good}`,
        correct: { text: t.word, note: `「${t.word}」：${t.meaning}。` },
        wrong: t.wrong.map((w) => option(w.word, `「${w.word}」${w.why}`, 'word_meaning')),
        hints: ['先不看選項，用自己的話說說空格的意思。', '看前後的線索：這件事是好是壞？說的是人、事，還是東西？', told ? `先刪掉「${t.wrong[0]!.word}」：它${t.wrong[0]!.why}` : `空格要表示的意思是「${t.meaning}」。`],
        steps: [...t.wrong.map((w) => ({ do: `「${w.word}」放不進去`, why: `它${w.why}` })), { do: `填 **${t.word}**`, why: `它的意思是「${t.meaning}」，和前後都合。` }],
        seconds: told ? 35 : 45,
      };
    }
    return {
      kind: 'single',
      stem: '下面哪一句的成語用**錯**了？',
      correct: { text: t.bad, note: t.badWhy },
      wrong: others.map((o) => option(goodPlain(o), `用對了。「${o.word}」的意思是「${o.meaning}」。`, 'word_meaning')),
      hints: ['先說出每個成語真正的意思，不要只看字面。', '看句子在稱讚還是批評，在說人還是說東西。', `「${others[0]!.word}」的意思是「${others[0]!.meaning}」，放在句子裡是通的。`],
      steps: [...others.map((o) => ({ do: `「${o.word}」用對了`, why: `${o.meaning}。` })), { do: `用錯的是 **${t.bad}**`, why: t.badWhy }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'misuse') return !p.goods.includes(candidate);
    // 把候選成語填回句子，看是不是表裡查證過的好句。
    return p.goods.includes(plainText(fill(p.target.good, candidate)));
  },
});

export const WORDS_IDIOMS: readonly GeneratorSpec[] = [meaning, usage];
