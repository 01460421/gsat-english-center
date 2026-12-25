/**
 * f.en.passive 被動語態。示範英文：句子來自人工審過的句框表，動詞三態逐字核對過，
 * judge 把候選答案拆成助動詞與動詞形來判斷，不和 build 組字串的函式共用。
 * 表裡只收「不能當不及物動詞用」的動詞：open、sell、cook、grow 這類主動也通，會變成兩個正解。
 */
import { normalizeText } from '../../grade';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.en.passive');
const FORMS = sid('f.en.verb-forms');
const TENSE = sid('f.en.tense-basic');

type Tense = 'present' | 'past' | 'future' | 'perfect';
export interface PassiveRow extends TableRow {
  /** 事物（受詞），小寫開頭，含冠詞。 */
  thing: string;
  /** 比較長的說法：中間插了別的名詞（第 3 級）。 */
  long: string;
  plural: boolean;
  /** 做動作的人，複數，小寫開頭。 */
  doer: string;
  base: string;
  past: string;
  pp: string;
  ing: string;
  /** 每種時態的時間詞；perfect 沒有就不出完成式。 */
  time: { present: string; past: string; future: string; perfect?: string };
  zh: string;
}
interface P {
  row: PassiveRow;
  tense: Tense;
  voice: 'passive' | 'active';
  long: boolean;
}
const TENSE_ZH: Record<Tense, string> = { present: '平常的習慣，用現在式', past: '過去發生的事，用過去式', future: '還沒發生，用 will', perfect: '從過去持續到現在，用完成式' };
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const be = (t: Tense, plural: boolean): string => (t === 'present' ? (plural ? 'are' : 'is') : t === 'past' ? (plural ? 'were' : 'was') : t === 'future' ? 'will be' : plural ? 'have been' : 'has been');
/** 主動的主詞（doer）都是複數。 */
const active = (row: PassiveRow, t: Tense): string => (t === 'present' ? row.base : t === 'past' ? row.past : t === 'future' ? `will ${row.base}` : `have ${row.pp}`);
const right = (p: P): string => (p.voice === 'passive' ? `${be(p.tense, p.row.plural)} ${p.row.pp}` : active(p.row, p.tense));
const sentence = (p: P, blank: string): string => {
  const thing = p.long ? p.row.long : p.row.thing;
  const time = p.row.time[p.tense]!;
  return p.voice === 'passive' ? `${cap(thing)} ${blank} ${time}.` : `${cap(p.row.doer)} ${blank} ${thing} ${time}.`;
};

function judge(p: P, candidate: string): boolean {
  const w = normalizeText(candidate).split(' ');
  const last = w.at(-1)!;
  const aux = w.slice(0, -1).join(' ');
  const { row } = p;
  if (p.voice === 'active') {
    const want = { present: ['', row.base], past: ['', row.past], future: ['will', row.base], perfect: ['have', row.pp] }[p.tense];
    return aux === want[0] && last === want[1];
  }
  if (last !== row.pp) return false;
  const table: Record<string, [Tense, boolean | null]> = { is: ['present', false], are: ['present', true], was: ['past', false], were: ['past', true], 'will be': ['future', null], 'has been': ['perfect', false], 'have been': ['perfect', true] };
  const got = table[aux];
  return got !== undefined && got[0] === p.tense && (got[1] === null || got[1] === row.plural);
}

const steps = (p: P): Array<{ do: string; why: string; skill?: typeof FORMS }> => {
  const { row, tense, voice } = p;
  const thing = p.long ? row.long : row.thing;
  const out = [
    voice === 'passive'
      ? { do: `找主詞：主詞是 **${thing}**，它是被「${row.zh}」的東西`, why: '東西自己不會做這個動作，所以用被動。' }
      : { do: `找主詞：主詞是 **${row.doer}**，他們自己做「${row.zh}」這個動作`, why: '主詞是做動作的人，後面還有受詞，所以用主動。' },
    { do: `看時間：**${row.time[tense]!}**`, why: `${TENSE_ZH[tense]}。`, skill: TENSE },
  ];
  if (voice === 'passive') {
    out.push({ do: `動詞改成過去分詞：${row.base} → **${row.pp}**`, why: '被動語態的動詞一定用過去分詞。', skill: FORMS });
    out.push({ do: `前面放配合時態和主詞的 be：**${right(p)}**`, why: tense === 'future' ? 'will 後面用原形 be。' : `真正的主詞是${row.plural ? '複數' : '單數'}，所以用 ${be(tense, row.plural)}。` });
  } else out.push({ do: `主動語態直接用動詞的正確形式：**${right(p)}**`, why: '不加 be。', skill: FORMS });
  return out;
};
const hints = (p: P): [string, string, string] => [
  '先找主詞，問自己：它是做動作的，還是被做的？',
  '再看時間詞，決定時態。被動要有兩個零件：配合時態的 be，加上過去分詞。',
  p.voice === 'passive' ? `主詞是被做的，而且是${p.row.plural ? '複數' : '單數'}；${TENSE_ZH[p.tense]}。剩下把 be 和過去分詞寫對。` : `主詞是做動作的人，後面有受詞；${TENSE_ZH[p.tense]}。`,
];

const drawTense = (row: PassiveRow, tenses: readonly Tense[]): Tense[] => tenses.filter((t) => row.time[t] !== undefined);

const fillForm = defineGenerator<P, PassiveRow>({
  skill: SKILL,
  family: 'fill-form',
  version: 1,
  source: 'table',
  table: 'passive-frames',
  draw(r, level, rows) {
    const row = r.pick(rows);
    const tense = r.pick(drawTense(row, level === 1 ? ['present', 'past'] : level === 2 ? ['past', 'future', 'present'] : ['past', 'perfect', 'perfect', 'present']));
    return { row, tense, voice: 'passive', long: level === 3 };
  },
  fallback: (level, rows) => ({ row: rows[0]!, tense: 'past', voice: 'passive', long: level === 3 }),
  build(p, level) {
    const { row, tense } = p;
    const other: Tense = tense === 'past' ? 'present' : 'past';
    return {
      kind: 'text',
      lang: 'en',
      stem: `用括號裡動詞的**被動語態**填空（${level === 1 || tense === 'present' || tense === 'perfect' ? TENSE_ZH[tense] : tense === 'future' ? '用 will' : '看時間詞決定時態'}）。\n\n${sentence(p, `______ (${row.base})`)}`,
      accepted: [right(p)],
      traps: [
        ...(tense === 'future' ? [] : [{ value: `${be(tense, !row.plural)} ${row.pp}`, note: `主詞是 ${row.thing}，${row.plural ? '複數' : '單數'}，be 動詞要跟著它${p.long ? '，不要看靠近空格的名詞' : ''}。`, mistake: 'grammar' as const, skill: sid('f.en.agreement') }]),
        { value: `${be(other, row.plural)} ${row.pp}`, note: `過去分詞對了，時態不對：${TENSE_ZH[tense]}。`, mistake: 'grammar', skill: TENSE },
        ...(row.base === row.pp ? [] : [{ value: `${be(tense, row.plural)} ${row.base}`, note: `be 對了，但動詞要用過去分詞 ${row.pp}。`, mistake: 'grammar' as const, skill: FORMS }]),
        ...(row.past === row.pp ? [] : [{ value: `${be(tense, row.plural)} ${row.past}`, note: `${row.past} 是過去式，被動要用過去分詞 ${row.pp}。`, mistake: 'grammar' as const, skill: FORMS }]),
        { value: row.pp, note: '少了 be。被動要有兩個零件：be 加過去分詞。', mistake: 'grammar' },
      ],
      hints: hints(p),
      steps: steps(p),
      seconds: level === 3 ? 50 : 35,
    };
  },
  judge,
});

const pickForm = defineGenerator<P, PassiveRow>({
  skill: SKILL,
  family: 'pick-form',
  version: 1,
  source: 'table',
  table: 'passive-frames',
  draw(r, level, rows) {
    const row = r.pick(rows);
    if (level === 1) return { row, tense: 'past', voice: 'passive', long: false };
    const tense = r.pick(drawTense(row, level === 2 ? ['past', 'future'] : ['past', 'future', 'perfect']));
    return { row, tense, voice: level === 3 && r.next() < 0.5 ? 'active' : 'passive', long: level === 3 };
  },
  fallback: (level, rows) => ({ row: rows[0]!, tense: 'past', voice: 'passive', long: level === 3 }),
  build(p, level) {
    const { row, tense, voice } = p;
    const pass = voice === 'passive';
    const plural = pass ? row.plural : true;
    const note = pass ? `主詞是被「${row.zh}」的，用 be 加過去分詞；${TENSE_ZH[tense]}。` : `主詞 ${row.doer} 是做動作的人，後面有受詞，用主動；${TENSE_ZH[tense]}。`;
    return {
      kind: 'single',
      lang: 'en',
      stem: `選出最適合填進空格的字。\n\n${sentence(p, '______')}`,
      correct: { text: right(p), note },
      wrong: [
        pass
          ? { text: active(row, tense), note: '這是主動。主詞自己不會做這個動作，它是被做的。', mistake: 'grammar' }
          : { text: `${be(tense, true)} ${row.pp}`, note: '這是被動。主詞是做動作的人，後面還有受詞，要用主動。', mistake: 'grammar' },
        ...(pass && tense !== 'future' ? [{ text: `${be(tense, !plural)} ${row.pp}`, note: `主詞是${plural ? '複數' : '單數'}，be 動詞的單複數不對。`, mistake: 'grammar' as const, skill: sid('f.en.agreement') }] : []),
        { text: `${be(tense === 'future' ? 'past' : 'future', plural)} ${pass ? row.pp : row.ing}`, note: `時態不對：${TENSE_ZH[tense]}。`, mistake: 'grammar', skill: TENSE },
        { text: `${be(tense === 'perfect' ? 'perfect' : tense, plural)} ${row.base}`, note: `be 後面不能接原形 ${row.base}。`, mistake: 'grammar', skill: FORMS },
        { text: row.ing, note: `${row.ing} 不能單獨當句子的動詞，前面少了 be。`, mistake: 'grammar', skill: sid('f.en.sentence-core') },
      ],
      hints: hints(p),
      steps: steps(p),
      seconds: level === 3 ? 45 : 30,
    };
  },
  judge,
});

export const PASSIVE: readonly GeneratorSpec[] = [fillForm, pickForm];
