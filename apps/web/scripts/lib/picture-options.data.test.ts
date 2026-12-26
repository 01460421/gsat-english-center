// @vitest-environment node
/** 看圖選答案的題目：圖片的文字說明只寫看得見的東西，不能寫出答案的名稱（113 學測第 35 題）。 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data/exams/gsat-113.json');
type Paper = { sections: { groups: { figures: { question_no?: number | null; description: string }[]; questions: { label: string; options: Record<string, string> | null }[] }[] }[] };

it('113 學測第 35 題的選項與圖片說明沒有扣件的名稱', () => {
  const groups = (JSON.parse(readFileSync(FILE, 'utf8')) as Paper).sections.flatMap((s) => s.groups);
  const options = Object.values(groups.flatMap((g) => g.questions).find((q) => q.label === '35')?.options ?? {});
  const figures = groups.flatMap((g) => g.figures).filter((f) => f.question_no === 35);
  expect(options).toHaveLength(4);
  expect(figures).toHaveLength(1);
  for (const text of [...options, ...figures.map((f) => f.description)]) expect(text).not.toMatch(/魔鬼氈|黏扣帶|四合扣|壓扣|按扣|鉤眼扣|velcro/i);
});
