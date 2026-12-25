/** 單元的資料管線：缺重點、例題或自測就建置失敗，題庫不夠標成 partial，重解紀錄不能多算，圖的安全檢查與大小上限。題目轉換的測試在 tutor-data.test.ts。 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildUnitsData, groupSha, solvedGroups } from './units-data.mjs';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'units-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const put = (file: string, body: unknown) => {
  const full = path.join(root, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, typeof body === 'string' ? body : JSON.stringify(body));
};
const item = (no: number, extra: object = {}) => ({
  no, type: 'single', stem: `第 ${no} 題`, options: { A: '甲', B: '乙' }, answer: 'A', skills: ['s'], steps: ['因為'], option_notes: { A: '對', B: '錯' }, hints: ['想一想'], est_p: 0.7, check: '內部核算', ...extra,
});
const bank = (unit = 'u1') => ({
  schema: 'gsat-bank-src/v1', subject: 'ma', unit,
  groups: (['basic', 'advanced', 'top'] as const).map((tier) => ({ key: tier, tier, stem: null, items: [1, 2, 3, 4].map((n) => item(n)) })),
});
const review = (unit = 'u1') => ({
  schema: 'gsat-unit-review/v1', subject: 'ma', unit, overview: '概說', exam_focus: '常考', prerequisites: ['先備'], skills: [{ id: 's', name: '技能' }],
  key_points: [{ title: '重點', body: '內容', points: [], skill: 's', figure: null, table: null }],
  essentials: [{ term: '名詞', meaning: '意思' }], examples: [{ stem: '例', steps: ['一'], answer: '1', takeaway: '記得', skill: 's' }],
  mistakes: [{ wrong: '錯', why: '因', right: '對' }], self_check: [{ q: '問', a: '答', why: '因', skill: 's' }], last_minute: ['記這個'], sources: ['內部來源'],
});
const units = (codes: string[]) => ({ schema: 'gsat-units/v1', subject: 'ma', name: '學測數學A', units: codes.map((code, i) => ({ code, name: `單元${code}`, order: i })) });
const complete = (codes: string[] | 'all') => ({ schema: 'gsat-units-complete/v1', units: { ma: codes } });
const build = () => buildUnitsData({ subjectsDir: path.join(root, 's'), examsDir: path.join(root, 'e'), foundationDir: path.join(root, 'f'), practice: [] });
const index = () => build().files.get('units/index.json') as { count: object; subjects: { units: { code: string; state: string; missing?: string[] }[] }[] };

describe('標成寫完的單元', () => {
  beforeEach(() => {
    put('s/ma/units.json', units(['u1', 'u2']));
    put('s/ma/bank-src/u1.json', bank());
    put('s/ma/review/u2.json', review('u2'));
    put('s/complete.json', complete(['u1']));
  });

  it('內容齊全就過；題庫不夠的單元照樣列出來', () => {
    put('s/ma/review/u1.json', review());
    expect(index().subjects[0]?.units).toMatchObject([{ code: 'u1', state: 'full' }, { code: 'u2', state: 'partial', missing: ['分級題庫'] }]);
    expect(index().count).toMatchObject({ units: 2, full: 1, partial: 1, none: 0 });
  });

  it.each([['key_points', '重點'], ['examples', '例題'], ['self_check', '快速自測']])('缺 %s 時建置失敗，有沒有標成寫完都一樣', (key, name) => {
    put('s/ma/review/u1.json', review());
    put('s/ma/review/u2.json', { ...review('u2'), [key]: [] });
    expect(build).toThrow(new RegExp(`ma/u2 缺：${name}`));
  });

  it('整個單元還沒寫也建置失敗', () => {
    put('s/ma/review/u1.json', review());
    rmSync(path.join(root, 's/ma/review/u2.json'));
    expect(build).toThrow(/ma\/u2 缺：重點、例題、快速自測/);
  });

  it('整個檔案不見、JSON 壞掉、題庫某一級不到 4 題也失敗', () => {
    expect(build).toThrow(/ma\/u1/);
    put('s/ma/review/u1.json', '{ 寫到一半');
    expect(build).toThrow(/ma\/u1/);
    put('s/ma/review/u1.json', review());
    const short = bank();
    short.groups[2]!.items.pop();
    put('s/ma/bank-src/u1.json', short);
    expect(build).toThrow(/分級題庫/);
  });

  it('沒標寫完的單元缺其他部分不擋建置，頁面寫得出缺什麼', () => {
    put('s/complete.json', complete([]));
    put('s/ma/review/u1.json', { ...review(), last_minute: [] });
    expect(index().subjects[0]?.units[0]).toMatchObject({ state: 'partial', missing: ['考前 10 分鐘'] });
  });

  it('complete.json 寫了不存在的單元', () => {
    put('s/complete.json', complete(['nope']));
    expect(build).toThrow(/不存在的單元 ma\/nope/);
  });
});

describe('逐題改寫的對應（unit-map.json 的 questions）', () => {
  const paper = 'gsat-social-115';
  const map = (questions?: object) => put('s/unit-map.json', { schema: 'gsat-unit-map/v1', exams: { so: { 'his.T': ['u1'] } }, english: {}, ...(questions ? { questions } : {}) });
  const by = () => (build().files.get(`units/by-paper/${paper}.json`) as { units: object }).units;
  beforeEach(() => {
    put('s/so/units.json', { ...units(['u1', 'u2']), subject: 'so', name: '學測社會' });
    for (const u of ['u1', 'u2']) {
      put(`s/so/review/${u}.json`, { ...review(u), subject: 'so' });
      put(`s/so/bank-src/${u}.json`, { ...bank(u), subject: 'so' });
    }
    put('s/complete.json', { schema: 'gsat-units-complete/v1', units: {} });
    put(`e/parsed-social/${paper}.json`, { sections: [{ type: 'single', groups: [{ items: [{ no: 1 }, { no: 2 }] }] }] });
    put(`e/social-solutions/${paper}.json`, { items: [{ no: 1, units: ['his.T'] }, { no: 2, units: ['his.T'] }] });
  });
  it('只改那一題，其他題照標籤', () => {
    map();
    expect(by()).toEqual({ 1: ['so/u1'], 2: ['so/u1'] });
    map({ [`${paper}#2`]: { 'his.T': ['u2'] } });
    expect(by()).toEqual({ 1: ['so/u1'], 2: ['so/u2'] });
  });
  it('題目、標籤或單元不存在就建置失敗', () => {
    map({ [`${paper}#9`]: { 'his.T': ['u2'] } });
    expect(build).toThrow(/不存在的題：gsat-social-115#9/);
    map({ [`${paper}#2`]: { 'his.X': ['u2'] } });
    expect(build).toThrow(/沒有標籤 his\.X/);
    map({ [`${paper}#2`]: { 'his.T': ['nope'] } });
    expect(build).toThrow(/不存在的單元：so\/nope/);
  });
});

describe('輸出的內容', () => {
  beforeEach(() => {
    put('s/ma/units.json', units(['u1']));
    put('s/ma/review/u1.json', review());
    put('s/ma/bank-src/u1.json', bank());
  });

  it('不輸出內部欄位（估計答對率、核算、來源）', () => {
    const text = JSON.stringify([...build().files.values()]);
    expect(text).not.toMatch(/est_p|內部核算|內部來源/);
  });

  it('答案不在選項裡的題不輸出，其他題照常', () => {
    const b = bank();
    b.groups[0]!.items[0] = item(1, { answer: 'Z' });
    put('s/ma/bank-src/u1.json', b);
    const r = build();
    expect((r.files.get('units/index.json') as { subjects: { units: object[] }[] }).subjects[0]!.units[0]).toMatchObject({ state: 'partial', items: 11, bank: [3, 4, 4] });
    expect(r.warnings.join()).toContain('答案不在選項裡');
  });

  it('檔案超過上限就建置失敗', () => {
    // 亂數壓不小。
    put('s/ma/review/u1.json', { ...review(), overview: randomBytes(40 * 1024).toString('base64') });
    expect(build).toThrow(/units\/ma\/u1\/review\.json gzip 後 \d+ 位元組，上限 28672/);
  });

  it('帶腳本的 SVG 不輸出', () => {
    put('s/ma/figures/u1/x.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>1</script></svg>');
    const r0 = review();
    put('s/ma/review/u1.json', { ...r0, key_points: [{ ...r0.key_points[0], figure: { src: 'figures/u1/x.svg', alt: '一張圖的說明' } }] });
    const r = build();
    expect(r.assets.size).toBe(0);
    expect(r.warnings.join()).toContain('有腳本或外部連結');
  });
});

describe('重解紀錄：頁面寫的不能比紀錄多', () => {
  const b = bank();
  const good = { group: 'basic', gate: 'solve', independent: true, result: 'agree', input_sha: groupSha(b.groups[0]!) };
  const run = (...records: object[]) => ({ schema: 'gsat-unit-run/v1', records });
  it('四件事都成立才算', () => {
    expect(solvedGroups(run(good), b)).toEqual(['basic']);
    expect(solvedGroups(run({ ...good, independent: false }), b)).toEqual([]);
    expect(solvedGroups(run({ ...good, result: 'disagree' }), b)).toEqual([]);
    expect(solvedGroups(run({ ...good, gate: 'review' }), b)).toEqual([]);
    expect(solvedGroups(run({ ...good, input_sha: 'old' }), b)).toEqual([]);
    expect(solvedGroups({ records: [good] }, b)).toEqual([]);
  });
  it('題目、表格、圖檔任何一個改了，核對紀錄就不算', () => {
    const g = { ...bank().groups[0]!, tables: [{ head: ['甲'], rows: [['1']] }], figures: [{ src: 'u1/x.svg', alt: '圖' }] };
    let svg = '<svg>1</svg>';
    const read = () => svg;
    const records = run({ ...good, input_sha: groupSha(g, read) });
    const solved = (group: object) => solvedGroups(records, { groups: [group] }, read);
    expect(solved(g)).toEqual(['basic']);
    expect(solved({ ...g, tables: [{ head: ['甲'], rows: [['2']] }] })).toEqual([]);
    expect(solved({ ...g, figures: [{ src: 'u1/x.svg', alt: '另一張圖' }] })).toEqual([]);
    expect(solved({ ...g, stem: '改過的題文' })).toEqual([]);
    svg = '<svg>2</svg>';
    expect(solved(g)).toEqual([]);
  });
  it('輸出的是題組代號；沒有紀錄檔就是零組，題組沒輸出的不算', () => {
    put('s/ma/units.json', units(['u1']));
    put('s/ma/review/u1.json', review());
    put('s/ma/bank-src/u1.json', b);
    const solved = () => (build().files.get('units/ma/u1/bank.json') as { solved: string[] }).solved;
    expect(solved()).toEqual([]);
    put('s/ma/runs/u1.json', run(good));
    expect(solved()).toEqual(['basic']);
    const broken = { ...b, groups: [{ ...b.groups[0]!, items: [item(1, { answer: 'Z' })] }] };
    put('s/ma/bank-src/u1.json', broken);
    put('s/ma/runs/u1.json', run({ ...good, input_sha: groupSha(broken.groups[0]!) }));
    expect(solved()).toEqual([]);
  });
});
