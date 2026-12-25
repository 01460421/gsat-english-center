/**
 * 分科測驗 111–115 與指定科目考試 101–110 的真實資料：每份卷子都有完整詳解、沒有全國統計、化學的週期表讀得出 36 個元素、
 * 有爭議的選項剛好是列出來的這些、超出現行課程的題目不進依主題挑歷屆題。
 */
import type { SciencePaperBase, ScienceSolutionFile } from '@gsat/shared';
import { scienceCorrectRate, scienceInSyllabus, scienceItems } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { parseElements } from '../../src/features/science/elements';
import type { ScienceSolutionMap } from '../../src/features/science/data';
import { scienceSolutions } from './science-data.mjs';

const byId = <T,>(files: Record<string, unknown>) => Object.fromEntries(Object.entries(files).map(([f, v]) => [f.replace(/^.*\/|\.json$/g, ''), v as T]));
const papers = byId<SciencePaperBase>(import.meta.glob('../../../../data/exams/parsed-science/*.json', { import: 'default', eager: true }));
const solutions = byId<ScienceSolutionFile>(import.meta.glob('../../../../data/exams/science-solutions/*.json', { import: 'default', eager: true }));
const all = Object.keys(papers).filter((id) => id.startsWith('ast-'));
const ast = all.filter((id) => (papers[id] as SciencePaperBase).curriculum === undefined);
const old = all.filter((id) => !ast.includes(id));

describe('分科測驗的資料', () => {
  it('物理、化學、生物各五年 521 題，加上 101–110 的 33 份卷子，每題都有詳解與難度', () => {
    expect(ast).toHaveLength(15);
    expect(ast.reduce((n, id) => n + scienceItems(papers[id] as SciencePaperBase).length, 0)).toBe(521);
    expect(old).toHaveLength(33);
    expect(old.reduce((n, id) => n + scienceItems(papers[id] as SciencePaperBase).length, 0)).toBe(1346);
    for (const id of all) {
      expect(solutions[id]?.items.map((s) => s.no), id).toEqual(scienceItems(papers[id] as SciencePaperBase).map((i) => i.no));
      expect(solutions[id]?.items.every((s) => s.difficulty.basis === '本站估計' && s.difficulty.official_p === null), id).toBe(true);
    }
  });
  it('沒有任何全國答對率', () => {
    for (const id of all) expect(scienceItems(papers[id] as SciencePaperBase).filter((i) => scienceCorrectRate(i) !== null), id).toEqual([]);
  });
  it('化學卷封面的週期表都能重排', () => {
    for (const id of all.filter((x) => x.startsWith('ast-chem'))) {
      const figures = papers[id]?.reference?.figures ?? [];
      expect(figures, id).toHaveLength(1);
      expect(parseElements(figures[0] as (typeof figures)[number]), id).toHaveLength(36);
    }
  });
  it('101–110：非選擇題的題號是「一、1」，不會和選擇題重複；17 題超出現行課程，都有寫原因', () => {
    for (const id of old) {
      const items = scienceItems(papers[id] as SciencePaperBase);
      expect(new Set(items.map((i) => i.label)).size, id).toBe(items.length);
      expect(items.every((i) => (i.type === 'constructed' ? /^[一二三四五六七八]/ : /^\d+$/).test(i.label)), id).toBe(true);
    }
    const outside = old.flatMap((id) => scienceItems(papers[id] as SciencePaperBase).filter((i) => !scienceInSyllabus(i)));
    expect(outside).toHaveLength(17);
    expect(outside.every((i) => (i.out_of_syllabus ?? '').length > 10)).toBe(true);
  });
  it('有爭議的選項：111–115 三題、101–110 十八題，理由都有寫', () => {
    const found = Object.entries(solutions).flatMap(([id, file]) =>
      Object.entries(scienceSolutions(file, `${id}.json`, id, (f: string) => f) as ScienceSolutionMap).flatMap(([no, s]) => (s.disputed ? [[id, no, s.disputed.join('')]] : [])),
    );
    expect(found.sort()).toEqual([
      ['ast-bio-101', '35', 'A'],
      ['ast-bio-102', '27', 'B'],
      ['ast-bio-104', '16', 'A'],
      ['ast-bio-104', '38', 'CD'],
      ['ast-bio-105', '27', 'D'],
      ['ast-bio-106', '22', 'D'],
      ['ast-bio-106', '33', 'E'],
      ['ast-bio-106', '35', 'CD'],
      ['ast-bio-107', '45', 'CD'],
      ['ast-bio-109', '34', 'DE'],
      ['ast-bio-109', '7', 'BC'],
      ['ast-bio-109r', '34', 'BC'],
      ['ast-bio-109r', '46', 'D'],
      ['ast-bio-113', '32', 'C'],
      ['ast-bio-114', '18', 'C'],
      ['ast-chem-108', '10', 'CE'],
      ['ast-chem-108', '20', 'B'],
      ['ast-chem-110', '18', 'B'],
      ['ast-chem-110', '8', 'CD'],
      ['ast-chem-110', '9', 'E'],
      ['ast-chem-114', '23', 'D'],
    ]);
  });
});
