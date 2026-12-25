/** f.en.be-do be 動詞與 do／does／did：問句、否定、助動詞後面的原形。 */
import type { GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';
import { normalizeText } from '../../grade';
import { verb, type Num } from './verbs';

interface Row extends TableRow {
  subj: string;
  /** 比較長的說法：最後一個名詞的單複數和真正的主詞不同。 */
  long: string;
  num: Num;
  /** be 或一般動詞的原形。 */
  base: string;
  rest: string;
  now: string;
  past: string;
}
type Mode = 'question' | 'negative' | 'base';
interface P {
  row: Row;
  mode: Mode;
  past: boolean;
  long: boolean;
}
const zhTime = (past: boolean): string => (past ? '過去' : '現在');
const beOf = (num: Num, past: boolean): string => (past ? (num === 'pl' ? 'were' : 'was') : num === 'pl' ? 'are' : 'is');
const doOf = (num: Num, past: boolean): string => (past ? 'did' : num === 'pl' ? 'do' : 'does');
const isBe = (p: P): boolean => p.row.base === 'be';
const who = (p: P): string => (p.long ? p.row.long : p.row.subj);
const aux = (p: P): string => (isBe(p) ? beOf : doOf)(p.row.num, p.past);
const other = (n: Num): Num => (n === 'pl' ? 'sg' : 'pl');
const answer = (p: P): string => (p.mode === 'question' ? cap(aux(p)) : p.mode === 'base' ? p.row.base : isBe(p) ? `${aux(p)}n't` : `${aux(p)}n't ${p.row.base}`);
const numWord = (n: Num): string => (n === 'pl' ? '複數' : '單數');

/** 字 → [是不是 be, 可配的主詞, 過去?]。judge 專用。 */
const AUX: Record<string, [be: boolean, nums: string, past: boolean]> = { is: [true, 'sg', false], are: [true, 'pl', false], was: [true, 'sg', true], were: [true, 'pl', true], do: [false, 'pl', false], does: [false, 'sg', false], did: [false, 'sg pl', true] };
const fits = (p: P, word: string): boolean => {
  const a = AUX[word];
  return a !== undefined && a[0] === (p.row.base === 'be') && a[1].split(' ').includes(p.row.num) && a[2] === p.past;
};

const core: Core<P, Row> = {
  skill: en('be-do'),
  table: 'be-do-frames',
  draw(r, level, rows, how) {
    const row = r.pick(rows);
    const past = level === 1 ? false : r.next() < 0.5;
    const mode: Mode = how === 'fill' ? 'negative' : row.base !== 'be' && level > 1 && r.next() < 0.35 ? 'base' : how === 'sentence' && r.next() < 0.5 ? 'negative' : 'question';
    return { row, mode, past, long: level === 3 };
  },
  fallback: (level, rows) => ({ row: rows[0]!, mode: 'negative', past: false, long: level === 3 }),
  frame(p) {
    const time = p.past ? p.row.past : p.row.now;
    if (p.mode === 'negative') return `${cap(who(p))} ${BLANK} ${p.row.rest} ${time}.`;
    if (p.mode === 'base') return `${cap(aux(p))} ${who(p)} ${BLANK} ${p.row.rest} ${time}?`;
    return `${BLANK} ${who(p)} ${isBe(p) ? '' : `${p.row.base} `}${p.row.rest} ${time}?`;
  },
  cue: (p) => `not, ${p.row.base}`,
  ask(p, how) {
    if (how === 'sentence') return undefined;
    return how === 'fill' ? `寫成**否定句**，說${zhTime(p.past)}的事（可以用縮寫）。` : `選出最適合填進空格的字，說${zhTime(p.past)}的事。`;
  },
  right(p) {
    const n = numWord(p.row.num);
    const text = answer(p);
    if (p.mode === 'base') return { text, note: `前面已經有 ${aux(p)}，後面的動詞用原形。` };
    const note = isBe(p) ? `後面沒有別的動詞，用 be；主詞是${n}，說${zhTime(p.past)}的事。` : `句子有動詞 ${p.row.base}，要靠 do 這一組幫忙；主詞是${n}，說${zhTime(p.past)}的事。`;
    return { text, note, also: p.mode === 'negative' ? [text.replace("n't", ' not')] : [] };
  },
  wrong(p, how) {
    const { row, past } = p;
    const n = numWord(row.num);
    if (p.mode === 'base') {
      const v = verb(row.base);
      return [
        bad(v.s, `${cap(aux(p))} 已經負責表示時間和單複數，動詞不用再加 s。`, 'verb-forms'),
        bad(v.past, `${cap(aux(p))} 已經負責表示時間，動詞不用再改成過去式。`, 'verb-forms'),
        bad(v.ing, '-ing 要搭配 be，不搭配 do。'),
        bad(`to ${v.base}`, '助動詞後面直接接原形，不加 to。'),
      ];
    }
    const neg = (a: string, v = row.base): string => (p.mode === 'question' ? cap(a) : isBe(p) ? `${a}n't` : `${a}n't ${v}`);
    const swapBe = isBe(p)
      ? p.mode === 'question'
        ? bad(cap(doOf(row.num, past)), '後面沒有別的動詞，用 do 就沒有東西可以幫。')
        : bad(`${doOf(row.num, past)}n't`, '後面沒有別的動詞，要用 be。')
      : p.mode === 'question'
        ? bad(cap(beOf(row.num, past)), `句子已經有動詞 ${row.base}，不能再放 be。`)
        : bad(`${beOf(row.num, past)}n't ${row.base}`, `句子已經有動詞 ${row.base}，不能再放 be。`);
    const num = past && !isBe(p) ? [] : [bad(neg((isBe(p) ? beOf : doOf)(other(row.num), past)), `主詞 ${row.subj} 是${n}，這個字配的是${numWord(other(row.num))}。`)];
    // 「哪一句正確」不寫時間提示，過去或現在都說得通，所以不拿時間當錯法。
    const time = how === 'sentence' ? [] : [bad(neg((isBe(p) ? beOf : doOf)(row.num, !past)), `題目說的是${zhTime(past)}的事，時間不對。`)];
    const form = p.mode === 'negative' ? (isBe(p) ? [bad('not', '少了 be，句子沒有動詞。'), bad('not be', 'be 要跟著主詞變化，而且放在 not 前面。')] : [bad(`${aux(p)}n't ${verb(row.base).s}`, '助動詞後面用原形，不加 s。', 'verb-forms'), bad(`not ${row.base}`, '一般動詞不能直接加 not，前面要有 do 這一組的字。'), bad(`${aux(p)}n't ${verb(row.base).past}`, '助動詞後面用原形，不用過去式。', 'verb-forms')]) : [];
    const more = p.mode === 'question' ? (isBe(p) ? [bad(cap(doOf(other(row.num), past)), '後面沒有別的動詞，不用 do 這一組。'), bad('Be', '問句裡的 be 要跟著主詞變化。')] : [bad(cap(beOf(other(row.num), past)), `句子已經有動詞 ${row.base}，不能再放 be。`), bad('Has', `has 後面要接過去分詞，不接原形 ${row.base}。`)]) : [];
    return [swapBe, ...num, ...form, ...time, ...more];
  },
  hints(p) {
    return [
      '先找句子裡有沒有一般動詞（說動作或喜好的字）。',
      '有一般動詞，問句和否定要請助動詞幫忙，而且後面的動詞用原形；沒有一般動詞，才用 be 這一組。',
      p.mode === 'base' ? `前面已經有 ${cap(aux(p))} 了，時間和單複數都由它表示。` : `真正的主詞是 ${p.row.subj}，${numWord(p.row.num)}；說的是${zhTime(p.past)}的事。`,
    ];
  },
  steps(p) {
    const a = answer(p);
    if (p.mode === 'base') return [step(`句首已經有 **${cap(aux(p))}**`, '它負責表示時間和單複數。'), step(`後面的動詞用原形：**${a}**`, '同一件事不用標兩次。')];
    return [
      isBe(p) ? step(`後面是 **${p.row.rest}**，沒有一般動詞`, '所以用 be 這一組。') : step(`句子的動詞是 **${p.row.base}**，是一般動詞`, '所以用 do 這一組來幫忙。'),
      step(`主詞是 **${p.row.subj}**，${numWord(p.row.num)}；說${zhTime(p.past)}的事`, p.long ? '中間補充說明的名詞不算主詞。' : '選哪一個字，看主詞和時間。'),
      step(p.mode === 'question' ? `放到主詞前面：**${a}**` : `加上 not，寫成 **${a}**`, p.mode === 'question' ? '問句把這個字移到主詞前面。' : isBe(p) ? 'not 放在 be 後面。' : 'not 放在助動詞後面，動詞用原形。'),
    ];
  },
  judge(p, c) {
    const w = normalizeText(c).replace(/n't\b/g, ' not').split(' ');
    if (p.mode === 'base') return w.join(' ') === p.row.base;
    if (p.mode === 'question') return w.length === 1 && fits(p, w[0]!);
    const tail = p.row.base === 'be' ? 'not' : `not ${p.row.base}`;
    return fits(p, w[0]!) && w.slice(1).join(' ') === tail;
  },
};
export const BE_DO: readonly GeneratorSpec[] = families(core, { 'pick-aux': 'pick', 'make-negative': 'fill', 'right-sentence': 'sentence' });
