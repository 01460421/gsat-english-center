import { describe, expect, it } from 'vitest';
import {
  CHINESE_UNITS,
  chineseAnswerLength,
  chineseAnswerText,
  chineseCorrectRate,
  chineseGroupBlocks,
  chineseItems,
  chineseOptionCells,
  chineseOverLimit,
  chinesePassages,
  chinesePlainText,
  findChineseRef,
  gradeChineseItem,
  gradeChineseMulti,
  gradeChineseSingle,
  isChineseItem,
  isChinesePaper,
  isChineseSolutionFile,
  isChineseUnit,
  parseChineseText,
  pendingChineseRights,
  scoreChinesePaper,
  type ChineseItem,
  type ChinesePaperBase,
  type ChinesePassage,
} from './chinese-exam';

const opts = (n: number) => Object.fromEntries('ABCDE'.slice(0, n).split('').map((k) => [k, `敘述${k}`]));
const base = { passages: [], notes: [], refs: [], figures: [], tables: [], tags: { units: ['prose_fiction'] } };

const single: ChineseItem = { ...base, no: 1, label: '1', type: 'single', stem: '最適當的是：', options: opts(4), answer: 'C', points: 2, stats: { P: 0.6, D: 0.3 } };
const multi: ChineseItem = { ...base, no: 2, label: '2', type: 'multi', tags: { units: ['prose_fiction', 'info_text'] }, stem: '適當的是：', options: opts(5), answer: ['B', 'E'], points: 4 };
const constructed: ChineseItem = {
  ...base, no: 3, label: '3', type: 'constructed', tags: { units: ['mixed_short'] }, stem: '說明原因。（占4分）', options: null, answer: null, points: 4,
  constructed: {
    official_answer_stored: false, sheet_only: false,
    parts: [{ label: null, points: 4, limit_text: '作答字數：10字以內', limit: 10, no_copy: false, slots: [
      { label: '勾選', kind: 'check', limit: null, points: null, options: { 甲: '甲文', 乙: '乙文' }, pick: 1 },
      { label: '理由', kind: 'text', limit: 8, points: null, options: null, pick: null },
    ] }],
  },
};
const passage = (id: string, before: number): ChinesePassage => ({
  id, label: null, title: null, kind: 'prose', before, boxed: false, notes: [], source: { printed: '改寫自王小明〈河邊的樹〉' }, public_domain: null, rights: ['r999-01'], figures: [], tables: [],
  paragraphs: [
    { n: 1, kind: 'p', text: '第一段。' },
    { n: null, kind: 'quote', text: '引文。' },
    { n: 2, kind: 'p', text: '第二段。' },
    { n: null, kind: 'verse', text: '第一行\n第二行' },
    { n: null, kind: 'verse', text: '第三行' },
  ],
});
const paper: ChinesePaperBase = {
  schema: 'gsat-chinese-exam/v1', id: 'gsat-chinese-999', exam: 'gsat', subject: 'chinese', year: 999, session: 'regular', title: '測試', time_minutes: 90, full_score: 10, scoring_rules: null,
  parts: [{ title: '全部（占10分）', points: 10, sections: ['s1'] }],
  sections: [{ id: 's1', type: 'mixed', title: '全部', instructions: '', points_total: 10, groups: [
    { id: 's1g1', heading: null, group_label: '1-3為題組', intro: '閱讀下文。', passages: [passage('p1a', 1), passage('p1b', 3)], items: [single, multi, constructed] },
  ] }],
  rights: [
    { id: 'r999-01', targets: ['p1a', 'p1b'], authors: [{ name: '王小明', role: '作者' }], work: '〈河邊的樹〉', printed: '改寫自王小明〈河邊的樹〉', status: 'protected', decision: 'undecided', note: null },
    { id: 'r999-02', targets: ['q2:D'], authors: [], work: null, printed: null, status: 'confirm', decision: 'keep', note: '出處待查' },
  ],
};

describe('單選', () => {
  it('答對得全分；答錯、未作答、多劃一個都是 0，不倒扣', () => {
    expect(gradeChineseSingle(single, 'C')).toMatchObject({ earned: 2, status: 'correct' });
    expect(gradeChineseSingle(single, 'A')).toMatchObject({ earned: 0, status: 'wrong' });
    expect(gradeChineseSingle(single, ['A', 'C'])).toMatchObject({ earned: 0, status: 'wrong' });
    expect(gradeChineseSingle(single, '')).toMatchObject({ earned: 0, status: 'unanswered' });
    expect(gradeChineseSingle(single, undefined)).toMatchObject({ earned: 0, status: 'unanswered' });
  });
});

describe('多選：答錯 k 個選項得 (n − 2k)/n', () => {
  it.each([
    [['B', 'E'], 4, 'correct', 0],
    [['E', 'B', 'B'], 4, 'correct', 0],
    [['B'], 2.4, 'partial', 1],
    [['B', 'E', 'A'], 2.4, 'partial', 1],
    [['B', 'A'], 0.8, 'partial', 2],
    [['A', 'B', 'C', 'D', 'E'], 0, 'wrong', 3],
    [['A', 'C', 'D'], 0, 'wrong', 5],
  ])('選 %j 得 %d 分', (answer, earned, status, wrong) => {
    expect(gradeChineseMulti(multi, answer)).toEqual({ kind: 'auto', max: 4, earned, status, wrong });
  });

  it('全部未作答是 0 分，不套公式（空白依公式會是 0.8 分）', () => {
    expect(gradeChineseMulti(multi, [])).toMatchObject({ earned: 0, status: 'unanswered', wrong: null });
  });

  it('只有一個正確選項的多選題照同一個公式', () => {
    expect(gradeChineseMulti({ ...multi, answer: ['B'] }, ['B'])).toMatchObject({ earned: 4 });
    expect(gradeChineseMulti({ ...multi, answer: ['B'] }, ['C'])).toMatchObject({ earned: 0.8, wrong: 2 });
  });
});

describe('整份卷子', () => {
  it('分開算選擇題、非選擇題與單元', () => {
    const s = scoreChinesePaper(paper, { '1': 'C', '2': ['B'], '3': '寫了一些字' });
    expect(s).toMatchObject({ earned: 4.4, autoMax: 6, manualMax: 4, correctCount: 1, autoCount: 2, answeredCount: 2 });
    expect(s.units.prose_fiction).toMatchObject({ earned: 4.4, autoCount: 2 });
    expect(s.units.info_text).toMatchObject({ earned: 2.4, autoCount: 1 });
    expect(s.units.mixed_short).toBeUndefined();
    expect(gradeChineseItem(constructed, 'x')).toEqual({ kind: 'manual', max: 4 });
  });
});

describe('文字標記', () => {
  it('切出底線、波浪線、方框、空格與選文位置', () => {
    const t = parseChineseText('<u>①她<b>走</b></u><w>了</w><box>　</box>[[BLANK:甲]][[BLANK]][[CHAR:⿰女冒]]\n[[PASSAGE:1]]');
    expect(t[0]).toMatchObject({ kind: 'text', text: '①她', underline: true, bold: false });
    expect(t[1]).toMatchObject({ text: '走', underline: true, bold: true });
    expect(t[2]).toMatchObject({ text: '了', wavy: true, underline: false });
    expect(t[3]).toMatchObject({ text: '　', box: true });
    expect(t.slice(4, 7)).toMatchObject([{ kind: 'blank', label: '甲' }, { kind: 'blank', label: null }, { kind: 'rare', parts: '⿰女冒' }]);
    expect(t.at(-1)).toEqual({ kind: 'passage', index: 1 });
  });

  it('不認得的標籤當成文字，不會變成 HTML', () => {
    expect(parseChineseText('<script>x</script>')).toMatchObject([{ kind: 'text', text: '<script>x</script>' }]);
  });

  it('純文字', () => {
    expect(chinesePlainText('<u>甲</u>[[BLANK:1]]乙\n[[FIG:1]]')).toBe('甲＿1＿乙');
  });
});

describe('選文與指稱', () => {
  it('照題本的順序排選文與題目', () => {
    const blocks = chineseGroupBlocks(paper.sections[0]!.groups[0]!);
    expect(blocks.map((b) => (b.kind === 'item' ? b.item.no : b.passage.id))).toEqual(['p1a', 1, 2, 'p1b', 3]);
    expect(chinesePassages(paper).map((p) => p.id)).toEqual(['p1a', 'p1b']);
  });

  it('第幾段不算引文；行號跨節連續', () => {
    const all = chinesePassages(paper);
    expect(findChineseRef({ text: '第二段', passage: 'p1a', paragraph: 2, line: null }, all)?.paragraph.text).toBe('第二段。');
    expect(findChineseRef({ text: '第三行', passage: 'p1a', paragraph: null, line: 3 }, all)?.lineText).toBe('第三行');
    expect(findChineseRef({ text: '第四行', passage: 'p1a', paragraph: null, line: 4 }, all)).toBeNull();
    expect(findChineseRef({ text: '首段', passage: null, paragraph: null, line: null }, all)).toBeNull();
    expect(findChineseRef({ text: '第二段', passage: 'p1a', paragraph: 2, line: null }, [{ ...all[0]!, paragraphs: [], removed: true }])).toBeNull();
  });

  it('表格選項切成格子', () => {
    const item = { options: { A: '旁觀者｜當事者' }, options_header: ['甲', '乙'] };
    expect(chineseOptionCells(item, 'A')).toEqual(['旁觀者', '當事者']);
    expect(chineseOptionCells({ options: { A: '甲｜乙' } }, 'A')).toEqual(['甲｜乙']);
  });
});

describe('字數', () => {
  it('空白不算，擴充區的字算一個', () => {
    expect(chineseAnswerLength(' 春 風，\n𠮷 ')).toBe(4);
  });

  it('合計與各格分開看，勾選不算字', () => {
    const part = constructed.constructed!.parts[0]!;
    expect(chineseOverLimit(part, ['甲', '八個字以內的理由'])).toEqual({ total: false, slots: [false, false] });
    expect(chineseOverLimit(part, ['甲', '這裡一共寫了十一個字喔'])).toEqual({ total: true, slots: [false, true] });
  });
});

describe('型別檢查', () => {
  it('接受正確的資料', () => {
    expect(isChinesePaper(JSON.parse(JSON.stringify(paper)))).toBe(true);
    expect(chineseItems(paper)).toHaveLength(3);
    expect(pendingChineseRights(paper).map((r) => r.id)).toEqual(['r999-01']);
    expect([chineseAnswerText(single), chineseAnswerText(multi), chineseAnswerText(constructed)]).toEqual(['(C)', '(B)(E)', null]);
    expect([chineseCorrectRate(single), chineseCorrectRate(multi)]).toEqual([0.6, null]);
    expect(isChineseUnit('info_text')).toBe(true);
    expect(isChineseUnit('toString')).toBe(false);
    expect(Object.keys(CHINESE_UNITS)).toHaveLength(11);
  });

  it.each<[string, unknown]>([
    ['答案不在選項裡', { ...single, answer: 'E' }],
    ['非選擇題帶答案', { ...constructed, answer: 'A' }],
    ['不認得的單元', { ...single, tags: { units: ['x'] } }],
    ['勾選沒有選項', { ...constructed, constructed: { ...constructed.constructed, parts: [{ ...constructed.constructed!.parts[0], slots: [{ label: null, kind: 'check', limit: null, points: null, options: null, pick: null }] }] } }],
    ['沒有下架卻沒有段落', { ...single, passages: [{ ...passage('q1a', 1), paragraphs: [] }] }],
  ])('擋下：%s', (_, item) => {
    expect(isChineseItem(item)).toBe(false);
  });

  it('詳解檔', () => {
    const file = {
      schema: 'gsat-chinese-solutions/v1', paper_id: 'gsat-chinese-999', note: '', passages: [{ passage: 'q1a', translation: ['語譯'], glossary: [{ term: '株', meaning: '樹樁' }] }],
      items: [{ no: 1, type: 'single', key_idea: '找依據', evidence: [{ passage: 'p1a', paragraph: 2, quote: '第二段', point: '說明' }], options: { A: { select: false, reason: '不合' } }, parts: null, common_mistake: null,
        difficulty: { level: '穩定基礎', official_p: 0.6, basis: '官方答對率' }, check: { official: 'C', solver_a: 'C', solver_b: 'C', agree: true }, flags: [] }],
    };
    expect(isChineseSolutionFile(file)).toBe(true);
    expect(isChineseSolutionFile({ ...file, items: [{ ...file.items[0], evidence: [{}] }] })).toBe(false);
  });
});
