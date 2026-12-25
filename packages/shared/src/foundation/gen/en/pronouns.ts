/** f.en.pronouns 人稱代名詞五種形式：主格、受格、所有格、所有代名詞、反身代名詞。 */
import { normalizeText } from '../../grade';
import type { DraftOption, GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, BLANK, cap, en, families, step, type Core } from './kit';

type Role = 'subj' | 'obj' | 'poss' | 'mine' | 'self';
type Who = 'I' | 'you' | 'he' | 'she' | 'we' | 'they';
/** 每人一列，照 Role 的順序。 */
const FORMS: Record<Who, [string, string, string, string, string]> = {
  I: ['I', 'me', 'my', 'mine', 'myself'],
  you: ['you', 'you', 'your', 'yours', 'yourself'],
  he: ['he', 'him', 'his', 'his', 'himself'],
  she: ['she', 'her', 'her', 'hers', 'herself'],
  we: ['we', 'us', 'our', 'ours', 'ourselves'],
  they: ['they', 'them', 'their', 'theirs', 'themselves'],
};
const ROLES: Role[] = ['subj', 'obj', 'poss', 'mine', 'self'];
const ROLE_ZH: Record<Role, string> = { subj: '主格（做動作的人）', obj: '受格（接在動詞或介系詞後面）', poss: '所有格（後面還有名詞）', mine: '所有代名詞（後面沒有名詞，自己就代表「誰的東西」）', self: '反身代名詞（做動作的人和受到動作的人相同）' };
const WHO_ZH: Record<Who, string> = { I: '我', you: '你', he: '他', she: '她', we: '我們', they: '他們' };
interface Row extends TableRow {
  lv: ItemLevel;
  role: Role;
  /** 空格寫 ___；{S} 是主詞（反身用）。 */
  s: string;
  /** 這個句框可以放哪些人。 */
  who: string;
  clue: string;
}
interface P {
  row: Row;
  who: Who;
}
const form = (w: Who, r: Role): string => FORMS[w][ROLES.indexOf(r)]!;
/** 字 → 它可以是誰的哪一種形式；judge 專用（照字查，不照人查）。 */
const WORDS: Record<string, string> = {
  i: 'I:subj', me: 'I:obj', my: 'I:poss', mine: 'I:mine', myself: 'I:self',
  you: 'you:subj you:obj', your: 'you:poss', yours: 'you:mine', yourself: 'you:self',
  he: 'he:subj', him: 'he:obj', his: 'he:poss he:mine', himself: 'he:self',
  she: 'she:subj', her: 'she:obj she:poss', hers: 'she:mine', herself: 'she:self',
  we: 'we:subj', us: 'we:obj', our: 'we:poss', ours: 'we:mine', ourselves: 'we:self',
  they: 'they:subj', them: 'they:obj', their: 'they:poss', theirs: 'they:mine', themselves: 'they:self',
};
const MISS: Record<Role, string> = { subj: '要放在動詞前面，是做動作的人', obj: '要接在動詞或介系詞後面', poss: '後面一定還要有名詞', mine: '說的是「誰的東西」', self: '表示自己對自己做' };
const core: Core<P, Row> = {
  skill: en('pronouns'),
  table: 'pronoun-frames',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level));
    return { row, who: r.pick(row.who.split(' ') as Who[]) };
  },
  fallback(level, rows) {
    const row = rows.find((x) => x.lv === level)!;
    return { row, who: row.who.split(' ')[0] as Who };
  },
  frame: ({ row, who }) => cap(row.s.replace('___', BLANK).replace('{S}', form(who, 'subj'))),
  cue: ({ who }) => form(who, 'subj'),
  ask: ({ who, row }, how) => (how === 'fill' ? `把括號裡的代名詞改成正確的形式（有的不用變），只填一個字${row.role === 'self' ? '（空格和主詞是同一個人）' : ''}。` : how === 'pick' ? `選出最適合填進空格的字，說的是「${WHO_ZH[who]}」${row.role === 'self' ? '，和主詞是同一個人' : ''}。` : undefined),
  right: ({ row, who }) => ({ text: form(who, row.role), note: `${row.clue}要用${ROLE_ZH[row.role]}。` }),
  wrong({ row, who }, how) {
    const first: Record<Role, Role[]> = { subj: ['obj', 'poss', 'self', 'mine'], obj: ['subj', 'poss', 'mine'], poss: ['mine', 'obj', 'subj', 'self'], mine: ['poss', 'obj', 'self', 'subj'], self: ['obj', 'mine', 'poss', 'subj'] };
    const mistake = row.role === 'self' ? [bad(who === 'he' ? 'hisself' : who === 'they' ? 'theirselves' : who === 'we' ? 'ourself' : `${form(who, 'subj')}self`, '沒有這個字，反身代名詞的拼法要整個記。')] : row.role === 'mine' ? [bad(`${form(who, 'mine')}'s`, '所有代名詞已經有「的」，不再加 \'s。')] : [];
    // 「哪一句正確」沒有中文說明是誰，所以文法上也通的字都不放：
    // 「她看著她」（另一個人）、「他看著他的」、「請坐在我的旁邊」（指座位）、「我的車很舊，但是她很新」。
    const loose = (x: Role): boolean => (row.role === 'mine' && x === 'self') || (how === 'sentence' && ((row.role === 'mine' && x === 'subj') || (row.role === 'self' && (x === 'mine' || (x === 'obj' && who !== 'I' && who !== 'we') || (x === 'poss' && (who === 'he' || who === 'she')))) || (row.role === 'obj' && (x === 'mine' || (x === 'poss' && who === 'he')))));
    const roles = first[row.role].filter((x) => !loose(x));
    const selves = row.role === 'self' && (who === 'he' || who === 'she') ? [bad(`${form(who, 'obj')}selves`, '-selves 只用在不只一個人；這裡是一個人。')] : [];
    const short = row.role === 'obj' ? [bad(who === 'I' ? "I'm" : who === 'he' || who === 'she' ? `${form(who, 'subj')}'s` : `${form(who, 'subj')}'re`, '這是代名詞加 be 的縮寫，後面還要接別的字。')] : [];
    const miss = (x: Role): DraftOption => bad(form(who, x), `${form(who, x)} ${form(who, x) === 'his' ? '是「他的」或「他的東西」' : MISS[x]}，這裡${row.clue}`.replace(/，$/, '。'));
    const last = row.role === 'mine' || (row.role === 'obj' && how === 'sentence') ? [miss('self')] : [];
    return [...roles.map(miss), ...mistake, ...selves, ...short, ...last];
  },
  hints: ({ row }) => ['看空格的位置：在動詞前面、動詞或介系詞後面，還是名詞前面？', '如果空格後面緊接名詞，要用能放在名詞前面的那一種；後面沒有名詞，再看是不是要代表「誰的東西」。', `${row.clue}該用哪一種形式？`],
  steps: ({ row, who }) => [step(`看位置：${row.clue.replace(/，$/, '')}`, '代名詞的形式由它在句子裡的位置決定。'), step(`用${ROLE_ZH[row.role]}，「${WHO_ZH[who]}」寫成 **${form(who, row.role)}**`, `整列是 ${[...new Set(FORMS[who])].join('、')}。`)],
  judge: ({ row, who }, c) => (WORDS[normalizeText(c)] ?? '').split(' ').includes(`${who}:${row.role}`),
};
export const PRONOUNS: readonly GeneratorSpec[] = families(core, { 'pick-form': 'pick', 'fill-form': 'fill', 'right-sentence': 'sentence' });
