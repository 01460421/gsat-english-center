// @vitest-environment node
/**
 * 真的模擬卷（含草稿）轉出來的資料：題數與配分對得上、標準答案自己拿滿分、圖檔都在、題庫那邊有標記、不帶提示。
 * 還沒有卷子時只檢查清單是空的。GSAT_SUBJECTS_DIR 可以指到還沒合併的內容。
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { toLoadedPaper, type MockFile, type MockIndex, type MockQuestion } from '../../src/features/mock/subject/data';
import { isMockPaperId, mockPaperName } from '../../src/features/mock/subject/names';
import { scorePaper, totalOf } from '../../src/features/mock/subject/score';
import { buildMocksData } from './mocks-data.mjs';

const SUBJECTS = process.env['GSAT_SUBJECTS_DIR'] ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'data', 'subjects');
const built = buildMocksData({ subjectsDir: SUBJECTS, drafts: true });
const index = built.files.get('mocks/index.json') as MockIndex;
const right = (q: MockQuestion): string[] => (q.item.type === 'fill' ? q.item.fill!.cells : q.item.type === 'short' ? q.item.accepted!.slice(0, 1) : q.item.type === 'constructed' ? [] : q.item.answer!);

describe('模擬卷資料', () => {
  it('清單和檔案一致；沒標 ready 的平常不輸出', () => {
    expect(index.papers).toHaveLength(built.files.size - 1);
    const ready = buildMocksData({ subjectsDir: SUBJECTS });
    expect(ready.count).toBeLessThanOrEqual(built.count);
    for (const p of index.papers) {
      expect(isMockPaperId(p.id), p.id).toBe(true);
      // 首頁與成績單的名稱不讀資料檔，要和卷子寫的一樣。
      expect(p.title).toBe(mockPaperName(p.id));
    }
  });
  it.each(index.papers.map((p) => [p.id, p] as const))('%s', (id, entry) => {
    const paper = toLoadedPaper(built.files.get(`mocks/${id}.json`) as MockFile);
    expect(paper.questions).toHaveLength(entry.items);
    expect(paper.questions.reduce((n, q) => n + q.points, 0)).toBe(paper.file.full_score);
    expect(new Set(paper.questions.map((q) => q.ref)).size).toBe(entry.items);
    const answers = Object.fromEntries(paper.questions.map((q) => [q.label, right(q)]));
    const self = Object.fromEntries(paper.questions.flatMap((q) => (q.selfPoints ? [[q.label, { on: q.selfPoints.map((_, i) => i), done: true }]] : [])));
    expect(totalOf(scorePaper(paper, answers, { accepted: [], self }))).toBe(paper.file.full_score);
    expect(totalOf(scorePaper(paper, {}, { accepted: [], self: Object.fromEntries(Object.keys(self).map((k) => [k, { on: [], done: true }])) }))).toBe(0);
    for (const q of paper.questions) {
      expect(q.item.hints).toEqual([]);
      expect(q.item.steps.length, `${q.ref} 沒有解法`).toBeGreaterThan(0);
      if (q.selfPoints) expect(q.selfPoints).toHaveLength(q.item.self_check!.length);
      if (!q.fresh) expect(built.used.get(q.ref)).toBe(id);
      for (const f of q.group.figures) expect(existsSync(built.assets.get(f.file) ?? ''), f.file).toBe(true);
    }
    expect(entry.refs).toEqual(paper.questions.filter((q) => !q.fresh).map((q) => q.ref));
  });
});
