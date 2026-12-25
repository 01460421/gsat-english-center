/** f.en.relative 關係子句；f.en.noun-clause 名詞子句與間接問句。 */
import { normalizeText } from '../../grade';
import type { DraftOption, GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, clozeFamilies, en, families, step, type Core } from './kit';
import { verb, vp, isVp, type Num } from './verbs';

type Kind = 'person' | 'thing' | 'place' | 'time';
type Role = 'subj' | 'obj' | 'poss' | 'adv';
interface RelRow extends TableRow {
  lv: ItemLevel;
  head: string;
  kind: Kind;
  /** 關係詞在子句裡的工作。 */
  role: Role;
  clause: string;
  /** 多放了代名詞的錯誤子句。 */
  dup: string;
  main: string;
}
interface P {
  row: RelRow;
  /** 空格放整個子句，不只放關係詞。 */
  whole: boolean;
}
const KIND_ZH: Record<Kind, string> = { person: '人', thing: '東西或事情', place: '地方', time: '時間' };
const ROLE_ZH: Record<Role, string> = { subj: '子句裡少了主詞', obj: '子句裡少了受詞', poss: '子句開頭的名詞少了「誰的」', adv: '子句本身已經完整，只是要說「在那裡」或「在那時候」' };
const pron = (r: RelRow): string => (r.role === 'poss' ? 'whose' : r.role === 'adv' ? (r.kind === 'time' ? 'when' : 'where') : r.kind === 'person' ? 'who' : 'which');
/** 每個關係詞可以接哪些「前面的名詞:子句裡的工作」；judge 專用。 */
const CAN: Record<string, string> = {
  who: 'person:subj person:obj',
  whom: 'person:obj',
  which: 'thing:subj thing:obj place:subj place:obj time:subj time:obj',
  that: 'person:subj person:obj thing:subj thing:obj place:subj place:obj time:subj time:obj time:adv',
  whose: 'person:poss thing:poss place:poss',
  where: 'place:adv',
  when: 'time:adv',
};
const can = (w: string, r: RelRow): boolean => (CAN[w] ?? '').split(' ').includes(`${r.kind}:${r.role}`);
const NOTE: Record<string, (r: RelRow) => string> = {
  who: (r) => (r.role === 'poss' ? 'who 後面不能直接接另一個名詞；這裡要表示「誰的」。' : `who 只用在人，前面是${KIND_ZH[r.kind]}。`),
  which: (r) => (r.role === 'adv' ? `which 在子句裡要當主詞或受詞，但 ${r.clause} 什麼都不缺。` : r.role === 'poss' ? 'which 不表示「誰的」。' : `which 不用在${KIND_ZH[r.kind]}。`),
  whose: (r) => `whose 後面要緊接它的名詞；這裡${ROLE_ZH[r.role]}。`,
  where: (r) => (r.kind === 'place' ? `雖然前面是地方，${ROLE_ZH[r.role]}，where 不能補這個位置。` : `前面是${KIND_ZH[r.kind]}，不是地方。`),
  when: (r) => (r.kind === 'time' ? `雖然前面是時間，${ROLE_ZH[r.role]}，when 不能補這個位置。` : `前面是${KIND_ZH[r.kind]}，不是時間。`),
  what: () => 'what 本身已經包含「……的東西」，前面不能再有名詞。',
};
const rel: Core<P, RelRow> = {
  skill: en('relative'),
  table: 'relative-frames',
  draw: (r, level, rows, how) => ({ row: r.pick(rows.filter((x) => x.lv === level)), whole: how === 'sentence' }),
  fallback: (level, rows) => ({ row: rows.find((x) => x.lv === level)!, whole: false }),
  frame: ({ row, whole }) => `${cap(row.head)} ${BLANK} ${whole ? '' : `${row.clause} `}${row.main}.`,
  right: ({ row, whole }) => ({ text: whole ? `${pron(row)} ${row.clause}` : pron(row), note: `前面的 ${row.head} 是${KIND_ZH[row.kind]}，${ROLE_ZH[row.role]}，用 ${pron(row)}。` }),
  wrong({ row, whole }) {
    const order = row.role === 'adv' ? ['which', 'who', 'whose', 'what'] : row.role === 'poss' ? ['who', 'which', 'where', 'what'] : row.kind === 'place' ? ['where', 'who', 'what'] : row.kind === 'time' ? ['when', 'who', 'what'] : row.kind === 'person' ? ['which', 'whose', 'what'] : ['who', 'where', 'what'];
    const words = order.filter((w) => !can(w, row)).map((w) => bad(w, NOTE[w]!(row)));
    if (!whole) return words;
    const w = pron(row);
    return [
      bad(`${w} ${row.dup}`, `${w} 已經代替 ${row.head} 了，子句裡不能再說一次。`),
      ...(row.role === 'subj' ? [bad(row.clause, '兩個動詞直接放在一起，少了把子句接上來的字。', 'sentence-core')] : []),
      ...words.map((x) => ({ ...x, text: `${x.text} ${row.clause}` })),
    ];
  },
  hints: ({ row }) => ['先看前面的名詞是人、東西、地方，還是時間。', '再看後面的子句少了什麼：主詞、受詞、「誰的」，還是什麼都不缺？', `把子句單獨拿出來讀：「${row.clause}」，少了哪一塊？`],
  steps: ({ row, whole }) => [
    step(`前面的名詞是 **${row.head}**，是${KIND_ZH[row.kind]}`, '關係詞要配前面的名詞。'),
    step(`單獨看子句 **${row.clause}**`, `${ROLE_ZH[row.role]}。`, 'sentence-core'),
    step(`用 **${whole ? `${pron(row)} ${row.clause}` : pron(row)}**`, '關係詞補上缺的那一塊，後面不再重複。'),
  ],
  judge({ row, whole }, c) {
    const w = normalizeText(c).split(' ');
    if (!whole) return w.length === 1 && can(w[0]!, row);
    const clause = normalizeText(row.clause);
    return (can(w[0]!, row) && w.slice(1).join(' ') === clause) || (row.role === 'obj' && w.join(' ') === clause);
  },
};
export const RELATIVE: readonly GeneratorSpec[] = families(rel, { 'pick-word': 'pick', 'right-sentence': 'sentence' });

interface AskRow extends TableRow {
  lv: ItemLevel;
  /** 前面的句子，例如 I don't know。 */
  intro: string;
  end: '.' | '?';
  /** 疑問詞；yes/no 問句寫 if。 */
  wh: string;
  subj: string;
  num: Num;
  base: string;
  rest: string;
  time: 'present' | 'past';
}
const be = (r: AskRow): boolean => r.base === 'be';
const finite = (r: AskRow): string => (be(r) ? (r.time === 'past' ? (r.num === 'pl' ? 'were' : 'was') : r.num === 'pl' ? 'are' : 'is') : vp(r.base, r.time, r.num));
const aux = (r: AskRow): string => (r.time === 'past' ? 'did' : r.num === 'pl' ? 'do' : 'does');
const join = (...x: string[]): string => x.filter((y) => y !== '').join(' ');
/** 直接問句，給 fill 當提示。 */
const direct = (r: AskRow): string => {
  const wh = r.wh === 'if' ? '' : r.wh;
  return `${cap(be(r) ? join(wh, finite(r), r.subj, r.rest) : join(wh, aux(r), r.subj, r.base, r.rest))}?`;
};
const inside: Core<AskRow, AskRow> = {
  skill: en('noun-clause'),
  table: 'indirect-questions',
  draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
  fallback: (level, rows) => rows.find((x) => x.lv === level)!,
  frame: (r) => `${r.intro} ${BLANK}${r.end}`,
  cue: direct,
  ask: (r, how) => (how === 'sentence' ? undefined : how === 'fill' ? '把括號裡的問句併進前面的句子，寫出空格的部分。' : `把 “${direct(r)}” 併進句子，哪一個寫法正確？`),
  right(r) {
    const s = join(r.wh, r.subj, finite(r), r.rest);
    return { text: s, note: `併進句子後，順序變成「${r.wh === 'if' ? 'if（是不是）' : r.wh}＋主詞＋動詞」。`, also: r.wh === 'if' ? [join('whether', r.subj, finite(r), r.rest)] : [] };
  },
  wrong(r, how) {
    const front = r.wh === 'if' ? 'if' : r.wh;
    // 「哪一句正確」沒有附原來的問句；主詞配原形時，原形就是正確的現在式，不能當錯的句子。
    const alsoRight = how === 'sentence' && r.num !== 'sg';
    const list: DraftOption[] = be(r)
      ? [bad(join(front, finite(r), r.subj, r.rest), '這還是問句的順序。併進句子後，主詞要放在 be 前面。', 'be-do'), bad(join(front, r.subj, r.rest), '少了 be，子句沒有動詞。', 'sentence-core'), bad(join(front, r.subj, 'be', r.rest), 'be 要跟著主詞和時間變化。')]
      : [
          bad(join(front, aux(r), r.subj, r.base, r.rest), `這還是問句的順序。併進句子後不需要 ${aux(r)}，主詞放在動詞前面。`, 'be-do'),
          ...(alsoRight && r.time === 'past' ? [] : finite(r) === r.base ? [bad(join(front, r.subj, verb(r.base).s, r.rest), '主詞是複數，動詞不加 s。', 'verb-forms')] : [bad(join(front, r.subj, r.base, r.rest), `拿掉 ${aux(r)} 之後，時間和單複數要回到動詞上。`, 'verb-forms')]),
          bad(join(front, r.subj, r.num === 'I' ? 'am' : r.num === 'pl' ? 'are' : 'is', r.base, r.rest), 'be 後面不能接動詞原形。', 'be-do'),
        ];
    return [...list, ...(r.wh === 'if' ? [bad(join('that', r.subj, finite(r), r.rest), 'that 帶的是一件確定的事，不表示「是不是」。')] : [bad(join('that', r.wh, r.subj, finite(r), r.rest), `${r.wh} 已經把子句接上來了，前面不再加 that。`)])];
  },
  hints: (r) => ['這一整塊是別人問的內容，放進句子以後，就不是問句了。', '不是問句，順序要回到「主詞在前、動詞在後」，也不需要多出來的助動詞。', `主詞是 ${r.subj}，說的是${r.time === 'past' ? '過去' : '現在'}的事，動詞 ${r.base} 該怎麼寫？`],
  steps(r) {
    const ans = join(r.wh, r.subj, finite(r), r.rest);
    return [
      step(r.wh === 'if' ? '原來是「是不是」的問句，用 **if** 接上' : `疑問詞 **${r.wh}** 留在最前面`, '它同時負責把子句接到前面。'),
      step(`接著放主詞 **${r.subj}**`, '已經不是問句，主詞回到動詞前面。'),
      step(`動詞寫成 **${finite(r)}**，合起來是 **${ans}**`, be(r) ? 'be 跟著主詞和時間。' : `${aux(r)} 拿掉以後，時間和單複數回到動詞上。`, 'verb-forms'),
    ];
  },
  judge(r, c) {
    const s = normalizeText(c);
    const lead = (r.wh === 'if' ? ['if', 'whether'] : [r.wh]).find((w) => s.startsWith(`${normalizeText(w)} ${normalizeText(r.subj)} `));
    if (lead === undefined) return false;
    const after = s.slice(lead.length + r.subj.length + 2);
    const rest = normalizeText(r.rest);
    if (rest !== '' && !after.endsWith(` ${rest}`)) return false;
    const v = rest === '' ? after : after.slice(0, -rest.length - 1);
    if (r.base === 'be') return (r.time === 'past' ? (r.num === 'pl' ? v === 'were' : v === 'was') : r.num === 'pl' ? v === 'are' : v === 'is');
    return isVp(v, r.base, r.time, r.num);
  },
};
export const NOUN_CLAUSE: readonly GeneratorSpec[] = [
  ...families(inside, { 'pick-clause': 'pick', 'fill-clause': 'fill', 'right-sentence': 'sentence' }),
  ...clozeFamilies('noun-clause', 'noun-clause-words', { 'pick-word': 'pick' }, {
    ask: '選出最適合填進空格的字。',
    look: '先看空格後面的句子完不完整：少了主詞、受詞，還是什麼都不缺？',
    rule: '再看意思：是一件確定的事、不確定「是不是」，還是在說「……的東西」？',
    first: (r) => `看空格後面：${r.s.split('___')[1]!.trim()}`,
  }),
];
