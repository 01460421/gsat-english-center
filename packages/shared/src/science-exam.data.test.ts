/**
 * 用實際的 data/exams/parsed-science、science-solutions 檢查 science-exam.ts 的型別與批改程式。
 * 完整的資料檢查由 tools/validate_science_exam.py、validate_science_solutions.py 負責；這裡確保 TypeScript 端可以安全使用，
 * 而且官方答案用自己的批改程式算出來是選擇題滿分。還沒有檔案時只跑第一個測試。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSciencePaper, isScienceSolutionFile, iterateScienceItems, referencedScienceMedia, scienceItems, scoreSciencePaper } from './science-exam';

const DATA = join(import.meta.dirname, '..', '..', '..', 'data', 'exams');
const list = (dir: string) => (existsSync(join(DATA, dir)) ? readdirSync(join(DATA, dir)).filter((n) => n.endsWith('.json')).sort() : []);
const read = (dir: string, name: string): unknown => JSON.parse(readFileSync(join(DATA, dir, name), 'utf8'));

describe('data/exams/parsed-science', () => {
  it('檔名是認得的考卷', () => {
    for (const name of list('parsed-science')) expect(name).toMatch(/^(gsat-nat|ast-(phy|chem|bio))-\d{3}r?\.json$/);
  });

  for (const name of list('parsed-science')) {
    it(`${name} 符合型別，官方答案得選擇題滿分`, () => {
      const paper = read('parsed-science', name);
      if (!isSciencePaper(paper)) throw new Error(`${name} 不符合 gsat-science-exam/v1`);
      expect(`${paper.id}.json`).toBe(name);
      for (const { group, item } of iterateScienceItems(paper)) {
        for (const block of [item, group]) {
          const used = referencedScienceMedia(block.stem ?? '');
          expect(used.tables.size, `${paper.id} 第 ${item.label} 題`).toBe(block.tables.length);
          expect(used.figures.size, `${paper.id} 第 ${item.label} 題`).toBe(block.figures.length);
        }
      }
      const items = scienceItems(paper);
      const score = scoreSciencePaper(paper, Object.fromEntries(items.flatMap((i) => (i.answer === null ? [] : [[i.label, i.answer]]))));
      expect(score.earned).toBe(score.autoMax);
      expect(score.autoMax + score.manualMax).toBe(paper.full_score);
    });
  }
});

describe('data/exams/science-solutions', () => {
  it('每個檔案符合型別，而且有對應的考卷', () => {
    const papers = list('parsed-science');
    for (const name of list('science-solutions')) {
      const file = read('science-solutions', name);
      if (!isScienceSolutionFile(file)) throw new Error(`${name} 不符合 gsat-science-solutions/v1`);
      expect(papers).toContain(`${file.paper_id}.json`);
    }
  });
});
