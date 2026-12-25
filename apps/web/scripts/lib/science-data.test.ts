// @vitest-environment node
/** 自然科資料輸出（lib/science-data.mjs）的單元測試：在暫存目錄造小卷子，不讀 data/。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScienceDataError, buildScienceData } from './science-data.mjs';

let root = '';
type Obj = Record<string, unknown>;

const figure = (id: string, ext = 'png', over: Obj = {}) => ({
  id, label: '圖1', kind: 'chart', alt: '一張溫度對時間的曲線圖', file: `data/exams/figures-science/gsat-nat-115/${id}.${ext}`, width: 10, height: 10,
  source: { page: 2, bbox_pt: [0, 0, 1, 1] }, rights_check: true, ...over,
});
const item = (no: number, over: Obj = {}) => ({
  no, label: String(no), type: 'single', field: 'physics', stem: '何者正確？', options: { A: '甲', B: '乙' }, answer: 'A', points: 2,
  tags: { units: ['phy_newton'] }, stats: { P: 0.5, D: 0.3 }, figures: [], tables: [], ...over,
});
function paper(id = 'gsat-nat-115', over: Obj = {}, items?: Obj[], figures: Obj[] = [figure('f1')]) {
  return {
    schema: 'gsat-science-exam/v1', id, exam: 'gsat', subject: 'science', year: Number(id.slice(-3)), session: 'regular', title: '測試卷', time_minutes: 110, full_score: 8,
    sources: { paper: { name: 'p.pdf' } }, scoring_rules: null, reference: null, parts: [],
    sections: [{
      id: 's1', type: 'choice', title: '第壹部分', instructions: null, points_total: 8,
      groups: [{ id: 's1g1', group_label: null, stem: null, figures, tables: [], items: items ?? [
        item(1),
        item(2, { type: 'multi', answer: ['A'], options_figures: { A: figure('f2a', 'jpg') }, tags: { units: ['phy_newton', 'chem_redox'] } }),
        item(3, { type: 'constructed', field: 'biology', options: null, answer: null, points: 4, stats: undefined, tags: { units: ['bio_cell'] } }),
      ] }],
    }],
    extraction: { method: 'x' }, ...over,
  };
}
const solution = (no: number, over: Obj = {}) => ({
  no, type: 'single', key_idea: '關鍵', steps: ['一'], options: { A: { select: true, reason: '對' }, B: { select: false, reason: '錯' } }, parts: null, common_mistake: null,
  difficulty: { level: '進階練習', official_p: 0.5, basis: '官方答對率' }, check: { official: 'A', solver_a: 'A', solver_b: 'A', agree: true }, flags: [], ...over,
});
const solutions = (items: Obj[], id = 'gsat-nat-115') => ({ schema: 'gsat-science-solutions/v1', paper_id: id, note: '內部備註', items });

function write(rel: string, value: unknown) {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}
const writePaper = (p: ReturnType<typeof paper>) => write(`data/exams/parsed-science/${p.id}.json`, p);
const build = () => buildScienceData({ parsedDir: path.join(root, 'data/exams/parsed-science'), solutionsDir: path.join(root, 'data/exams/science-solutions'), repoRoot: root, relative: (f: string) => path.relative(root, f) });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'science-data-'));
  write('data/exams/figures-science/gsat-nat-115/f1.png', 'x');
  write('data/exams/figures-science/gsat-nat-115/f2a.jpg', 'x');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('buildScienceData', () => {
  it('輸出摘要、卷子、圖檔與詳解；維護用的欄位都不輸出', () => {
    writePaper(paper());
    write('data/exams/science-solutions/gsat-nat-115.json', solutions([solution(1), solution(2, { type: 'multi', check: { agree: false }, flags: [{ severity: 'owner_review', detail: '內部' }] })]));
    const out = build();
    expect(out.summaries).toEqual([
      expect.objectContaining({
        id: 'gsat-nat-115', question_count: 3, single_count: 1, multi_count: 1, constructed_count: 1, auto_max: 4, manual_max: 4, has_stats: true, solution_count: 2,
        fields: { physics: 2, biology: 1 }, units: { phy_newton: 2, chem_redox: 1, bio_cell: 1 },
      }),
    ]);
    expect([...out.assets.keys()]).toEqual(['science/figures/gsat-nat-115/f1.png', 'science/figures/gsat-nat-115/f2a.jpg']);
    const text = JSON.stringify([out.papers, out.solutions]);
    for (const key of ['sources', 'extraction', 'bbox_pt', 'rights_check', 'solver_a', 'flags', '內部']) expect(text).not.toContain(key);
    expect(text.match(/"level":(?:"進階練習"|null)/g)).toHaveLength(5);
    expect(out.solutions[0]?.items['1']).toMatchObject({ level: '進階練習', checked: true });
    expect(out.solutions[0]?.items['2']).toMatchObject({ checked: false });
  });

  it('重解結論和官方不同、還沒定論的選項標成 disputed；已釐清的與非選擇題的待辦不標', () => {
    writePaper(paper());
    const open = [{ severity: 'owner_review', detail: '內部' }];
    const multi = (check: Obj, flags: Obj[]) => solution(2, { type: 'multi', check: { official: 'A', ...check }, flags });
    const run = (items: Obj[]) => {
      write('data/exams/science-solutions/gsat-nat-115.json', solutions(items));
      return build().solutions[0]?.items ?? {};
    };
    expect(run([multi({ solver_a: 'AB', solver_b: 'A', agree: false }, open)])['2']).toMatchObject({ disputed: ['B'], checked: false });
    expect(run([multi({ solver_a: 'AB', solver_b: 'A', agree: false }, [{ severity: 'resolved', detail: 'x' }])])['2']).not.toHaveProperty('disputed');
    expect(run([solution(3, { type: 'constructed', options: null, parts: [], check: { official: null, solver_a: 'A', solver_b: 'B', agree: false }, flags: open })])['3']).not.toHaveProperty('disputed');
  });

  it('「已獨立驗算」：有待確認的事或解題者事先看過結論就不標；沒有爭議選項的待確認另外標 pending', () => {
    writePaper(paper());
    const run = (over: Obj) => {
      write('data/exams/science-solutions/gsat-nat-115.json', solutions([solution(3, { type: 'constructed', options: null, parts: [], ...over })]));
      return build().solutions[0]?.items['3'];
    };
    const check = { official: null, solver_a: 'A', solver_b: 'A', agree: true };
    const resolved = { severity: 'resolved', detail: 'x' };
    expect(run({ check, flags: [resolved] })).toMatchObject({ checked: true });
    expect(run({ check, flags: [resolved] })).not.toHaveProperty('pending');
    expect(run({ check, flags: [resolved, { severity: 'owner_review', detail: '內部' }] })).toMatchObject({ checked: false, pending: true });
    expect(run({ check: { ...check, verified: false }, flags: [resolved] })).toMatchObject({ checked: false });
    expect(run({ check: { ...check, agree: false }, flags: [] })).toMatchObject({ checked: false });
  });

  it('沒有詳解也能輸出；分科卷子排在學測自然後面，同一科新的在前', () => {
    const plain = [item(1)];
    writePaper(paper('gsat-nat-114', {}, plain, []));
    writePaper(paper('gsat-nat-115', {}, plain, []));
    writePaper(paper('ast-bio-115', { exam: 'ast', subject: 'biology' }, plain, []));
    writePaper(paper('ast-phy-115', { exam: 'ast', subject: 'physics' }, plain, []));
    const out = build();
    expect(out.summaries.map((s) => [s.id, s.solution_count])).toEqual([['gsat-nat-115', 0], ['gsat-nat-114', 0], ['ast-phy-115', 0], ['ast-bio-115', 0]]);
    expect(out.solutions.every((s) => s.count === 0)).toBe(true);
  });

  it('101–110 與補考：109r 排在 109 後面；非選擇題以「一、1」為鍵；超出現行課程的不算進單元；disputed 照詳解檔', () => {
    const over = { exam: 'ast', subject: 'physics', curriculum: 'pre108' };
    const old = [
      item(1, { options_figures: undefined }),
      item(2, { label: '一、1', type: 'constructed', options: null, answer: null, stats: undefined }),
      item(3, { label: '一、2', type: 'constructed', options: null, answer: null, stats: undefined, out_of_syllabus: '現行課程不教' }),
    ];
    writePaper(paper('ast-phy-109r', { ...over, year: 109, session: 'makeup' }, old, []));
    writePaper(paper('ast-phy-109', over, old, []));
    writePaper(paper('ast-phy-110', over, old, []));
    const written = (no: number) => solution(no, { type: 'constructed', options: null, parts: [] });
    write('data/exams/science-solutions/ast-phy-109r.json', solutions([solution(1, { disputed: ['B'], flags: [{ severity: 'owner_review', detail: 'x' }] }), written(2), written(3)], 'ast-phy-109r'));
    const out = build();
    expect(out.summaries.map((s) => [s.id, s.session, s.curriculum, s.units])).toEqual([
      ['ast-phy-110', 'regular', 'pre108', { phy_newton: 2 }],
      ['ast-phy-109', 'regular', 'pre108', { phy_newton: 2 }],
      ['ast-phy-109r', 'makeup', 'pre108', { phy_newton: 2 }],
    ]);
    const makeup = out.solutions.find((s) => s.id === 'ast-phy-109r');
    expect(Object.keys(makeup?.items ?? {})).toEqual(['1', '一、1', '一、2']);
    expect(makeup?.items['1']).toMatchObject({ disputed: ['B'], checked: false });
    expect(JSON.stringify(out.papers.find((p) => p.id === 'ast-phy-109r')).match(/"level":"進階練習"/g)).toHaveLength(3);
  });

  it('下架的圖：不輸出圖檔，保留文字說明，原檔不在也建得起來', () => {
    writePaper(paper('gsat-nat-115', {}, [item(1)], [figure('f1', 'png', { removed: true, file: 'data/exams/figures-science/gsat-nat-115/none.png' })]));
    const out = build();
    expect(out.assets.size).toBe(0);
    expect(JSON.stringify(out.papers)).toContain('"file":"","width":10,"height":10,"removed":true');
  });

  it.each<[string, () => void, RegExp]>([
    ['非選擇題的官方參考答案', () => writePaper(paper('gsat-nat-115', {}, [item(1, { reference_answer: 'x' })])), /不能公開的欄位：reference_answer/],
    ['考科與代號不一致', () => writePaper(paper('ast-phy-115')), /subject 不一致/],
    ['補考的代號沒有 r', () => writePaper(paper('ast-phy-109', { exam: 'ast', subject: 'physics', session: 'makeup' })), /subject 不一致/],
    ['沒有單元', () => writePaper(paper('gsat-nat-115', {}, [item(1, { tags: { units: [] } })])), /沒有單元/],
    ['缺圖檔', () => writePaper(paper('gsat-nat-115', {}, [item(1)], [figure('nope')])), /找不到圖檔/],
    ['替代文字太短', () => writePaper(paper('gsat-nat-115', {}, [item(1)], [figure('f1', 'png', { alt: '圖' })])), /alt 太短/],
    ['詳解沒有對應的卷子', () => { writePaper(paper()); write('data/exams/science-solutions/gsat-nat-114.json', solutions([], 'gsat-nat-114')); }, /沒有對應的試題檔/],
    ['詳解的題型不同', () => { writePaper(paper()); write('data/exams/science-solutions/gsat-nat-115.json', solutions([solution(3)])); }, /第 3 題：和試題檔對不上/],
    ['詳解的選項不同', () => { writePaper(paper()); write('data/exams/science-solutions/gsat-nat-115.json', solutions([solution(1, { options: { A: { select: true, reason: 'x' } } })])); }, /選項和試題檔不同/],
  ])('擋下：%s', (_name, setup, message) => {
    setup();
    expect(build).toThrow(ScienceDataError);
    expect(build).toThrow(message);
  });
});
