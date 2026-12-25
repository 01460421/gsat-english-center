/**
 * 學生從家教的題目卡帶來的單元題（docs/design/tutor.md §9）：讀那個單元的公開題庫檔、組成提示的區塊。
 *
 *   - 只收代號與選項代號；題幹、選項、答案、步驟都從網站的檔案讀，不收前端給的文字，也不讓模型自己解題當成答案。
 *     內容是本站寫好、驗算過的；資料格式沒有官方非選擇題參考答案與評分原則的欄位。
 *   - 沿用 <question> 與 <student_answer>，不新增標籤（ai/filter.ts 的 STRUCTURAL_TAGS 不變，別的功能的快取也就不變）。
 *   - 對錯由程式判定（gradeTutorItem）。選填、簡答與自評題的作答不送：說明寫的只有「你選的選項」。
 *   - 放不下時先縮共用資料（選文），再拿掉常見錯誤與選項說明，最後才是圖表的文字；題幹、選項、答案、步驟一個字都不縮，
 *     還是放不下就回空字串，由送出的端點告訴學生（不會讓 AI 看著不完整的題目講解）。
 */
import {
  gradeTutorItem,
  isTutorRef,
  isTutorUnitRef,
  missedOptions,
  parseTutorRef,
  TIER_LABELS,
  TIERS,
  TUTOR_ANSWER_MODES,
  TUTOR_SUBJECTS,
  type ChatAbout,
  type TutorItem,
} from '@gsat/shared';
import type { SiteData } from '../../assist/siteData';
import { estimateTokens, TEACH_BLOCK_MAX_TOKENS, wrap } from './block';
import { trimPassage } from './passage';

export interface UnitAbout {
  item: TutorItem;
  about: ChatAbout;
}

export const isUnitRef = (ref: string): boolean => parseTutorRef(ref)?.source === 'unit';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
/** 表格的格子：來源檔裡數字可能沒有加引號。 */
const cells = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
const listOf = (v: unknown, ok: (x: Record<string, unknown>) => boolean): boolean => Array.isArray(v) && v.every((x) => isRecord(x) && ok(x));

/** 區塊會用到的欄位都對才收；圖沒有文字說明時不能只靠文字講解，也不收。 */
function isUnitItem(v: unknown): v is TutorItem {
  if (!isRecord(v) || !isTutorRef(v['ref']) || !isTutorUnitRef(v['unit']) || !filled(v['stem'])) return false;
  const mode = v['mode'];
  if (!(TUTOR_ANSWER_MODES as readonly unknown[]).includes(mode) || !(TIERS as readonly unknown[]).includes(v['tier'])) return false;
  if (v['passage'] !== null && typeof v['passage'] !== 'string') return false;
  if (!listOf(v['options'], (o) => typeof o['key'] === 'string' && typeof o['text'] === 'string')) return false;
  if (!listOf(v['figures'], (f) => filled(f['alt'])) || !listOf(v['tables'], (t) => cells(t['head']) && Array.isArray(t['rows']) && t['rows'].every(cells))) return false;
  if (!strings(v['steps']) || !isRecord(v['option_notes']) || !(v['mistake'] === null || typeof v['mistake'] === 'string')) return false;
  const answer = v['answer'];
  if (mode === 'cells' && typeof v['template'] !== 'string') return false;
  if (mode !== 'single') return strings(answer) && answer.length > 0;
  return typeof answer === 'string' && (v['options'] as Array<{ key: string }>).some((o) => o.key === answer);
}

/** 讀一題單元題；讀不到、沒有這一題或格式不對都回 null，不丟錯。 */
export async function loadUnitItem(siteData: SiteData, ref: string): Promise<TutorItem | null> {
  const at = parseTutorRef(ref);
  if (at?.source !== 'unit' || at.unit === null) return null;
  try {
    const found = (await siteData.unitItems({ subject: at.subject, unit: at.unit })).find((i) => isRecord(i) && i['ref'] === ref);
    return isUnitItem(found) ? found : null;
  } catch {
    return null;
  }
}

const UNIT_NOTE = `The question the student is asking about, from this website's unit practice. The key, the result and the worked steps were written and checked by the website: base your explanation on them and do not contradict them. Explain the part the student is stuck on instead of repeating every step. If the student wants another question like this one, tell them to use the button under the question card (給我類似的); do not write one yourself.`;
const EXCERPT_NOTE = '"[…]" and "(not shown here)" mark omitted text: if what you need is not shown, say so instead of guessing.';
/** 題目卡在學生看過答案之後才有「問 AI」，所以沒有選項也可以直接講。 */
const SEEN_NOTE = 'The website shows this question\'s answer and steps before the student can ask, so the key is not a secret. What the student answered is not recorded here: if their mistake matters, ask them to describe or type their own working.';
const PARTIAL_NOTE = 'Result partial means that some options of this multiple-answer question were judged correctly and some were not: start with the options judged wrong.';

interface Room {
  passage: number;
  notes: boolean;
  visuals: boolean;
}
const ROOMS: readonly Room[] = [
  ...[4_000, 2_400, 1_600, 1_000, 600, 300].map((passage) => ({ passage, notes: true, visuals: true })),
  { passage: 300, notes: false, visuals: true },
  { passage: 0, notes: false, visuals: true },
  { passage: 0, notes: false, visuals: false },
];

const keysText = (keys: readonly string[]): string => keys.map((k) => `(${k})`).join(' ');

function questionLines(item: TutorItem, room: Room): { cut: boolean; lines: string[] } {
  const passage = item.passage?.trim() ? trimPassage(item.passage, { anchors: [], paragraphs: [], terms: [], whole: true }, room.passage) : '';
  const visuals = [
    ...item.figures.map((f, i) => `Figure ${i + 1} (described in words): ${f.alt}`),
    ...item.tables.map((t, i) => `Table ${i + 1}:\n${[t.head, ...t.rows].filter((r) => r.length > 0).map((r) => r.join(' | ')).join('\n')}`),
  ];
  const lines = [
    [`Subject: ${TUTOR_SUBJECTS[item.unit.subject].label}`, `Unit code: ${item.unit.unit}`, `Level: ${TIER_LABELS[item.tier]}`, `Answer type: ${item.mode}`].join(' | '),
    ...(passage !== '' ? [`Passage${passage !== item.passage ? ' (excerpt)' : ''}:\n${passage}`] : item.passage?.trim() ? ['Passage: (not shown here)'] : []),
    ...(room.visuals ? visuals : visuals.length > 0 ? ['Figures and tables: (not shown here)'] : []),
    `Question: ${item.stem.trim()}`,
    ...item.options.map((o) => `(${o.key}) ${o.text.trim()}`),
    ...(item.mode === 'cells' ? [`Blanks to fill in (each \\square is one character): ${item.template}`] : []),
  ];
  return { cut: (item.passage?.trim() ? passage !== item.passage : false) || (visuals.length > 0 && !room.visuals), lines };
}

function answerLines({ item, about }: UnitAbout, room: Room): { result: string; lines: string[] } {
  const chosen = item.mode === 'single' ? (about.choice === null ? [] : [about.choice]) : item.mode === 'multi' ? (about.answer ?? []) : [];
  const graded = gradeTutorItem(item, item.mode === 'single' ? (chosen[0] ?? null) : chosen.length > 0 ? chosen : null);
  const result = graded === 'unanswered' ? 'not recorded' : graded;
  const missed = result === 'not recorded' ? [] : item.mode === 'multi' ? missedOptions(item, chosen) : result === 'wrong' ? chosen : [];
  const key = item.mode === 'self' ? 'a sample solution and what to check (below)' : item.mode === 'short' ? (item.answer as string[]).join(' or ') : item.mode === 'cells' ? (item.answer as string[]).join(', ') : keysText([item.answer].flat());
  const notes = missed.flatMap((k) => (filled(item.option_notes[k]) ? [`(${k}) ${item.option_notes[k]}`] : []));
  return {
    result,
    lines: [
      result === 'not recorded' ? 'Student\'s own answer: not recorded.' : `Student chose: ${keysText(chosen)}`,
      `Answer key: ${key}`,
      ...(item.mode === 'self' ? [`Sample solution and checklist:\n${(item.answer as string[]).map((a) => `- ${a}`).join('\n')}`] : []),
      `Result: ${result}`,
      ...(item.mode === 'multi' && missed.length > 0 ? [`Options the student judged wrong: ${keysText(missed)}`] : []),
      ...(item.steps.length > 0 ? [`Worked steps:\n${item.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`] : []),
      ...(room.notes && notes.length > 0 ? [`Website notes on those options:\n${notes.join('\n')}`] : []),
      ...(room.notes && filled(item.mistake) ? [`A common mistake on this question: ${item.mistake}`] : []),
    ],
  };
}

/** 組出區塊；題幹、選項、答案、步驟放不下時是空字串。 */
export function unitBlock(at: UnitAbout): string {
  for (const room of ROOMS) {
    const { result, lines } = answerLines(at, room);
    const question = questionLines(at.item, room);
    const text = [
      UNIT_NOTE,
      ...(question.cut ? [EXCERPT_NOTE] : []),
      ...(result === 'not recorded' ? [SEEN_NOTE] : result === 'partial' ? [PARTIAL_NOTE] : []),
      wrap('question', question.lines),
      wrap('student_answer', lines),
    ].join('\n');
    if (estimateTokens(text) <= TEACH_BLOCK_MAX_TOKENS) return text;
  }
  return '';
}
