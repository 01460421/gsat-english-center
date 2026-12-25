/**
 * 用實際的 data/exams/parsed-chinese、chinese-solutions 檢查 chinese-exam.ts 的型別與批改程式。
 * 完整的資料檢查由 tools/validate_chinese_exam.py、validate_chinese_solutions.py 負責；這裡確保 TypeScript 端可以安全使用，
 * 而且官方答案用自己的批改程式算出來是選擇題滿分。還沒有檔案時只檢查設定。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHINESE_UNITS, chinesePassages, chineseItems, findChineseRef, isChinesePaper, isChineseRights, isChineseSolutionFile, iterateChineseItems, scoreChinesePaper } from './chinese-exam';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const DATA = join(ROOT, 'data', 'exams');
const list = (dir: string) => (existsSync(join(DATA, dir)) ? readdirSync(join(DATA, dir)).filter((n) => n.endsWith('.json')).sort() : []);
const load = (...path: string[]): unknown => JSON.parse(readFileSync(join(...path), 'utf8'));

describe('tools/chinese_import', () => {
  it('單元清單和工具的副本相同', () => {
    const { units } = load(ROOT, 'tools', 'chinese_import', 'units.json') as { units: { code: string; name: string }[] };
    expect(Object.fromEntries(units.map((u) => [u.code, u.name]))).toEqual(CHINESE_UNITS);
  });

  it('著作權登記符合型別', () => {
    const { papers } = load(ROOT, 'tools', 'chinese_import', 'rights.json') as { papers: Record<string, unknown[]> };
    for (const rows of Object.values(papers)) for (const row of rows) expect(isChineseRights(row), JSON.stringify(row)).toBe(true);
  });
});

describe('data/exams/parsed-chinese', () => {
  it('檔名是認得的考卷', () => {
    for (const name of list('parsed-chinese')) expect(name).toMatch(/^gsat-chinese-\d{3}\.json$/);
  });

  for (const name of list('parsed-chinese')) {
    it(`${name} 符合型別，官方答案得選擇題滿分`, () => {
      const paper = load(DATA, 'parsed-chinese', name);
      if (!isChinesePaper(paper)) throw new Error(`${name} 不符合 gsat-chinese-exam/v1`);
      expect(`${paper.id}.json`).toBe(name);
      const passages = chinesePassages(paper);
      const removed = passages.some((p) => p.removed || p.paragraphs.some((x) => x.removed));
      for (const { item } of iterateChineseItems(paper)) {
        for (const ref of item.refs) if (ref.passage !== null && !removed) expect(findChineseRef(ref, passages), `${paper.id} 第 ${item.label} 題 ${ref.text}`).not.toBeNull();
      }
      const score = scoreChinesePaper(paper, Object.fromEntries(chineseItems(paper).flatMap((i) => (i.answer === null ? [] : [[i.label, i.answer]]))));
      expect(score.earned).toBe(score.autoMax);
      expect(score.autoMax + score.manualMax).toBe(paper.full_score);
    });
  }
});

describe('data/exams/chinese-solutions', () => {
  it('每個檔案符合型別，而且有對應的考卷', () => {
    const papers = list('parsed-chinese');
    for (const name of list('chinese-solutions')) {
      const file = load(DATA, 'chinese-solutions', name);
      if (!isChineseSolutionFile(file)) throw new Error(`${name} 不符合 gsat-chinese-solutions/v1`);
      expect(papers).toContain(`${file.paper_id}.json`);
    }
  });
});
