/**
 * 把一個題目代號換成題目內容（docs/design/chat-teaching.md §3 第 2 點）：題幹、選文、選項與答案都從網站的公開檔讀，
 * 不收前端或 AI 給的題目文字。讀不到、改版、授權結束、不能只靠文字作答時回 null，不丟錯。
 */
import {
  AI_BANK_SOURCE,
  TEACH_SECTIONS,
  TIER_LABELS,
  isTeachRef,
  iterateQuestions,
  publisherOriginLabel,
  skillsOfQuestion,
  type AssistSkillCode,
  type SkillSourceFields,
  type TeachRef,
  type TeachSection,
  type Tier,
} from '@gsat/shared';
import { assertPublisherAssist } from '../../assist/publisher';
import type { SiteData } from '../../assist/siteData';
import { examShortLabel } from '../../assist/sources';
import { passageFocus, plainMarks, trimPassage, type PassageFocus } from './passage';

/** 一題的內容（給提示用；選文已經裁過）。 */
export interface TeachCandidate {
  ref: TeachRef;
  section: TeachSection;
  no: number;
  /** 綜合測驗沒有題幹時由程式寫「第 n 格」。 */
  stem: string;
  /** 和這一題有關的段落（最多 PASSAGE_MAX_CHARS）；詞彙題多半是 null。 */
  passage: string | null;
  passage_trimmed: boolean;
  /** 圖表的文字（這一題用得到的，沒有裁過）：標題、表格列、描述，一行一項。 */
  figure_text: string | null;
  options: Record<string, string>;
  answer: string;
  /** 全國答對率（%）；沒有是 null。 */
  rate: number | null;
  tier: Tier | null;
  year: number | null;
  skills: AssistSkillCode[];
  /** 出處的短標籤，例如「115 學測第 12 題」「本站題庫・進階練習」。 */
  origin: string;
  /** 要逐字顯示的出處句（題庫與出版社題）；歷屆是 null。 */
  attribution: string | null;
  /** 選文再裁短時要留住的地方。 */
  focus: PassageFocus;
}

/** 選文的字元上限（題目卡與學生正在問的那一題；提示裡會再依總量裁短）。 */
export const PASSAGE_MAX_CHARS = 2_400;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function passageText(group: Record<string, unknown>): string | null {
  const out = filled(group['passage']) ? [group['passage']] : [];
  for (const p of Array.isArray(group['passage_parts']) ? group['passage_parts'].filter(isRecord) : []) {
    const head = [filled(p['label']) ? `(${p['label']})` : '', filled(p['title']) ? p['title'] : ''].filter((x) => x !== '').join(' ');
    if (filled(p['text'])) out.push(head === '' ? p['text'] : `${head}\n${p['text']}`);
  }
  return out.length > 0 ? out.join('\n') : null;
}

/** 描述裡註明只是裝飾、作答不需要看的圖（用語同 docs/exam-json-schema.md 的 chart_reading 規則）。 */
const DECORATIVE = /不需依圖作答|作答所需資訊都?在文字中|(?:為配圖|僅為(?:裝飾|插圖))/;

/** 這一題用得到的圖的文字（只是裝飾的不算）；有圖沒有描述時回 false（不能只靠文字作答）。 */
function figureText(group: Record<string, unknown>, no: number, options: Record<string, string>): string | null | false {
  const pictures = Object.values(options).some((o) => o.startsWith('［圖］'));
  const parts: string[] = [];
  for (const f of Array.isArray(group['figures']) ? group['figures'].filter(isRecord) : []) {
    const own = f['question_no'] === no;
    if (!own && f['question_no'] !== null && f['question_no'] !== undefined) continue;
    const rows = Array.isArray(f['rows']) ? (f['rows'] as unknown[]).filter(Array.isArray).map((r) => (r as unknown[]).map(String).join(' | ')) : [];
    if (!filled(f['description']) && rows.length === 0) return false;
    if (!own && rows.length === 0 && filled(f['description']) && DECORATIVE.test(f['description'])) continue;
    // 選項本身就是圖、已經寫成文字時，不重複整張圖的描述。
    if (own && pictures) continue;
    parts.push([f['label'], f['caption'], ...rows, f['description']].filter(filled).join('\n'));
  }
  return parts.length > 0 ? parts.join('\n') : null;
}

interface Located {
  section: TeachSection;
  group: Record<string, unknown>;
  question: Record<string, unknown>;
}

interface Origin {
  tier: Tier | null;
  year: number | null;
  origin: string;
  attribution: string | null;
  skills: AssistSkillCode[];
}

function build(ref: TeachRef, at: Located, from: Origin): TeachCandidate | null {
  const q = at.question;
  const no = q['no'] as number;
  if (!isRecord(q['options']) || typeof q['answer'] !== 'string') return null;
  if (q['scoring_exception'] || (Array.isArray(q['accepted_answers']) && q['accepted_answers'].length > 0)) return null;
  const options: Record<string, string> = {};
  for (const [letter, text] of Object.entries(q['options']).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!filled(text) || text.replace('［圖］', '').trim() === '') return null;
    options[letter] = plainMarks(text);
  }
  if (Object.keys(options).length < 2 || !Object.hasOwn(options, q['answer'])) return null;
  const figure = figureText(at.group, no, options);
  if (figure === false) return null;
  const raw = passageText(at.group);
  if (raw === null && !filled(q['stem'])) return null;
  const stem = filled(q['stem']) ? plainMarks(q['stem']) : `選出最適合填入第 ${no} 格的選項。`;
  const refersTo = isRecord(q['refers_to']) && filled(q['refers_to']['text']) ? q['refers_to']['text'] : null;
  const passage = raw === null ? null : plainMarks(raw);
  const focus = passageFocus({ section: at.section, no, stem, options: Object.values(options), refersTo, skills: from.skills, passage });
  const trimmed = passage === null ? null : trimPassage(passage, focus, PASSAGE_MAX_CHARS);
  const stats = isRecord(q['stats']) ? q['stats']['correct_rate'] : null;
  return {
    ref,
    section: at.section,
    no,
    stem,
    passage: trimmed,
    passage_trimmed: trimmed !== passage,
    figure_text: figure,
    options,
    answer: q['answer'],
    rate: typeof stats === 'number' && Number.isFinite(stats) ? Math.round(stats * 100) : null,
    ...from,
    focus,
  };
}

const teachSection = (type: string): TeachSection | null => TEACH_SECTIONS.find((s) => s === type) ?? null;

const tagFields = (q: Record<string, unknown>): SkillSourceFields['tags'] => (isRecord(q['tags']) ? (q['tags'] as SkillSourceFields['tags']) : null);

async function loadExam(siteData: SiteData, ref: TeachRef, id: string, no: number): Promise<TeachCandidate | null> {
  const exam = await siteData.exam(id);
  for (const { section, group, question } of iterateQuestions(exam)) {
    const type = teachSection(section.type);
    if (type === null || question.no !== no || question.mode !== 'single_choice') continue;
    const q = question as unknown as Record<string, unknown>;
    return build(ref, { section: type, group: group as unknown as Record<string, unknown>, question: q }, {
      tier: null,
      year: exam.year,
      origin: `${examShortLabel(id)}第 ${no} 題`,
      attribution: null,
      skills: skillsOfQuestion(null, question.label, { tags: tagFields(q), explanation: null }),
    });
  }
  return null;
}

async function loadBank(siteData: SiteData, ref: TeachRef, key: string, no: number, nowMs: number): Promise<TeachCandidate | null> {
  const file = await siteData.bankGroup(key);
  // 出版社題：來源要有效、沒到期、授權包含 ai_assist（不符合時丟錯，由 loadCandidate 收成 null）。
  if (key.startsWith('pb.') && !file.source) return null;
  await assertPublisherAssist(siteData, file.source, nowMs);
  const section = teachSection(file.section_type);
  const question = file.group.questions.find((q) => q.no === no && q.mode === 'single_choice');
  if (section === null || question === undefined) return null;
  const q = question as unknown as Record<string, unknown>;
  const items = file.annotations.explanations.items;
  const tierLabel = TIER_LABELS[file.tier] ?? file.tier;
  return build(ref, { section, group: file.group as unknown as Record<string, unknown>, question: q }, {
    tier: file.tier,
    year: null,
    origin: file.source ? publisherOriginLabel(file.source, tierLabel) : `本站題庫・${tierLabel}`,
    attribution: file.source ? file.source.attribution_zh : AI_BANK_SOURCE.attribution_zh,
    skills: skillsOfQuestion(file.skills, question.label, { tags: tagFields(q), explanation: (items[question.label] ?? null) as SkillSourceFields['explanation'] }),
  });
}

/** 讀一題；任何原因讀不到都回 null。 */
export async function loadCandidate(siteData: SiteData, ref: string, options: { nowMs?: number } = {}): Promise<TeachCandidate | null> {
  if (!isTeachRef(ref)) return null;
  const at = ref.lastIndexOf('#');
  const no = Number(ref.slice(at + 1));
  try {
    return ref.startsWith('exam:') ? await loadExam(siteData, ref, ref.slice(5, at), no) : await loadBank(siteData, ref, ref.slice(5, at), no, options.nowMs ?? Date.now());
  } catch {
    return null;
  }
}
