/** 單元作答紀錄的檢查與合併、批改測試表、紀錄新增的欄位（docs/design/one-study.md §7.2 第 2、5、6、12、18 項）。 */
import { describe, expect, it } from 'vitest';
import { normalizeCell } from './answer';
import { GRADE_CASES } from './answer.cases';
import { cleanNote, dropNoteUntil, emptyNote, isExamKey, mergeNotes, noteStarted, sameNote, testPassed, TUTOR_NOTE_LIMITS, type TutorUnitNote } from './notes';
import { cleanTutorRecord, mergeTutorRecords, reviewStage, taiwanDayOf, TUTOR_LIMITS, tutorUnitStatus, type TutorRecord } from './tutor';
import { cleanTutorAnswer, gradeTutorItem, isTutorAnswer } from './tutor-items';

const Q = (n: number) => `unit:ma.exp_log.b${n}#1` as const;
const note = (over: Partial<TutorUnitNote> = {}): TutorUnitNote => ({ ...emptyNote(), ...over });
const rec = (at: number, data: TutorUnitNote | null, key = 'ma/exp_log'): TutorRecord => ({ kind: 'note', key, at, data });

describe('批改測試表（共用套件）', () => {
  it.each(GRADE_CASES.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(gradeTutorItem(c.item, c.given)).toBe(c.result);
  });
});

describe('負號', () => {
  it('存進去再讀出來仍在；讀舊紀錄時先換再檢查', () => {
    for (const c of ['-', '−', '–', '—', '－', '﹣', ' - ']) expect(normalizeCell(c)).toBe('-');
    expect(['±', '3', '', '３'].map(normalizeCell)).toEqual(['±', '3', '', '3']);
    expect(isTutorAnswer(['−', '4'])).toBe(false);
    expect(cleanTutorAnswer(['−', '4'])).toEqual(['-', '4']);
    expect(cleanTutorAnswer('我寫的字')).toBeNull();
    const attempt = { ref: Q(1), rev: '0a1b2c3d', step: 'practice', answer: ['−', '4'], result: 'correct', tries: 1, hints: 0, guess: false, secs: 9, mistake: null };
    const lesson = cleanTutorRecord({ kind: 'lesson', key: 'ma/exp_log', at: 1, data: { mode: 'full', step: 'practice', level: null, attempts: [attempt], current: null, forgot: [], outcome: null } });
    expect(lesson?.data).toMatchObject({ attempts: [{ answer: ['-', '4'] }] });
    expect(cleanTutorRecord(JSON.parse(JSON.stringify(lesson)))).toEqual(lesson);
  });
});

describe('note 的檢查', () => {
  it('壞的那一題丟掉，其他照留；日期、成績不合理的也只丟那一格', () => {
    const raw = {
      quick: '2026-13-40',
      tests: { basic: { right: 5, total: 4, at: 1 }, top: { right: 4, total: 4, at: 9 }, extra: { right: 1, total: 1, at: 1 } },
      seen: { [Q(1)]: [1, 5], [Q(2)]: [2, 5], [Q(3)]: [0, -1], [Q(4)]: [0], 'unit:xx.a.b#1': [1, 5], x: [1, 5] },
      exam: { 'gsat-matha-115#3': [0, 7], 'gsat-chinese-115#一(1)': [0, 7], 'gsat-chinese-115#二、3': [1, 7], 'ref-111#A': [0, 7], 'a b#1': [0, 7], 'gsat-115#': [0, 7], '../x#1': [0, 7] },
      typed: '學生打的字',
    };
    const r = cleanTutorRecord({ kind: 'note', key: 'ma/exp_log', at: 3, data: raw });
    expect(r?.data).toEqual({ quick: null, tests: { top: { right: 4, total: 4, at: 9 } }, seen: { [Q(1)]: [1, 5] }, exam: { 'gsat-matha-115#3': [0, 7], 'gsat-chinese-115#一(1)': [0, 7], 'gsat-chinese-115#二、3': [1, 7], 'ref-111#A': [0, 7] } });
    expect(cleanTutorRecord(r)).toEqual(r);
    expect(cleanTutorRecord({ kind: 'note', key: 'ma', at: 1, data: {} })).toBeNull();
    expect(cleanTutorRecord({ kind: 'note', key: 'ma/exp_log', at: 1, data: { seen: 3 } })?.data).toEqual(emptyNote());
    expect(isExamKey('gsat-matha-115#13-1')).toBe(true);
    expect(isExamKey('gsat-matha-115#1234567890123')).toBe(false);
  });
  it('超過上限丟時間最舊的，同時間丟代號在後的；最滿的一筆放得進帳號', () => {
    const seen = Object.fromEntries(Array.from({ length: 210 }, (_, i) => [`unit:ma.exp_log.a${String(i).padStart(3, '0')}#1`, [1, i < 20 ? 5 : 1000 + i]]));
    const c = cleanNote({ seen }, () => null);
    const kept = Object.keys(c.seen);
    expect(kept).toHaveLength(TUTOR_NOTE_LIMITS.seen);
    expect(kept.filter((k) => c.seen[k as ReturnType<typeof Q>]![1] === 5)).toEqual(Array.from({ length: 10 }, (_, i) => `unit:ma.exp_log.a00${i}#1`));
    const full = note({
      seen: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`unit:en.comparison_subjunctive.abcdefghi${100 + i}#12`, [1, 1_800_000_000_000]])),
      exam: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`${'x'.repeat(37)}${100 + i}#一二三四五六七八九十十十`, [1, 1_800_000_000_000]])),
    });
    expect(JSON.stringify(full).length).toBeLessThan(65_536);
  });
});

describe('note 的合併', () => {
  // 固定的假亂數：時間故意常常一樣，逼出平手規則。
  let s = 7;
  const rnd = (n: number): number => (s = (s * 48_271) % 2_147_483_647) % n;
  const random = (max = 6): TutorUnitNote => {
    const marks = (key: (n: number) => string) => Object.fromEntries(Array.from({ length: rnd(max) }, () => [key(rnd(8)), [rnd(2), rnd(4)]]));
    const tests = Object.fromEntries((['basic', 'advanced', 'top'] as const).filter(() => rnd(2) === 0).map((t) => [t, ((total) => ({ total, right: rnd(total + 1), at: rnd(3) }))(rnd(5))]));
    return cleanNote({ quick: rnd(3) === 0 ? null : `2026-12-2${rnd(4)}`, tests, seen: marks(Q), exam: marks((n) => `gsat-matha-115#${n}`) }, (v) => (typeof v === 'string' ? v : null));
  };
  it('交換順序、換結合順序、重複合併，寫出來的文字都一樣', () => {
    for (let i = 0; i < 500; i += 1) {
      const [a, b, c] = [random(), random(), random()];
      const ab = mergeNotes(a, b);
      const text = (n: TutorUnitNote) => JSON.stringify([n.quick, n.tests.basic, n.tests.advanced, n.tests.top, n.seen, n.exam]);
      expect(text(mergeNotes(b, a))).toBe(text(ab));
      expect(text(mergeNotes(mergeNotes(b, c), a))).toBe(text(mergeNotes(ab, c)));
      expect(mergeNotes(ab, a)).toEqual(ab);
      expect(sameNote(mergeNotes(ab, b), ab)).toBe(true);
    }
  });
  it('超過上限時換順序也一樣', () => {
    const many = (from: number) => note({ exam: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`gsat-matha-115#${from + i}`, [0, (from + i) % 7]])) });
    const [a, b, c] = [many(0), many(80), many(150)];
    const x = mergeNotes(mergeNotes(a, b), c);
    expect(Object.keys(x.exam)).toHaveLength(TUTOR_NOTE_LIMITS.exam);
    expect(mergeNotes(a, mergeNotes(c, b))).toEqual(x);
  });
  it('同一題較晚的贏；時間相同錯的贏；小測同時間取對的比例低的、再取題數多的', () => {
    const m = mergeNotes(note({ quick: '2026-12-24', seen: { [Q(1)]: [1, 5], [Q(2)]: [1, 9] }, tests: { top: { right: 3, total: 4, at: 5 }, basic: { right: 1, total: 2, at: 5 } } }), note({ quick: '2026-12-20', seen: { [Q(1)]: [0, 5], [Q(2)]: [0, 8], [Q(3)]: [0, 0] }, tests: { top: { right: 2, total: 4, at: 5 }, basic: { right: 2, total: 4, at: 5 } } }));
    expect(m).toEqual(note({ quick: '2026-12-24', seen: { [Q(1)]: [0, 5], [Q(2)]: [1, 9], [Q(3)]: [0, 0] }, tests: { top: { right: 2, total: 4, at: 5 }, basic: { right: 2, total: 4, at: 5 } } }));
  });
  it('整份合併：兩邊各做的題都留下；內容和兩邊都不同時 at 往後一毫秒，否則不變', () => {
    const a = rec(10, note({ seen: { [Q(1)]: [1, 10] } }));
    const b = rec(12, note({ seen: { [Q(2)]: [0, 12] } }));
    const [m] = mergeTutorRecords([a], [b]);
    expect(m).toEqual(rec(13, note({ seen: { [Q(1)]: [1, 10], [Q(2)]: [0, 12] } })));
    expect(mergeTutorRecords([b], [a])).toEqual([m]);
    expect(mergeTutorRecords([m!], [a, b])).toEqual([m]);
    expect(mergeTutorRecords([a], [rec(20, a.data as TutorUnitNote)])).toEqual([rec(20, a.data as TutorUnitNote)]);
  });
  it('reset 與刪除只丟掉不晚於它的那幾題', () => {
    const at = Date.parse('2026-12-24T04:00:00Z');
    const n = note({ quick: '2026-12-24', seen: { [Q(1)]: [1, at], [Q(2)]: [1, at + 1], [Q(3)]: [0, 0] }, tests: { top: { right: 4, total: 4, at: at - 1 } } });
    const left = note({ seen: { [Q(2)]: [1, at + 1] } });
    const reset: TutorRecord = { kind: 'reset', key: 'me', at, data: {} };
    for (const order of [[rec(at + 1, n), reset], [reset, rec(at + 1, n)]]) expect(mergeTutorRecords(order, [])).toEqual(expect.arrayContaining([reset, rec(at + 1, left)]));
    expect(mergeTutorRecords([rec(at + 1, n)], [rec(at, null)])).toEqual([rec(at + 1, left)]);
    expect(mergeTutorRecords([rec(at, null)], [rec(at + 1, n)])).toEqual([rec(at + 1, left)]);
    const old = note({ seen: { [Q(1)]: [1, 5] } });
    expect(mergeTutorRecords([rec(5, old)], [reset])).toEqual([reset]);
    expect(mergeTutorRecords([rec(5, old)], [rec(5, null)])).toEqual([rec(5, null)]);
    expect(dropNoteUntil(n, 0, '1970-01-01')).toEqual({ ...n, seen: { [Q(1)]: [1, at], [Q(2)]: [1, at + 1] } });
  });
});

describe('狀態與新欄位', () => {
  it('做過 10 分鐘版、小測、練習是學習中；只有歷屆題的不算；小測通過不是「熟了」', () => {
    const top = note({ tests: { top: { right: 4, total: 4, at: 1 } } });
    expect([note({ quick: '2026-12-24' }), top, note({ seen: { [Q(1)]: [1, 1] } }), note({ exam: { 'gsat-matha-115#3': [0, 1] } }), null].map((n) => tutorUnitStatus(null, null, n))).toEqual(['learning', 'learning', 'learning', 'new', 'new']);
    expect(noteStarted(emptyNote())).toBe(false);
    expect([top, note({ tests: { advanced: { right: 3, total: 4, at: 1 } } }), note({ tests: { advanced: { right: 3, total: 3, at: 1 } } }), note({ tests: { basic: { right: 4, total: 4, at: 1 } } }), null].map(testPassed)).toEqual([true, false, false, false, false]);
  });
  it('回想 3 題走到第幾格只影響間隔，不影響狀態', () => {
    const data = { stage: 0, due: '2026-12-30', seen: [], self_stage: 4, recall: { forgot: [1], next: 3 } };
    const r = { kind: 'unit', key: 'zw/analytic', at: 1, data };
    expect(cleanTutorRecord(r)).toEqual(r);
    expect(reviewStage(data)).toBe(4);
    expect(tutorUnitStatus(null, data)).toBe('learning');
    expect(cleanTutorRecord({ ...r, data: { ...data, self_stage: 5, recall: { forgot: [1, 2, 3, 4], next: 0 } } })?.data).toEqual({ stage: 0, due: '2026-12-30', seen: [] });
  });
  it('舊的設定與計畫讀得進來，新欄位有預設；不認得的學年度與分鐘數當成沒選', () => {
    const old = cleanTutorRecord({ kind: 'prefs', key: 'me', at: 1, data: { exam: 'gsat', exam_date: null, target: null, math_track: null, timer: false, start: {} } });
    expect(old?.data).toMatchObject({ exam_year: null, exam_asked: false, daily: 10 });
    expect(cleanTutorRecord({ kind: 'prefs', key: 'me', at: 1, data: { exam: 'gsat', exam_year: 119, exam_asked: 1, daily: 12 } })?.data).toMatchObject({ exam_year: null, exam_asked: false, daily: 10 });
    const input = { minutes: 60, exam_date: '2027-01-22', rest_days: [], paper_day: null, subjects: ['ma'], units: [] };
    const days = [{ date: '2027-01-15', tasks: [{ id: '2027-01-15.1', kind: 'last_minute', subject: null, unit: null, minutes: 10, done: false }] }];
    const plan = (focus?: string[]) => cleanTutorRecord({ kind: 'plan', key: 'me', at: 1, data: { input: { ...input, ...(focus ? { focus } : {}) }, days, left_out: [] } })?.data;
    expect(plan()).toMatchObject({ input: { focus: [] }, days });
    expect(plan(['ma', 'en', 'so'])).toMatchObject({ input: { focus: ['ma', 'en', 'so'] } });
    expect(plan(['ma', 'en', 'so', 'ns'])).toMatchObject({ input: { focus: [] } });
  });
  it('上限：錯題 1000、note 200；超大的時間不丟例外', () => {
    expect(TUTOR_LIMITS.records).toMatchObject({ item: 1000, note: 200 });
    expect(taiwanDayOf(Date.parse('2026-12-24T17:00:00Z'))).toBe('2026-12-25');
    expect(taiwanDayOf(Number.MAX_SAFE_INTEGER)).toMatch(/^\d{4}-/);
  });
});
