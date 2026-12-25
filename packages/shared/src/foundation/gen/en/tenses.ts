/** f.en.tense-basic 現在、過去、未來、進行；f.en.tense-perfect 完成式。 */
import type { DraftOption, GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';
import { isVp, verb, vp, type Num, type Tense } from './verbs';

interface Row extends TableRow {
  subj: string;
  num: Num;
  base: string;
  rest: string;
  present: string;
  past: string;
  future: string;
  /** 正在做：句首的線索與句尾的時間，用 _ 分開。 */
  now: string;
  /** 過去某個時間點正在做。 */
  then: string;
}
interface P {
  row: Row;
  tense: Tense;
}
const MEAN: Record<Tense, string> = {
  present: '平常的習慣或一直如此的事，用現在式',
  past: '過去就做完的事，用過去式',
  future: '還沒發生的事，用 will',
  'present-ing': '說話這時候正在做，用現在進行式',
  'past-ing': '過去某個時間點正在做、還沒做完，用過去進行式',
  perfect: '從過去到現在都算在內，用現在完成式',
  'past-perfect': '比另一件過去的事更早完成，用過去完成式',
};
const ASK: Record<Tense, string> = { present: '說平常的習慣', past: '說過去做完的事', future: '說還沒發生的事，用 will', 'present-ing': '說現在正在做的事', 'past-ing': '說那個時間點正在做、還沒做完的事', perfect: '說從那時候到現在的事', 'past-perfect': '說更早就做完的事' };
const numZh = (n: Num): string => (n === 'pl' ? '複數' : n === 'I' ? '第一人稱' : '第三人稱單數');
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

const stepsFor = (p: { tense: Tense }, cue: string, subj: string, num: Num, answer: string) => [
  step(`時間線索：**${cue}**`, `${MEAN[p.tense]}。`),
  step(`主詞是 **${subj}**，${numZh(num)}`, '現在式、進行式和完成式的第一個字都要跟著主詞變。', 'verb-forms'),
  step(`動詞寫成 **${answer}**`, '形式和時間線索、主詞都對得上。'),
];

const cueOf = ({ row, tense }: P): string => (tense === 'present' ? row.present : tense === 'past' ? row.past : tense === 'future' ? row.future : tense === 'present-ing' ? row.now.replace('_', '……').replace(/^……/, '') : row.then);
const basic: Core<P, Row> = {
  skill: en('tense-basic'),
  table: 'tense-frames',
  draw(r, level, rows) {
    const list: Tense[] = level === 1 ? ['present', 'past'] : level === 2 ? ['past', 'future', 'present-ing'] : ['present-ing', 'past-ing', 'past-ing', 'present'];
    return { row: r.pick(rows), tense: r.pick(list) };
  },
  fallback: (level, rows) => ({ row: rows[0]!, tense: level === 1 ? 'past' : 'present-ing' }),
  frame({ row, tense }) {
    const s = `${row.subj} ${BLANK} ${row.rest}`;
    if (tense === 'present-ing') {
      const [head, tail] = row.now.split('_') as [string, string];
      return `${head} ${cap(s)} ${tail}.`.trim().replace(/ \.$/, '.');
    }
    return `${cap(s)} ${tense === 'present' ? row.present : tense === 'past' ? row.past : tense === 'future' ? row.future : row.then}.`;
  },
  cue: ({ row }) => row.base,
  ask: ({ tense }, how) => (how === 'sentence' ? undefined : how === 'fill' ? `把括號裡的動詞改成正確的形式（${ASK[tense]}）。` : `選出最適合填進空格的字（${ASK[tense]}）。`),
  right: ({ row, tense }) => ({ text: vp(row.base, tense, row.num), note: `${MEAN[tense]}；主詞是${numZh(row.num)}。` }),
  wrong({ row, tense }, how) {
    const v = verb(row.base);
    const other: Num = row.num === 'pl' ? 'sg' : 'pl';
    const cont = (t: Tense): DraftOption => bad(vp(row.base, t, row.num), `${MEAN[t]}，和這裡的時間對不上。`);
    const sub = bad(vp(row.base, tense, other), `主詞是${numZh(row.num)}，這個形式配的是${numZh(other)}。`, 'verb-forms');
    const noBe = bad(v.ing, `單獨的 ${v.ing} 不能當動詞，前面少了 be。`);
    // 「哪一句正確」沒有中文說明時間，所以只放怎麼看都錯的句子。
    if (tense === 'present') return how === 'sentence' ? [sub, noBe, bad(`${row.num === 'pl' ? 'are' : row.num === 'I' ? 'am' : 'is'} ${v.base}`, 'be 後面不能接動詞原形。'), bad(`${row.num === 'sg' ? 'does' : 'do'} ${v.s}`, '助動詞後面要用原形，而且這裡不需要它。', 'be-do')] : [sub, cont('past'), cont('past-ing'), noBe];
    const mix = tense === 'past' ? [bad(`did ${v.past}`, 'did 後面要用原形；這裡直接用過去式就好。', 'be-do'), bad(`${row.num === 'pl' ? 'were' : 'was'} ${v.base}`, 'be 後面不能接動詞原形。')] : tense === 'future' ? [bad(`will ${v.s}`, 'will 後面一律用原形。'), bad(`will ${v.past}`, 'will 後面一律用原形，不用過去式。'), bad(`will ${v.ing}`, 'will 後面要用原形，不能直接接 -ing。')] : [bad(`${vp(row.base, tense, row.num).split(' ')[0]!} ${v.base}`, 'be 後面要接 -ing，不接原形。'), noBe];
    if (tense === 'past') return [cont('present'), ...mix, cont('future')];
    if (tense === 'future') return [cont('past'), ...mix];
    if (tense === 'present-ing') return how === 'sentence' ? [sub, ...mix, cont('past-ing')] : [cont('present'), sub, cont('past-ing'), ...mix];
    return how === 'sentence' ? [sub, ...mix, cont('present-ing')] : [cont('present-ing'), sub, ...mix, cont('past')];
  },
  hints: (p) => ['先圈出時間線索，再看主詞。', '問自己：這是平常的習慣、已經做完、還沒發生，還是那時候正在做？', `線索是「${cueOf(p)}」；主詞是${numZh(p.row.num)}。`],
  steps: (p) => stepsFor(p, cueOf(p), lower(p.row.subj), p.row.num, vp(p.row.base, p.tense, p.row.num)),
  judge: (p, c) => isVp(c, p.row.base, p.tense, p.row.num),
};
export const TENSE_BASIC: readonly GeneratorSpec[] = families(basic, { 'fill-form': 'fill', 'pick-form': 'pick', 'right-sentence': 'sentence' });

interface PerfRow extends TableRow {
  subj: string;
  num: Num;
  base: string;
  rest: string;
  /** 只配現在完成式的線索（since…、so far…）。 */
  perfect: string;
  /** 說得出確定時間點的過去。 */
  past: string;
  /** 比它更晚的另一件過去的事。 */
  before: string;
}
interface Q {
  row: PerfRow;
  tense: 'perfect' | 'past' | 'past-perfect';
}
const perfect: Core<Q, PerfRow> = {
  skill: en('tense-perfect'),
  table: 'perfect-frames',
  draw: (r, level, rows) => ({ row: r.pick(rows), tense: r.pick(level === 1 ? ['perfect'] : level === 2 ? ['perfect', 'past'] : ['past-perfect', 'past-perfect', 'perfect', 'past']) }),
  fallback: (level, rows) => ({ row: rows[0]!, tense: level === 3 ? 'past-perfect' : 'perfect' }),
  frame: ({ row, tense }) => (tense === 'past-perfect' ? `By the time ${row.before}, ${row.subj} ${BLANK} ${row.rest}.` : `${cap(row.subj)} ${BLANK} ${row.rest} ${row[tense]}.`),
  cue: ({ row }) => row.base,
  ask: ({ tense }, how) => (how === 'sentence' ? undefined : how === 'fill' ? `把括號裡的動詞改成正確的形式（${ASK[tense]}）。` : `選出最適合填進空格的字（${ASK[tense]}）。`),
  right: ({ row, tense }) => ({ text: vp(row.base, tense, row.num), note: `${MEAN[tense]}。` }),
  wrong({ row, tense }) {
    const v = verb(row.base);
    const other: Num = row.num === 'pl' ? 'sg' : 'pl';
    const have = row.num === 'sg' ? 'has' : 'have';
    const wrongPp = v.past === v.pp ? bad(`${tense === 'past-perfect' ? 'had' : have} ${v.base}`, `${tense === 'past-perfect' ? 'had' : have} 後面要用過去分詞 ${v.pp}。`, 'verb-forms') : bad(`${tense === 'past-perfect' ? 'had' : have} ${v.past}`, `${v.past} 是過去式，後面要用過去分詞 ${v.pp}。`, 'verb-forms');
    if (tense === 'perfect') return [bad(vp(row.base, 'present', row.num), '現在式只說平常的情形，沒有把「從那時候到現在」包進去。', 'tense-basic'), bad(vp(row.base, 'perfect', other), `主詞是${numZh(row.num)}，has 和 have 用反了。`), wrongPp, bad(vp(row.base, 'future', row.num), '線索說的是到現在為止，不是以後。', 'tense-basic')];
    if (tense === 'past') return [bad(vp(row.base, 'perfect', row.num), `句子說出了確定的過去時間 ${row.past}，不能用現在完成式。`), bad(vp(row.base, 'present', row.num), '時間在過去，不用現在式。', 'tense-basic'), bad(vp(row.base, 'future', row.num), '時間在過去，不用 will。', 'tense-basic'), wrongPp];
    return [bad(vp(row.base, 'perfect', row.num), 'has 和 have 是從過去到「現在」；這裡是到「過去的另一件事」為止，要用 had。'), wrongPp, bad(vp(row.base, 'present', row.num), '兩件事都發生在過去，不能用現在式。', 'tense-basic'), bad(vp(row.base, 'future', row.num), '兩件事都發生在過去，不用 will。', 'tense-basic')];
  },
  hints: ({ row, tense }) => ['先圈出時間線索：它指一個確定的過去時間、一段到現在的時間，還是另一件過去的事？', '有「到現在為止」的意思，用 have 或 has 這一組；說得出過去的時間點，用過去式；要排兩件過去事情的先後，早的那件用 had。', tense === 'past-perfect' ? `「${row.before}」已經是過去，空格的事比它更早完成。` : `線索是「${row[tense]}」；主詞是${numZh(row.num)}。`],
  steps: ({ row, tense }) => stepsFor({ tense }, tense === 'past-perfect' ? `by the time ${row.before}` : row[tense], row.subj, row.num, vp(row.base, tense, row.num)),
  judge: ({ row, tense }, c) => isVp(c, row.base, tense, row.num),
};
export const TENSE_PERFECT: readonly GeneratorSpec[] = families(perfect, { 'fill-form': 'fill', 'pick-form': 'pick', 'right-sentence': 'sentence' });
