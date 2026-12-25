// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readFoundation } from '../../../../packages/shared/scripts/foundation-content.mjs';
import { BRIDGE_PER_SKILL, buildFoundationData, pickForSkill, readExamItems } from './foundation-data.mjs';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const EXAMPLES = ['f.math.linear-eq', 'f.phy.motion', 'f.en.passive', 'f.his.tw-periods', 'f.zh.locate'];
const drafts = buildFoundationData({ drafts: true, only: EXAMPLES, subjectsDir: '/nonexistent' });
const index = drafts.files.get('foundation/index.json') as Any;

describe('基礎能力的建置輸出', () => {
  it('沒經過第二個人檢查的一個都不輸出', () => {
    const content = readFoundation();
    for (const s of content.subjects) for (const l of s.lessons as Any[]) l.lesson.verification = { ...l.lesson.verification, solver: null, solved_at: null };
    const r = buildFoundationData({ content, subjectsDir: '/nonexistent' });
    expect(r.published).toBe(0);
    expect((r.files.get('foundation/index.json') as Any).subjects).toEqual([]);
    expect([...r.files.keys()].some((k) => k.startsWith('foundation/s/'))).toBe(false);
    expect(r.skills.size).toBe(0);
    // 單元清單是 units/ 那一份，這裡不另外出。
    expect([...r.files.keys()].filter((k) => !k.startsWith('foundation/'))).toEqual([]);
  });
  it('作者自己不能當檢查的人；有待確認的也不出', () => {
    const run = (patch: object) => {
      const content = readFoundation();
      for (const s of content.subjects) {
        for (const l of s.lessons as Any[]) if (l.lesson.id === 'f.math.linear-eq') l.lesson.verification = { author: 'a', solver: 'b', solved_at: '2026-12-24', open: [], sha: s.lessonSha(l.lesson), ...patch };
      }
      return buildFoundationData({ content, only: ['f.math.linear-eq'], subjectsDir: '/nonexistent' }).published;
    };
    expect(run({})).toBe(1);
    expect(run({ solver: 'a' })).toBe(0);
    expect(run({ open: ['第 3 題的單位待確認'] })).toBe(0);
    expect(run({ sha: undefined })).toBe(0);
  });
  it('重做之後題目、選項、答案或資料表改過：不發布，要再重做；只改提示、說明、短課文字的照常', () => {
    const run = (edit: (lesson: Any, s: Any) => void) => {
      const content = readFoundation();
      for (const s of content.subjects) for (const l of s.lessons as Any[]) if (l.lesson.id === 'f.his.tw-periods') edit(l.lesson, s);
      return buildFoundationData({ content, only: ['f.his.tw-periods'], subjectsDir: '/nonexistent' });
    };
    expect(run(() => undefined).published).toBe(1);
    expect(run((l) => (l.items[0].stem = '臺灣由「日本統治」換成「中華民國統治」，是哪一年的事？')).held.get('f.his.tw-periods')).toMatch(/改過/);
    expect(run((l) => (l.items[0].options[0].text += '。')).published).toBe(0);
    expect(run((l) => (l.items[0].answer = 'A')).published).toBe(0);
    expect(run((l) => (l.faded.item.stem += '？')).published).toBe(0);
    expect(run((_l, s) => Object.values(s.tables as Record<string, Any>).forEach((t) => (t.rows[0].why = '改過'))).held.get('f.his.tw-periods')).toMatch(/資料表/);
    expect(run((l) => {
      l.items[0].hints[0] += '再看一次。';
      l.items[0].options[0].note += '再看一次。';
      l.recall += '再看一次。';
    }).published).toBe(1);
  });
  it('依賴沒發布能力的，不會連到不存在的能力', () => {
    const ids = new Set(index.subjects.flatMap((s: Any) => s.groups.flatMap((g: Any) => g.skills.map((k: Any) => k.id))));
    expect([...ids].sort()).toEqual([...EXAMPLES].sort());
    for (const s of index.subjects) {
      for (const g of s.groups) for (const k of g.skills) for (const n of [...k.needs, ...k.after]) expect(ids.has(n)).toBe(true);
      for (const r of s.routes) for (const id of r.stations) expect(ids.has(id)).toBe(true);
    }
    for (const list of Object.values(index.unit_links) as string[][]) for (const id of list) expect(ids.has(id)).toBe(true);
  });
  it('學生看得到的檔案沒有內部的檢查紀錄', () => {
    for (const [rel, v] of drafts.files) {
      if (!rel.startsWith('foundation/s/')) continue;
      expect(v.verification, rel).toBeUndefined();
      expect(v.sources, rel).toBeUndefined();
      expect(v.name).toBeTruthy();
    }
  });
  it('考題連結只有代號與答對率，不含題目、答案', () => {
    const bridge = drafts.files.get('foundation/bridge.json') as Any;
    for (const list of Object.values(bridge.skills) as Any[][]) {
      expect(list.length).toBeLessThanOrEqual(BRIDGE_PER_SKILL);
      for (const x of list) expect(Object.keys(x).sort()).toEqual(['href', 'label', 'rate', 'ref']);
    }
    expect(bridge.skills['f.math.linear-eq'].length).toBeGreaterThan(0);
  });
});

describe('考卷 → 考題清單', () => {
  const run = (papers: Record<string, unknown[]>, examLinks: Record<string, string[]>) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fnd-'));
    try {
      for (const [rel, items] of Object.entries(papers)) {
        mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        writeFileSync(path.join(dir, rel), JSON.stringify({ sections: [{ groups: [{ items }] }] }));
      }
      return readExamItems({ examsDir: dir, examLinks, unitLinks: {} }).items;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const links = { 'gsat-chinese-114#2': ['a'], 'ast-phy-113#1': ['b'], 'gsat-matha-114#13': ['c'] };
  it('考卷不在時，寫好的對應不起作用，也不會壞', () => {
    expect(run({}, links)).toEqual([]);
  });
  it('考卷在時連到卷子頁的那一題；非選擇題與沒有答案的不收；沒指定的不猜', () => {
    const got = run({
      'parsed-chinese/gsat-chinese-114.json': [{ no: 2, type: 'single', answer: 'A', stats: { P: 0.5 } }, { no: 3, type: 'constructed', answer: null }, { no: 4, type: 'multi', answer: null }],
      'parsed-science/ast-phy-113.json': [{ no: 1, type: 'single', answer: 'A' }, { no: 2, type: 'single', answer: 'B' }],
    }, links);
    expect(got.map((x) => [x.ref, x.href, x.label, x.rate, x.skills])).toEqual([
      ['exam:gsat-chinese-114#2', '/chinese/gsat-chinese-114#zq-2', '114 國綜 第 2 題', 0.5, ['a']],
      ['exam:ast-phy-113#1', '/science/ast-phy-113#nq-1', '113 分科物理 第 1 題', null, ['b']],
      ['exam:ast-phy-113#2', '/science/ast-phy-113#nq-2', '113 分科物理 第 2 題', null, []],
    ]);
  });
  it('數學選填題也收', () => {
    expect(run({ 'parsed-math/gsat-matha-114.json': [{ no: 13, type: 'fill', answer: null, stats: { P: 0.4 } }, { no: 19, type: 'constructed', answer: null }] }, links).map((x) => x.ref)).toEqual(['exam:gsat-matha-114#13']);
  });
});

it('分科數學：用單元對照給提示，不算進「考過幾題」與能力頁的考古題', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'fnd-'));
  mkdirSync(path.join(dir, 'parsed-math'));
  writeFileSync(path.join(dir, 'parsed-math/ast-matha-115.json'), JSON.stringify({ sections: [{ groups: [{ items: [{ no: 1, type: 'single', answer: '2' }] }] }] }));
  const { items } = readExamItems({ examsDir: dir, examLinks: {}, unitLinks: { 'mj/integral': ['c'] }, unitsOf: () => ['mj/integral'] });
  rmSync(dir, { recursive: true, force: true });
  expect(items).toMatchObject([{ ref: 'exam:ast-matha-115#1', label: '115 數學甲 第 1 題', href: '/math/ast-matha-115#mq-1', skills: ['c'], hint: true }]);
  expect(pickForSkill(items, 'c')).toEqual([]);
});

describe('小工具', () => {
  it('一個能力的考題平均分布在難易之間', () => {
    const list = Array.from({ length: 40 }, (_, i) => ({ ref: `r${i}`, label: '', href: '', rate: i / 40, year: 115, no: i, skills: ['a'], units: [] }));
    const got = pickForSkill(list, 'a');
    expect(new Set(got.map((x) => x.ref)).size).toBe(BRIDGE_PER_SKILL);
  });
});
