/** AI 家教共用契約的純函式：代號、批改、提示檢查、上課規則、複習間隔、紀錄檢查與合併（docs/design/tutor.md）。 */
import { describe, expect, it } from 'vitest';
import { MIXED_DISTRACTOR_CODES, READING_OPTION_CODES } from './bank';
import {
  cleanTutorRecord,
  dueReviews,
  firstPracticeTier,
  lessonOutcome,
  mergeTutorRecords,
  nextCheckTier,
  nextPracticeTier,
  nextTutorReview,
  practiceDone,
  scoreAttempt,
  TUTOR_REVIEW_DONE,
  tutorLevelOf,
  tutorUnitStatus,
  type TutorRecord,
  type TutorScore,
} from './tutor';
import {
  isTutorAnswer,
  isTutorRef,
  isTutorUnitRef,
  missedOptions,
  mistakeOfTrap,
  parseTutorRef,
  parseTutorUnitKey,
  safeHints,
  TUTOR_MISTAKE_CHOICES,
  TUTOR_MISTAKES,
  TUTOR_SUBJECT_CODES,
  TUTOR_SUBJECTS,
  tutorHintLeaks,
  tutorItemSeconds,
  tutorSubjectOfPaper,
  tutorTierOf,
  tutorUnitKey,
  unitItemRef,
} from './tutor-items';

const option = (key: string) => ({ key, text: key });
const FIVE = ['1', '2', '3', '4', '5'].map(option);

describe('科目、單元與題目代號', () => {
  it('考卷代號的開頭不重複，每一科都找得回自己；自然與分科照匯入工具的寫法', () => {
    const papers = TUTOR_SUBJECT_CODES.flatMap((s) => TUTOR_SUBJECTS[s].papers);
    expect(new Set(papers).size).toBe(papers.length);
    for (const s of TUTOR_SUBJECT_CODES) for (const p of TUTOR_SUBJECTS[s].papers) expect(tutorSubjectOfPaper(`${p}-115`)).toBe(s);
    expect(['gsat-nat-115', 'ast-phy-114', 'ast-matha-113', 'gsat-91-makeup', 'ref-111-a'].map(tutorSubjectOfPaper)).toEqual(['ns', 'ph', 'mj', 'en', 'en']);
    expect(['gsat-math-105', 'gsat-unknown-115', 'gsat'].map(tutorSubjectOfPaper)).toEqual([null, null, null]);
  });

  it('三種來源的題目代號', () => {
    const ref = unitItemRef({ subject: 'ma', unit: 'exp_log' }, 'b01', 1);
    expect(ref).toBe('unit:ma.exp_log.b01#1');
    expect(parseTutorRef(ref)).toEqual({ source: 'unit', subject: 'ma', unit: 'exp_log', paper: null, no: 1 });
    expect(parseTutorRef('exam:gsat-matha-115#3')).toEqual({ source: 'exam', subject: 'ma', unit: null, paper: 'gsat-matha-115', no: 3 });
    expect(parseTutorRef('bank:ai.vo.1c2d3e@1#2')).toMatchObject({ source: 'bank', subject: 'en', no: 2 });
    for (const bad of ['unit:xx.exp_log.b01#1', 'unit:ma.exp_log.b01', 'unit:ma.Exp.b01#1', 'unit:ma.a/b.c#1', 'exam:gsat-math-105#1', 'exam:../x#1', '', null]) expect(isTutorRef(bad)).toBe(false);
  });

  it('單元代碼收得下最長的現有代碼', () => {
    for (const unit of ['comparison_subjunctive', 'earth_history_change', 'his01', 'lab']) {
      const u = { subject: 'en' as const, unit };
      expect(isTutorUnitRef(u)).toBe(true);
      expect(parseTutorUnitKey(tutorUnitKey(u))).toEqual(u);
      expect(isTutorRef(unitItemRef(u, 'a12', 3))).toBe(true);
    }
    for (const bad of ['math/exp_log', 'ma', 'ma/exp_log/x', 'ma/<b>']) expect(parseTutorUnitKey(bad)).toBeNull();
  });
});

describe('作答與批改', () => {
  it('可以離開裝置的作答只有代號與格值', () => {
    for (const ok of ['A', '3', ['1', '4'], ['1', '-', ''], ['±', '0']]) expect(isTutorAnswer(ok)).toBe(true);
    for (const bad of ['', 'AB', '0', 'a', [], ['王小明'], ['12'], Array.from({ length: 16 }, () => '1'), null, 3]) expect(isTutorAnswer(bad)).toBe(false);
  });

  // 單選、多選、選填、短答的對錯在 notes.test.ts 跑 answer.cases.ts 那張共用的表。
  it('多選判斷錯的選項逐一列出', () => {
    expect(missedOptions({ options: FIVE, answer: ['1', '3'] }, ['1', '2'])).toEqual(['2', '3']);
  });

  it('難度門檻只有一組，時間依科目與題型', () => {
    expect([0.75, 0.6, 0.59, 0.3, 0.29].map(tutorTierOf)).toEqual(['basic', 'basic', 'advanced', 'advanced', 'top']);
    const secs = (subject: 'ma' | 'en' | 'so', mode: 'single' | 'multi', section?: string) => tutorItemSeconds({ mode, unit: { subject, unit: 'x' }, ...(section ? { section } : {}) });
    expect([secs('ma', 'single'), secs('ma', 'multi'), secs('en', 'single', 'vocabulary'), secs('so', 'single')]).toEqual([180, 300, 40, 75]);
  });

  it('每個誘答碼都有類別，每個類別都有名稱與下一步；每科給四個選擇', () => {
    for (const c of [...READING_OPTION_CODES, ...MIXED_DISTRACTOR_CODES]) expect(TUTOR_MISTAKES[mistakeOfTrap(c)!].next).toBeTruthy();
    for (const c of ['E1', 'E2', 'toString', '', null, undefined]) expect(mistakeOfTrap(c)).toBeNull();
    for (const list of Object.values(TUTOR_MISTAKE_CHOICES)) expect(new Set(list).size).toBe(4);
  });
});

describe('提示有沒有洩漏答案', () => {
  const words = (answer: string, ...texts: string[]) => ({ mode: 'single' as const, stem: 'He was tired. _____, he kept working.', passage: null, answer, options: texts.map((text, i) => ({ key: 'ABCD'[i]!, text })) });
  const cloze = words('B', 'Therefore', 'However', 'Besides', 'Otherwise');

  it('說出答案、點名正解、排除到只剩一個', () => {
    expect(tutorHintLeaks('答案是表示轉折的字。', cloze)).toEqual(['says_answer']);
    expect(tutorHintLeaks('前後相反：However（然而）。', cloze)).toEqual(['has_answer_text']);
    expect(tutorHintLeaks('所以選 (B)。', cloze)).toEqual(['names_option']);
    expect(tutorHintLeaks('therefore、besides、otherwise 都不通。', cloze)).toEqual(['rules_out_all']);
  });

  it('不誤傷：只談方法、比較全部選項、字的一部分、題幹本來就有的字', () => {
    expect(tutorHintLeaks('看空格前後是同方向還是相反。', cloze)).toEqual([]);
    expect(tutorHintLeaks('把答案代回句子念一次。', cloze)).toEqual([]);
    expect(tutorHintLeaks('$f(x)=(x-h)(a(x-h)^2+p)$', words('A', '$(x-h)(a(x-h)^2+p)=0$', '$x=h$'))).toEqual([]);
    expect(tutorHintLeaks('therefore、however、besides、otherwise 各表示什麼關係？', cloze)).toEqual([]);
    expect(tutorHintLeaks('先看 start 後面接什麼。', words('A', 'art', 'music', 'sport', 'dance'))).toEqual([]);
    const copied = { ...words('A', 'he kept working all night', 'x1', 'x2', 'x3'), stem: 'Although tired, he kept working all day.' };
    expect(tutorHintLeaks('回頭看 he kept working all day 這一句。', copied)).toEqual([]);
  });

  it('篇章結構照抄四個字以上', () => {
    const s = words('A', 'A small metal whistle hung around her neck.', 'She had never been there before.');
    expect(tutorHintLeaks('句子是 a small metal whistle 開頭的那一句。', s)).toEqual(['has_answer_words']);
  });

  it('數學：選項的值與選填的整個值，分數寫法不同也抓得到；一兩位數不比對', () => {
    const math = { mode: 'single' as const, stem: '', passage: null, answer: '1', options: [{ key: '1', text: '$y=-\\dfrac{x}{2}$' }, { key: '2', text: '$y=x$' }] };
    expect(tutorHintLeaks('整理後得到 $y=-\\frac{x}{2}$', math)).toEqual(['has_answer_text']);
    const fill = { mode: 'cells' as const, stem: '', passage: null, options: [], answer: ['9', '5'], template: '\\dfrac{\\square}{\\square}' };
    expect(tutorHintLeaks('$t=\\frac95$', fill)).toEqual(['has_value']);
    expect(tutorHintLeaks('先把 $5t=9$ 列出來', fill)).toEqual([]);
    expect(tutorHintLeaks('代 $x=12$', { ...fill, answer: ['1', '2'], template: '\\square\\square' })).toEqual([]);
  });

  it('遇到第一層洩漏就停', () => {
    expect(safeHints(['看轉折。', '然而：However', '再看一次'], cloze)).toEqual(['看轉折。']);
    expect(safeHints(['一', '二', '三', '四'], cloze)).toEqual(['一', '二', '三']);
    // 人看過的結論優先：誤抓的放行，自動檢查抓不到的擋下。
    expect(safeHints(['看轉折。', '答案在後面那句', '看後面'], cloze, (_, layer) => (layer === 2 ? 'ok' : null))).toEqual(['看轉折。', '答案在後面那句', '看後面']);
    expect(safeHints(['看轉折。', '意思是「然而」', '看後面'], cloze, (_, layer) => (layer === 2 ? 'leak' : null))).toEqual(['看轉折。']);
  });
});

describe('單元課的規則', () => {
  const r = (tier: 'basic' | 'advanced', score: TutorScore) => ({ tier, score });
  it('第一次就自己做對才算會；看提示、第二次、用猜的、部分對算一半', () => {
    const base = { result: 'correct' as const, tries: 1, hints: 0, guess: false };
    expect([base, { ...base, hints: 1 }, { ...base, tries: 2 }, { ...base, guess: true }, { ...base, result: 'partial' as const }, { ...base, result: 'wrong' as const }].map(scoreAttempt)).toEqual(['pass', 'half', 'half', 'half', 'half', 'fail']);
  });

  it('先試：第一題一定是基礎；連兩題不會就停；先錯後對才加第三題', () => {
    expect(nextCheckTier([])).toBe('basic');
    expect(nextCheckTier([r('basic', 'pass')])).toBe('advanced');
    expect(nextCheckTier([r('basic', 'fail')])).toBe('basic');
    expect(nextCheckTier([r('basic', 'fail'), r('basic', 'fail')])).toBeNull();
    expect(nextCheckTier([r('basic', 'half'), r('basic', 'pass')])).toBe('basic');
    expect(nextCheckTier([r('basic', 'fail'), r('basic', 'pass'), r('basic', 'pass')])).toBeNull();
  });

  it('程度：猜對兩題不算會', () => {
    expect(tutorLevelOf([r('basic', 'pass'), r('advanced', 'pass')])).toBe('strong');
    expect(tutorLevelOf([r('basic', 'pass'), r('advanced', 'fail')])).toBe('middle');
    expect(tutorLevelOf([r('basic', 'half'), r('basic', 'half')])).toBe('start');
    expect(tutorLevelOf([r('basic', 'fail'), r('basic', 'pass'), r('basic', 'fail')])).toBe('start');
  });

  it('練習的升降、結束與結果', () => {
    expect([firstPracticeTier('start', 'full'), firstPracticeTier(null, 'practice'), firstPracticeTier('start', 'hard')]).toEqual(['basic', 'advanced', 'top']);
    expect([nextPracticeTier('basic', 'pass', 'full'), nextPracticeTier('basic', 'fail', 'full'), nextPracticeTier('advanced', 'half', 'full'), nextPracticeTier('top', 'fail', 'hard')]).toEqual(['advanced', 'basic', 'advanced', 'top']);
    const p = (score: TutorScore, skill: string) => ({ score, skills: [skill] });
    expect(practiceDone([p('pass', 'a'), p('pass', 'a'), p('pass', 'a')], 'full')).toBe(false);
    expect(practiceDone([p('pass', 'a'), p('pass', 'b'), p('pass', 'a')], 'full')).toBe(true);
    expect(practiceDone([p('pass', 'a'), p('pass', 'b'), p('pass', 'a')], 'hard')).toBe(false);
    expect(practiceDone(Array.from({ length: 5 }, () => p('fail', 'a')), 'full')).toBe(true);
    expect([lessonOutcome(['pass', 'pass', 'pass']), lessonOutcome(['pass', 'half', 'fail']), lessonOutcome(['fail', 'half']), lessonOutcome([])]).toEqual(['today', 'partly', 'again', 'partly']);
  });

  it('「熟了」要等上課之後的確認', () => {
    const lesson = { mode: 'full' as const, step: 'done' as const, level: null, attempts: [], current: null, forgot: [], outcome: 'today' as const };
    const check = (stage: number) => ({ stage, due: null, seen: [] });
    expect([tutorUnitStatus(null, null), tutorUnitStatus(lesson, check(0)), tutorUnitStatus(lesson, check(1)), tutorUnitStatus(lesson, check(4))]).toEqual(['new', 'learning', 'solid', 'kept']);
  });
});

describe('複習間隔', () => {
  const ok = { correct: true, hints: 0 };
  it('做對往後一格，做錯回到第一格，看過提示留在原地，部分對退一格', () => {
    expect(nextTutorReview(0, ok)).toEqual({ stage: 1, in_days: 3 });
    expect(nextTutorReview(2, ok)).toEqual({ stage: 3, in_days: 14 });
    expect(nextTutorReview(3, ok)).toEqual({ stage: TUTOR_REVIEW_DONE, in_days: null });
    expect(nextTutorReview(2, { correct: true, hints: 1 })).toEqual({ stage: 2, in_days: 7 });
    expect(nextTutorReview(3, { correct: false, hints: 0 })).toEqual({ stage: 0, in_days: 1 });
    expect(nextTutorReview(2, { correct: false, hints: 0, partial: true })).toEqual({ stage: 1, in_days: 3 });
    expect(nextTutorReview(0, { correct: false, hints: 0, partial: true })).toEqual({ stage: 0, in_days: 1 });
  });

  it('考前縮短：不超過剩下天數的一半；考前一天起不再排；考試日過了就照原本的間隔', () => {
    expect(nextTutorReview(2, { ...ok, days_left: 10 }).in_days).toBe(5);
    expect(nextTutorReview(2, { ...ok, days_left: 2 }).in_days).toBe(1);
    expect(nextTutorReview(0, { ...ok, days_left: 1 }).in_days).toBeNull();
    expect(nextTutorReview(1, { ...ok, days_left: -3 }).in_days).toBe(7);
  });

  it('走完四格，考前第 4 天再看最後一次，之後不再排；最後一次做錯就重來', () => {
    expect(nextTutorReview(3, { ...ok, days_left: 9 })).toEqual({ stage: 4, in_days: 5 });
    expect(nextTutorReview(3, { ...ok, days_left: 5 })).toEqual({ stage: 4, in_days: null });
    expect(nextTutorReview(4, { ...ok, days_left: 40 })).toEqual({ stage: 4, in_days: null });
    expect(nextTutorReview(4, { correct: false, hints: 0, days_left: 4 })).toEqual({ stage: 0, in_days: 1 });
  });

  it('到期的排序：短間隔先；沒到期與不再排的不出現', () => {
    const list = [
      { id: 'late14', stage: 3, due: '2026-12-22' },
      { id: 'today1', stage: 0, due: '2026-12-24' },
      { id: 'late1', stage: 0, due: '2026-12-23' },
      { id: 'later', stage: 0, due: '2026-12-25' },
      { id: 'done', stage: 4, due: null },
    ];
    expect(dueReviews(list, '2026-12-24').map((x) => x.id)).toEqual(['late1', 'today1', 'late14']);
  });
});

describe('紀錄的檢查與合併', () => {
  const attempt = { ref: 'unit:ma.exp_log.b01#1', rev: '0a1b2c3d', step: 'practice', answer: '4', result: 'correct', tries: 1, hints: 0, guess: false, secs: 90, mistake: null };
  const lesson = { kind: 'lesson', key: 'ma/exp_log', at: 10, data: { mode: 'full', step: 'practice', level: 'middle', attempts: [attempt], current: null, forgot: [], outcome: null } };
  const day = { date: '2026-12-25', tasks: [{ id: '2026-12-25.1', kind: 'learn', subject: 'ma', unit: { subject: 'ma', unit: 'exp_log' }, minutes: 20, done: false }] };
  const input = { minutes: 60, exam_date: '2027-01-22', rest_days: [0], paper_day: 6, subjects: ['ma'], units: [], focus: ['ma'] };
  const good: unknown[] = [
    lesson,
    { kind: 'item', key: attempt.ref, at: 1, data: { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'exp_laws', stage: 0, due: '2026-12-25', seen: [attempt.ref], mistake: { kind: 'concept', by: 'student' } } },
    { kind: 'unit', key: 'ma/exp_log', at: 1, data: { stage: 1, due: '2026-12-28', seen: [] } },
    { kind: 'plan', key: 'me', at: 1, data: { input, days: [day], left_out: [] } },
    { kind: 'prefs', key: 'me', at: 1, data: { exam: 'gsat', exam_year: 116, exam_asked: true, exam_date: '2027-01-22', target: 14, math_track: 'ma', daily: 15, timer: false, start: { ma: 'hard' } } },
    { kind: 'note', key: 'ma/exp_log', at: 1, data: { quick: '2026-12-24', tests: { top: { right: 3, total: 4, at: 5 } }, seen: { [attempt.ref]: [1, 5] }, exam: { 'gsat-matha-115#3': [0, 0] } } },
    { kind: 'reset', key: 'me', at: 1, data: {} },
    { kind: 'plan', key: 'me', at: 1, data: null },
  ];

  it('每一種紀錄都原樣通過', () => {
    for (const r of good) expect(cleanTutorRecord(r)).toEqual(r);
  });

  it('學生打的字與不認得的欄位不會留下', () => {
    const dirty = { ...lesson, note: '王小明', data: { ...lesson.data, school: 'x', attempts: [{ ...attempt, answer: '我住在台北', extra: 1 }] } };
    expect(cleanTutorRecord(dirty)).toEqual({ ...lesson, data: { ...lesson.data, attempts: [{ ...attempt, answer: null }] } });
  });

  it('壞的紀錄不收', () => {
    const bad = [
      null,
      { ...lesson, key: 'ma' },
      { ...lesson, at: 1.5 },
      { ...lesson, kind: 'later' },
      { ...lesson, data: { ...lesson.data, step: 'done' } },
      { ...lesson, data: { ...lesson.data, attempts: Array.from({ length: 31 }, () => attempt) } },
      { kind: 'item', key: 'x', at: 1, data: null },
      { kind: 'unit', key: 'ma/exp_log', at: 1, data: { stage: 5, due: null, seen: [] } },
      { kind: 'plan', key: 'me', at: 1, data: { input: { ...input, minutes: 7 }, days: [], left_out: [] } },
    ];
    for (const r of bad) expect(cleanTutorRecord(r)).toBeNull();
  });

  it('合併：較晚的贏、一樣晚以伺服器為準、重送結果不變、reset 之前的不回來', () => {
    const unit = (stage: number, at: number): TutorRecord => ({ kind: 'unit', key: 'ma/exp_log', at, data: { stage, due: null, seen: [] } });
    const once = mergeTutorRecords([unit(1, 5)], [unit(2, 9)]);
    expect(once).toEqual([unit(2, 9)]);
    expect(mergeTutorRecords(once, [unit(2, 9)])).toEqual(once);
    expect(mergeTutorRecords([unit(1, 5)], [unit(3, 5)])).toEqual([unit(3, 5)]);
    const reset: TutorRecord = { kind: 'reset', key: 'me', at: 7, data: {} };
    expect(mergeTutorRecords([unit(1, 5)], [reset])).toEqual([reset]);
    expect(mergeTutorRecords([unit(1, 8)], [reset])).toHaveLength(2);
  });
});
