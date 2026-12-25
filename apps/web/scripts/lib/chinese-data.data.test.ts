// @vitest-environment node
/** 真實的國綜資料（111–115）：輸出的卷子通過型別檢查、每題有詳解、每篇選文能單獨下架，其他篇不受影響。 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chineseItems, chinesePassages, isChinesePaper, type ChinesePaperBase } from '@gsat/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { buildChineseData } from './chinese-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const data = (rel: string) => path.join(ROOT, 'data', 'exams', rel);
const tmp = mkdtempSync(path.join(tmpdir(), 'chinese-real-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const build = (unpublishFile = data('chinese-unpublish.jsonl')) =>
  buildChineseData({ parsedDir: data('parsed-chinese'), solutionsDir: data('chinese-solutions'), passagesFile: data('chinese-passages.json'), unpublishFile, repoRoot: ROOT, relative: (f: string) => path.relative(ROOT, f) });
const unpublish = (rows: { paper: string; passage: string }[]) => {
  const file = path.join(tmp, 'unpublish.jsonl');
  writeFileSync(file, rows.map((r) => JSON.stringify({ ...r, date: '2026-12-01', reason: '測試' })).join('\n'));
  return build(file);
};
const papersOf = (b: ReturnType<typeof build>) => b.papers as unknown as ChinesePaperBase[];

describe('真實的國綜資料', () => {
  const real = build();
  const papers = papersOf(real);
  it('五份卷子通過前端的型別檢查，每題有難度與詳解，每篇選文有作者紀錄', () => {
    expect(papers.map((p) => p.year)).toEqual([115, 114, 113, 112, 111]);
    expect(papers.every(isChinesePaper)).toBe(true);
    const items = papers.flatMap(chineseItems);
    expect(items).toHaveLength(182);
    expect(items.filter((i) => !i.level).map((i) => i.no)).toEqual([]);
    expect(real.summaries.every((s) => s.solution_count === s.question_count)).toBe(true);
    expect(papers.flatMap(chinesePassages).filter((p) => p.credit === undefined)).toEqual([]);
  });
  it('事先看過答案才解出的題目，不寫「已由第二次獨立解題核對」；兩次獨立解題都答錯的有說明', () => {
    const rows = real.solutions.flatMap((s) => Object.values(s.items).map((i) => ({ at: `${s.id.slice(-3)}-${String(i.no)}`, checked: i.checked, note: i.review_note })));
    expect(rows.filter((r) => !r.checked).map((r) => r.at).sort()).toEqual(['111-29', '111-32', '111-34', '111-36', '112-25', '112-28', '115-30', '115-6']);
    expect(rows.filter((r) => r.note !== null).map((r) => r.at).sort()).toEqual(['112-28', '115-30']);
  });
  it('每一篇都能下架：全部下架後沒有任何選文的內文，卷子仍然能用', () => {
    const all = papers.flatMap((p) => chinesePassages(p).map((x) => ({ paper: p.id, passage: x.id })));
    const out = unpublish(all);
    const gone = papersOf(out);
    expect(gone.every(isChinesePaper)).toBe(true);
    expect(gone.flatMap(chineseItems)).toHaveLength(182);
    expect(gone.flatMap(chinesePassages).every((p) => p.removed && p.paragraphs.length + p.notes.length + p.figures.length + p.tables.length === 0)).toBe(true);
    expect(out.solutions.every((s) => Object.keys(s.passages).length === 0)).toBe(true);
    expect(out.solutions.flatMap((s) => Object.values(s.items).flatMap((i) => i.evidence as { passage: string | null; quote: string | null }[])).filter((e) => e.passage !== null && e.quote !== null)).toEqual([]);
  });
  it('下架一篇只影響那一篇', () => {
    const target = { paper: 'gsat-chinese-115', passage: 'p9a' };
    const out = papersOf(unpublish([target]));
    const before = papers.flatMap((p) => chinesePassages(p).map((x) => `${p.id}/${JSON.stringify(x)}`));
    const after = out.flatMap((p) => chinesePassages(p).map((x) => `${p.id}/${JSON.stringify(x)}`));
    expect(after.filter((x, i) => x !== before[i])).toHaveLength(1);
  });
  it('docs/design/chinese-passages.md 列了每一篇', () => {
    const doc = readFileSync(path.join(ROOT, 'docs', 'design', 'chinese-passages.md'), 'utf8');
    for (const p of papers) for (const x of chinesePassages(p)) expect(doc, `${p.id} ${x.id}`).toContain(`${x.id}`);
  });
});
