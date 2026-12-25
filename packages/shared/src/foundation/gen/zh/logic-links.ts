/** f.zh.logic-links 關聯詞與句子的邏輯。句子與每個錯誤關聯詞的理由都寫在表裡。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { fill, option, pickRows, plainText as plain } from './util';

const SKILL = sid('f.zh.logic-links');
const RELATIONS = {
  因果: '前面是原因，後面是結果（或倒過來）',
  轉折: '後面和前面相反，或出乎意料',
  假設: '先設想一種情形，再說會怎樣',
  條件: '說明有沒有某個條件，結果會不會成立',
  遞進: '後面比前面更進一層，或再加一件',
  選擇: '在幾件事裡比較，選其中一個',
  目的: '做一件事，是為了達成或避免另一件',
  讓步: '就算到了那種地步，結果也不變',
  承接: '照先後順序，一件接一件',
} as const;
type Relation = keyof typeof RELATIONS;
/** 意思靠得近，不放在同一題當選項。 */
const NEAR: ReadonlyArray<readonly [Relation, Relation]> = [
  ['讓步', '轉折'],
  ['讓步', '假設'],
  ['讓步', '條件'],
  ['條件', '假設'],
  ['承接', '因果'],
  ['目的', '因果'],
  ['承接', '遞進'],
];
const near = (a: Relation, b: Relation): boolean => NEAR.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
export interface LinkRow extends TableRow {
  tier: 1 | 2;
  relation: Relation;
  sentence: string;
  link: string;
  wrong: { link: string; why: string }[];
  why: string;
}
const whole = (x: LinkRow, link = x.link): string => fill(x.sentence, link);

interface PickLink {
  target: LinkRow;
  others: { row: LinkRow; k: number }[];
  /** 表裡每一句填好以後的樣子。 */
  goods: string[];
}
const pickLink = defineGenerator<PickLink, LinkRow>({
  skill: SKILL,
  family: 'pick-link',
  version: 1,
  source: 'table',
  table: 'link-frames',
  draw(r, level, rows) {
    const goods = rows.map((x) => whole(x));
    if (level < 3) return { target: r.pick(rows.filter((x) => x.tier === level)), others: [], goods };
    const target = r.pick(rows);
    const list = pickRows(r, rows, 3, [target]);
    return list && { target, others: list.map((row) => ({ row, k: r.int(0, 2) })), goods };
  },
  fallback(_level, rows) {
    return { target: rows[0]!, others: [], goods: rows.map((x) => whole(x)) };
  },
  build(p, level) {
    const { target: t, others } = p;
    if (others.length === 0) {
      return {
        kind: 'single',
        stem: `空格填哪一個關聯詞最通順？\n\n${t.sentence}`,
        correct: { text: t.link, note: t.why },
        wrong: t.wrong.map((w) => option(w.link, w.why, 'logic')),
        hints: ['先不要看選項，把前後兩件事各說一次。', '想三件事：有沒有相反？有沒有因果？有沒有更進一層？', `這一句是「${t.relation}」的關係。`],
        steps: [
          { do: `前後的關係是「${t.relation}」`, why: t.why },
          { do: `所以填 **${t.link}**`, why: `唸一次：${plain(whole(t))}` },
        ],
        seconds: level === 1 ? 30 : 40,
      };
    }
    return {
      kind: 'single',
      stem: '下面哪一句的關聯詞用得**正確**？',
      correct: { text: plain(whole(t)), note: t.why },
      wrong: others.map(({ row, k }) => option(plain(whole(row, row.wrong[k]!.link)), `${row.wrong[k]!.why}要改成「${row.link}」。`, 'logic')),
      hints: ['先把每一句的關聯詞遮住，只看兩件事。', '自己填一個關聯詞，再和句子裡的比較。', `先看這一句：「${plain(whole(others[0]!.row, others[0]!.row.wrong[others[0]!.k]!.link))}」${others[0]!.row.wrong[others[0]!.k]!.why}`],
      steps: [...others.map(({ row }) => ({ do: `要用「${row.link}」：${plain(whole(row))}`, why: row.why })), { do: `正確的是 **${plain(whole(t))}**`, why: t.why }],
      seconds: 70,
    };
  },
  judge(p, candidate) {
    if (p.others.length === 0) return p.goods.includes(fill(p.target.sentence, candidate));
    return p.goods.some((g) => plain(g) === candidate);
  },
});

interface Rel {
  mode: 'name' | 'which' | 'same';
  target: LinkRow;
  answer: LinkRow;
  others: LinkRow[];
  names: Relation[];
  /** 句子 → 關係（judge 用）。 */
  truth: Record<string, Relation>;
}
const label = (k: Relation): string => `${k}：${RELATIONS[k]}`;
const relation = defineGenerator<Rel, LinkRow>({
  skill: SKILL,
  family: 'relation',
  version: 1,
  source: 'table',
  table: 'link-frames',
  draw(r, level, rows) {
    const target = r.pick(level === 1 ? rows.filter((x) => x.tier === 1) : rows);
    const truth = Object.fromEntries(rows.map((x) => [plain(whole(x)), x.relation]));
    if (level === 1) {
      const names: Relation[] = [];
      for (const k of r.shuffle(Object.keys(RELATIONS) as Relation[])) if (names.length < 3 && k !== target.relation && !near(k, target.relation)) names.push(k);
      return { mode: 'name', target, answer: target, others: [], names, truth };
    }
    const mates = rows.filter((x) => x.id !== target.id && x.relation === target.relation);
    const answer = level === 2 ? target : mates.length > 0 ? r.pick(mates) : null;
    if (!answer) return null;
    const others = pickRows(r, rows, 3, [target, answer], (x, got) => x.relation !== target.relation && !near(x.relation, target.relation) && !got.some((g) => g.relation === x.relation));
    return others && { mode: level === 2 ? 'which' : 'same', target, answer, others, names: [], truth };
  },
  fallback(_level, rows) {
    const target = rows[0]!;
    const names = (Object.keys(RELATIONS) as Relation[]).filter((k) => k !== target.relation && !near(k, target.relation)).slice(0, 3);
    return { mode: 'name', target, answer: target, others: [], names, truth: { [plain(whole(target))]: target.relation } };
  },
  build(p) {
    const { target: t, answer: a, others } = p;
    if (p.mode === 'name') {
      return {
        kind: 'single',
        stem: `這一句前後兩件事是什麼關係？\n\n${whole(t)}`,
        correct: { text: label(t.relation), note: t.why },
        wrong: p.names.map((k) => option(label(k), `這一句不是「${k}」。${t.why}`, 'logic')),
        hints: ['把句子拆成兩件事，各說一次。', '看粗體的關聯詞：它通常用在什麼時候？', `想一想：${t.why}`],
        steps: [
          { do: `關聯詞是「${t.link}」`, why: '它告訴你兩件事怎麼連起來。' },
          { do: `所以是 **${label(t.relation)}**`, why: t.why },
        ],
        seconds: 35,
      };
    }
    return {
      kind: 'single',
      stem: p.mode === 'which' ? `下面哪一句是「${t.relation}」的關係（${RELATIONS[t.relation]}）？` : `下面哪一句前後的關係，和這一句相同？\n\n${whole(t)}`,
      correct: { text: plain(whole(a)), note: `「${a.link}」：${a.why}` },
      wrong: others.map((o) => option(plain(whole(o)), `這是「${o.relation}」：${o.why}`, 'logic')),
      hints: ['先分別說出每一句的兩件事。', '不要只找相同的詞；不同的關聯詞可以表示同一種關係。', p.mode === 'which' ? `先刪一句：「${plain(whole(others[0]!))}」是${others[0]!.relation}。` : `題目這一句是「${t.relation}」：${RELATIONS[t.relation]}。`],
      steps: [
        ...(p.mode === 'same' ? [{ do: `題目這一句是「${t.relation}」`, why: t.why }] : []),
        ...others.map((o) => ({ do: `「${o.link}」這一句是「${o.relation}」`, why: o.why })),
        { do: `所以是 **${plain(whole(a))}**`, why: a.why },
      ],
      seconds: p.mode === 'which' ? 50 : 65,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'name') return candidate.split('：')[0] === p.truth[plain(whole(p.target))];
    return p.truth[candidate] === p.target.relation;
  },
});

export const LOGIC_LINKS: readonly GeneratorSpec[] = [pickLink, relation];
