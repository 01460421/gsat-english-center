// @vitest-environment node
/** 國綜資料輸出（lib/chinese-data.mjs）的單元測試：在暫存目錄造小卷子，不讀 data/。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChineseDataError, buildChineseData, parseChineseUnpublish } from './chinese-data.mjs';

type Obj = Record<string, unknown>;
const ID = 'gsat-chinese-115';
let root = '';

const passage = (id: string, over: Obj = {}) => ({
  id, label: '甲', title: null, kind: 'classical', before: 1, boxed: false, paragraphs: [{ n: 1, kind: 'p', text: '江上有<u>孤舟</u>，不知何人。' }],
  notes: [{ term: '孤舟', text: '一艘船。' }], source: { printed: '某人〈江上〉' }, public_domain: null, rights: ['r1'], figures: [], tables: [], ...over,
});
const figure = (id: string) => ({ id, label: null, kind: 'photo', alt: '一張江邊小船的黑白照片', file: `data/exams/figures-chinese/${ID}/${id}.png`, width: 10, height: 10, source: { page: 2 } });
const item = (no: number, over: Obj = {}) => ({
  no, label: String(no), type: 'single', stem: `第${no}題[[FIG:1]]`, passages: [], notes: [], options: { A: '甲', B: '乙' }, answer: 'A', points: 2, tags: { units: ['classical_unseen'] }, stats: { P: 0.5, D: 0.3 }, refs: [], figures: [], tables: [], rights: ['r9'], ...over,
});
const paper = (over: Obj = {}) => ({
  schema: 'gsat-chinese-exam/v1', id: ID, exam: 'gsat', subject: 'chinese', year: 115, session: 'regular', title: '測試卷', time_minutes: 90, full_score: 8, sources: { paper: 'x' }, scoring_rules: null, parts: [],
  rights: [{ id: 'r1' }],
  sections: [{ id: 's1', type: 'single', title: '一', instructions: '', points_total: 8, groups: [
    { id: 's1g1', heading: null, group_label: null, intro: null, passages: [passage('p1a'), passage('p1b', { label: '乙', figures: [figure('f1')] })], items: [item(1), item(2, { type: 'multi', answer: ['A'], points: 4 })] },
    { id: 's1g2', heading: null, group_label: null, intro: null, passages: [], items: [item(3, { type: 'constructed', options: null, answer: null, stats: undefined })] },
  ] }],
  ...over,
});
const sol = (no: number, over: Obj = {}) => ({
  no, type: 'single', key_idea: '關鍵', evidence: [{ passage: 'p1a', paragraph: 1, quote: '不知何人', point: '說明' }], options: { A: { select: true, reason: '對' }, B: { select: false, reason: '錯' } }, parts: null, common_mistake: null,
  difficulty: { level: '進階練習', official_p: 0.5 }, check: { solver_a: 'A', solver_b: 'A', agree: true, independent: true, note: null }, flags: [], ...over,
});
const solutions = (over: Obj = {}) => ({ schema: 'gsat-chinese-solutions/v1', paper_id: ID, note: '內部備註', items: [sol(1), sol(2, { type: 'multi', check: { agree: true, independent: false, note: '兩次獨立解題都漏選 (B)。' }, flags: [{ severity: 'resolved' }] })], passages: [{ passage: 'p1a', translation: ['江上有一艘船。'], glossary: [] }], ...over });
const credit = { authors: [{ name: '某人', role: '作者' }], work: '〈江上〉', filled_in: false, note: null, life: '待確認' };

const at = (rel: string) => path.join(root, rel);
function write(rel: string, value: unknown) {
  mkdirSync(path.dirname(at(rel)), { recursive: true });
  writeFileSync(at(rel), typeof value === 'string' ? value : JSON.stringify(value));
}
const PAPER = `data/exams/parsed-chinese/${ID}.json`;
const SOLUTIONS = `data/exams/chinese-solutions/${ID}.json`;
const UNPUBLISH = 'data/exams/chinese-unpublish.jsonl';
const row = (passage: string, over: Obj = {}) => `${JSON.stringify({ paper: ID, passage, date: '2026-12-01', reason: '權利人要求', ...over })}\n`;
const build = () =>
  buildChineseData({
    parsedDir: at('data/exams/parsed-chinese'), solutionsDir: at('data/exams/chinese-solutions'), passagesFile: at('data/exams/chinese-passages.json'), unpublishFile: at(UNPUBLISH),
    repoRoot: root, relative: (f: string) => path.relative(root, f),
  });

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'chinese-data-'));
  write(PAPER, paper());
  write(SOLUTIONS, solutions());
  write('data/exams/chinese-passages.json', { papers: { [ID]: { p1a: credit, p1b: credit } } });
  write(UNPUBLISH, '');
  write(`data/exams/figures-chinese/${ID}/f1.png`, 'x');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('buildChineseData', () => {
  it('卷子加上作者與難度，去掉登記與來源；圖改成輸出路徑；摘要與搜尋文字', () => {
    const out = build();
    const text = JSON.stringify(out.papers);
    expect(text).not.toMatch(/"sources"|"r1"|"r9"|待確認|figures-chinese/);
    expect(text).toContain('"credit":{"authors":[{"name":"某人","role":"作者"}],"work":"〈江上〉","filled_in":false,"note":null}');
    expect(text).toContain('"level":"進階練習"');
    expect([...out.assets]).toEqual([[`chinese/figures/${ID}/f1.png`, at(`data/exams/figures-chinese/${ID}/f1.png`)]]);
    expect(out.summaries[0]).toMatchObject({ question_count: 3, single_count: 1, multi_count: 1, constructed_count: 1, auto_max: 6, manual_max: 2, solution_count: 2, removed_passages: 0, units: { classical_unseen: 3 } });
    expect(out.search[0]).toEqual({ kind: 'passage', paper: ID, year: 115, nos: [1, 2], name: '某人〈江上〉', text: '江上有孤舟，不知何人。孤舟一艘船。' });
    expect(out.search.find((r) => r.kind === 'item')?.text).toBe('第1題甲乙');
    // 本站補註的作者：搜尋得到，但標成不能直接寫在結果裡。
    write('data/exams/chinese-passages.json', { papers: { [ID]: { p1a: { ...credit, filled_in: true }, p1b: credit } } });
    expect(build().search.filter((r) => r.kind === 'passage').map((r) => r.hidden)).toEqual([true, undefined]);
  });

  it('詳解去掉核對紀錄；只有真的獨立解出同樣結果才算核對過，事後釐清的不算；爭議說明給學生看', () => {
    const { solutions: [s] } = build();
    expect(JSON.stringify(s)).not.toMatch(/solver_|flags|內部備註|difficulty/);
    expect([s?.items['1']?.checked, s?.items['2']?.checked]).toEqual([true, false]);
    expect([s?.items['1']?.review_note, s?.items['2']?.review_note]).toEqual([null, '兩次獨立解題都漏選 (B)。']);
    write(SOLUTIONS, solutions({ items: [sol(1, { check: { agree: true } })] }));
    expect(build).toThrow(/check 缺 independent/);
  });

  it('下架一篇：內文、註釋、圖、語譯、引句、搜尋都沒有，出處與其他選文照留', () => {
    write(UNPUBLISH, row('p1a') + row('p1b'));
    const out = build();
    const all = JSON.stringify([out.papers, out.solutions, out.search]);
    expect(all).not.toMatch(/孤舟|不知何人|一艘船/);
    expect(all).toContain('某人〈江上〉');
    expect(out.papers[0]?.sections[0]).toMatchObject({ groups: [{ passages: [{ id: 'p1a', removed: true, paragraphs: [] }, { id: 'p1b', removed: true }], items: [{ answer: 'A' }, {}] }, {}] });
    expect(out.assets.size).toBe(0);
    expect(out.summaries[0]?.removed_passages).toBe(2);
    write(UNPUBLISH, row('p1a'));
    const one = build();
    expect(one.papers[0]?.sections[0]).toMatchObject({ groups: [{ passages: [{ removed: true }, { paragraphs: [{ n: 1 }] }] }, {}] });
    expect(one.solutions[0]?.passages).toEqual({});
  });

  it('試題檔本身拿掉內文的選文：語譯與引句也不輸出', () => {
    const gone = paper();
    Object.assign(gone.sections[0]!.groups[0]!.passages[0]!, { removed: true, paragraphs: [], notes: [] });
    write(PAPER, gone);
    const out = build();
    expect(JSON.stringify(out.solutions)).not.toMatch(/不知何人|一艘船/);
    expect(out.summaries[0]?.removed_passages).toBe(1);
  });

  it.each([
    ['沒有這篇選文', () => write(UNPUBLISH, row('p9z')), /沒有 p9z 這篇選文/],
    ['沒有這份卷子', () => write(UNPUBLISH, row('p1a', { paper: 'gsat-chinese-199' })), /沒有 gsat-chinese-199 這份卷子/],
    ['沒有下架清單', () => rmSync(at(UNPUBLISH)), /找不到 .*chinese-unpublish/],
    ['選文沒有作者紀錄', () => write('data/exams/chinese-passages.json', { papers: { [ID]: { p1a: credit } } }), /p1b：chinese-passages\.json 沒有作者紀錄/],
    ['官方評分原則', () => write(PAPER, paper({ scoring_notes: 'x' })), /不能公開的欄位：scoring_notes/],
    ['詳解裡的官方參考答案', () => write(SOLUTIONS, solutions({ reference_answer: 'x' })), /不能公開的欄位：reference_answer/],
    ['圖檔不見', () => rmSync(at(`data/exams/figures-chinese/${ID}/f1.png`)), /找不到圖檔/],
    ['詳解對不上選項', () => write(SOLUTIONS, solutions({ items: [sol(1, { options: { A: { select: true, reason: 'x' } } })] })), /選項和試題檔不同/],
    ['檔名和年度不一致', () => write(PAPER, paper({ year: 114 })), /id 與 year 不一致/],
  ])('%s：停止建置', (_name, breakIt, message) => {
    breakIt();
    expect(build).toThrow(ChineseDataError);
    expect(build).toThrow(message);
  });
});

describe('parseChineseUnpublish', () => {
  it('空檔是沒有下架；缺欄位、重複、不是 JSON 都報錯', () => {
    expect(parseChineseUnpublish('\n', 'f').size).toBe(0);
    expect(parseChineseUnpublish(row('p1a') + row('p1b'), 'f').get(ID)).toEqual(new Set(['p1a', 'p1b']));
    expect(() => parseChineseUnpublish(row('p1a', { reason: ' ' }), 'f')).toThrow(/第 1 行：要有/);
    expect(() => parseChineseUnpublish(row('p1a') + row('p1a'), 'f')).toThrow(/第 2 行：重複/);
    expect(() => parseChineseUnpublish('{', 'f')).toThrow(/不是合法的 JSON/);
  });
});
