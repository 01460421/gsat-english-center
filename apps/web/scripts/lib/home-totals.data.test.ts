// @vitest-environment node
/** 首頁寫的「已答 5／18 題」的總題數，和數學、自然、社會、國綜的卷子索引逐份比對（英文在 tests/overview.spec.ts）。 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SUBJECT_TOTAL_COUNT, subjectPaperTotal } from '../../src/features/home/examTotals';

interface Counts {
  id: string;
  question_count: number;
  constructed_count: number;
  single_count: number;
  multi_count: number;
}
const papers = (subject: string) => (JSON.parse(readFileSync(new URL(`../../public/data/${subject}/index.json`, import.meta.url), 'utf8')) as { papers: Counts[] }).papers;

it('每一份卷子都有總題數，而且和列表頁一樣', () => {
  const totals = [
    ...papers('math').map((p) => [p.id, p.question_count - p.constructed_count] as const),
    ...papers('social').map((p) => [p.id, p.single_count] as const),
    ...[...papers('science'), ...papers('chinese')].map((p) => [p.id, p.single_count + p.multi_count] as const),
  ];
  expect(SUBJECT_TOTAL_COUNT).toBe(totals.length);
  for (const [id, total] of totals) expect(subjectPaperTotal(id), id).toBe(total);
});
