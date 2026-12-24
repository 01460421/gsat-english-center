/**
 * 用寫作指南的範例檢查 social-solutions.ts 的型別檢查，並確認範例用的單元都在 data/exams/social-units.json。
 * 內容規則由 tools/validate_social_solutions.py 檢查。這是 vitest 的 data 專案（`npm run test:data`）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSocialSolution, isSocialSolutions, isSocialUnitItems, isSocialUnits } from './social-solutions';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const guide = readFileSync(join(ROOT, 'docs', 'social-solutions-guide.md'), 'utf8');
const units = JSON.parse(readFileSync(join(ROOT, 'data', 'exams', 'social-units.json'), 'utf8')) as { units: { id: string }[] };
const unitIds = new Set(units.units.map((u) => u.id));
const examples = [...guide.matchAll(/<!-- example: (\S+) (\d+) -->\n```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[3] ?? '') as unknown);

describe('社會科詳解的型別', () => {
  it('指南有六個範例，都通過型別檢查', () => {
    expect(examples).toHaveLength(6);
    for (const x of examples) {
      if (!isSocialSolution(x)) throw new Error(`範例不符合型別：${JSON.stringify(x).slice(0, 80)}`);
      expect(x.units.every((u) => unitIds.has(u))).toBe(true);
      expect(isSocialSolutions({ version: 'v', id: 'a', count: 1, items: { [x.no]: x } }, 'a')).toBe(true);
      expect(isSocialSolutions({ version: 'v', id: 'a', count: 1, items: { 999: x } }, 'a')).toBe(false);
    }
  });

  it('單元清單與每題的單元', () => {
    expect(isSocialUnits({ version: 'v', count: units.units.length, units: units.units })).toBe(true);
    expect(isSocialUnits({ version: 'v', count: 1, units: [{ id: 'his.A', theme: '', name: '', subject: 'math', stage: 'senior' }] })).toBe(false);
    const item = { paper: 'gsat-social-115', year: 115, label: '8', units: ['his.Da'] };
    expect(isSocialUnitItems({ version: 'v', count: 1, items: [item] })).toBe(true);
    for (const bad of [{ ...item, units: [] }, { ...item, year: '115' }, { ...item, label: 8 }]) expect(isSocialUnitItems({ version: 'v', count: 1, items: [bad] })).toBe(false);
  });

  it('少欄位或型別不對就不通過', () => {
    for (const x of examples as Record<string, unknown>[]) {
      for (const key of Object.keys(x).filter((k) => k !== 'check' && k !== 'flags')) expect(isSocialSolution({ ...x, [key]: 1.5 }), key).toBe(false);
    }
    expect(isSocialSolutions(null, 'a')).toBe(false);
  });
});
