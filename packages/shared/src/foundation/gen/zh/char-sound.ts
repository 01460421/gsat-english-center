/** f.zh.char-sound 字音與形近字。讀音與寫法全部來自逐詞查過辭典的表。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { clash, option, pickRows } from './util';

const SKILL = sid('f.zh.char-sound');
export interface SoundRow extends TableRow {
  word: string;
  char: string;
  sound: string;
  wrong: string[];
  why: string;
}
/** 要唸的那個字前後加引號：倔「強」。 */
const mark = (x: SoundRow): string => x.word.replace(x.char, `「${x.char}」`);
const bare = (z: string): string => z.replace(/[ˊˇˋ]/g, '');
/** 這個錯音為什麼會出現：別的詞真的這樣讀、只差聲調，或把整個字讀成別的字。 */
function wrongWhy(x: SoundRow, z: string, rows: readonly SoundRow[]): string {
  const other = rows.find((y) => y.char === x.char && y.sound === z);
  if (other) return `「${other.word}」的「${x.char}」才讀 ${z}；${other.why}`;
  if (bare(z) === bare(x.sound)) return `聲調不對。這裡要讀 ${x.sound}：${x.why}`;
  return `這是把它讀成別的字，或只讀了一邊。${x.why}`;
}
interface Read {
  mode: 'sound' | 'word' | 'pair';
  target: SoundRow;
  mate: SoundRow | null;
  others: { a: SoundRow; b: SoundRow | null; z: string }[];
  wrongs: DraftOption[];
  /** judge 用：畫面上的字 → 查表得到的讀音。 */
  truth: Record<string, string>;
}
const pairText = (a: SoundRow, b: SoundRow): string => `${mark(a)}／${mark(b)}`;
const read = defineGenerator<Read, SoundRow>({
  skill: SKILL,
  family: 'read-sound',
  version: 1,
  source: 'table',
  table: 'char-sounds',
  draw(r, level, rows) {
    const truth = Object.fromEntries(rows.map((x) => [mark(x), x.sound]));
    const target = r.pick(rows);
    if (level === 1) return { mode: 'sound', target, mate: null, others: [], wrongs: target.wrong.map((z) => option(z, wrongWhy(target, z, rows), 'word_meaning')), truth };
    if (level === 2) {
      const list = pickRows(r, rows, 3, [target], (x, got) => x.char !== target.char && !got.some((g) => g.char === x.char));
      return list && { mode: 'word', target, mate: null, others: list.map((a) => ({ a, b: null, z: r.pick(a.wrong) })), wrongs: [], truth };
    }
    const mates = rows.filter((x) => !clash(x, target) && x.sound === target.sound);
    if (mates.length === 0) return null;
    const mate = r.pick(mates);
    const others: Read['others'] = [];
    // 錯的組：同一個字、不同讀音，或甲的常見誤讀剛好是乙的讀音。
    for (const a of r.shuffle(rows)) {
      if (others.length === 3) break;
      if (a.id === target.id || a.id === mate.id || others.some((o) => o.a.id === a.id || o.b?.id === a.id)) continue;
      const b = r.shuffle(rows).find((y) => y.id !== a.id && y.id !== target.id && y.id !== mate.id && y.sound !== a.sound && (y.char === a.char || a.wrong.includes(y.sound)) && !others.some((o) => o.a.id === y.id || o.b?.id === y.id));
      if (b) others.push({ a, b, z: '' });
    }
    return others.length < 3 ? null : { mode: 'pair', target, mate, others, wrongs: [], truth };
  },
  fallback(_level, rows) {
    const target = rows[0]!;
    return { mode: 'sound', target, mate: null, others: [], wrongs: target.wrong.map((z) => option(z, wrongWhy(target, z, rows), 'word_meaning')), truth: { [mark(target)]: target.sound } };
  },
  build(p) {
    const { target: t } = p;
    if (p.mode === 'sound') {
      return {
        kind: 'single',
        stem: `${mark(t)}，引號裡的字讀什麼音？`,
        correct: { text: t.sound, note: t.why },
        wrong: p.wrongs,
        hints: ['先想整個詞是什麼意思，不要只看單獨一個字。', '同一個字意思不同，讀音常常也不同；也要小心只讀一半的字。', `想想這個詞的意思：${t.why}`],
        steps: [
          { do: `先看詞義：「${t.word}」`, why: t.why },
          { do: `所以「${t.char}」在這裡讀 **${t.sound}**`, why: '讀音跟著詞義走，把整個詞唸一次比較容易記住。' },
        ],
        seconds: 20,
      };
    }
    if (p.mode === 'word') {
      return {
        kind: 'single',
        stem: '下面哪一個詞，引號裡的字注音**正確**？',
        correct: { text: `${mark(t)}：${t.sound}`, note: t.why },
        wrong: p.others.map(({ a, z }) => option(`${mark(a)}：${z}`, `要讀 ${a.sound}。${a.why}`, 'word_meaning')),
        hints: ['一個一個唸出整個詞，不要先看注音。', '注意兩種情形：同一個字有兩個音，或不小心只讀了偏旁。', `從你最有把握的詞開始刪；其中一個錯的是「${p.others[0]!.a.word}」。`],
        steps: [...p.others.map(({ a }) => ({ do: `「${a.word}」的「${a.char}」讀 ${a.sound}`, why: a.why })), { do: `正確的是 **${mark(t)}：${t.sound}**`, why: t.why }],
        seconds: 40,
      };
    }
    const m = p.mate!;
    return {
      kind: 'single',
      stem: '下面哪一組，引號裡的字讀音**相同**？',
      correct: { text: pairText(t, m), note: `兩個都讀 ${t.sound}。` },
      wrong: p.others.map(({ a, b }) => option(pairText(a, b!), `前面讀 ${a.sound}，後面讀 ${b!.sound}。`, 'word_meaning')),
      hints: ['每一組先分別標出兩個音，再比較。', '同一個字不一定同音；不同的字也可能同音。', `第一個先查這一組：${pairText(p.others[0]!.a, p.others[0]!.b!)}，前面讀 ${p.others[0]!.a.sound}。`],
      steps: [...p.others.map(({ a, b }) => ({ do: `${pairText(a, b!)}：${a.sound}、${b!.sound}`, why: a.why })), { do: `**${pairText(t, m)}**：都讀 ${t.sound}`, why: `${t.why}${m.why}` }],
      seconds: 50,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'sound') return p.truth[mark(p.target)] === candidate;
    if (p.mode === 'word') {
      const [w, z] = candidate.split('：');
      return p.truth[w!] === z;
    }
    const [a, b] = candidate.split('／');
    return p.truth[a!] !== undefined && p.truth[a!] === p.truth[b!];
  },
});

export interface FormRow extends TableRow {
  /** ＿ 是要填的字。 */
  word: string;
  char: string;
  wrong: string[];
  why: string;
}
const put = (x: FormRow, c: string): string => x.word.replace('＿', c);
interface Pick {
  mode: 'fill' | 'word' | 'three';
  target: FormRow;
  others: FormRow[];
  /** 正確寫法的完整清單（judge 用）。 */
  good: string[];
  /** 三格題：每個選項在哪幾格放錯。 */
  misses: number[][];
}
const joined = (rows: readonly FormRow[], miss: readonly number[]): string => rows.map((x, i) => (miss.includes(i) ? x.wrong[0]! : x.char)).join('、');
const pickChar = defineGenerator<Pick, FormRow>({
  skill: SKILL,
  family: 'pick-char',
  version: 1,
  source: 'table',
  table: 'char-forms',
  draw(r, level, rows) {
    const target = r.pick(rows);
    const good = rows.map((x) => put(x, x.char));
    if (level === 1) return { mode: 'fill', target, others: [], good, misses: [] };
    const others = pickRows(r, rows, level === 2 ? 3 : 2, [target], (x, got) => ![target, ...got].some((g) => g.char === x.char));
    if (!others) return null;
    return { mode: level === 2 ? 'word' : 'three', target, others, good, misses: level === 2 ? [] : r.pick([[[0], [0, 1], [2]], [[1], [1, 2], [0]], [[2], [0, 2], [1]]]) };
  },
  fallback(_level, rows) {
    return { mode: 'fill', target: rows[0]!, others: [], good: rows.map((x) => put(x, x.char)), misses: [] };
  },
  build(p) {
    const { target: t } = p;
    if (p.mode === 'fill') {
      return {
        kind: 'single',
        stem: `「${t.word}」的空格要填哪一個字？`,
        correct: { text: t.char, note: t.why },
        wrong: t.wrong.map((c) => option(c, `寫成「${put(t, c)}」就錯了，「${c}」的意思放不進去。${t.why}`, 'word_meaning')),
        hints: ['四個字看起來或唸起來很像，所以要從意思下手。', '看每個字的部首：它和什麼東西有關？', `想想整個詞的意思：${t.why.replaceAll(`「${t.char}」`, '這個字')}`],
        steps: [
          { do: '先說出整個詞的意思，再看部首', why: '讀音相近的時候，部首最能分出意思。' },
          { do: `所以填 **${t.char}**：${put(t, t.char)}`, why: t.why },
        ],
        seconds: 25,
      };
    }
    if (p.mode === 'word') {
      return {
        kind: 'single',
        stem: '下面哪一個詞語，沒有錯別字？',
        correct: { text: put(t, t.char), note: t.why },
        wrong: p.others.map((x) => option(put(x, x.wrong[0]!), `「${x.wrong[0]!}」要改成「${x.char}」。${x.why}`, 'word_meaning')),
        hints: ['一個字一個字看，不要只用唸的。', '每個詞最容易寫錯的，都是同音或長得很像的那個字。', `先找出一個有把握的錯字：「${put(p.others[0]!, p.others[0]!.wrong[0]!)}」裡有一個字要改。`],
        steps: [...p.others.map((x) => ({ do: `${put(x, x.wrong[0]!)} → ${put(x, x.char)}`, why: x.why })), { do: `沒有錯別字的是 **${put(t, t.char)}**`, why: t.why }],
        seconds: 40,
      };
    }
    const three = [t, ...p.others];
    return {
      kind: 'single',
      stem: `下面三個空格，依序要填哪一組字？\n- ${three.map((x) => x.word).join('\n- ')}`,
      correct: { text: joined(three, []), note: '三個字都對。' },
      wrong: p.misses.map((m) => option(joined(three, m), m.map((i) => `「${three[i]!.word}」要填「${three[i]!.char}」：${three[i]!.why}`).join(''), 'word_meaning')),
      hints: ['一次只看一格，先做最有把握的那一格。', '每確定一格，就把那一格不同的選項刪掉。', `第一格先想：「${three[0]!.word}」是什麼意思，應該用哪一個部首？`],
      steps: [...three.map((x) => ({ do: `「${x.word}」填 ${x.char}`, why: x.why })), { do: `合起來是 **${joined(three, [])}**`, why: '三格都符合詞義。' }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'fill') return p.good.includes(p.target.word.replace('＿', candidate));
    if (p.mode === 'word') return p.good.includes(candidate);
    const words = [p.target, ...p.others].map((x) => x.word);
    return candidate.split('、').every((c, i) => p.good.includes(words[i]!.replace('＿', c)));
  },
});

export const CHAR_SOUND: readonly GeneratorSpec[] = [read, pickChar];
