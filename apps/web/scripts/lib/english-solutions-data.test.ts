/** 英文詳解的輸出規則：只公開複核過的選擇題。 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildEnglishSolutions } from './english-solutions-data.mjs';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'en-sol-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const papers = [{
  id: 'gsat-999',
  sections: [{ groups: [{ questions: [
    { label: '1', mode: 'single_choice', answer: 'B' },
    { label: '2', mode: 'multi_select', answer: ['A', 'C'] },
    { label: '3', mode: 'short_answer', answer: 'x' },
  ] }] }],
}];
const item = (label: string, official: string, status = 'passed', flags: unknown[] = []) => ({
  label, skill: 'detail', tested: 't', evidence: [], reason: 'r', wrong_options: [], check: { official, status, solver_a: null, solver_b: null, note: null }, flags,
});
const write = (items: unknown[], name = 'gsat-999', extra = {}) =>
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ schema: 'gsat-english-solutions/v1', paper_id: name, status: 'partial', items, ...extra }));
const build = () => buildEnglishSolutions({ solutionsDir: dir, papers, relative: (f) => path.basename(f) });

it('輸出學生看的欄位，不輸出解題紀錄', () => {
  write([item('1', 'B'), item('2', 'AC', 'resolved', [{ severity: 'resolved', detail: 'd' }])]);
  const out = build();
  expect(out.solutions).toEqual([{ id: 'gsat-999', count: 2, items: { '1': { tested: 't', evidence: [], reason: 'r', wrong_options: [] }, '2': expect.any(Object) } }]);
  expect(out.warnings).toEqual([]);
  expect(out.inputs).toHaveLength(1);
});

it('還沒複核的不輸出；整份都沒有就不產生檔案', () => {
  write([item('1', 'B', 'pending')]);
  expect(build()).toMatchObject({ solutions: [], withheld: 1, warnings: [] });
});

it('答案不同、非選擇題、有待確認的問題：不輸出並警告', () => {
  write([item('1', 'A'), item('2', 'AC', 'passed', [{ severity: 'owner_review', detail: 'd' }]), item('3', 'x')]);
  const out = build();
  expect(out.solutions).toEqual([]);
  expect(out.warnings).toEqual([expect.stringContaining('第 1 題的答案和試題不同'), expect.stringContaining('第 2 題還有待確認'), expect.stringContaining('第 3 題不是')]);
});

it('目錄不存在、對不到考卷、格式不對', () => {
  expect(buildEnglishSolutions({ solutionsDir: path.join(dir, 'none'), papers, relative: String }).solutions).toEqual([]);
  write([item('1', 'B')], 'gsat-998');
  expect(build().warnings).toEqual([expect.stringContaining('對不到考卷')]);
  write([], 'gsat-999', { schema: 'x' });
  expect(build).toThrow(/schema 應該是/);
});
