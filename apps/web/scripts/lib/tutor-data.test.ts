// @vitest-environment node
/** 單元題庫的轉換、提示檢查與歷屆題數：用臨時資料夾裡的小科目，經過 buildUnitsData，不碰真的單元檔。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { englishItem, hintSha, itemRev, matchesRule, partTitle, prerequisiteUnits, UnitsDataError } from './tutor-data.mjs';
import { parseInline } from '../../src/features/review/text';
import { buildUnitsData } from './units-data.mjs';

let dir: string;
const put = (file: string, body: unknown) => {
  const f = path.join(dir, file);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
};
const review = (subject: string, unit: string, over: object = {}) => ({
  schema: 'gsat-unit-review/v1', subject, unit, overview: '概說', exam_focus: '怎麼考', prerequisites: ['先會加法'],
  skills: [{ id: 'laws', name: '指數律', extra: 1 }],
  key_points: [{ title: '重點', body: '內文', skill: 'laws', figure: { src: 'figures/exp_log/a.svg', alt: '座標平面上的曲線' }, table: { header_rows: 1, rows: [['甲', '乙'], [1, 2]], caption: '表一' } }],
  essentials: [{ term: '**指數律** $a^m$', meaning: '相加' }],
  examples: [{ stem: '例', steps: ['一'], answer: '1', takeaway: '記得' }],
  mistakes: [{ wrong: '乘', why: '不對', right: '加' }], self_check: [{ q: '問', a: '答', why: '因為' }], last_minute: ['看底數'],
  sources: ['內部紀錄'], ...over,
});
const single = (no: number, over: object = {}) => ({ no, type: 'single', stem: `第 ${no} 題 2 的 3 次方乘 2 的 4 次方`, options: { '1': '甲方案', '2': '乙方案' }, answer: '2', skills: ['laws'], hints: ['看底數一不一樣'], steps: ['相加'], option_notes: { '1': '乘了' }, mistake: '乘了', check: { by: '內部' }, ...over });
const bank = (groups: object[]) => ({ schema: 'gsat-bank-src/v1', subject: 'ma', unit: 'exp_log', groups });
const MAP = { schema: 'gsat-unit-map/v1', english: {}, exams: { ma: { 指數: ['exp_log'] }, so: {} } };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><path d="M0 0"/></svg>';

const build = (practice: object[] = []) => buildUnitsData({ subjectsDir: path.join(dir, 'subjects'), examsDir: path.join(dir, 'exams'), foundationDir: path.join(dir, 'foundation'), practice });
type Built = ReturnType<typeof build>;
const items = (r: Built, unit = 'ma/exp_log') => r.files.get(`units/${unit}/bank.json`).items;
const rows = (r: Built, subject: string) => r.files.get('units/index.json').subjects.find((s: { code: string }) => s.code === subject).units;
/** 標成寫完：有任何一題一圖不能輸出就建置失敗。 */
const complete = () => put('subjects/complete.json', { schema: 'gsat-units-complete/v1', units: { ma: ['exp_log'] } });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'tutor-data-'));
  put('subjects/unit-map.json', MAP);
  put('subjects/ma/units.json', { schema: 'gsat-units/v1', subject: 'ma', name: '數學A', units: [{ code: 'trig', name: '三角', order: 2 }, { code: 'exp_log', name: '指數與對數', order: 1 }] });
  put('subjects/mb/units.json', { schema: 'gsat-units/v1', subject: 'mb', name: '數學B', units: [], shared_from: { ma: ['exp_log'] } });
  put('subjects/ma/review/exp_log.json', review('ma', 'exp_log'));
  put('subjects/ma/review/trig.json', review('ma', 'trig', { prerequisites: ['見「指數與對數」'] }));
  put('subjects/ma/figures/exp_log/a.svg', SVG);
  put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1)] }]));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const VOCAB = { uid: 'ai.vocab.b.001', version: 1, tier: 'advanced', section_type: 'vocabulary', group: { questions: [{ no: 1, mode: 'single_choice', stem: 'He ___ it.', options: { A: 'x', B: 'y' }, answer: 'B', tags: { test_point: 'word_meaning' } }] } };

describe('英文的起步短題', () => {
  it('接在題庫轉來的題後面，不取代；沒有 bank-src 的單元照舊', () => {
    put('subjects/unit-map.json', { ...MAP, english: { context_meaning: { from: ['vocabulary'], skills: [['*', 'laws']] } } });
    put('subjects/en/units.json', { schema: 'gsat-units/v1', subject: 'en', name: '英文', units: [{ code: 'context_meaning', name: '字義', order: 1 }] });
    put('subjects/en/figures/exp_log/a.svg', SVG);
    put('subjects/en/review/context_meaning.json', review('en', 'context_meaning'));
    const refs = () => items(build([VOCAB]), 'en/context_meaning').map((i: { ref: string }) => i.ref);
    expect(refs()).toEqual(['bank:ai.vocab.b.001@1#1']);
    put('subjects/en/bank-src/context_meaning.json', { ...bank([{ key: 's01', tier: 'basic', items: [single(1)] }]), subject: 'en', unit: 'context_meaning' });
    expect(refs()).toEqual(['bank:ai.vocab.b.001@1#1', 'unit:en.context_meaning.s01#1']);
  });
});

describe('單元檔', () => {
  it('清單照順序、共用單元指回原科目、題庫不夠的標出來；內部欄位不輸出', () => {
    const r = build();
    const exp = { code: 'exp_log', name: '指數與對數', state: 'partial', missing: ['分級題庫'], items: 1, bank: [1, 0, 0], exams: 0, exam_count: 0, before: [], foundation: [] };
    expect(rows(r, 'ma')).toEqual([exp, { ...exp, code: 'trig', name: '三角', items: 0, bank: [0, 0, 0], before: ['ma/exp_log'] }]);
    expect(rows(r, 'mb')).toEqual([{ ...exp, home: 'ma' }]);
    expect(r.count).toEqual({ units: 2, full: 0, partial: 2, none: 0, items: 1 });
    expect(JSON.stringify([...r.files.values()])).not.toMatch(/內部/);
    expect(r.files.get('units/terms.json').units['ma/exp_log']).toEqual(['指數與對數', ['指數律'], ['指數律']]);
    const [point] = r.files.get('units/ma/exp_log/review.json').key_points;
    expect(point.figure).toEqual({ file: 'units/figures/ma/exp_log/a.svg', alt: '座標平面上的曲線', width: 320, height: 200 });
    expect(point.table).toEqual({ head: ['甲', '乙'], rows: [['1', '2']], caption: '表一' });
    // 兩個單元用同一張圖，也只有一份。
    expect([...r.assets.keys()]).toEqual(['units/figures/ma/exp_log/a.svg']);
    expect(items(r, 'ma/trig')).toEqual([]);
  });

  it('五種題型', () => {
    const s = (no: number, over: object) => single(no, { options: undefined, answer: undefined, hints: [], ...over });
    put('subjects/ma/bank-src/exp_log.json', bank([
      { key: 'b01', tier: 'basic', stem: '一段資料', items: [single(1), single(2, { type: 'multi', answer: ['1', '2'] })] },
      { key: 'a01', tier: 'advanced', items: [s(1, { type: 'fill', fill: { template: '\\dfrac{\\square}{\\square}', cells: ['−', 5] } })] },
      { key: 't01', tier: 'top', items: [s(1, { type: 'short', accepted: ['十'] })] },
      { key: 't02', tier: 'top', items: [s(1, { type: 'constructed', model_answer: '做法', self_check: ['寫了底數'] })] },
    ]));
    const r = build();
    expect(items(r).map((i: { mode: string; answer: unknown; group: string | null }) => [i.mode, i.answer, i.group])).toEqual([
      ['single', '2', 'exp_log.b01'], ['multi', ['1', '2'], 'exp_log.b01'], ['cells', ['-', '5'], null], ['short', ['十'], null], ['self', ['做法', '寫了底數'], null],
    ]);
    // 自評題不算進題數。
    expect(rows(r, 'ma')[0]).toMatchObject({ bank: [2, 1, 1], items: 5 });
  });

  it('洩漏答案的提示和更深的都不輸出，記進待改清單', () => {
    put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { hints: ['看底數', '答案是 (2)', '再想想'] })] }]));
    const r = build();
    expect(items(r)[0].hints).toEqual(['看底數']);
    expect(r.hintTodo).toMatchObject([{ ref: 'unit:ma.exp_log.b01#1', layer: 2 }]);
  });

  describe('人看過的提示（hint-review.json）', () => {
    const REF = 'unit:ma.exp_log.b01#1';
    const hintsAre = (...hints: string[]) => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { hints })] }]));
    const reviewed = (...entries: object[]) => put('subjects/hint-review.json', { schema: 'gsat-hint-review/v1', entries: entries.map((e) => ({ ref: REF, why: '看過', ...e })) });

    it('誤抓的放行，不再列進待改清單', () => {
      hintsAre('看底數', '答案和底數無關嗎？', '再想想');
      reviewed({ layer: 2, sha: hintSha('答案和底數無關嗎？'), verdict: 'ok' });
      const r = build();
      expect(items(r)[0].hints).toEqual(['看底數', '答案和底數無關嗎？', '再想想']);
      expect(r.hintTodo).toEqual([]);
      expect(r.hintsCleared).toBe(1);
      expect(r.inputs).toContain(path.join(dir, 'subjects/hint-review.json'));
    });
    it('提示改過一個字、換一層、換一題，豁免就失效，回到自動檢查', () => {
      hintsAre('看底數', '答案是乙方案', '再想想');
      reviewed({ layer: 2, sha: hintSha('答案和底數無關嗎？'), verdict: 'ok' });
      const r = build();
      expect(items(r)[0].hints).toEqual(['看底數']);
      expect(r.hintTodo).toMatchObject([{ ref: REF, layer: 2 }]);
      expect(r.warnings.join()).toContain(`${REF} 第 2 層`);
      expect(r.warnings.join()).not.toContain('乙方案');
      const sha = hintSha('答案是乙方案');
      reviewed({ layer: 3, sha, verdict: 'ok' }, { ref: 'unit:ma.exp_log.b02#1', layer: 2, sha, verdict: 'ok' });
      expect(items(build())[0].hints).toEqual(['看底數']);
    });
    it('自動檢查抓不到、人看過會說出答案的：那一層與更深的不發布', () => {
      hintsAre('看底數', '要選第二個方案', '再想想');
      expect(items(build())[0].hints).toHaveLength(3);
      reviewed({ layer: 2, sha: hintSha('要選第二個方案'), verdict: 'leak' });
      const r = build();
      expect(items(r)[0].hints).toEqual(['看底數']);
      expect(r.hintTodo).toMatchObject([{ ref: REF, layer: 2, why: ['reviewed_leak'] }]);
    });
    it('清單寫錯就停', () => {
      const good = { layer: 1, sha: '0'.repeat(16), verdict: 'ok' };
      for (const bad of [{ ...good, layer: 4 }, { ...good, sha: 'x' }, { ...good, verdict: 'maybe' }, { ...good, why: '' }, { ...good, ref: 'x' }]) {
        reviewed(bad);
        expect(() => build()).toThrow(UnitsDataError);
      }
      reviewed(good, good);
      expect(() => build()).toThrow(/重複/);
    });
  });

  it('說明或提示在等號後面直接寫出數字答案的，列進待改清單；提示照樣發布', () => {
    put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { options: { '1': '15', '2': '20' }, option_notes: { '1': '式子已經得到 $n=20$ 了' }, hints: ['先寫成 $2n=40$', '所以 $n=20$'] })] }]));
    const r = build();
    expect(r.hintTodo.map((t) => [t.layer, t.why])).toEqual([[2, ['states_number']], [0, ['states_number']]]);
    expect(items(r)[0].hints).toHaveLength(2);
  });

  it.each([
    ['答案不在選項裡', () => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { answer: '9' })] }]))],
    ['複習沒有的技能', () => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { skills: ['nope'] })] }]))],
    ['有腳本或外部連結', () => put('subjects/ma/figures/exp_log/a.svg', '<svg viewBox="0 0 1 1"><script>1</script></svg>')],
    ['路徑或格式不對', () => put('subjects/ma/review/exp_log.json', review('ma', 'exp_log', { examples: [{ stem: '例', steps: [], figure: { src: '../../x.svg', alt: '圖的說明' } }] }))],
    ['路徑或格式不對', () => put('subjects/ma/review/exp_log.json', review('ma', 'exp_log', { key_points: [{ title: '重點', body: '內文', skill: 'laws', figure: 'figures/exp_log/a.svg' }] }))],
    ['沒有文字說明', () => put('subjects/ma/review/exp_log.json', review('ma', 'exp_log', { examples: [{ stem: '例', steps: [], figure: { src: 'figures/exp_log/a.svg', alt: '' } }] }))],
    ['格數和答案對不上', () => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { type: 'fill', fill: { template: '\\square', cells: [1, 2] } })] }]))],
    ['單選題只能有一個答案', () => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1, { answer: ['1', '2'] })] }]))],
    ['題號重複', () => put('subjects/ma/bank-src/exp_log.json', bank([{ key: 'b01', tier: 'basic', items: [single(1), single(1)] }]))],
  ])('%s：那一題或那張圖不輸出並警告；標成寫完的單元建置失敗', (why, breakIt) => {
    breakIt();
    expect(build().warnings.join()).toContain(why);
    complete();
    expect(build).toThrow(why);
  });
});

describe('歷屆試題對單元', () => {
  const q = (no: number, units: string[], over: object = {}) => ({ no, label: String(no), tags: { units }, ...over });
  const paper = (id: string, ...questions: object[]) => ({ id, sections: [{ type: 'single', groups: [{ items: questions }] }] });
  const byPaper = (r: Built, id: string) => r.files.get(`units/by-paper/${id}.json`).units;

  it('近五年只算 111–115 的正式考試；清單從 101 起，每題有代號', () => {
    put('exams/parsed-math/gsat-matha-115.json', paper('gsat-matha-115', q(1, ['指數'], { stats: { P: 0.456 } }), q(2, ['指數', '指數'])));
    put('exams/parsed-math/gsat-math-101.json', paper('gsat-math-101', q(1, ['指數'], { label: 'A' })));
    put('exams/parsed-math/gsat-math-100.json', paper('gsat-math-100', q(1, ['指數'])));
    put('subjects/unit-map.json', { ...MAP, exams: { ma: { 指數: ['exp_log'] }, mb: { 指數: ['exp_log'] } } });
    const r = build();
    expect(rows(r, 'ma')[0]).toMatchObject({ exams: 3, exam_count: 2 });
    expect(r.files.get('units/ma/exp_log/more.json').exams).toEqual([
      { key: 'gsat-matha-115#1', year: 115, label: '115 數學A 第 1 題', to: '/math/gsat-matha-115#mq-1', rate: 46 },
      { key: 'gsat-matha-115#2', year: 115, label: '115 數學A 第 2 題', to: '/math/gsat-matha-115#mq-2', rate: null },
      { key: 'gsat-math-101#A', year: 101, label: '101 數學 第 A 題', to: '/math/gsat-math-101#mq-A', rate: null },
    ]);
    // 舊課綱數學兩科都查；數B 共用的單元寫內容所在的那一科，所以只有一個。
    expect(byPaper(r, 'gsat-math-100')).toEqual({ '1': ['ma/exp_log'] });
    expect(rows(r, 'mb')[0]).toMatchObject({ exams: 1, exam_count: 0 });
  });

  it('現行課程不考的題不放進任何單元，也不算對不到；對照是空陣列的算對不到', () => {
    put('subjects/unit-map.json', { ...MAP, exams: { ma: { 指數: ['exp_log'], 其他: [] }, mj: { 指數: ['exp_log'] } } });
    put('exams/parsed-math/gsat-math-105.json', paper('gsat-math-105', q(1, ['指數']), q(2, ['指數'])));
    put('exams/math-solutions/gsat-math-105.json', { items: [{ no: 1, curriculum_108: { gsat_scope: 'out' } }, { no: 2, curriculum_108: { gsat_scope: 'partial' } }] });
    put('exams/parsed-math/ast-matha-105.json', paper('ast-matha-105', q(1, ['指數'], { syllabus: { scope: 'out' } })));
    put('exams/parsed-math/gsat-matha-111.json', paper('gsat-matha-111', q(1, ['其他']), q(2, ['指數'])));
    const map = JSON.parse(JSON.stringify({ ...MAP, exams: { ma: { 指數: ['exp_log'], 其他: [] }, mb: { 指數: ['exp_log'] }, mj: { 指數: [] } } }));
    put('subjects/unit-map.json', map);
    const r = build();
    expect([byPaper(r, 'gsat-math-105'), byPaper(r, 'ast-matha-105'), byPaper(r, 'gsat-matha-111')]).toEqual([{ '2': ['ma/exp_log'] }, {}, { '2': ['ma/exp_log'] }]);
    expect(r.papers).toEqual([
      { paper: 'ast-matha-105', total: 1, mapped: 0, out: 1, unmapped: [] },
      { paper: 'gsat-math-105', total: 2, mapped: 1, out: 1, unmapped: [] },
      { paper: 'gsat-matha-111', total: 2, mapped: 1, out: 0, unmapped: ['1'] },
    ]);
  });

  it('沒列過的標籤、認不出的卷子：建置失敗', () => {
    put('exams/parsed-math/gsat-matha-115.json', paper('gsat-matha-115', q(1, ['新標籤'])));
    expect(build).toThrow(/ma 新標籤/);
    rmSync(path.join(dir, 'exams'), { recursive: true });
    put('exams/parsed-math/gsat-new-115.json', paper('gsat-new-115'));
    expect(build).toThrow(/認不出是哪一科/);
  });

  it('題庫練習的題組對到收了那一題的英文單元', () => {
    put('subjects/unit-map.json', { ...MAP, english: { context_meaning: { from: ['vocabulary'], skills: [['*', 'laws']] } } });
    put('subjects/en/units.json', { schema: 'gsat-units/v1', subject: 'en', name: '英文', units: [{ code: 'context_meaning', name: '字義', order: 1 }] });
    put('subjects/en/figures/exp_log/a.svg', SVG);
    put('subjects/en/review/context_meaning.json', review('en', 'context_meaning'));
    expect(build([VOCAB]).files.get('units/by-bank.json')).toEqual({ groups: { 'ai.vocab.b.001@1': { '1': ['context_meaning'] } } });
  });
});

describe('英文題轉換', () => {
  const file = (over: object = {}) => ({
    uid: 'ai.vocab.b.001', version: 1, section_type: 'vocab', tier: 'basic', group: { questions: [], passage: null },
    annotations: { explanations: { items: { '1': { explanation_zh: '因為轉折', option_notes_zh: { A: '意思相反' }, hints: ['看轉折'] } } } }, ...over,
  });
  const q = { no: 1, mode: 'single_choice', stem: 'It is ___.', options: { A: 'big', B: 'small' }, answer: 'B' };
  it('代號帶版本；正解的說明用詳解；有圖的不收', () => {
    expect(englishItem(file(), q, 'context_meaning', 'sk')).toMatchObject({ ref: 'bank:ai.vocab.b.001@1#1', mode: 'single', answer: 'B', option_notes: { A: '意思相反', B: '因為轉折' }, steps: ['因為轉折'], skills: ['sk'] });
    expect(englishItem(file({ group: { questions: [], figures: [{}] } }), q, 'u', 'sk')).toBeNull();
    expect(englishItem(file(), { ...q, mode: 'short_answer' }, 'u', 'sk')).toBeNull();
    expect(englishItem(file(), { ...q, answer: 'Z' }, 'u', 'sk')).toBeNull();
  });
  it('兩個金額：中間的字不會變成公式；批改用的答案不動', () => {
    const two = { ...q, stem: 'It was $20, not $50.', options: { A: '$5', B: 'small' } };
    const it0 = englishItem(file({ group: { questions: [], passage: 'From $1 to $2.' } }), two, 'u', 'sk')!;
    expect([it0.stem, it0.passage, it0.options[0]!.text]).toEqual(['It was \\$20, not \\$50.', 'From \\$1 to \\$2.', '\\$5']);
    expect(parseInline(it0.stem)).toEqual([{ kind: 'text', text: 'It was $20, not $50.' }]);
    const short = englishItem(file(), { no: 1, mode: 'fill_in_blank', stem: 'It costs ___.', answer: '$20' }, 'u', 'sk')!;
    expect(short.answer).toEqual(['$20']);
  });
  it('多篇選文的標題已經有 Text A 就不再加一次', () => {
    expect(partTitle({ label: 'A', title: "Text A: A hotel owner's letter" })).toBe("Text A: A hotel owner's letter");
    expect(partTitle({ label: 'A', title: 'A letter' })).toBe('Text A: A letter');
    const parts = [{ label: 'A', title: 'Text A: One', text: 'aaa' }, { label: 'B', title: 'Two', text: 'bbb' }];
    expect(englishItem(file({ group: { questions: [], passage_parts: parts } }), q, 'u', 'sk')!.passage).toBe('<b>Text A: One</b>\naaa\n\n<b>Text B: Two</b>\nbbb');
  });
  it('規則：& 是都要成立，! 是不能有', () => {
    const tags = { set: new Set(['cloze', 'gp:tense']), key: 'in spite of' };
    expect([matchesRule('cloze & gp:tense', tags), matchesRule('cloze & !gp:tense', tags), matchesRule('key:spite', tags), matchesRule('*', tags)]).toEqual([true, false, true, true]);
  });
  it('題目改過雜湊就不同，提示改了不算', () => {
    const it0 = englishItem(file(), q, 'u', 'sk')!;
    expect(itemRev({ ...it0, stem: 'x' })).not.toBe(it0.rev);
    expect(itemRev({ ...it0, hints: [] } as typeof it0)).toBe(it0.rev);
  });
});

describe('「先要會」提到的單元', () => {
  const own = new Map([
    ['ma', [{ code: 'num_expr', name: '數與式' }, { code: 'exp_log', name: '指數與對數' }, { code: 'seq', name: '數列級數與遞迴' }, { code: 'prob', name: '機率' }]],
    ['mj', [{ code: 'limit', name: '極限與函數' }, { code: 'rv', name: '離散型隨機變數' }]],
    ['ph', [{ code: 'newton', name: '牛頓運動定律' }, { code: 'fluid', name: '熱學與氣體動力論' }]],
  ] as const) as unknown as Parameters<typeof prerequisiteUnits>[3];
  const of = (s: 'ma' | 'mj' | 'ph', code: string, ...lines: string[]) => prerequisiteUnits(s, code, lines, own);
  it('引號裡的單元名、名稱的一部分、整個名稱直接寫出來', () => {
    expect(of('ma', 'exp_log', '不熟先回「數與式」')).toEqual(['ma/num_expr']);
    expect(of('mj', 'limit', '等比數列求和，見「數列與級數」。', '見「機率」。')).toEqual(['ma/seq', 'ma/prob']);
    expect(of('ph', 'fluid', '牛頓運動定律：會畫受力圖')).toEqual(['ph/newton']);
  });
  it('自己、別科與一般的引號都不連', () => {
    expect(of('ma', 'num_expr', '先看「數與式」', '分辨「或」與「且」', '會算「占比」', '「牛頓運動定律」')).toEqual([]);
    expect(of('ma', 'exp_log', '會算機率')).toEqual([]);
  });
});
