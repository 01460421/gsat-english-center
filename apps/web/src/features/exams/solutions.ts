/**
 * 英文歷屆試題的本站詳解（scripts/lib/english-solutions-data.mjs 產生，寫法見 docs/english-solutions-guide.md）：
 *   /data/exams/solutions/{id}.json   一份考卷已複核的詳解；考卷的 site_solutions 有值才有這個檔案，看答案或交卷後才下載
 */
import { fetchDataFile, isRecord, memoizeAsync } from '../../data/client';

export interface SolutionEvidence {
  /** stem 題幹、passage 選文、part:A 多文本的其中一篇、figure 圖表、option:B 選項本身。 */
  where: string;
  /** 原文逐字的片段；可能含空格記號 [[11]]。 */
  quote: string;
  /** 這句證據是在說明哪個選項；沒有特定選項是 null。 */
  option: string | null;
  /** 這句話的意思。 */
  note: string;
}

export interface QuestionSolution {
  tested: string;
  evidence: SolutionEvidence[];
  reason: string;
  /** 共用選項庫的題目，理由相同的選項寫在同一行。 */
  wrong_options: { options: string[]; why: string }[];
}

export interface ExamSolutions {
  version: string;
  id: string;
  count: number;
  /** 依題號（label）。 */
  items: Partial<Record<string, QuestionSolution>>;
}

const loader = memoizeAsync((id: string) =>
  fetchDataFile(`exams/solutions/${id}.json`, (body: unknown): body is ExamSolutions => isRecord(body) && body.id === id && isRecord(body.items)),
);

export function loadExamSolutions(id: string): Promise<ExamSolutions> {
  return loader(id);
}
