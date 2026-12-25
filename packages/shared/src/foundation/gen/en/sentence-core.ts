/**
 * f.en.sentence-core 找主詞與動詞。句子用「~」標出句首的時間地點，用「|」切開主詞和述語。
 * 題目用 head、verb 兩欄；judge 用切開的位置和干擾字清單判斷，兩邊寫法不同，會互相抓錯。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, en, step } from './kit';

interface Row extends TableRow {
  lv: ItemLevel;
  s: string;
  head: string;
  verb: string;
  /** 「字:類別」，見 WHY。 */
  others: string;
}
/** 干擾字為什麼不是主詞、不是主要動詞。 */
const WHY: Record<string, { noun: string; verb: string }> = {
  p: { noun: '它接在介系詞後面，只是補充說明', verb: '它是介系詞後面的名詞' },
  o: { noun: '它是動詞後面的受詞，是被做的一方', verb: '它是名詞，當受詞' },
  q: { noun: '它在動詞後面，用來補充說明主詞', verb: '它是名詞，用來補充說明主詞' },
  t: { noun: '它說的是時間', verb: '它說的是時間' },
  a: { noun: '它是形容詞，說明後面的名詞', verb: '它是形容詞，不會隨時間變化' },
  r: { noun: '它是副詞，說明動作', verb: '它是副詞，說明動作是怎麼做的' },
  w: { noun: '它是介系詞，後面要接名詞', verb: '它是介系詞，不是動作' },
  m: { noun: '它說明是誰的，後面那個名詞才是重點', verb: '它說明是誰的，不是動作' },
  u: { noun: '它說明數量，後面那個名詞才是重點', verb: '它說明數量，不是動作' },
  i: { noun: '它前面有 to，是另一個動作，不是主詞', verb: '前面有 to 的動詞不會隨主詞和時間變化，不能當主要動詞' },
  g: { noun: '它是 -ing，用來說明前面的名詞', verb: '單獨的 -ing 前面沒有 be，只能說明名詞，不能當主要動詞' },
  h: { noun: '它接在動詞後面，說明繼續做的事', verb: '真正隨主詞變化的是前面那個動詞，它只是接在後面' },
  e: { noun: '它是過去分詞，用來說明前面的名詞', verb: '這裡是過去分詞，意思是「被……的」，只說明前面的名詞' },
  c: { noun: '它是子句裡的動詞', verb: '它是子句裡的動詞；子句只負責說明前面的名詞' },
  z: { noun: '它是子句裡的主詞，不是整句的主詞', verb: '它是子句裡的名詞' },
};
const clean = (s: string): string => s.replace(/ [~|] /g, ' ');
const subjectPart = (s: string): string => s.split(' | ')[0]!.split(' ~ ').at(-1)!;
const others = (row: Row): Array<{ w: string; k: string }> => row.others.split(' ').map((x) => ({ w: x.split(':')[0]!, k: x.split(':')[1]! }));

const find = (what: 'verb' | 'noun'): GeneratorSpec =>
  defineGenerator<Row, Row>({
    skill: en('sentence-core'),
    family: what === 'verb' ? 'find-verb' : 'find-subject',
    version: what === 'verb' ? 3 : 1,
    source: 'table',
    table: 'core-sentences',
    draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
    fallback: (level, rows) => rows.find((x) => x.lv === level)!,
    build(row, level) {
      const verb = what === 'verb';
      const subj = subjectPart(row.s);
      const lead = row.s.includes(' ~ ') ? row.s.split(' ~ ')[0]!.replace(/,$/, '') : null;
      // 動詞題把最像動詞的干擾字排前面；主詞題把名詞排前面。
      const rank = verb ? 'cegihprotqzaumw' : 'poztqhigceamuwr';
      const list = others(row).sort((a, b) => rank.indexOf(a.k) - rank.indexOf(b.k));
      return {
        kind: 'single',
        stem: `${verb ? '整個句子的**主要動詞**是哪一個字？' : '整個句子的**主詞**，最核心的是哪一個字？'}\n\n${clean(row.s)}`,
        lang: 'en',
        correct: verb ? { text: row.verb, note: `它說出 ${row.head} 做什麼或怎麼樣，形式會跟著時間和主詞變。` } : { text: row.head, note: `動詞 ${row.verb} 說的就是它；其他字只是說明是哪一個。` },
        wrong: [...list.slice(0, 2).map(({ w, k }) => bad(w, `${WHY[k]![what]}。`)), verb ? bad(row.head, '它是主詞，是名詞的位置。') : bad(row.verb, '它是主要動詞，不是主詞。'), ...list.slice(2).map(({ w, k }) => bad(w, `${WHY[k]![what]}。`))],
        hints: verb
          ? ['先找主詞，再問：它做了什麼？它怎麼樣？', '遇到 to 加動詞、單獨的 -ing，或 who、that 後面的動詞，先放一邊。', lead ? `句首的 ${lead} 是時間或地點，先蓋起來再找。` : `整個主詞是「${subj}」，看它後面。`]
          : ['先找主要動詞，再問：是誰、是什麼做的？', '把介系詞帶的那一串、who 或 that 帶的那一串蓋起來。', lead ? `句首的 ${lead} 只說時間或地點，不是主詞。` : `動詞是 ${row.verb}，它說的是誰？`],
        steps: [
          ...(lead ? [step(`先蓋住句首的 **${lead}**`, '它只說時間或地點。')] : []),
          step(`主詞的整段是 **${subj}**`, '從這一段到動詞前面，說的都是同一個人或東西。'),
          verb ? step(`這一段後面的第一個動詞是 **${row.verb}**`, '它說出主詞做什麼或怎麼樣，而且不在 who、that 帶的那一串裡，所以是整句的主要動詞。') : step(`這一段的核心是 **${row.head}**`, '其他字都在說明它，拿掉它就不知道在說誰。'),
        ],
        seconds: [25, 35, 45][level - 1]!,
      };
    },
    judge(row, c) {
      if (what === 'verb') return row.s.split(' | ')[1]!.split(/[ .]/)[0] === c;
      return subjectPart(row.s).split(' ').includes(c) && !others(row).some((x) => x.w === c);
    },
  });
export const SENTENCE_CORE: readonly GeneratorSpec[] = [find('verb'), find('noun')];
