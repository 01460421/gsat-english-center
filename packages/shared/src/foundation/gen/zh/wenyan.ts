/** f.zh.wy-content 文言實詞、f.zh.wy-function 文言虛詞。句子逐句對過原文，意思與用法寫在表裡。 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { clash, option, pickRows, safeHint } from './util';

interface Line extends TableRow {
  word: string;
  /** 要考的字用 ** 標出來。 */
  line: string;
  from: string;
  gloss: string;
}
/** 去掉粗體，用來判斷是不是同一句。 */
const plain = (x: Line): string => x.line.replaceAll('**', '');
const cite = (x: Line): string => `${x.line}（${x.from}）`;
const sameLine = (a: Line, b: Line): boolean => plain(a) === plain(b);
const usable = (x: Line, got: readonly Line[]): boolean => !got.some((g) => sameLine(g, x));

// ───────────────────────── 實詞 ─────────────────────────
const CONTENT = sid('f.zh.wy-content');
export interface ContentRow extends Line {
  sense: string;
  wrong: { text: string; why: string }[];
}
const explain = (x: ContentRow, s: string): string => `${x.line}——「${x.word}」是「${s}」`;
interface Sense {
  mode: 'sense' | 'bad';
  target: ContentRow;
  others: ContentRow[];
  k: number;
  truth: Record<string, string>;
}
const lonely = (rows: readonly ContentRow[]): ContentRow[] => rows.filter((x) => !rows.some((y) => y.id !== x.id && y.word === x.word));
const many = (rows: readonly ContentRow[]): ContentRow[] => rows.filter((x) => rows.some((y) => y.id !== x.id && y.word === x.word && y.sense !== x.sense));
const senses = (rows: readonly ContentRow[]): Record<string, string> => Object.fromEntries(rows.map((x) => [x.line, x.sense]));

const sense = defineGenerator<Sense, ContentRow>({
  skill: CONTENT,
  family: 'sense',
  version: 1,
  source: 'table',
  table: 'wy-content',
  draw(r, level, rows) {
    if (level < 3) return { mode: 'sense', target: r.pick(level === 1 ? lonely(rows) : many(rows)), others: [], k: 0, truth: senses(rows) };
    const target = r.pick(rows);
    const others = pickRows(r, rows, 3, [target], (x, got) => usable(x, [target, ...got]) && ![target, ...got].some((g) => g.word === x.word));
    return others && { mode: 'bad', target, others, k: r.int(0, 2), truth: senses(rows) };
  },
  fallback(_level, rows) {
    return { mode: 'sense', target: rows[0]!, others: [], k: 0, truth: senses(rows) };
  },
  build(p, level) {
    const { target: t, others } = p;
    if (p.mode === 'sense') {
      return {
        kind: 'single',
        stem: `句子裡的「${t.word}」是什麼意思？\n\n${cite(t)}`,
        correct: { text: t.sense, note: `這一句的意思是：${t.gloss}` },
        wrong: t.wrong.map((w) => option(w.text, w.why, 'word_meaning')),
        hints: ['先不要用現在的意思直接套，看它前後接了什麼。', '把每個意思放回句子，讀讀看通不通。', safeHint(t.sense, ...t.wrong.map((w) => `先刪掉「${w.text}」：${w.why}`), `看清楚「${t.word}」前面和後面各是什麼。`)],
        steps: [
          ...t.wrong.map((w) => ({ do: `「${w.text}」放回去不通`, why: w.why })),
          { do: `「${t.word}」是 **${t.sense}**`, why: `整句是：${t.gloss}` },
        ],
        seconds: level === 1 ? 35 : 45,
      };
    }
    const w = t.wrong[p.k]!;
    return {
      kind: 'single',
      stem: '下面哪一個解釋是**錯**的？',
      correct: { text: explain(t, w.text), note: `要解釋成「${t.sense}」。${w.why}` },
      wrong: others.map((o) => option(explain(o, o.sense), `解釋正確：${o.gloss}`, 'word_meaning')),
      hints: ['把每個解釋放回句子裡，讀一次整句。', '特別小心用現代的意思也好像讀得通的那一個。', `「${plain(others[0]!)}」的解釋是對的，可以先刪掉。`],
      steps: [...others.map((o) => ({ do: `「${plain(o)}」：解釋正確`, why: o.gloss })), { do: `錯的是：${explain(t, w.text)}`, why: `應該是「${t.sense}」：${t.gloss}` }],
      seconds: 80,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'sense') return p.truth[p.target.line] === candidate;
    const [line, rest] = candidate.split('——');
    return rest !== undefined && !rest.endsWith(`是「${p.truth[line!]}」`);
  },
});

interface Which {
  mode: 'right' | 'word' | 'pair';
  target: ContentRow;
  mate: ContentRow | null;
  others: { a: ContentRow; b: ContentRow | null; k: number }[];
  truth: Record<string, string>;
}
const pairOf = (a: Line, b: Line): string => `${a.line} ／ ${b.line}`;
const which = defineGenerator<Which, ContentRow>({
  skill: CONTENT,
  family: 'which-line',
  version: 1,
  source: 'table',
  table: 'wy-content',
  draw(r, level, rows) {
    const truth = senses(rows);
    if (level < 3) {
      const pool = level === 1 ? lonely(rows) : many(rows);
      const target = r.pick(pool);
      const list = pickRows(r, pool, 3, [target], (x, got) => usable(x, [target, ...got]) && ![target, ...got].some((g) => g.word === x.word));
      return list && { mode: 'right', target, mate: null, others: list.map((a) => ({ a, b: null, k: r.int(0, 2) })), truth };
    }
    const target = r.pick(rows);
    const mates = rows.filter((x) => !clash(x, target) && x.word === target.word && x.sense === target.sense && !sameLine(x, target));
    if (mates.length === 0) return null;
    const mate = r.pick(mates);
    const others: Which['others'] = [];
    for (const a of r.shuffle(rows)) {
      if (others.length === 3) break;
      if (a.word === target.word || others.some((o) => o.a.word === a.word)) continue;
      const bs = rows.filter((x) => x.word === a.word && x.sense !== a.sense && !clash(x, a) && !sameLine(x, a));
      if (bs.length > 0) others.push({ a, b: r.pick(bs), k: 0 });
    }
    return others.length < 3 ? null : { mode: 'pair', target, mate, others, truth };
  },
  fallback(_level, rows) {
    const pool = lonely(rows);
    return { mode: 'right', target: pool[0]!, mate: null, others: pool.slice(1, 4).map((a) => ({ a, b: null, k: 0 })), truth: senses(rows) };
  },
  build(p) {
    const { target: t, others } = p;
    if (p.mode !== 'pair') {
      return {
        kind: 'single',
        stem: '下面哪一個解釋是**正確**的？',
        correct: { text: explain(t, t.sense), note: `整句是：${t.gloss}` },
        wrong: others.map(({ a, k }) => option(explain(a, a.wrong[k]!.text), `應該是「${a.sense}」。${a.wrong[k]!.why}`, 'word_meaning')),
        hints: ['一句一句把解釋放回去，讀整句。', '看前後的字：它做的是什麼事？對象是什麼？', `先看「${plain(others[0]!.a)}」：${others[0]!.a.wrong[others[0]!.k]!.why}`],
        steps: [...others.map(({ a }) => ({ do: `「${plain(a)}」：「${a.word}」是「${a.sense}」`, why: a.gloss })), { do: `正確的是：${explain(t, t.sense)}`, why: t.gloss }],
        seconds: 70,
      };
    }
    const m = p.mate!;
    return {
      kind: 'single',
      stem: '下面哪一組，粗體的字意思**相同**？',
      correct: { text: pairOf(t, m), note: `都是「${t.sense}」。${t.gloss}${m.gloss}` },
      wrong: others.map(({ a, b }) => option(pairOf(a, b!), `前面是「${a.sense}」，後面是「${(b as ContentRow).sense}」。`, 'word_meaning')),
      hints: ['每一組先分別解釋兩句，再比較。', '同一個字在兩句裡，後面接的東西一樣嗎？', `先看「${others[0]!.a.word}」這一組：前面那一句是「${others[0]!.a.sense}」。`],
      steps: [...others.map(({ a, b }) => ({ do: `「${a.word}」：${a.sense}；${(b as ContentRow).sense}`, why: `${a.gloss}${b!.gloss}` })), { do: `相同的是：${pairOf(t, m)}`, why: `都是「${t.sense}」。` }],
      seconds: 90,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'pair') {
      const [a, b] = candidate.split(' ／ ');
      return p.truth[a!] !== undefined && p.truth[a!] === p.truth[b!];
    }
    const [line, rest] = candidate.split('——');
    return !!rest?.endsWith(`是「${p.truth[line!]}」`);
  },
});
export const WY_CONTENT: readonly GeneratorSpec[] = [sense, which];

// ───────────────────────── 虛詞 ─────────────────────────
const FUNCTION = sid('f.zh.wy-function');
/** 每種用法怎麼檢查。鍵和表裡的 word、use 相同。 */
const USES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  之: {
    '他、它（代詞）': '前面是動作，換成「他」或「它」讀得通',
    '的（接名詞）': '前後都是名詞或形容詞，換成「的」讀得通',
    '到、往': '後面接地點，換成「到」讀得通',
    '不必翻譯（放在主詞和動詞中間）': '前面是主詞，後面是動作，拿掉以後意思不變',
  },
  其: {
    '他的、它的': '後面接東西，換成「他的」讀得通',
    '那、那些': '後面接東西，換成「那」讀得通',
    '恐怕、大概（推測）': '句尾有「乎」，說話的人在猜測',
    '難道（反問）': '用問句表示相反的意思，換成「難道」讀得通',
    '還是、應該（商量）': '在提議或商量，換成「還是」讀得通',
  },
  而: {
    '卻、但是': '前後相反，換成「卻」讀得通',
    '而且、又': '前後是兩個同方向的特點，換成「而且」讀得通',
    '然後、就': '先做前面，再做後面，換成「然後」讀得通',
    '……地（說明動作的樣子）': '前面說明後面的動作是怎麼做的，像「慢慢地走」',
  },
  以: {
    '用、拿': '後面接工具、東西或憑藉，換成「用」讀得通',
    '因為（接原因）': '後面接原因，換成「因為」讀得通',
    '來（表示目的）': '前面做一件事，後面是目的，換成「來」讀得通',
    '認為（接看法）': '後面接一個看法，換成「認為」讀得通',
  },
  於: {
    '在（接地方或時代）': '後面接地方或時代，換成「在」讀得通',
    '比（比較）': '前面是形容詞，後面是比較的對象，換成「比」讀得通',
    '被（被動）': '後面是做這件事的人，換成「被」讀得通',
    '對、向': '後面是動作的對象，換成「對」或「向」讀得通',
    '從（起點）': '後面是起點或來源，換成「從」讀得通',
  },
  為: {
    '被（被動）': '後面是做這件事的人，換成「被」讀得通',
    '因為（接原因）': '後面接原因，換成「因為」讀得通',
    '替、給': '後面接人，再接替他做的事，換成「替」讀得通',
    '是（判斷）': '前後是同一件事物，換成「是」讀得通',
    '做（動作）': '當動作，換成「做」讀得通',
  },
};
export interface FunctionRow extends Line {
  use: string;
}
const testOf = (x: FunctionRow, use = x.use): string => USES[x.word]?.[use] ?? '';
/** 有些句子兩種都讀得通（例如「始於足下」：從、在），不拿來互相當錯的選項。 */
const NEAR_USES: ReadonlyArray<readonly [string, string]> = [
  ['他的、它的', '那、那些'],
  ['恐怕、大概（推測）', '難道（反問）'],
  ['在（接地方或時代）', '從（起點）'],
  ['因為（接原因）', '替、給'],
];
const wrongUses = (x: FunctionRow): string[] => Object.keys(USES[x.word]!).filter((k) => k !== x.use && !NEAR_USES.some((pair) => pair.includes(k) && pair.includes(x.use)));
const uses = (rows: readonly FunctionRow[]): Record<string, string> => Object.fromEntries(rows.map((x) => [x.line, x.use]));
/** 同一個字、不同用法、不同句子的列，用法也彼此不同。 */
function otherUses(r: Rand, rows: readonly FunctionRow[], t: FunctionRow, taken: readonly FunctionRow[] = []): FunctionRow[] | null {
  return pickRows(r, rows.filter((x) => x.word === t.word && x.use !== t.use), 3, [t, ...taken], (x, got) => usable(x, [t, ...taken, ...got]));
}
const claimUse = (x: FunctionRow, use: string): string => `${x.line}——「${use}」`;
interface Use {
  mode: 'use' | 'right';
  target: FunctionRow;
  others: FunctionRow[];
  names: string[];
  truth: Record<string, string>;
}
const use = defineGenerator<Use, FunctionRow>({
  skill: FUNCTION,
  family: 'use',
  version: 1,
  source: 'table',
  table: 'wy-function',
  draw(r, level, rows) {
    const target = r.pick(rows);
    const names = r.shuffle(wrongUses(target)).slice(0, 3);
    if (level < 3) return { mode: 'use', target, others: [], names, truth: uses(rows) };
    const others = otherUses(r, rows, target);
    if (!others) return null;
    return { mode: 'right', target, others, names: others.map((o) => r.pick(wrongUses(o))), truth: uses(rows) };
  },
  fallback(_level, rows) {
    const target = rows[0]!;
    return { mode: 'use', target, others: [], names: wrongUses(target).slice(0, 3), truth: uses(rows) };
  },
  build(p, level) {
    const { target: t, others, names } = p;
    if (p.mode === 'use') {
      return {
        kind: 'single',
        stem: `句子裡粗體的「${t.word}」是什麼用法？\n\n${cite(t)}${level === 1 ? `\n\n大意：${t.gloss}` : ''}`,
        correct: { text: t.use, note: `${testOf(t)}。整句是：${t.gloss}` },
        wrong: names.map((k) => option(k, `這種用法的樣子是：${testOf(t, k)}。放進這一句讀不通。`, 'grammar')),
        hints: ['先看這個字的前面和後面各是什麼：人、東西、地點，還是動作？', '把每種用法放回句子，讀讀看哪一個通。', level === 1 ? '對照大意，找出這個字變成了哪幾個字，或是不見了。' : `整句的大意是：${t.gloss}`],
        steps: [
          { do: `看前後：${plain(t)}`, why: `${testOf(t)}。` },
          { do: `所以是 **${t.use}**`, why: `整句是：${t.gloss}` },
        ],
        seconds: level === 1 ? 35 : 45,
      };
    }
    return {
      kind: 'single',
      stem: `下面哪一句，粗體的「${t.word}」解釋**正確**？`,
      correct: { text: claimUse(t, t.use), note: `${testOf(t)}。${t.gloss}` },
      wrong: others.map((o, i) => option(claimUse(o, names[i]!), `應該是「${o.use}」：${o.gloss}`, 'grammar')),
      hints: ['一句一句把解釋放回去讀。', '看後面接的是人、東西、地點，還是動作。', `先看「${plain(others[0]!)}」，大意是：${others[0]!.gloss}`],
      steps: [...others.map((o) => ({ do: `「${plain(o)}」：是「${o.use}」`, why: `${testOf(o)}。` })), { do: `正確的是：${claimUse(t, t.use)}`, why: t.gloss }],
      seconds: 75,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'use') return p.truth[p.target.line] === candidate;
    const [line, rest] = candidate.split('——');
    return rest === `「${p.truth[line!]}」`;
  },
});

interface Same {
  mode: 'find' | 'same' | 'odd';
  target: FunctionRow;
  answer: FunctionRow;
  others: FunctionRow[];
  truth: Record<string, string>;
}
const sameUse = defineGenerator<Same, FunctionRow>({
  skill: FUNCTION,
  family: 'same-use',
  version: 1,
  source: 'table',
  table: 'wy-function',
  draw(r, level, rows) {
    const target = r.pick(rows);
    const truth = uses(rows);
    const mates = rows.filter((x) => x.word === target.word && x.use === target.use && !sameLine(x, target));
    if (level === 3) {
      // 三句用法相同、一句不同。
      const three = pickRows(r, mates, 2, [target], (x, got) => usable(x, [target, ...got]));
      if (!three) return null;
      const group = [target, ...three];
      const odds = rows.filter((x) => x.word === target.word && x.use !== target.use && usable(x, group));
      return odds.length === 0 ? null : { mode: 'odd', target, answer: r.pick(odds), others: group, truth };
    }
    const answer = level === 1 ? target : mates.length > 0 ? r.pick(mates) : null;
    if (!answer) return null;
    const others = otherUses(r, rows, target, [answer]);
    return others && { mode: level === 1 ? 'find' : 'same', target, answer, others, truth };
  },
  fallback(_level, rows) {
    const target = rows[0]!;
    const others: FunctionRow[] = [];
    for (const x of rows) if (others.length < 3 && x.word === target.word && x.use !== target.use && usable(x, [target, ...others])) others.push(x);
    return { mode: 'find', target, answer: target, others, truth: uses(rows) };
  },
  build(p) {
    const { target: t, answer: a, others } = p;
    const w = t.word;
    if (p.mode === 'odd') {
      return {
        kind: 'single',
        stem: `下面四句粗體的「${w}」，哪一句的用法和其他三句**不同**？`,
        correct: { text: a.line, note: `這一句是「${a.use}」：${a.gloss}` },
        wrong: others.map((o) => option(o.line, `和另外兩句一樣，是「${o.use}」：${o.gloss}`, 'grammar')),
        hints: ['先挑一句最有把握的，寫出這個字的意思。', '把同一個意思放進其他三句，哪一句讀不通？', `其中一句的大意是：${others[0]!.gloss}`],
        steps: [...others.map((o) => ({ do: `「${plain(o)}」：${o.use}`, why: o.gloss })), { do: `不同的是：${a.line}`, why: `這一句是「${a.use}」：${a.gloss}` }],
        seconds: 80,
      };
    }
    return {
      kind: 'single',
      stem: p.mode === 'find' ? `哪一句粗體的「${w}」，意思是「${t.use}」？` : `哪一句粗體的「${w}」，用法和這一句相同？\n\n${cite(t)}`,
      correct: { text: a.line, note: `${testOf(a)}。${a.gloss}` },
      wrong: others.map((o) => option(o.line, `這一句是「${o.use}」：${o.gloss}`, 'grammar')),
      hints: [p.mode === 'find' ? '把題目給的意思，放進每一句讀讀看。' : '先決定題目這一句的用法，再看選項。', `這種用法的樣子是：${testOf(t)}。`, `可以先刪掉「${plain(others[0]!)}」，大意是：${others[0]!.gloss}`],
      steps: [
        ...(p.mode === 'same' ? [{ do: `題目這一句是「${t.use}」`, why: t.gloss }] : []),
        ...others.map((o) => ({ do: `「${plain(o)}」：${o.use}`, why: o.gloss })),
        { do: `所以是：${a.line}`, why: a.gloss },
      ],
      seconds: p.mode === 'find' ? 55 : 70,
    };
  },
  judge(p, candidate) {
    const u = p.truth[candidate];
    return u !== undefined && (p.mode === 'odd' ? u !== p.target.use : u === p.target.use);
  },
});
export const WY_FUNCTION: readonly GeneratorSpec[] = [use, sameUse];
