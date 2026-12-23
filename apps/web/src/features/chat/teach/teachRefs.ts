/**
 * 站內題目 ↔ 聊天的題目代號（TeachRef，docs/design/chat-teaching.md §3；格式在 @gsat/shared 的 chat-teach.ts）。
 *
 *   teachRefOfExam／teachRefOfBank   歷屆試題、題庫頁面上的一題 → 代號（「用聊天問這題」按鈕用）；聊天不能作答的題回傳 null。
 *   parseTeachRef                   代號 → 考卷 id 或題組 uid＋版本＋題號。
 *   findExamQuestion／findBankQuestion   在載入的資料裡找那一題。
 *
 * # 後面一律是資料檔裡的 question.no（題庫題組的 no 就是組內第幾題）。歷屆考卷的翻譯、作文與舊卷的其他大題會重複用 1、2…，
 * 所以只在可以作答的三種大題（TEACH_SECTIONS）裡找，在這個範圍內題號不重複。
 */
import { TEACH_SECTIONS, isTeachRef, type TeachRef, type TeachSection } from '@gsat/shared';
import type { PracticeGroupFile } from '../../../data/bank';
import type { ChoiceQuestion, Exam, ExamSection, Question, QuestionGroup } from '../../../data/exams';

export type ParsedTeachRef = { kind: 'exam'; examId: string; no: number } | { kind: 'bank'; uid: string; version: number; no: number };

export function parseTeachRef(ref: string): ParsedTeachRef | null {
  if (!isTeachRef(ref)) return null;
  const m = /^(?:exam:([^#@]+)|bank:([^#@]+)@(\d+))#(\d+)$/.exec(ref);
  if (!m) return null;
  const [, examId, uid, version, no] = m;
  if (examId !== undefined) return { kind: 'exam', examId, no: Number(no) };
  return uid === undefined ? null : { kind: 'bank', uid, version: Number(version), no: Number(no) };
}

export function isTeachSection(type: string): type is TeachSection {
  return (TEACH_SECTIONS as readonly string[]).includes(type);
}

/**
 * 聊天裡能當場作答的題：單選、有自己的選項、只有一個答案。例外計分（送分、多個答案都給分）與選項是圖又沒有描述的題不收：
 * Worker（apps/api/src/chat/teach/load.ts）讀不到這些題，網站給了代號，學生就會為 AI 看不到的題目付點數。
 * 兩邊一致由 scripts/lib/teach-index.data.test.ts 用真實資料檢查。
 */
export function isTeachQuestion(q: Question): q is ChoiceQuestion {
  if (q.mode !== 'single_choice' || q.options === null || q.scoring_exception || (q.accepted_answers?.length ?? 0) > 0) return false;
  const options = Object.values(q.options);
  return options.length >= 2 && Object.hasOwn(q.options, q.answer) && options.every((o) => o.replace('［圖］', '').trim() !== '');
}

/** 這一題要看的圖都有文字描述或表格內容（站上沒有圖檔；只有圖、沒有文字的題不能在聊天裡問）。 */
function figuresReadable(group: Pick<QuestionGroup, 'figures'>, q: Question): boolean {
  return figuresFor(group, q).every((f) => f.description.trim() !== '' || (f.rows?.length ?? 0) > 0);
}

/** 整組共用的圖與這一題專用的圖（別題專用的不算）。 */
export function figuresFor<F extends { question_no?: number | null }>(group: { figures: F[] }, q: Pick<Question, 'no'>): F[] {
  return group.figures.filter((f) => f.question_no == null || f.question_no === q.no);
}

function checked(ref: string): TeachRef | null {
  return isTeachRef(ref) ? ref : null;
}

/** 歷屆試題的一題 → 代號；不是詞彙、綜合測驗、閱讀的單選題時是 null。 */
export function teachRefOfExam(examId: string, section: Pick<ExamSection, 'type'>, group: Pick<QuestionGroup, 'figures'>, q: Question): TeachRef | null {
  if (!isTeachSection(section.type) || !isTeachQuestion(q) || !figuresReadable(group, q)) return null;
  return checked(`exam:${examId}#${q.no}`);
}

/**
 * 題庫題組的一題 → 代號。q 要是題組檔原本的題目：自組模擬考、加強卷的卷面題號重新編過，不能直接用卷面那一題。
 * 出版社題組另外要查授權含不含 ai_assist（useGroupSourceStatus(file, ['web', 'ai_assist']) 是 ok 才顯示按鈕）。
 */
export function teachRefOfBank(file: Pick<PracticeGroupFile, 'uid' | 'version' | 'section_type' | 'group' | 'masked'>, q: Question): TeachRef | null {
  if (file.masked || !isTeachSection(file.section_type) || !isTeachQuestion(q) || !figuresReadable(file.group, q)) return null;
  return checked(`bank:${file.uid}@${file.version}#${q.no}`);
}

export interface FoundQuestion {
  section: TeachSection;
  group: QuestionGroup;
  question: ChoiceQuestion;
}

export function findExamQuestion(exam: Pick<Exam, 'sections'>, no: number): FoundQuestion | null {
  for (const section of exam.sections) {
    if (!isTeachSection(section.type)) continue;
    for (const group of section.groups) {
      const question = group.questions.find((q) => q.no === no);
      if (question) return isTeachQuestion(question) ? { section: section.type, group, question } : null;
    }
  }
  return null;
}

export function findBankQuestion(file: Pick<PracticeGroupFile, 'section_type' | 'group'>, no: number): FoundQuestion | null {
  if (!isTeachSection(file.section_type)) return null;
  const question = file.group.questions.find((q) => q.no === no);
  return question && isTeachQuestion(question) ? { section: file.section_type, group: file.group, question } : null;
}
