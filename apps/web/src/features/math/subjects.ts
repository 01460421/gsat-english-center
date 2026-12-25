/** 考科分頁：網址的 ?subject= 值、名稱與要列的卷子（入口與依主題挑歷屆題共用；數A 是入口的預設）。 */
import type { MathPaperSummary } from '../../data/math';

export const SUBJECT_TABS = [
  { exam: 'gsat', value: 'a', label: '數學A', match: (p: Pick<MathPaperSummary, 'subject' | 'era'>) => p.subject === 'math_a' && p.era === '108課綱' },
  { exam: 'gsat', value: 'b', label: '數學B', match: (p: Pick<MathPaperSummary, 'subject' | 'era'>) => p.subject === 'math_b' && p.era === '108課綱' },
  { exam: 'gsat', value: 'old', label: '舊課綱', match: (p: Pick<MathPaperSummary, 'subject' | 'era'>) => p.subject === 'math' },
  { exam: 'ast', value: 'ast-a', label: '數學甲', match: (p: Pick<MathPaperSummary, 'subject' | 'era'>) => p.subject === 'ast_math_a' },
  { exam: 'ast', value: 'ast-b', label: '數學乙', match: (p: Pick<MathPaperSummary, 'subject' | 'era'>) => p.subject === 'ast_math_b' },
] as const;
export type SubjectTab = (typeof SUBJECT_TABS)[number]['value'];

export function parseSubjectTab(value: string | null): SubjectTab {
  return SUBJECT_TABS.some((t) => t.value === value) ? (value as SubjectTab) : 'a';
}

/** 卷子 id → 考科分頁。 */
export function subjectOfPaperId(id: string): SubjectTab {
  if (id.startsWith('ast-mathb-')) return 'ast-b';
  if (id.startsWith('ast-')) return 'ast-a';
  return id.startsWith('gsat-matha-') ? 'a' : id.startsWith('gsat-mathb-') ? 'b' : 'old';
}

export function yearOfPaperId(id: string): number {
  return Number(id.slice(id.lastIndexOf('-') + 1));
}
