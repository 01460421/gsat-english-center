/**
 * 首頁「做到一半的」的資料（docs/design/highlighter-redesign.md §4）：只讀 localStorage，依最後更新時間排序、最多 4 張；
 * 交卷的、只打開過沒作答的、已經對照或送出批改的都不算。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { mathShortName } from '../../data/math';
import { chineseAttemptKey } from '../chinese/attempt';
import { mathAttemptKey } from '../math/attempt';
import { scienceAttemptKey } from '../science/attempt';
import { paperName } from '../science/subjects';
import { socialAttemptKey } from '../social/attempt';
import { attemptStorageKey, createAttempt, type AttemptState } from '../exams/attempt';
import { MOCK_PAPERS } from '../mock/papers';
import { activeKey, createRecord, recordKey } from '../mock/storage';
import { PRACTICE_HISTORY_KEY, resetPracticeHistoryForTests } from '../practice/history';
import { resetStoreForTests } from '../review/store';
import { reloadTutorStore, writeRecord } from '../tutor/store';
import { draftKey, promptEditDraftKey } from '../writing/lib/drafts';
import { CONTINUE_LIMIT, SUBMIT_GRACE_MS, collectContinueItems } from './continueItems';

const T0 = Date.parse('2026-10-18T02:00:00.000Z');
const at = (minutes: number) => new Date(T0 + minutes * 60_000);

function saveAttempt(state: AttemptState) {
  localStorage.setItem(attemptStorageKey(state.examId), JSON.stringify(state));
}

function examAttempt(examId: string, minutes: number, answers: Record<string, string | string[]>, submitted = false): AttemptState {
  const base = createAttempt(examId, 'exam', 6000, at(0));
  return { ...base, answers, updatedAt: at(minutes).toISOString(), submittedAt: submitted ? at(minutes).toISOString() : null };
}

beforeEach(() => {
  resetPracticeHistoryForTests();
});

describe('單元練習做到一半', () => {
  const session = (over: object = {}) => ({ refs: ['a', 'b', 'c'], revs: ['r', 'r', 'r'], mode: 'each', label: '穩定基礎', name: '指數與對數', answers: { a: ['A'] }, hints: {}, checked: ['a'], accepted: [], self: {}, saved: ['a'], finished: false, at: 5, ...over });
  const put = (sessions: object) => localStorage.setItem('gsat-unit-practice:v1', JSON.stringify(sessions));
  beforeEach(() => {
    localStorage.clear();
    reloadTutorStore();
    resetStoreForTests();
  });
  it('一個單元一列、回到同一份；做完的、沒動筆的不算', () => {
    put({ 'ma/exp_log:free': session(), 'ma/exp_log:test:top': session({ at: 3 }), 'so/his01:free': session({ finished: true }), 'so/his02:free': session({ answers: {}, checked: [] }) });
    expect(collectContinueItems(T0)).toEqual([{ key: 'unit:ma/exp_log', kind: 'unit', title: '指數與對數', detail: '穩定基礎練習還有 2 題', to: '/review/ma/exp_log/practice?go=1', at: 5 }]);
  });
  it.each([
    ['test:top', { mode: 'all', label: '超越頂標小測', checked: [] }, '超越頂標小測還有 2 題', 'practice?tier=top&test=1'],
    ['test:top', { mode: 'all', label: '超越頂標小測', checked: [], answers: { a: ['A'], b: ['B'], c: ['C'] } }, '超越頂標小測寫完了，還沒對答案', 'practice?tier=top&test=1'],
    ['mistakes:unit:ma.exp_log.b01#1', { label: '重做錯題' }, '重做錯題還有 2 題', 'practice?mistakes=1&item=unit%3Ama.exp_log.b01%231'],
    ['write', { label: '寫一寫' }, '寫一寫還有 2 題', 'practice?write=1'],
    ['quick', { label: '基礎題' }, '基礎題還有 2 題', ''],
  ])('%s', (key, over, detail, path) => {
    put({ [`ma/exp_log:${key}`]: session(over) });
    expect(collectContinueItems(T0)[0]).toMatchObject({ detail, to: `/review/ma/exp_log${path && `/${path}`}` });
  });
  it('以前存的沒有單元名稱：照樣列', () => {
    put({ 'ma/exp_log:free': session({ name: undefined }) });
    expect(collectContinueItems(T0)[0]).toMatchObject({ title: '單元練習' });
  });
});

describe('單元家教上到一半的課', () => {
  const lesson = (step: string) => ({ mode: 'full', step, level: null, attempts: [], current: null, forgot: [], outcome: null }) as never;
  beforeEach(() => {
    localStorage.clear();
    reloadTutorStore();
  });
  it('家教打開時才列；最近的一堂，寫科目與停在哪一步；上完的不算', () => {
    writeRecord('lesson', 'so/his01', lesson('explain'));
    expect(collectContinueItems(T0)).toEqual([]);
    localStorage.setItem('gsat-tutor-preview', '1');
    expect(collectContinueItems(T0)).toEqual([{ key: 'lesson:so/his01', kind: 'lesson', title: '社會的單元課', detail: '上次停在「講重點」', to: '/review/so/his01/lesson', at: expect.any(Number) }]);
    writeRecord('lesson', 'so/his01', lesson('done'));
    expect(collectContinueItems(T0)).toEqual([]);
  });
});

describe('collectContinueItems', () => {
  it('沒有任何紀錄：空陣列', () => {
    expect(collectContinueItems(T0)).toEqual([]);
  });

  it('作答中的歷屆試題：標題用考卷短名、寫模式與已答題數；交卷的與題庫練習的作答紀錄不算', () => {
    saveAttempt(examAttempt('gsat-115', 5, { '1': 'B', '2': 'C', '3': '' }));
    saveAttempt(examAttempt('ast-110', 9, { '1': 'A' }, true));
    saveAttempt(examAttempt('practice:ai.vo.abc@1', 12, { '1': 'A' }));
    expect(collectContinueItems(T0)).toEqual([
      { key: 'exam:gsat-115', kind: 'exam', title: '115 學測', detail: '考試模式・已答 2／53 題', progress: { answered: 2, total: 53 }, to: '/exams/gsat-115', at: at(5).getTime() },
    ]);
  });

  it.each([
    ['gsat-math-attempt:v1:', 'gsat-matha-115', '115 數A', 18, '/math/gsat-matha-115'],
    ['gsat-math-attempt:v1:', 'gsat-math-105', '105 學測數學', 20, '/math/gsat-math-105'],
    ['gsat-math-attempt:v1:', 'ast-mathb-105', '105 指考數乙', 11, '/math/ast-mathb-105'],
    ['gsat-science-attempt:v1:', 'gsat-nat-115', '115 自然', 48, '/science/gsat-nat-115'],
    ['gsat-science-attempt:v1:', 'ast-chem-109r', '109 化學補考', 24, '/science/ast-chem-109r'],
    ['gsat-social-attempt:v1:', 'gsat-social-115', '115 社會', 54, '/social/gsat-social-115'],
    ['gsat-chinese-attempt:v1:', 'gsat-chinese-115', '115 國綜', 33, '/chinese/gsat-chinese-115'],
  ])('作答中的 %s%s：名稱、題數、連結；交卷的、只打開過的不算', (prefix, id, title, total, to) => {
    const save = (state: AttemptState) => localStorage.setItem(`${prefix}${id}`, JSON.stringify(state));
    save({ ...examAttempt(id, 5, { '1': '3', '2': ['2', '4'], '3': '' }), mode: 'practice', timeLimitSec: null });
    expect(collectContinueItems(T0)).toEqual([{ key: `exam:${id}`, kind: 'exam', title, detail: `已答 2／${total} 題`, progress: { answered: 2, total }, to, at: at(5).getTime() }]);
    save(examAttempt(id, 5, { '1': '3' }));
    expect(collectContinueItems(T0)[0]?.detail).toBe(`考試模式・已答 1／${total} 題`);
    save(examAttempt(id, 5, { '1': '3' }, true));
    expect(collectContinueItems(T0)).toEqual([]);
    save(examAttempt(id, 5, {}));
    expect(collectContinueItems(T0)).toEqual([]);
  });

  it('各科卷子的鍵與卷名和各科自己的一樣', () => {
    const papers: [key: string, id: string, name: string][] = [
      ...([['gsat-matha', 'math_a', 115], ['gsat-mathb', 'math_b', 111], ['gsat-math', 'math', 100], ['ast-matha', 'ast_math_a', 111], ['ast-matha', 'ast_math_a', 110], ['ast-mathb', 'ast_math_b', 115], ['ast-mathb', 'ast_math_b', 101]] as const).map(
        ([kind, subject, year]): [string, string, string] => [mathAttemptKey(`${kind}-${year}`), `${kind}-${year}`, mathShortName({ subject, year })],
      ),
      ...([['gsat-nat', 'science'], ['ast-phy', 'physics'], ['ast-chem', 'chemistry'], ['ast-bio', 'biology']] as const).flatMap(([kind, subject]) =>
        (['regular', 'makeup'] as const).map((session): [string, string, string] => {
          const id = `${kind}-109${session === 'makeup' && subject !== 'science' ? 'r' : ''}`;
          return [scienceAttemptKey(id), id, paperName({ subject, year: 109, session: id.endsWith('r') ? 'makeup' : 'regular' })];
        }),
      ),
      [socialAttemptKey('gsat-social-112'), 'gsat-social-112', '112 社會'],
      [chineseAttemptKey('gsat-chinese-112'), 'gsat-chinese-112', '112 國綜'],
    ];
    for (const [key, id, name] of papers) {
      localStorage.clear();
      localStorage.setItem(key, JSON.stringify(examAttempt(id, 5, { '1': 'A' })));
      expect(collectContinueItems(T0).map((i) => i.title), id).toEqual([name]);
    }
  });

  it('各科：依主題挑歷屆題的紀錄、壞掉的資料不算；國綜打字的非選擇題不算進已答的選擇題', () => {
    const put = (key: string, id: string, answers: Record<string, string>) => localStorage.setItem(`${key}${id}`, JSON.stringify(examAttempt(id, 5, answers)));
    put('gsat-math-attempt:v1:', 'math-units', { 'gsat-matha-115:3': '1' });
    put('gsat-social-attempt:v1:', 'social-units', { '115-8': 'A' });
    put('gsat-science-attempt:v1:', 'science-phy_motion', { '115-8': 'A' });
    localStorage.setItem('gsat-math-attempt:v1:gsat-matha-114', '{oops');
    put('gsat-chinese-attempt:v1:', 'gsat-chinese-115', { '1': 'A', 'w-35': '一段文字' });
    expect(collectContinueItems(T0).map((i) => `${i.title} ${i.detail}`)).toEqual(['115 國綜 考試模式・已答 1／33 題']);
  });

  it('進行中的模擬考：剩餘時間依 now 計算；超過時間寫「打開後交卷」', () => {
    const paper = MOCK_PAPERS[0];
    if (!paper) throw new Error('沒有卷別');
    const record = createRecord(paper, 's1', { strict: false, predictedScore: null }, at(0));
    localStorage.setItem(recordKey(record.id), JSON.stringify(record));
    localStorage.setItem(activeKey(paper.examId), record.id);
    const [item] = collectContinueItems(T0 + 10 * 60_000);
    expect(item).toMatchObject({ kind: 'mock', title: `${paper.label}模擬考`, detail: '作答中，剩 1:30:00', to: `/mock/${paper.examId}` });
    expect(collectContinueItems(T0 + 200 * 60_000)[0]?.detail).toBe('已超過作答時間，打開後交卷');
  });

  it('題庫練習目前的題組：作答過、還沒交卷才算（只打開過的不算）', () => {
    localStorage.setItem(
      PRACTICE_HISTORY_KEY,
      JSON.stringify({ v: 1, done: {}, current: { 'vocabulary/basic': 'ai.vo.aaa111@1', 'reading/top': 'ai.re.bbb222@1' }, hints: {}, graded: {} }),
    );
    saveAttempt(examAttempt('practice:ai.vo.aaa111@1', 3, { '1': 'B' }));
    saveAttempt(examAttempt('practice:ai.re.bbb222@1', 4, {}));
    expect(collectContinueItems(T0)).toEqual([
      { key: 'practice:vocabulary/basic', kind: 'practice', title: '詞彙題・穩定基礎', detail: '已答 1 題', to: '/practice/vocabulary/basic', at: at(3).getTime() },
    ]);
  });

  it('寫作草稿：有文字、還沒對照或送出才算；結果頁修改題目的暫存不算', () => {
    localStorage.setItem(draftKey('translation', 'gsat-115.s7g1@1'), JSON.stringify({ texts: ['I have', ''], updatedAt: at(7).getTime() }));
    localStorage.setItem(draftKey('essay', 'gsat-114.s8g1@1'), JSON.stringify({ text: '   ', updatedAt: at(8).getTime() }));
    localStorage.setItem(draftKey('essay', 'ai.cp.0e89ae@1'), JSON.stringify({ text: 'Lunch time', revealedAt: at(9).getTime(), updatedAt: at(9).getTime() }));
    localStorage.setItem(draftKey('essay', 'custom:essay@1'), JSON.stringify({ text: 'My school', aiSubmittedAt: null, updatedAt: at(6).getTime() }));
    localStorage.setItem(promptEditDraftKey('sub-1'), JSON.stringify({ text: '題目', updatedAt: at(10).getTime() }));
    expect(collectContinueItems(T0).map(({ title, to, detail }) => ({ title, to, detail }))).toEqual([
      { title: '115 學測 中譯英', to: '/writing/translation/gsat-115', detail: '寫作草稿' },
      { title: '自訂題目 英文作文', to: '/writing/essay/custom', detail: '寫作草稿' },
    ]);
  });

  it('送出 AI 批改之後：沒再改過的不算（歷屆題送出後草稿保留文字）；送出後又寫了新的才算（自訂題目只有一個草稿位置）', () => {
    const t = (minutes: number) => at(minutes).getTime();
    // 歷屆中譯英：TranslationAttemptPage 送出成功後留下的形狀（文字還在、submissionId 清掉、記下送出時間）。
    localStorage.setItem(
      draftKey('translation', 'gsat-115.s7g1@1'),
      JSON.stringify({ texts: ['I have', 'You'], submissionId: null, checked: [], errorCounts: [0, 0], aiSubmittedAt: t(5), updatedAt: t(5) }),
    );
    // 本站仿真作文：persistNow 寫 aiSubmittedAt 時 updatedAt 晚幾毫秒，仍是同一次送出。
    localStorage.setItem(draftKey('essay', 'ai.cp.0e89ae@1'), JSON.stringify({ text: 'Lunch time', revealedAt: null, aiSubmittedAt: t(6), updatedAt: t(6) + 3 }));
    // 自訂題目：第一篇送過 AI 批改，清除重寫後又寫了新的一篇（aiSubmittedAt 留著，updatedAt 晚很多）。
    localStorage.setItem(draftKey('essay', 'custom:essay@1'), JSON.stringify({ text: 'My second essay', aiSubmittedAt: t(1), updatedAt: t(9) }));
    // 本站仿真中譯英「重新作答」後還沒寫：沒有文字，不算。
    localStorage.setItem(draftKey('translation', 'ai.tr.1b2c4e@1'), JSON.stringify({ texts: ['', ''], revealedAt: null, aiSubmittedAt: t(2), updatedAt: t(3) }));
    expect(collectContinueItems(T0).map(({ title, to }) => ({ title, to }))).toEqual([{ title: '自訂題目 英文作文', to: '/writing/essay/custom' }]);

    // 歷屆中譯英送出後又改了：回到「做到一半」。
    localStorage.setItem(
      draftKey('translation', 'gsat-115.s7g1@1'),
      JSON.stringify({ texts: ['I have been', 'You'], submissionId: null, checked: [], errorCounts: [0, 0], aiSubmittedAt: t(5), updatedAt: t(5) + SUBMIT_GRACE_MS }),
    );
    expect(collectContinueItems(T0).map((i) => i.title)).toEqual(['自訂題目 英文作文', '115 學測 中譯英']);
  });

  it(`依最後更新時間新到舊，最多 ${CONTINUE_LIMIT} 張；壞掉的資料略過`, () => {
    for (const [i, id] of ['gsat-115', 'gsat-114', 'gsat-113', 'gsat-112', 'gsat-111'].entries()) saveAttempt(examAttempt(id, i, { '1': 'A' }));
    localStorage.setItem(draftKey('essay', 'gsat-110.s7g1@1'), '{oops');
    localStorage.setItem(attemptStorageKey('gsat-109'), '"nope"');
    expect(collectContinueItems(T0).map((i) => i.title)).toEqual(['111 學測', '112 學測', '113 學測', '114 學測']);
  });
});
