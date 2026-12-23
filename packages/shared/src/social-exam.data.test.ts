/**
 * 用實際的 data/exams/parsed-social/*.json 檢查 social-exam.ts 的型別與批改程式。
 * 完整的資料品質檢查由 tools/validate_social_exam.py 負責；這裡確保 TypeScript 端可以安全使用，
 * 而且官方答案用自己的批改程式算出來是單選滿分。這是 vitest 的 data 專案（`npm run test:data`）。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSocialPaper, iterateSocialItems, referencedSocialMedia, scoreSocialPaper, socialItems } from './social-exam';

const PARSED_DIR = join(import.meta.dirname, '..', '..', '..', 'data', 'exams', 'parsed-social');
const files = existsSync(PARSED_DIR) ? readdirSync(PARSED_DIR).filter((n) => n.endsWith('.json')).sort() : [];

describe('data/exams/parsed-social', () => {
  it('111–115 五份都在', () => {
    expect(files).toEqual([111, 112, 113, 114, 115].map((y) => `gsat-social-${y}.json`));
  });

  it.each(files)('%s 符合型別，官方答案得單選滿分', (name) => {
    const paper: unknown = JSON.parse(readFileSync(join(PARSED_DIR, name), 'utf8'));
    if (!isSocialPaper(paper)) throw new Error(`${name} 不符合 gsat-social-exam/v1`);
    expect(`${paper.id}.json`).toBe(name);
    for (const { group, item } of iterateSocialItems(paper)) {
      const at = `${paper.id} 第 ${item.label} 題`;
      expect(item.stem.includes(group.stem ?? '\u0000'), `${at} 重複了題組文字`).toBe(false);
      for (const block of [item, group]) {
        const used = referencedSocialMedia(block.stem ?? '');
        expect(used.tables.size, at).toBe(block.tables.length);
        expect(used.figures.size, at).toBe(block.figures.length);
      }
    }
    const items = socialItems(paper);
    const score = scoreSocialPaper(paper, Object.fromEntries(items.filter((i) => i.answer !== null).map((i) => [i.label, i.answer as string])));
    expect(score.earned).toBe(score.autoMax);
    expect(score.correctCount).toBe(items.filter((i) => i.type === 'single').length);
    expect(score.autoMax + score.manualMax).toBe(paper.full_score);
  });
});
