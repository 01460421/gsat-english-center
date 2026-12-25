/** f.en.conditional-real 真的可能發生的條件句；f.en.subjunctive 和事實相反的假設。 */
import { normalizeText } from '../../grade';
import type { DraftOption, GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';
import { isVp, verb, vp, type Num, type Verb } from './verbs';

interface Row extends TableRow {
  /** 條件的主詞、單複數、動詞、其餘。 */
  as: string;
  an: Num;
  ab: string;
  ar: string;
  /** 結果的主詞、單複數、動詞、其餘。 */
  bs: string;
  bn: Num;
  bb: string;
  br: string;
}
interface P {
  row: Row;
  slot: 'if' | 'main';
  mainFirst: boolean;
}
const beNow = (n: Num): string => (n === 'pl' ? 'are' : 'is');
const now = (b: string, n: Num): string => (b === 'be' ? beNow(n) : vp(b, 'present', n));
const will = (b: string): string => `will ${b}`;
const beForms: Verb = { base: 'be', s: 'is', past: 'was', pp: 'been', ing: 'being', zh: '是' };
const forms = (b: string): Verb => (b === 'be' ? beForms : verb(b));
const real: Core<P, Row> = {
  skill: en('conditional-real'),
  table: 'real-conditions',
  draw: (r, level, rows) => ({ row: r.pick(rows), slot: level === 1 ? 'if' : r.next() < 0.5 ? 'if' : 'main', mainFirst: level === 3 }),
  fallback: (level, rows) => ({ row: rows[0]!, slot: 'if', mainFirst: level === 3 }),
  frame({ row, slot, mainFirst }) {
    // 結果放前面時，名字先出現在結果那一邊，if 後面才用代名詞。
    const swap = mainFirst && /^(he|she)$/.test(row.bs);
    const a = `${swap ? row.bs : row.as} ${slot === 'if' ? BLANK : now(row.ab, row.an)} ${row.ar}`;
    const b = `${swap ? row.as : row.bs} ${slot === 'main' ? BLANK : will(row.bb)} ${row.br}`;
    return mainFirst ? `${cap(b)} if ${a}.` : `If ${a}, ${b}.`;
  },
  cue: ({ row, slot }) => (slot === 'if' ? row.ab : row.bb),
  ask: ({ slot }, how) => (how === 'sentence' ? undefined : `${how === 'fill' ? '把括號裡的動詞改成正確的形式' : '選出最適合填進空格的字'}，說一件可能發生的事${slot === 'main' ? '（結果用 will）' : ''}。`),
  right: ({ row, slot }) => (slot === 'if' ? { text: now(row.ab, row.an), note: 'if 後面說的雖然是以後的事，動詞用現在式。' } : { text: will(row.bb), note: '另一邊說「那就會怎樣」，用 will 加原形。' }),
  wrong({ row, slot }) {
    if (slot === 'if') {
      const v = forms(row.ab);
      const other: Num = row.an === 'pl' ? 'sg' : 'pl';
      return [bad(will(row.ab), 'if 後面不用 will；以後的事也用現在式表示。', 'conjunctions'), bad(now(row.ab, other), `主詞 ${row.as} 是${row.an === 'pl' ? '複數' : '單數'}，形式不對。`, 'verb-forms'), bad(v.ing, '前面少了 be，不能單獨當動詞。', 'tense-basic'), bad(`would ${row.ab}`, 'if 後面不用 would。')];
    }
    const v = forms(row.bb);
    return [bad(row.bb === 'be' ? 'be' : v.past, row.bb === 'be' ? '少了 will。' : '說的是以後的結果，不用過去式。', 'tense-basic'), bad(`will ${v.s}`, 'will 後面一律用原形。', 'verb-forms'), bad(`will ${v.ing}`, 'will 後面不能直接接 -ing。', 'tense-basic'), bad(`will ${v.past}`, 'will 後面不用過去式。', 'verb-forms')];
  },
  hints: ({ slot, row }) => ['先分清楚哪一邊是條件、哪一邊是結果：if 帶的是條件。', '條件那一邊用現在式，結果那一邊才用未來的說法。', slot === 'if' ? `空格在 if 這一邊，主詞是 ${row.as}。` : '空格在結果這一邊，不在 if 後面。'],
  steps(p) {
    const { row, slot } = p;
    const ans = slot === 'if' ? now(row.ab, row.an) : will(row.bb);
    return [step(slot === 'if' ? '空格在 **if** 帶的那一邊，是條件' : '空格在沒有 if 的那一邊，是結果', '兩邊的動詞寫法不同，要先分邊。', 'conjunctions'), step(slot === 'if' ? `條件用現在式，主詞是 ${row.as}：**${ans}**` : `結果用 will 加原形：**${ans}**`, slot === 'if' ? '說的是以後，寫的是現在式。' : '那件事發生了，才會有這個結果。', 'verb-forms')];
  },
  judge({ row, slot }, c) {
    const w = normalizeText(c);
    if (slot === 'main') return row.bb === 'be' ? w === 'will be' : isVp(w, row.bb, 'future', row.bn);
    return row.ab === 'be' ? w === (row.an === 'pl' ? 'are' : 'is') : isVp(w, row.ab, 'present', row.an);
  },
};
export const CONDITIONAL_REAL: readonly GeneratorSpec[] = families(real, { 'pick-form': 'pick', 'fill-form': 'fill', 'right-sentence': 'sentence' });

interface UnRow extends TableRow {
  lv: ItemLevel;
  /** now 現在的事實相反；past 過去的事實相反；wish-now、wish-past 是 wish 句。 */
  kind: 'now' | 'past' | 'wish-now' | 'wish-past';
  /** 事實（中文），寫在題目上，讓時間只有一種讀法。 */
  fact: string;
  as: string;
  ab: string;
  ar: string;
  /** wish 句沒有結果，寫 -。 */
  bs: string;
  bb: string;
  br: string;
}
interface Q {
  row: UnRow;
  slot: 'if' | 'main';
}
const isPast = (r: UnRow): boolean => r.kind.endsWith('past');
const isWish = (r: UnRow): boolean => r.kind.startsWith('wish');
const condForm = (r: UnRow): string => (isPast(r) ? `had ${forms(r.ab).pp}` : r.ab === 'be' ? 'were' : forms(r.ab).past);
const mainForm = (r: UnRow): string => (isPast(r) ? `would have ${forms(r.bb).pp}` : `would ${r.bb}`);
const plain = (as: string): boolean => /^(I|we|they|you)$/.test(as);
const presentOf = (as: string, b: string): string => (b === 'be' ? (as === 'I' ? 'am' : plain(as) ? 'are' : 'is') : plain(as) ? b : forms(b).s);
const unreal: Core<Q, UnRow> = {
  skill: en('subjunctive'),
  table: 'unreal-conditions',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level));
    return { row, slot: isWish(row) || r.next() < 0.5 ? 'if' : 'main' };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.lv === level)!, slot: 'if' }),
  frame({ row, slot }) {
    const a = `${row.as} ${slot === 'if' ? BLANK : condForm(row)} ${row.ar}`;
    if (isWish(row)) return `I wish ${a}.`;
    return `If ${a}, ${row.bs} ${slot === 'main' ? BLANK : mainForm(row)} ${row.br}.`;
  },
  cue: ({ row, slot }) => (slot === 'if' ? row.ab : row.bb),
  ask: ({ row }, how) => `事實：${row.fact}\n${how === 'sentence' ? '要說「如果不是這樣就好了」或「如果不是這樣，就會……」，哪一句的寫法正確？' : how === 'fill' ? '用括號裡的動詞，寫出和事實相反的說法。' : '選出最適合填進空格的字，說出和事實相反的情形。'}`,
  right({ row, slot }) {
    const past = isPast(row);
    if (slot === 'main') return { text: mainForm(row), note: past ? '和過去的事實相反，結果用 would have 加過去分詞。' : '和現在的事實相反，結果用 would 加原形。' };
    return { text: condForm(row), note: past ? '和過去的事實相反，用 had 加過去分詞。' : row.ab === 'be' ? '和現在的事實相反，be 用 were。' : '和現在的事實相反，動詞往過去退一步，用過去式。' };
  },
  wrong({ row, slot }) {
    const past = isPast(row);
    const list: DraftOption[] = [];
    if (slot === 'if') {
      const v = forms(row.ab);
      if (past) list.push(bad(row.ab === 'be' ? 'were' : v.past, '這是和「現在」的事實相反；事情在過去，還要再往前退一步。'), bad(`would have ${v.pp}`, `${isWish(row) ? '希望過去不是那樣' : 'if 這一邊'}用 had 加過去分詞，would have 放在結果那一邊。`), bad(`${plain(row.as) ? 'have' : 'has'} ${v.pp}`, '現在完成式表示到現在為止的事實，不表示假設。', 'tense-perfect'), bad(`had ${v.base}`, 'had 後面要用過去分詞。', 'verb-forms'));
      else list.push(bad(presentOf(row.as, row.ab), '現在式說的是事實或真的可能；和事實相反時要退一步。', 'conditional-real'), bad(`would ${v.base}`, isWish(row) ? 'I wish 後面說現在的狀況，用過去式。' : 'would 放在結果那一邊，不放在 if 後面。'), bad(`will ${v.base}`, 'will 說的是真的會發生的事。', 'conditional-real'), ...(row.ab === 'be' ? [bad('was', '口語聽得到 was，考試和正式寫法用 were。')] : []));
      return list;
    }
    const v = forms(row.bb);
    if (past) return [bad(`would ${v.base}`, '這是現在的結果；事情在過去，要用 would have 加過去分詞。'), bad(`will have ${v.pp}`, 'will 說的是真的會發生的事，和事實相反要用 would。', 'conditional-real'), bad(`would have ${v.base}`, 'would have 後面要用過去分詞。', 'verb-forms'), bad(`had ${v.pp}`, 'had 放在 if 那一邊，結果這一邊要有 would。')];
    return [bad(`will ${v.base}`, 'will 說的是真的會發生的事，和事實相反要用 would。', 'conditional-real'), bad(`would ${v.past}`, 'would 後面用原形。', 'verb-forms'), bad(row.bb === 'be' ? 'were' : v.past, '結果這一邊要有 would。'), bad(`would ${v.ing}`, 'would 後面用原形。', 'verb-forms')];
  },
  hints: ({ row, slot }) => ['先看題目給的事實：它說的是現在，還是過去已經發生的事？', '說和事實相反的事，動詞的時間要比實際往前退一步。', isWish(row) ? `事實在${isPast(row) ? '過去' : '現在'}，I wish 後面的動詞退一步是什麼？` : `事實在${isPast(row) ? '過去' : '現在'}；空格在${slot === 'if' ? ' if 這一邊' : '結果這一邊，要有「就會」的意思'}。`],
  steps({ row, slot }) {
    const { text, note } = this.right({ row, slot });
    return [step(`事實在**${isPast(row) ? '過去' : '現在'}**：${row.fact}`, '先決定要和哪一個時間的事實相反。'), step(`${slot === 'if' ? (isWish(row) ? 'I wish 後面' : 'if 這一邊') : '結果這一邊'}寫 **${text}**`, note, 'verb-forms')];
  },
  judge({ row, slot }, c) {
    const w = normalizeText(c).split(' ');
    const last = w.pop()!;
    const lead = w.join(' ');
    const v = forms(slot === 'if' ? row.ab : row.bb);
    const want = { 'if,false': ['', v.base === 'be' ? 'were' : v.past], 'if,true': ['had', v.pp], 'main,false': ['would', v.base], 'main,true': ['would have', v.pp] }[`${slot},${row.kind === 'past' || row.kind === 'wish-past'}`]!;
    return lead === want[0] && last === want[1];
  },
};
export const SUBJUNCTIVE: readonly GeneratorSpec[] = families(unreal, { 'pick-form': 'pick', 'fill-form': 'fill', 'right-sentence': 'sentence' });
