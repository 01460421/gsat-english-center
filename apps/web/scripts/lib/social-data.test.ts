// @vitest-environment node
/**
 * 社會科資料輸出（lib/social-data.mjs）的單元測試：在暫存目錄造一份小卷子，不讀 data/。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SocialDataError, buildSocialData } from './social-data.mjs';

let root = '';

const figure = (id: string, ext = 'png') => ({
  id,
  label: '圖1',
  kind: 'map',
  alt: '一張標出甲、乙兩地的示意地圖',
  file: `data/exams/figures-social/gsat-social-115/${id}.${ext}`,
  width: 10,
  height: 10,
  source: { page: 2, bbox_pt: [0, 0, 1, 1] },
  rights_check: true,
});

const item = (no: number, over: Record<string, unknown> = {}) => ({
  no,
  label: String(no),
  type: 'single',
  subject: 'geography',
  stem: '何者正確？',
  options: { A: '甲', B: '乙', C: '丙', D: '丁' },
  answer: 'A',
  points: 2,
  stats: { P: 0.5, D: 0.3 },
  figures: [],
  tables: [],
  ...over,
});

function paper(year = 115, over: Record<string, unknown> = {}) {
  return {
    schema: 'gsat-social-exam/v1',
    id: `gsat-social-${year}`,
    exam: 'gsat',
    subject: 'social',
    year,
    session: 'regular',
    title: '測試卷',
    time_minutes: 110,
    full_score: 8,
    sources: { paper: { name: 'p.pdf', sha256: 'x' } },
    scoring_rules: null,
    parts: [{ title: '第壹部分', points: 8, sections: ['s1'] }],
    sections: [
      {
        id: 's1',
        type: 'mixed',
        title: '第壹部分',
        instructions: null,
        points_total: 8,
        groups: [
          {
            id: 's1g1',
            group_label: '1-3為題組',
            stem: '共用題文\n[[FIG:1]]',
            figures: [figure('f1')],
            tables: [],
            items: [
              item(1),
              item(2, { subject: 'civics', options: { A: '', B: '' }, options_figures: { A: figure('f2a', 'jpg') } }),
              item(3, { type: 'constructed', subject: 'history', options: null, answer: null, points: 4, stats: undefined }),
            ],
          },
        ],
      },
    ],
    extraction: { method: 'x' },
    ...over,
  };
}

function write(rel: string, value: unknown) {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}

const build = () =>
  buildSocialData({
    parsedDir: path.join(root, 'data/exams/parsed-social'),
    solutionsDir: path.join(root, 'data/exams/social-solutions'),
    unitsFile: path.join(root, 'data/exams/social-units.json'),
    repoRoot: root,
    relative: (f: string) => path.relative(root, f),
  });

const unit = (id: string, subject: string) => ({ id, subject, stage: 'senior', theme: '主題', name: '項目' });

const solution = (no: number, over: Record<string, unknown> = {}) => ({
  no,
  type: 'single',
  subject: 'geography',
  units: ['geo.Ac'],
  tested: '判讀地圖',
  reading: [{ ref: 'group.f1', how: '先看圖例' }],
  reasoning: ['第一步', '第二步'],
  wrong_options: [{ option: 'B', why: '和圖不符' }],
  answer_display: 'A',
  model_answer: null,
  self_check: [],
  takeaway: '先看圖例',
  common_mistake: '沒看圖例',
  time_sensitive: [],
  check: { official: 'A', solver_a: 'A', solver_b: 'A', status: 'passed', note: null },
  flags: [],
  ...over,
});

const solutionFile = (items: unknown[], over: Record<string, unknown> = {}) => ({
  schema: 'gsat-social-solutions/v1',
  paper_id: 'gsat-social-115',
  status: 'partial',
  items,
  ...over,
});

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'social-data-'));
  write('data/exams/figures-social/gsat-social-115/f1.png', 'x');
  write('data/exams/figures-social/gsat-social-115/f2a.jpg', 'x');
  write('data/exams/social-units.json', { schema: 'gsat-social-units/v1', units: [unit('geo.Ac', 'geography'), unit('his.Ba', 'history')] });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('buildSocialData', () => {
  it('輸出摘要、卷子與圖檔，去掉只給維護者看的欄位', () => {
    write('data/exams/parsed-social/gsat-social-115.json', paper());
    const out = build();
    expect(out.summaries).toEqual([
      expect.objectContaining({
        id: 'gsat-social-115',
        question_count: 3,
        single_count: 2,
        constructed_count: 1,
        auto_max: 4,
        manual_max: 4,
        has_stats: true,
        subjects: { history: 1, geography: 1, civics: 1 },
      }),
    ]);
    expect([...out.assets.keys()]).toEqual(['social/figures/gsat-social-115/f1.png', 'social/figures/gsat-social-115/f2a.jpg']);
    const text = JSON.stringify(out.papers);
    for (const key of ['sources', 'extraction', 'bbox_pt', 'rights_check']) expect(text).not.toContain(key);
    expect(text).toContain('"file":"social/figures/gsat-social-115/f2a.jpg"');
  });

  it('下架的圖（removed）：圖檔不輸出，有沒有原檔都建得起來；保留替代文字，其他圖不受影響', () => {
    const p = paper();
    const group = p.sections[0]!.groups[0]!;
    Object.assign(group.figures[0]!, { removed: true });
    write('data/exams/parsed-social/gsat-social-115.json', p);
    const check = () => {
      const out = build();
      expect([...out.assets.keys()]).toEqual(['social/figures/gsat-social-115/f2a.jpg']);
      const text = JSON.stringify(out.papers);
      expect(text).not.toContain('f1.png');
      expect(text).toContain(
        '{"id":"f1","label":"圖1","kind":"map","alt":"一張標出甲、乙兩地的示意地圖","file":"","width":10,"height":10,"removed":true}',
      );
      expect(text.match(/"removed"/g)).toHaveLength(1);
    };
    check();
    rmSync(path.join(root, 'data/exams/figures-social/gsat-social-115/f1.png'));
    check();
  });

  it('選項的圖也可以單獨下架；removed 是 false 時照常輸出、缺檔照樣擋下，寫成別的型別會擋下', () => {
    const withOption = (removed: unknown) => {
      const p = paper();
      Object.assign((p.sections[0]!.groups[0]!.items[1] as unknown as { options_figures: { A: object } }).options_figures.A, { removed });
      write('data/exams/parsed-social/gsat-social-115.json', p);
    };
    withOption(true);
    expect([...build().assets.keys()]).toEqual(['social/figures/gsat-social-115/f1.png']);
    withOption('yes');
    expect(build).toThrow(/removed 只能是/);
    withOption(false);
    expect(build().assets.size).toBe(2);
    expect(JSON.stringify(build().papers)).not.toContain('removed');
    rmSync(path.join(root, 'data/exams/figures-social/gsat-social-115/f2a.jpg'));
    expect(build).toThrow(/找不到圖檔/);
  });

  it('新的年度在前；沒有資料夾時是空的', () => {
    expect(build().papers).toEqual([]);
    const plain = { sections: [], parts: [] };
    write('data/exams/parsed-social/gsat-social-111.json', paper(111, plain));
    write('data/exams/parsed-social/gsat-social-115.json', paper(115, plain));
    expect(build().papers.map((p) => p.year)).toEqual([115, 111]);
  });

  it('出現官方參考答案欄位、缺圖檔、檔名不符就停下來', () => {
    write('data/exams/parsed-social/gsat-social-115.json', { ...paper(), rubric: '…' });
    expect(build).toThrow(SocialDataError);
    write('data/exams/parsed-social/gsat-social-115.json', paper());
    rmSync(path.join(root, 'data/exams/figures-social/gsat-social-115/f1.png'));
    expect(build).toThrow(/找不到圖檔/);
    write('data/exams/parsed-social/gsat-social-115.json', paper(114));
    expect(build).toThrow(/檔名/);
  });
});

describe('本站詳解', () => {
  const SOLUTIONS = 'data/exams/social-solutions/gsat-social-115.json';
  beforeEach(() => write('data/exams/parsed-social/gsat-social-115.json', paper()));

  it('沒有詳解檔：items 是空的，單元清單照常輸出', () => {
    const out = build();
    expect(out.solutions).toEqual([{ id: 'gsat-social-115', count: 0, items: {} }]);
    expect(out.summaries[0]?.solution_count).toBe(0);
    expect(out.units.map((u) => u.id)).toEqual(['geo.Ac', 'his.Ba']);
    expect(out.warnings).toEqual([]);
  });

  it('輸出複核過的題目，去掉 check 與 flags；詳解檔與單元清單算進資料版本', () => {
    const parts = [{ label: '理由', kind: 'text', lead_in: null, text: '示範', limit: null, points: 4 }];
    write(
      SOLUTIONS,
      solutionFile([
        solution(1),
        solution(3, {
          type: 'constructed',
          subject: 'history',
          units: ['his.Ba', 'geo.Ac'],
          answer_display: '示範',
          model_answer: { parts },
          check: { official: null, solver_a: '甲', solver_b: '乙', status: 'resolved', note: null },
          flags: [{ severity: 'resolved', detail: '重新解題後一致' }],
        }),
      ]),
    );
    const out = build();
    expect(out.warnings).toEqual([]);
    expect(Object.keys(out.solutions[0]!.items)).toEqual(['1', '3']);
    expect(out.solutions[0]!.items['3']).toMatchObject({ model_answer: { parts }, units: ['his.Ba', 'geo.Ac'] });
    expect(JSON.stringify(out.solutions)).not.toMatch(/"check"|"flags"|solver_a/);
    expect(out.summaries[0]?.solution_count).toBe(2);
    expect(out.inputs.map((f) => path.relative(root, f))).toEqual(expect.arrayContaining([SOLUTIONS, 'data/exams/social-units.json']));
  });

  it('每題的單元：還沒公開的詳解也列，只有單元、沒有答案；單元不在清單就不列', () => {
    write(
      SOLUTIONS,
      solutionFile([solution(1), solution(2, { units: ['geo.Zz'] }), solution(3, { units: ['his.Ba', 'geo.Ac'], check: { status: 'pending', note: '兩人答案不同' } })]),
    );
    expect(build().unitItems).toEqual([
      { paper: 'gsat-social-115', year: 115, label: '1', units: ['geo.Ac'] },
      { paper: 'gsat-social-115', year: 115, label: '3', units: ['his.Ba', 'geo.Ac'] },
    ]);
  });

  it.each([
    ['待複核', { check: { status: 'pending' } }, '還沒複核'],
    ['沒有 check', { check: undefined }, '還沒複核'],
    ['待站主決定', { flags: [{ severity: 'owner_review', detail: 'x' }] }, '待確認'],
    ['內容待確認', { flags: [{ severity: 'needs_check', detail: 'x' }] }, '待確認'],
    ['答案不同', { answer_display: 'B' }, '官方答案不同'],
    ['分科不同', { subject: 'civics' }, 'type 或 subject'],
    ['單元不在清單', { units: ['geo.Zz'] }, '單元不在清單'],
    ['缺欄位', { takeaway: undefined }, 'takeaway'],
    ['禁止字詞', { takeaway: '依評分原則' }, '禁止字詞'],
  ])('%s 的題目不輸出，印出原因', (_name, over, reason) => {
    write(SOLUTIONS, solutionFile([solution(1, over)]));
    const out = build();
    expect(out.solutions[0]).toMatchObject({ count: 0, items: {} });
    expect(out.warnings).toEqual([expect.stringContaining(reason)]);
  });

  it('題號不在卷子裡、重複、檔名對不到卷子只警告；schema、paper_id、單元清單不對就停止', () => {
    write(SOLUTIONS, solutionFile([solution(99), solution(1), solution(1), 'x']));
    write('data/exams/social-solutions/gsat-social-120.json', {});
    expect(build().warnings).toHaveLength(4);
    write(SOLUTIONS, solutionFile([], { paper_id: 'gsat-social-114' }));
    expect(build).toThrow(SocialDataError);
    write(SOLUTIONS, solutionFile([], { schema: 'x' }));
    expect(build).toThrow(SocialDataError);
    rmSync(path.join(root, SOLUTIONS));
    write('data/exams/social-units.json', { schema: 'gsat-social-units/v1', units: [unit('geo.Ac', 'geography'), unit('geo.Ac', 'geography')] });
    expect(build).toThrow('重複');
  });
});
