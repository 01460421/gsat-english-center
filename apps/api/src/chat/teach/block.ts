/**
 * 給提示用的站內資料區塊（docs/design/chat-teaching.md §3、§5）。純函式。
 *
 *   - 區塊沿用 STRUCTURAL_TAGS 已有的標籤，內容整段經過 neutralizeTags：題目文字不能提早結束或偽造一個區塊。
 *   - 說明寫在標籤外面，標籤裡只有資料。
 *   - 候選題不附答案：學生還沒作答，AI 不知道答案就不會說溜嘴；答案只在 about（學生已經看到的那一題）給。
 *   - 總量約 TEACH_BLOCK_MAX_TOKENS 個 tokens：正在問的那一題先放完整的選文與圖表，剩下的才給候選（先裁短選文，再少給幾題）；
 *     沒有候選也放不下時，才裁正在問的那一題。
 */
import { ASSIST_SECTION_LABELS, TIER_LABELS, assistSkillLabel } from '@gsat/shared';
import { neutralizeTags } from '../../ai/filter';
import type { SiteVocabEntry } from '../../assist/siteData';
import { PASSAGE_MAX_CHARS, type TeachCandidate } from './load';
import { trimFigure, trimPassage } from './passage';
import { TEACH_VOCAB_MAX } from './words';

export const TEACH_BLOCK_MAX_TOKENS = 2_500;
const STEM_MAX = 600;
const OPTION_MAX = 300;
const GLOSS_MAX = 80;
/** 一題的選文與圖表最多幾個字元。 */
interface Room {
  passage: number;
  figure: number;
}
/** 正在問的那一題依序試的上限：圖表是作答的依據，比選文晚裁。 */
const ABOUT_ROOMS: readonly Room[] = [
  { passage: PASSAGE_MAX_CHARS, figure: 2_000 },
  { passage: 1_600, figure: 2_000 },
  { passage: 1_000, figure: 1_600 },
  { passage: 700, figure: 1_000 },
  { passage: 350, figure: 600 },
  { passage: 200, figure: 200 },
  { passage: 0, figure: 0 },
];
/** 候選依序試的上限。只要看得出在講什麼就好：網站會顯示整題。 */
const CANDIDATE_ROOMS: readonly Room[] = [1_200, 900, 700, 500, 350, 200].map((passage) => ({ passage, figure: 400 }));

export type TeachResult = 'correct' | 'wrong' | 'unanswered';

/** 學生正在問的那一題；對錯由程式判定（gradeChoice），不讓 AI 自己判斷。 */
export interface TeachAbout {
  item: TeachCandidate;
  choice: string | null;
  /** 不是從題目卡帶來的，是學生打字點名的（「113 學測第 7 題為什麼選 B」）：不知道作答了沒，問的就是答案，照著講解。 */
  named?: boolean;
}

/** 批改：不在選項裡的答案當成沒作答。 */
export function gradeChoice(item: Pick<TeachCandidate, 'options' | 'answer'>, choice: string | null): TeachResult {
  const c = choice?.trim().toUpperCase() ?? '';
  if (!Object.hasOwn(item.options, c)) return 'unanswered';
  return c === item.answer ? 'correct' : 'wrong';
}

/** tokens 的保守估計：英文 3.5 個字元一個，其他（中文、全形標點）每個字 1.3 個。 */
export function estimateTokens(text: string): number {
  let ascii = 0;
  let other = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii += 1;
    else other += 1;
  }
  return Math.ceil(ascii / 3.5 + other * 1.3);
}

function clip(text: string, max: number): string {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 一個資料標籤：內容整段中和過結構標籤。 */
export function wrap(tag: string, lines: readonly string[]): string {
  return `<${tag}>\n${neutralizeTags(lines.join('\n'))}\n</${tag}>`;
}

function itemLines(c: TeachCandidate, room: Room): string[] {
  const facts = [
    `Section: ${ASSIST_SECTION_LABELS[c.section]}`,
    `Source: ${oneLine(c.origin)}`,
    ...(c.tier ? [`Level: ${TIER_LABELS[c.tier]}`] : []),
    ...(c.rate !== null ? [`National correct rate: ${c.rate}%`] : []),
  ];
  const skills = c.skills.map(assistSkillLabel).filter((s) => s !== null);
  const passage = c.passage === null ? '' : trimPassage(c.passage, c.focus, room.passage);
  const figure = c.figure_text === null ? '' : trimFigure(c.figure_text, [c.stem, ...Object.values(c.options)].join(' '), room.figure);
  return [
    facts.join(' | '),
    ...(skills.length > 0 ? [`Tests: ${[...new Set(skills)].join('、')}`] : []),
    ...(passage !== '' ? [`Passage${passage !== c.passage || c.passage_trimmed ? ' (excerpt)' : ''}:\n${passage}`] : c.passage !== null ? ['Passage: (not shown here)'] : []),
    ...(figure !== '' ? [`Figure${figure !== c.figure_text ? ' (excerpt)' : ''}:\n${figure}`] : c.figure_text !== null ? ['Figure: (not shown here)'] : []),
    `Question: ${clip(oneLine(c.stem), STEM_MAX)}`,
    ...Object.entries(c.options).map(([k, v]) => `(${k}) ${clip(oneLine(v), OPTION_MAX)}`),
  ];
}

function vocabLine(e: SiteVocabEntry): string {
  const total = e.exam_total ?? 0;
  const freq = total > 0 ? `past papers: ${total} times, the correct answer ${e.exam_answer ?? 0} times` : 'past papers: never';
  return oneLine(`${e.word} | ${(e.pos ?? []).join('/')} | level ${e.level} of 6 | ${clip(e.zh ?? '', GLOSS_MAX)} | ${freq}`);
}

const VOCAB_NOTE = 'Entries from the website\'s own word list for the words the student asked about (counts cover past papers since the 1990s). The Chinese glosses are short and in no particular order: teach the common meaning that fits the question, skip rare senses, and correct or add a sense when needed. Take level and frequency numbers only from here.';
const ITEMS_NOTE = `Practice questions the website can show under your reply. Showing one is optional: if one fits what the student wants, put its exact id in item_ref, otherwise leave item_ref empty; no other id is valid. The website itself displays the whole question and grades the answer, so do not copy the question or options into your reply, never invent an exam question, and do not say or hint which option is correct (the key is not given here). "[…]" marks omitted text.`;
const ABOUT_NOTE = `The question the student is asking about. The answer key and the result were determined by the website; do not contradict them. "[…]" marks omitted text: if what you need is not shown, say so instead of guessing.`;
/** 還沒作答：AI 要知道答案才不會講錯，但不能先說出來。 */
const UNANSWERED_NOTE = 'The student has not answered this question yet. The key is only for your own checking: do not state it or hint at which option is correct. Guide them to work it out. If they explicitly ask for the answer: in mode explain, give it with the evidence; in mode guide, give one more hint and offer to reveal it if they ask again.';
/** 學生點名的題目：要的是這一題的講解，不套用「不能說答案」。 */
const NAMED_NOTE = 'The student named this past question in their message and is asking about it; whether they answered it is not recorded. Answer what they asked about it, using the key below.';

function render(items: readonly TeachCandidate[], vocab: readonly SiteVocabEntry[], about: TeachAbout | null, aboutRoom: Room, room: Room): string {
  const out: string[] = [];
  if (about) {
    const { item } = about;
    const result = about.named ? 'not recorded' : gradeChoice(item, about.choice);
    const choice = about.choice?.trim().toUpperCase() ?? '';
    out.push(
      ABOUT_NOTE,
      ...(result === 'unanswered' ? [UNANSWERED_NOTE] : result === 'not recorded' ? [NAMED_NOTE] : []),
      wrap('question', itemLines(item, aboutRoom)),
      wrap('student_answer', [
        result === 'unanswered' ? 'Student has not answered.' : result === 'not recorded' ? 'Student named this question; no choice recorded.' : `Student chose: (${choice})`,
        `Answer key: (${item.answer})`,
        `Result: ${result}`,
      ]),
    );
  }
  if (vocab.length > 0) out.push(VOCAB_NOTE, wrap('website_reference', vocab.map(vocabLine)));
  if (items.length > 0) out.push(ITEMS_NOTE, wrap('practice_candidates', items.flatMap((c, i) => [...(i > 0 ? [''] : []), `id: ${c.ref}`, ...itemLines(c, room)])));
  return out.join('\n');
}

export interface TeachBlock {
  text: string;
  /** 真的寫進區塊的候選：AI 只能選這些（交給 resolveItemRef）。 */
  candidates: TeachCandidate[];
}

/** 組出區塊；什麼都沒有時 text 是空字串。 */
export function teachBlock(candidates: readonly TeachCandidate[], vocabEntries: readonly SiteVocabEntry[], about?: TeachAbout | null): TeachBlock {
  const vocab = vocabEntries.slice(0, TEACH_VOCAB_MAX);
  for (const aboutRoom of about ? ABOUT_ROOMS : ABOUT_ROOMS.slice(0, 1)) {
    for (let n = candidates.length; n >= 0; n -= 1) {
      const items = candidates.slice(0, n);
      for (const room of n > 0 ? CANDIDATE_ROOMS : CANDIDATE_ROOMS.slice(0, 1)) {
        const text = render(items, vocab, about ?? null, aboutRoom, room);
        if (estimateTokens(text) <= TEACH_BLOCK_MAX_TOKENS) return { text, candidates: items };
      }
    }
  }
  return { text: '', candidates: [] };
}
