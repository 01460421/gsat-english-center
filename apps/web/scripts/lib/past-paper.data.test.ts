// @vitest-environment node
/** 歷屆題 → 單元的對照和真的卷子對得起來：作答紀錄用的題號就是對照裡的題號，每份卷子都有對照。 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isExamKey } from '@gsat/shared';
import { expect, it } from 'vitest';
import type { BankUnits, PaperUnits } from '../../src/data/units';
import { MAX_GROUP_VERSION } from '../../src/features/practice/history';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data');
const read = (file: string): unknown => JSON.parse(readFileSync(path.join(DATA, file), 'utf8'));
const ID = /^[a-z]+(?:-[a-z]+)?-\d{2,3}(?:r|-[a-z]+)?\.json$/;
/** 題號：英文的題目在 questions，其他科在 items；只取題號，不讀內容。 */
const labelsOf = (paper: unknown): string[] => (paper as { sections: { groups: { items?: { label: string }[]; questions?: { label: string }[] }[] }[] }).sections.flatMap((s) => s.groups.flatMap((g) => (g.items ?? g.questions ?? []).map((q) => q.label)));

it('每份卷子都有對照，對照裡的題號都在卷子上', () => {
  let papers = 0;
  const odd = new Set<string>();
  for (const dir of ['exams', 'math', 'social', 'science', 'chinese']) {
    for (const file of readdirSync(path.join(DATA, dir)).filter((f) => ID.test(f))) {
      papers += 1;
      expect(existsSync(path.join(DATA, 'units/by-paper', file)), file).toBe(true);
      const labels = new Set(labelsOf(read(`${dir}/${file}`)));
      const { units } = read(`units/by-paper/${file}`) as PaperUnits;
      expect(Object.keys(units).filter((l) => !labels.has(l) || !isExamKey(`${file.slice(0, -5)}#${l}`)), file).toEqual([]);
      for (const l of Object.keys(units)) if (!/^\d+$/.test(l)) odd.add(l);
    }
  }
  expect(papers).toBe(readdirSync(path.join(DATA, 'units/by-paper')).length);
  expect(papers).toBeGreaterThan(150);
  expect([...odd]).toEqual(expect.arrayContaining(['A', '一(1)', '一、2']));
});
it('題型練習的題號是 1 起的數字，版本在 MAX_GROUP_VERSION 以內', () => {
  const groups = Object.entries((read('units/by-bank.json') as BankUnits).groups);
  expect(groups.length).toBeGreaterThan(200);
  expect(groups.filter(([key, labels]) => Number(key.split('@')[1]) > MAX_GROUP_VERSION || Object.keys(labels).some((l) => !/^[1-9]\d*$/.test(l))).map(([key]) => key)).toEqual([]);
});
