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

const build = () => buildSocialData({ parsedDir: path.join(root, 'data/exams/parsed-social'), repoRoot: root, relative: (f: string) => path.relative(root, f) });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'social-data-'));
  write('data/exams/figures-social/gsat-social-115/f1.png', 'x');
  write('data/exams/figures-social/gsat-social-115/f2a.jpg', 'x');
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
