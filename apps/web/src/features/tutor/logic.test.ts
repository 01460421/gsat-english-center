/** 家教的規則（純函式）：選題、上課流程、複習、計畫、推薦、日期、存檔。 */
import { cleanTutorRecord, scoreAttempt, TUTOR_LIMITS, type TutorAttempt, type TutorItem, type TutorLesson, type TutorPlan, type TutorPlanInput, type TutorRecord } from '@gsat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeLesson, closeReview, labelMistake, recordAnswers, resultOf, seenRefs } from './actions';
import { answerText, isSlow, itemLabel, multiMisses, relatedEssentials, safeNote, siteMistake, splitOptions, storedAnswer } from './card';
import { entryOfRef, entriesOf, searchEntries, statusIn, topUnits } from './catalog';
import { addDays, dayLabel, daysBetween, taiwanDay, weekdayOf } from './day';
import { advance, afterExample, afterExplain, answeredCurrent, checkAfterLesson, finishLesson, hasMore, isShortUnit, lessonMinutes, morePractice, pickExample, recallQuestions, recordAttempt, startLesson, weakSkill, type LessonContext } from './lesson';
import { findItem, pickItem } from './pick';
import { buildPlan, markDone, orderUnits, paperRhythm, planUnits, toggleTask, unitReason } from './plan';
import { basicsFirst, probeUnits, recommendFromProbe, recommendFromRecords } from './recommend';
import { afterItemReview, afterUnitCheck, dueEntries, entryCost, itemForReview, itemsForUnitCheck, seenAtOf, type DueEntry } from './review';
import { clearRecords, getOf, listOf, mergeIn, prefsOf, pruneRecords, readRecord, recordsNow, reloadTutorStore, removeRecord, writePrefs, writeRecord } from './store';
import { CATALOG, ITEMS, makeItem, REVIEW } from './testFixtures';

const TODAY = '2026-12-24';
const NONE: LessonContext = { items: ITEMS, seen: new Set() };
const UNIT = { subject: 'ma', unit: 'exp_log' } as const;
const att = (l: Pick<TutorLesson, 'current' | 'step'>, over: Partial<TutorAttempt> = {}): TutorAttempt => ({
  ref: l.current!, rev: findItem(ITEMS, l.current)?.rev ?? 'x', step: l.step === 'check' ? 'check' : 'practice', answer: '2', result: 'correct', tries: 1, hints: 0, guess: false, secs: 30, mistake: null, ...over,
});
const WRONG = { answer: '1', result: 'wrong', tries: 2 } as const;
/** 一路做到離開練習；right 決定每一題對不對。 */
function run(l: TutorLesson, right: (n: number) => boolean, c = NONE): TutorLesson {
  let cur = l;
  for (let n = 0; n < 40 && (cur.step === 'check' || cur.step === 'practice'); n += 1) cur = advance(recordAttempt(cur, att(cur, right(n) ? {} : WRONG)), c);
  return cur;
}

beforeEach(() => {
  localStorage.clear();
  reloadTutorStore();
  vi.useFakeTimers({ now: Date.parse(`${TODAY}T04:00:00Z`), toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

describe('日期（台灣）', () => {
  it('台灣的半夜就換日；加減、星期、倒數', () => {
    expect(taiwanDay(Date.parse('2026-12-24T15:59:59Z'))).toBe('2026-12-24');
    expect(taiwanDay(Date.parse('2026-12-24T16:00:00Z'))).toBe('2026-12-25');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween(TODAY, '2027-01-22')).toBe(29);
    expect(weekdayOf('2027-01-22')).toBe(5);
    expect(dayLabel('2027-01-22')).toBe('1 月 22 日（五）');
  });
});

describe('選題', () => {
  it('沒做過的先、難度最近、避開上一題的技能；用過的不再出', () => {
    const w = { tier: 'basic', used: new Set<TutorItem['ref']>() } as const;
    expect(pickItem(ITEMS, w)?.ref).toBe('unit:ma.exp_log.b1#1');
    expect(pickItem(ITEMS, { ...w, avoid: ['logs'] })?.ref).toBe('unit:ma.exp_log.b2#1');
    expect(pickItem(ITEMS, { ...w, seen: new Set(ITEMS.slice(0, 2).map((i) => i.ref)) })?.ref).toBe('unit:ma.exp_log.b3#1');
    const basics = ITEMS.filter((i) => i.tier === 'basic');
    // 模擬卷裡的題：其他沒看過的先出，都出完了才輪到它，但比看過的先。
    const mocked = ITEMS.map((i, n) => (n === 0 ? { ...i, mock: 'ma-1' } : i));
    expect(pickItem(mocked, w)?.ref).toBe('unit:ma.exp_log.b2#1');
    expect(pickItem(mocked, { ...w, seen: new Set(ITEMS.slice(1).map((i) => i.ref)) })?.ref).toBe('unit:ma.exp_log.b1#1');
    expect(pickItem(ITEMS, { ...w, used: new Set(basics.map((i) => i.ref)) })?.tier).toBe('advanced');
    expect(pickItem(ITEMS, { ...w, used: new Set(basics.map((i) => i.ref)), noHarder: true })).toBeNull();
  });
  it('同一段資料最多 2 題；非選擇題不自動出', () => {
    const g = [1, 2, 3].map((n) => makeItem(n, 'basic', { group: 'g' }));
    expect(pickItem(g, { tier: 'basic', used: new Set([g[0]!.ref]) })?.ref).toBe(g[1]!.ref);
    expect(pickItem(g, { tier: 'basic', used: new Set([g[0]!.ref, g[1]!.ref]) })).toBeNull();
    expect(pickItem([makeItem(1, 'basic', { mode: 'self', answer: ['寫法'] })], { tier: 'basic', used: new Set() })).toBeNull();
  });
});

describe('上課', () => {
  it('全對：先試兩題（基礎、進階）→ 都會 → 講重點 → 直接練，頂標題做到、3 題停', () => {
    const start = startLesson('full', NONE);
    expect([start.step, findItem(ITEMS, start.current)?.tier]).toEqual(['check', 'basic']);
    const l = run(start, () => true);
    expect([l.step, l.level, l.attempts.length]).toEqual(['explain', 'strong', 2]);
    const p = afterExplain(l, NONE);
    expect(p.step).toBe('practice');
    const end = run(p, () => true);
    expect(end.step).toBe('recall');
    expect(end.attempts.filter((a) => a.step === 'practice').map((a) => findItem(ITEMS, a.ref)?.tier)).toContain('top');
    expect(finishLesson(end, []).outcome).toBe('today');
  });

  it('全錯：起步 → 看例題（帶一題有提示的）→ 只出基礎題、停在 5 題或基礎題用完 → 還不熟', () => {
    const l = run(startLesson('full', NONE), () => false);
    expect([l.step, l.level]).toEqual(['explain', 'start']);
    expect(weakSkill(l, ITEMS)).toBe('logs');
    const ex = afterExplain(l, NONE);
    expect(ex.step).toBe('example');
    expect(findItem(ITEMS, ex.current)).toMatchObject({ tier: 'basic', skills: ['logs'] });
    const end = run(afterExample(ex, NONE), () => false);
    const practice = end.attempts.filter((a) => a.step === 'practice');
    expect(end.step).toBe('recall');
    expect(practice.length).toBeLessThanOrEqual(TUTOR_LIMITS.practiceMax);
    expect(practice.map((a) => findItem(ITEMS, a.ref)?.tier)).toEqual(practice.map(() => 'basic'));
    expect(finishLesson(end, [1]).outcome).toBe('again');
  });

  it('跟著提示做的那一題看過答案了：這堂課不再出，中間隔幾題、重新整理都一樣', () => {
    const ex = afterExplain(run(startLesson('full', NONE), () => false), NONE);
    const saved = cleanTutorRecord({ kind: 'lesson', key: 'ma/exp_log', at: 1, data: afterExample(ex, NONE) })!.data as TutorLesson;
    expect(saved.shown).toEqual([ex.current]);
    let l = saved;
    const out: string[] = [];
    for (let n = 0; n < 12 && l.current; n += 1) {
      out.push(l.current);
      l = advance(recordAttempt(l, att(l, WRONG)), NONE);
      if (l.step === 'recall') l = morePractice(finishLesson(l, []), NONE);
    }
    expect(out.length).toBeGreaterThanOrEqual(3);
    expect(out).not.toContain(ex.current);
  });

  it('沒有教這個技能的例題：拿一題同技能的基礎題示範，那一題也不再出', () => {
    const c: LessonContext = { ...NONE, examples: REVIEW.examples };
    const ex = afterExplain(run(startLesson('full', c), () => false, c), c);
    expect(findItem(ITEMS, ex.example ?? null)).toMatchObject({ tier: 'basic', skills: ['logs'] });
    expect(ex.current).not.toBe(ex.example);
    expect(run(afterExample(ex, c), () => false, c).attempts.map((a) => a.ref)).not.toContain(ex.example);
  });

  it('例題先給短的、不給挑戰題；先試的題先出一句話的', () => {
    const e = (stem: string, skill = 'a') => ({ stem, skill, figure: null, steps: ['一'], answer: '1', takeaway: '' });
    const list = [e('【挑戰題：整篇】短'), e(`長${'x'.repeat(1500)}`), e('一句話的例題'), e('別的', 'b')];
    expect(pickExample(list, 'a')?.stem).toBe('一句話的例題');
    expect(pickExample(list, null)?.stem).toBe('一句話的例題');
    expect(pickExample(list, 'none')).toBeNull();
    const long = [makeItem(1, 'basic', { passage: 'x'.repeat(3000), group: 'g' }), makeItem(2, 'basic'), makeItem(3, 'basic'), makeItem(4, 'advanced')];
    expect(startLesson('full', { items: long, seen: new Set() }).current).toBe(long[1]!.ref);
  });

  it('同一個技能連錯兩題就先換別的技能', () => {
    const pool = [1, 2, 3, 4].map((n) => makeItem(n, 'basic', { skills: ['logs'] })).concat(makeItem(5, 'basic', { skills: ['laws'] }));
    const c: LessonContext = { items: pool, seen: new Set() };
    let l: TutorLesson = { ...startLesson('practice', c, { level: 'start' }), current: pool[0]!.ref };
    l = advance(recordAttempt(l, att(l, WRONG)), c);
    expect(findItem(pool, l.current)?.skills).toEqual(['logs']);
    l = advance(recordAttempt(l, att(l, WRONG)), c);
    expect(findItem(pool, l.current)?.skills).toEqual(['laws']);
  });

  it('練超過 30 題：紀錄只留 30 題，但還是每 5 題停一次、不重複出題', () => {
    const many = Array.from({ length: 60 }, (_, i) => makeItem(i + 1, 'top', { ref: `unit:ma.exp_log.t${i}#1`, rev: 'f0000000' }));
    const c: LessonContext = { items: many, seen: new Set() };
    let l = startLesson('hard', c);
    l = { ...l, mode: 'hard', step: 'practice', current: many[0]!.ref };
    const out: string[] = [];
    const stops: number[] = [];
    while (out.length < 50) {
      out.push(l.current!);
      l = advance(recordAttempt(l, att(l, { rev: 'f0000000' })), c);
      if (l.step === 'recall') {
        stops.push(out.length);
        l = morePractice(finishLesson(l, []), c);
      }
    }
    expect(new Set(out).size).toBe(50);
    expect(stops).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    expect(l.attempts).toHaveLength(TUTOR_LIMITS.lessonItems);
    expect(cleanTutorRecord({ kind: 'lesson', key: 'ma/exp_log', at: 1, data: l })?.data).toMatchObject({ dropped: 20 });
  });

  it('只做難題：全部是頂標；再 5 題做得完；題目用完就停', () => {
    const end = run(startLesson('hard', NONE), () => true);
    expect(end.attempts.map((a) => findItem(ITEMS, a.ref)?.tier)).toEqual(Array(5).fill('top'));
    expect(hasMore(end, NONE)).toBe(true);
    const more = run(morePractice(finishLesson(end, []), NONE), () => true);
    expect(more.attempts).toHaveLength(7);
    expect(hasMore(more, NONE)).toBe(false);
  });

  it('達標後再練幾題：至少再出一題，不會按了馬上又停', () => {
    const end = run(startLesson('practice', NONE), () => true);
    const n = end.attempts.length;
    expect(n).toBe(3);
    expect(run(morePractice(finishLesson(end, []), NONE), () => true).attempts.length).toBe(5);
  });

  it('重新整理：作答過、還沒按下一題的，還是同一題的結果', () => {
    const l = startLesson('practice', NONE);
    expect(answeredCurrent(l)).toBeNull();
    const a = att(l);
    const after = recordAttempt(l, a);
    expect(after.current).toBe(l.current);
    expect(answeredCurrent(after)).toEqual(a);
  });

  it('基礎題不到 3 題：短版課，重點 → 例題 → 想一想', () => {
    const few: LessonContext = { items: ITEMS.filter((i) => i.tier !== 'basic'), seen: new Set() };
    expect(isShortUnit(few.items)).toBe(true);
    const l = startLesson('hard', few);
    expect([l.mode, l.step]).toEqual(['full', 'explain']);
    expect(afterExample(afterExplain(l, few), few).step).toBe('recall');
    expect(lessonMinutes('full', few.items, REVIEW)).toBeGreaterThanOrEqual(5);
  });

  it('快速自測：上次不記得的先，再來是這堂錯的技能', () => {
    const l = { ...startLesson('practice', NONE, { forgot: [3] }), attempts: [att({ current: 'unit:ma.exp_log.b2#1', step: 'practice' }, WRONG)] };
    expect(recallQuestions(l, ITEMS, REVIEW)).toEqual([3, 0, 2]);
  });
});

describe('複習', () => {
  const item = ITEMS[0]!;
  const wrong = att({ current: item.ref, step: 'practice' }, WRONG);

  it('做錯的隔天出原題，之後換同技能的新題；四次都過就不再出現', () => {
    recordAnswers(UNIT, [resultOf(item, wrong)], TODAY);
    let data = readRecord('item', item.ref)!;
    expect(data).toMatchObject({ stage: 0, due: '2026-12-25', skill: 'logs', seen: [item.ref] });
    const shown: string[] = [];
    for (let n = 0; n < 4; n += 1) {
      const e = { kind: 'item', key: item.ref, unit: UNIT, data, stage: data.stage, due: data.due } as Extract<DueEntry, { kind: 'item' }>;
      const it = itemForReview(e, ITEMS)!;
      shown.push(it.ref);
      expect(it.skills).toEqual(['logs']);
      data = afterItemReview(data, it, { score: 'pass', partial: false, mistake: null }, data.due!, null);
    }
    expect(shown[0]).toBe(item.ref);
    expect(new Set(shown).size).toBe(4);
    expect(data.due).toBeNull();
  });
  it('自己第一次就做對的不進複習；看過提示、用猜的會進', () => {
    expect(scoreAttempt(att({ current: item.ref, step: 'practice' }))).toBe('pass');
    recordAnswers(UNIT, [resultOf(item, att({ current: item.ref, step: 'practice' }))], TODAY);
    expect(readRecord('item', item.ref)).toBeNull();
    recordAnswers(UNIT, [resultOf(item, att({ current: item.ref, step: 'practice' }, { guess: true }))], TODAY);
    expect(readRecord('item', item.ref)).not.toBeNull();
    labelMistake(item.ref, { kind: 'calculation', by: 'student' });
    expect(readRecord('item', item.ref)?.mistake).toEqual({ kind: 'calculation', by: 'student' });
  });
  it('原題不在題庫裡了：換同技能的題，紀錄不動', () => {
    recordAnswers(UNIT, [resultOf(item, wrong)], TODAY);
    const e = dueEntries(recordsNow(), '2026-12-25')[0] as Extract<DueEntry, { kind: 'item' }>;
    expect(itemForReview(e, ITEMS.slice(1))?.skills).toEqual(['logs']);
    expect(itemForReview(e, [])).toBeNull();
    expect(readRecord('item', item.ref)).not.toBeNull();
  });
  it('上完課隔天確認兩題沒做過的；兩題都對才前進', () => {
    const done = finishLesson(run(startLesson('practice', NONE), () => true), []);
    closeLesson(UNIT, done, TODAY);
    expect(statusIn(recordsNow(), UNIT)).toBe('learning');
    const check = readRecord('unit', 'ma/exp_log')!;
    expect(check.due).toBe('2026-12-25');
    const two = itemsForUnitCheck(check, ITEMS, seenAtOf(recordsNow(), UNIT), '2026-12-25');
    expect(two).toHaveLength(2);
    expect(two.some((i) => done.attempts.some((a) => a.ref === i.ref))).toBe(false);
    expect(two[0]!.skills).not.toEqual(two[1]!.skills);
    expect(afterUnitCheck(check, two, ['pass', 'pass'], 2, '2026-12-25', null).stage).toBe(1);
    expect(afterUnitCheck(check, two, ['pass', 'fail'], 2, '2026-12-25', null).stage).toBe(0);
    const e = dueEntries(recordsNow(), '2026-12-25').find((x) => x.kind === 'unit')!;
    closeReview(e, two, two.map((i) => att({ current: i.ref, step: 'practice' })), '2026-12-25');
    expect(statusIn(recordsNow(), UNIT)).toBe('solid');
  });
  it('考前一天上完課不再排確認', () => {
    expect(checkAfterLesson(null, finishLesson(startLesson('practice', NONE), []), '2027-01-21', 1).due).toBeNull();
  });
});

describe('複習一輪的份量', () => {
  const long = (n: number): TutorItem => makeItem(n, 'basic', { passage: '長'.repeat(900), group: `g${n}`, unit: { subject: 'en', unit: 'reading_main' }, section: 'reading' });
  const entry = (i: TutorItem) => ({ kind: 'item', key: i.ref, unit: i.unit, data: { unit: i.unit, skill: null, stage: 0, due: TODAY, seen: [i.ref], mistake: null }, stage: 0, due: TODAY }) as DueEntry;
  it('有選文的加上讀的時間；題目沒載到就用科目估', () => {
    const items = [long(1), makeItem(4, 'basic')];
    const cost = (e: DueEntry) => entryCost(e, items, new Map(), TODAY);
    expect(cost(entry(items[0]!))).toEqual({ secs: expect.any(Number), passages: 1 });
    expect(cost(entry(items[0]!)).secs).toBeGreaterThan(200);
    expect(cost(entry(items[1]!)).passages).toBe(0);
    expect(entryCost(entry(items[0]!), null, new Map(), TODAY).passages).toBe(0);
  });
});

describe('讀書計畫', () => {
  const input: TutorPlanInput = { minutes: 60, exam_date: '2027-01-22', rest_days: [0], paper_day: 6, subjects: ['ma', 'so'], units: [], focus: [] };
  const units = planUnits(CATALOG, ['ma', 'mb', 'so'], () => 'new');
  it('數A、數B 共用的單元只排一次；沒寫好的不排', () => {
    expect(units.map((u) => u.name)).toEqual(['指數與對數', '三角比與三角函數', '多項式函數', '台灣早期歷史', '地圖與座標']);
    expect(orderUnits(units, input).map((u) => u.name)).toEqual(['三角比與三角函數', '台灣早期歷史', '指數與對數', '地圖與座標', '多項式函數']);
    expect(orderUnits(units, { ...input, units: [{ subject: 'ma', unit: 'poly_func' }] })[0]?.name).toBe('多項式函數');
  });
  it.each([20, 60, 120] as const)('每天 %i 分鐘 × 考前 1、3、29 天：不超過時間、考前三天沒有新單元、休息日空的', (minutes) => {
    for (const left of [1, 3, 29]) {
      const plan = buildPlan({ ...input, minutes, exam_date: addDays(TODAY, left) }, TODAY, units);
      expect(plan.days).toHaveLength(Math.min(left, TUTOR_LIMITS.planDays));
      expect(plan).toEqual(buildPlan({ ...input, minutes, exam_date: addDays(TODAY, left) }, TODAY, units));
      plan.days.forEach((d, i) => {
        const paper = d.tasks.some((t) => t.kind === 'paper');
        if (!paper) expect(d.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(minutes);
        if (weekdayOf(d.date) === 0) expect(d.tasks).toEqual([]);
        if (left - i <= 3) expect(d.tasks.filter((t) => ['learn', 'paper'].includes(t.kind))).toEqual([]);
      });
      if (left <= 3) expect(plan.left_out).toHaveLength(5);
    }
  });
  const many = Array.from({ length: 60 }, (_, n) => ({ subject: 'ma', ref: { subject: 'ma', unit: `u${n}` }, name: `單元${n}`, exam_count: 60 - n, status: 'new', foundation: false })) as ReturnType<typeof planUnits>;
  const month = (minutes: TutorPlanInput['minutes'], over: Partial<TutorPlanInput> = {}) => buildPlan({ ...input, rest_days: [], minutes, exam_date: addDays(TODAY, 29), ...over }, TODAY, many);
  const sum = (d: TutorPlan['days'][number]) => d.tasks.reduce((n, t) => n + t.minutes, 0);
  it('選多少時間就排多少；時間多的學比較多單元', () => {
    const learned = ([20, 45, 60, 90, 120] as const).map((m) => month(m).days.flatMap((d) => d.tasks).filter((t) => t.kind === 'learn').length);
    expect([...learned].sort((a, b) => a - b)).toEqual(learned);
    expect(new Set(learned).size).toBe(5);
    // 最後三天只複習；其他天至少排到八成。
    for (const m of [45, 60, 90, 120] as const) {
      const days = month(m).days.slice(1, -3).map(sum);
      expect(days.reduce((a, b) => a + b, 0) / days.length).toBeGreaterThanOrEqual(m * 0.8);
    }
  });
  it('每天 45 分鐘以內：一份考卷分幾天做，每天都不超過選的時間；一小時以上一次做完', () => {
    for (const m of [20, 30, 45] as const) {
      const plan = month(m);
      const { parts, part, weeks } = paperRhythm(m);
      for (const d of plan.days) expect(sum(d)).toBeLessThanOrEqual(m);
      const papers = plan.days.flatMap((d, i) => d.tasks.filter((t) => t.kind === 'paper').map((t) => ({ i, minutes: t.minutes })));
      expect(papers.length % parts).toBe(0);
      expect(papers.length).toBeGreaterThan(0);
      expect(papers.every((p) => p.minutes === part)).toBe(true);
      expect(part * parts).toBeGreaterThanOrEqual(100);
      // 連著做完，才隔 weeks 週做下一份。
      papers.slice(1, parts).forEach((p, n) => expect(p.i).toBe(papers[n]!.i + 1));
      if (papers[parts]) expect(papers[parts].i - papers[0]!.i).toBe(weeks * 7);
    }
    expect(month(60).days.flatMap((d) => d.tasks).filter((t) => t.kind === 'paper').every((t) => t.minutes === 100)).toBe(true);
  });
  it('上完課自動打勾，只勾今天那一項；可以自己勾掉', () => {
    const plan = buildPlan({ ...input, paper_day: null }, TODAY, units);
    const learn = plan.days[0]!.tasks.find((t) => t.kind === 'learn')!;
    const done = markDone(plan, TODAY, 'learn', learn.unit)!;
    expect(done.days[0]!.tasks.find((t) => t.id === learn.id)?.done).toBe(true);
    expect(markDone(plan, TODAY, 'learn', { subject: 'so', unit: 'nope' })).toBeNull();
    expect(toggleTask(done, learn.id).days[0]!.tasks.find((t) => t.id === learn.id)?.done).toBe(false);
  });
  it('理由', () => {
    expect(unitReason({ exam_count: 11, status: 'new' })).toBe('近五年約考 11 題，你還沒學');
    expect(unitReason({ exam_count: 0, status: 'learning' })).toBe('你學到一半');
  });
});

describe('目錄與推薦', () => {
  const ma = entriesOf(CATALOG, 'ma');
  it('共用單元記在數A，照選的分卷顯示；搜尋要每個字都有', () => {
    expect(entryOfRef(CATALOG, UNIT)?.subject).toBe('ma');
    expect(entryOfRef(CATALOG, UNIT, 'mb')?.subject).toBe('mb');
    expect(searchEntries(CATALOG, '數學a 指數').map((e) => e.subject)).toEqual(['ma']);
    expect(searchEntries(CATALOG, ' ')).toEqual([]);
    expect(topUnits(ma, 2).map((e) => e.unit.code)).toEqual(['trig', 'exp_log']);
  });
  it('幫我挑：先推薦答錯的，寫出選的選項；全對就從最常考的難題開始', () => {
    const [exp, trig] = [ma[0]!, ma[1]!];
    const result = (entry: typeof exp, over: Partial<TutorAttempt> = {}) => ({ entry, item: ITEMS[0]!, attempt: att({ current: ITEMS[0]!.ref, step: 'check' }, over) });
    expect(recommendFromProbe([result(trig), result(exp, { ...WRONG, tries: 1 })])).toMatchObject({ entry: exp, reason: '這個單元的題你選了 (1)，近五年約考 11 題。', note: '把指數乘起來了' });
    expect(recommendFromProbe([result(exp), result(trig)])).toMatchObject({ entry: trig, note: null });
    expect(recommendFromProbe([])).toBeNull();
    // 按「不會」的沒有犯哪個錯，不替他說。
    expect(recommendFromProbe([result(exp, { answer: null, result: 'unanswered', tries: 0 })])).toMatchObject({ reason: '這個單元的題你按了「不會」，先從這裡開始學，近五年約考 11 題。', note: null });
  });
  it('幫我挑：3 題以上做錯或不會，先去找基礎的起點；不到 3 題不說', () => {
    const [exp, trig] = [ma[0]!, ma[1]!];
    const result = (entry: typeof exp, over: Partial<TutorAttempt> = {}) => ({ entry, item: ITEMS[0]!, attempt: att({ current: ITEMS[0]!.ref, step: 'check' }, over) });
    const skip = { answer: null, result: 'unanswered', tries: 0 } as const;
    expect(basicsFirst([result(exp, skip), result(trig, WRONG), result(exp), result(trig)])).toBeNull();
    expect(basicsFirst([result(exp, skip), result(trig, WRONG), result(exp, skip)])).toBe('math');
    const nat = (unit: string) => ({ ...result({ ...exp, ref: { subject: 'ns', unit } }, skip) });
    expect(basicsFirst([nat('chem_reaction'), nat('phy_energy'), nat('phy_em')])).toBe('phy');
    expect(basicsFirst([nat('inquiry'), nat('inquiry'), nat('inquiry')])).toBeNull();
  });
  it('有紀錄時不用再做 5 題', () => {
    expect(recommendFromRecords(ma, recordsNow())).toBeNull();
    recordAnswers(UNIT, [resultOf(ITEMS[0]!, att({ current: ITEMS[0]!.ref, step: 'practice' }, WRONG))], TODAY);
    expect(recommendFromRecords(ma, recordsNow())?.reason).toBe('依你最近的練習：這個單元有 1 題還沒做對，近五年約考 11 題。');
    expect(probeUnits(ma, recordsNow())).toHaveLength(3);
  });
});

describe('課文與清單的文字', () => {
  it('清單上的一行：有選文的先寫選文開頭，不切在公式與單字中間', () => {
    expect(itemLabel({ passage: 'Learning to cook is about <u>more</u> than filling the stomach. A teenager', stem: 'What is the passage mainly about?' })).toBe('「Learning to cook is about more than…」What is the passage mainly about?');
    expect(itemLabel({ passage: null, stem: '[[FIG:1]]求 **$x$**\n的值' })).toBe('求 $x$ 的值');
    expect(itemLabel({ passage: `某數列滿足 $a_1=1$，而且 ${'$a_{n+1}=2a_n+1$'.repeat(4)}`, stem: '求' }).split('$').length % 2).toBe(1);
  });
  it('例題的選項、小題寫在同一行時一行一個；公式、空格與短的不動', () => {
    expect(splitOptions('What is it?　(A) An apple on the table　(B) A book on the shelf　(C) A pen')).toBe('What is it?\n(A) An apple on the table\n(B) A book on the shelf\n(C) A pen');
    for (const same of ['設 $f(1)+f(2)+f(3)=0$，求這個多項式除以一次式之後得到的餘式是多少', 'The letters had a reputation for (1) ______ (honest), and (2) ______ (lead) and (3) ______ (find) it.', '(A) 甲 (B) 乙 (C) 丙']) expect(splitOptions(same)).toBe(same);
  });
});

describe('題目卡的文字', () => {
  const multi = makeItem(9, 'basic', { mode: 'multi', answer: ['2', '4'] });
  it('多選逐項說；答案的寫法；打的字不存', () => {
    expect(multiMisses(multi, ['1', '2'])).toEqual([{ key: '1', text: '(1) 不該選' }, { key: '4', text: '(4) 漏選' }]);
    expect(answerText(multi)).toBe('(2)、(4)');
    expect(answerText(makeItem(1, 'basic'))).toBe('(2) 選項2');
    expect(answerText(makeItem(1, 'basic', { mode: 'cells', template: '\\dfrac{\\square}{\\square}', answer: ['9', '5'] }))).toBe('$\\dfrac{9}{5}$');
    expect(storedAnswer(makeItem(1, 'basic', { mode: 'short', answer: ['x'] }), '我的名字')).toBeNull();
  });
  it('第一次錯只給不洩漏正解的說明', () => {
    expect(safeNote(ITEMS[0]!, '1')).toBe('把指數乘起來了');
    expect(safeNote(makeItem(1, 'basic', { option_notes: { '1': '應該是 (2) 才對' } }), '1')).toBeNull();
    expect(safeNote(multi, ['1'])).toBeNull();
    const n = makeItem(1, 'basic', { options: [{ key: '1', text: '15' }, { key: '2', text: '20' }], option_notes: { '1': '算式已經得到 $n=20$ 了' } });
    expect(safeNote(n, '1')).toBeNull();
    expect(safeNote({ ...n, option_notes: { '1': '把 $n=200$ 少寫一個零' } }, '1')).not.toBeNull();
  });
  it('站內標註的錯因、花太久、公式的適用條件', () => {
    expect(siteMistake(makeItem(1, 'basic', { option_mistakes: { '1': 'calculation' } }), '1', 'wrong')).toEqual({ kind: 'calculation', by: 'site' });
    expect(siteMistake(ITEMS[0]!, '1', 'wrong')).toBeNull();
    expect([isSlow({ result: 'correct', secs: 91 }, 60), isSlow({ result: 'wrong', secs: 900 }, 60)]).toEqual([true, false]);
    expect(relatedEssentials(ITEMS[0]!, REVIEW.essentials, ['指數律']).map((e) => e.term)).toEqual(['指數律']);
  });
});

describe('存在這台裝置的紀錄', () => {
  it('重新讀取還在；移除後別的來源的舊資料不會讓它回來', () => {
    writePrefs({ math_track: 'mb' });
    recordAnswers(UNIT, [resultOf(ITEMS[0]!, att({ current: ITEMS[0]!.ref, step: 'practice' }, WRONG))], TODAY);
    const before = [...recordsNow().values()];
    reloadTutorStore();
    expect(prefsOf(recordsNow()).math_track).toBe('mb');
    expect(listOf(recordsNow(), 'item')).toHaveLength(1);
    removeRecord('item', ITEMS[0]!.ref);
    mergeIn(before);
    expect(listOf(recordsNow(), 'item')).toHaveLength(0);
    clearRecords(false);
    expect(recordsNow().size).toBe(0);
  });
  it('壞掉的內容當成沒有；裝置時鐘調回去時新的動作仍然算數', () => {
    localStorage.setItem('gsat-tutor:v1', '{oops');
    reloadTutorStore();
    expect(recordsNow().size).toBe(0);
    writePrefs({ timer: true });
    vi.setSystemTime(Date.parse('2020-01-01T00:00:00Z'));
    writePrefs({ timer: false });
    expect(getOf(recordsNow(), 'prefs', 'me')?.timer).toBe(false);
  });
  it('存不進去時記在記憶體，不丟出錯誤', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    writeRecord('prefs', 'me', { ...prefsOf(recordsNow()), timer: true });
    expect(prefsOf(recordsNow()).timer).toBe(true);
    set.mockRestore();
  });
  it('過期的丟掉；超過上限時先留還要複習的', () => {
    const now = Date.now();
    const rec = (n: number, due: string | null, at = now) => ({ kind: 'item', key: `unit:ma.exp_log.q${n}#1`, at, data: { unit: UNIT, skill: null, stage: 0, due, seen: [], mistake: null } }) as TutorRecord;
    expect(pruneRecords([rec(1, null, 0)], now)).toEqual([]);
    const many = Array.from({ length: TUTOR_LIMITS.records.item + 1 }, (_, i) => rec(i, i === 0 ? TODAY : null, now - (i === 0 ? 1000 : 0)));
    expect(pruneRecords(many, now).some((r) => r.key.includes('q0#'))).toBe(true);
    expect(pruneRecords(many, now)).toHaveLength(TUTOR_LIMITS.records.item);
  });
  it('出過的題：這一課、單元確認、錯題複習都算', () => {
    const l = run(startLesson('practice', NONE), () => true);
    closeLesson(UNIT, finishLesson(l, []), TODAY);
    recordAnswers(UNIT, [resultOf(ITEMS[9]!, att({ current: ITEMS[9]!.ref, step: 'practice' }, WRONG))], TODAY);
    const seen = seenRefs(recordsNow(), UNIT);
    expect(seen.has(ITEMS[9]!.ref)).toBe(true);
    for (const a of l.attempts) expect(seen.has(a.ref)).toBe(true);
  });
});
