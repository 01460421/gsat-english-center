/** 今天這一輪（docs/design/one-study.md §7.2 的 9、10）：挑題、分鐘數、重新整理與換日、到期的數字。 */
import { TUTOR_DAILY_MINUTES, type TutorPlan } from '@gsat/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { reloadTutorStore, recordsNow, writeRecord } from '../tutor/store';
import { dueStudy } from './dueCounts';
import { NO_WORDS, readWordCounts } from './wordCounts';
import { aboutMinutes, defaultMinutes, emptyToday, parseToday, readToday, roundSeconds, todayRound, writeToday, type FreshCandidate, type RoundCandidate } from './today';

const TODAY = '2026-12-24';
const item = (n: number, over: Partial<RoundCandidate> = {}): RoundCandidate => ({ source: 'item', key: `i${String(n).padStart(2, '0')}`, urgency: 1, secs: 80, passages: 0, group: `g${n}`, ...over });
const unit = (n: number, over: Partial<RoundCandidate> = {}): RoundCandidate => item(n, { source: 'unit', key: `u${n}`, secs: 160, group: `h${n}`, ...over });
const skill = (n: number, over: Partial<RoundCandidate> = {}): RoundCandidate => item(n, { source: 'skill', key: `s${n}`, secs: 90, ...over });
const LESSONS: FreshCandidate[] = [1, 2, 3].map((n) => ({ kind: 'lesson', key: `l${n}`, secs: 200 }));
const keys = (list: readonly { key: string }[]) => list.map((c) => c.key);
const secs = (r: { reviews: RoundCandidate[]; skills: RoundCandidate[]; lesson: FreshCandidate[] }) => [...r.reviews, ...r.skills, ...r.lesson].reduce((n, c) => n + c.secs, 0);

describe('todayRound', () => {
  it('什麼都沒到期：空的；沒有給新的短課就不會自己塞', () => {
    expect(todayRound({ minutes: 10, due: [] })).toEqual({ reviews: [], skills: [], lesson: [], left: 0 });
  });
  it('只有單元：最急的先，一樣急時代號小的先；基礎能力不出現', () => {
    const r = todayRound({ minutes: 10, due: [item(3), unit(1, { urgency: 3 }), item(2), item(1, { urgency: 2 })] });
    expect(keys(r.reviews)).toEqual(['u1', 'i01', 'i02', 'i03']);
    expect(r).toMatchObject({ skills: [], lesson: [], left: 0 });
  });
  it('過多：到上限為止，不排新短課', () => {
    const r = todayRound({ minutes: 10, due: Array.from({ length: 30 }, (_, n) => item(n)), fresh: LESSONS });
    expect(r.reviews).toHaveLength(8);
    expect(r.left).toBe(22);
    expect(r.lesson).toEqual([]);
  });
  it.each(TUTOR_DAILY_MINUTES)('%i 分鐘：不超過上限，第一筆除外', (minutes) => {
    const due = Array.from({ length: 60 }, (_, n) => item(n, { secs: 45 + ((n * 37) % 230), passages: n % 5 === 0 ? 1 : 0, urgency: 1 + ((n * 7) % 11) }));
    const r = todayRound({ minutes, due, fresh: LESSONS });
    expect(r.reviews.length).toBeGreaterThan(0);
    expect(secs(r)).toBeLessThanOrEqual(roundSeconds(minutes));
    expect(r.reviews.reduce((n, c) => n + c.passages, 0)).toBeLessThanOrEqual(2);
    const big = todayRound({ minutes, due: [item(1, { secs: 5000, urgency: 9 }), item(2)] });
    expect(keys(big.reviews)).toEqual(['i01']);
  });
  it('長文：最多兩段，放不下的跳過、看後面短的', () => {
    const long = (n: number) => item(n, { secs: 240, passages: 1, urgency: 5 });
    expect(keys(todayRound({ minutes: 30, due: [long(1), long(2), long(3), item(4), item(5)] }).reviews)).toEqual(['i01', 'i02', 'i04', 'i05']);
    expect(keys(todayRound({ minutes: 10, due: [long(1), long(2), item(3, { secs: 300, urgency: 3 }), item(4)] }).reviews)).toEqual(['i01', 'i02', 'i04']);
  });
  it('同一個單元的不相鄰', () => {
    const r = todayRound({ minutes: 10, due: [item(1, { group: 'a' }), item(2, { group: 'a' }), item(3, { group: 'b' }), item(4, { group: 'b' })] });
    expect(r.reviews.map((c) => c.group)).toEqual(['a', 'b', 'a', 'b']);
  });
  it('兩邊都有到期：各至少一筆；一樣急時單元先', () => {
    const many = Array.from({ length: 20 }, (_, n) => item(n, { urgency: 5 }));
    const r = todayRound({ minutes: 10, due: [...many, skill(1)] });
    expect(keys(r.skills)).toEqual(['s1']);
    expect(secs(r)).toBeLessThanOrEqual(roundSeconds(10));
    const other = todayRound({ minutes: 10, due: [...Array.from({ length: 20 }, (_, n) => skill(n, { urgency: 5 })), unit(1)] });
    expect(keys(other.reviews)).toEqual(['u1']);
    expect(other.skills.length).toBeGreaterThan(0);
    expect(keys(todayRound({ minutes: 5, due: [skill(1, { secs: 340 }), item(1, { secs: 340 })] }).reviews)).toEqual(['i01']);
  });
  it('都放完了才排新的：最多兩段、5 分鐘不排；9 個到期能力時不先排', () => {
    expect(keys(todayRound({ minutes: 15, due: [item(1)], fresh: LESSONS }).lesson)).toEqual(['l1', 'l2']);
    expect(todayRound({ minutes: 5, due: [], fresh: [...LESSONS, { kind: 'confirm', key: 'c', secs: 60 }] }).lesson.map((f) => f.kind)).toEqual(['confirm']);
    const nine = todayRound({ minutes: 30, due: Array.from({ length: 9 }, (_, n) => skill(n, { secs: 250 })), fresh: LESSONS });
    expect(nine).toMatchObject({ lesson: [], left: 1 });
    // 時間還夠，只是長文滿兩段而有一筆放不下：照樣不排新的，先把到期的做完。
    const long = todayRound({ minutes: 30, due: [1, 2, 3].map((n) => item(n, { passages: 1 })), fresh: LESSONS });
    expect(long).toMatchObject({ lesson: [], left: 1 });
  });
  it('連兩天只有複習、又放不下：換掉最不急的一筆，排一段短的新課；5 分鐘不換，那一邊只剩一筆的不拿', () => {
    const instead: FreshCandidate = { kind: 'lesson', key: 'short', secs: 80 };
    const due = [skill(1), ...Array.from({ length: 20 }, (_, n) => item(n, { urgency: 5 }))];
    const r = todayRound({ minutes: 10, due, fresh: LESSONS, instead });
    expect(keys(r.lesson)).toEqual(['short']);
    expect(keys(r.skills)).toEqual(['s1']);
    expect(secs(r)).toBeLessThanOrEqual(roundSeconds(10));
    expect(todayRound({ minutes: 5, due, instead }).lesson).toEqual([]);
    expect(todayRound({ minutes: 10, due: [item(1)], instead }).lesson).toEqual([]);
  });
  it('新的看選好哪些到期的再決定', () => {
    expect(keys(todayRound({ minutes: 15, due: [skill(1)], fresh: (taken: readonly RoundCandidate[]) => (taken.length === 1 ? [LESSONS[2]!] : LESSONS) }).lesson)).toEqual(['l3']);
  });
  it('一樣急時，學生選的那一場考試的科目先；比較急的不受影響', () => {
    expect(keys(todayRound({ minutes: 10, due: [item(1, { later: true }), item(2), item(3, { later: true, urgency: 2 })] }).reviews)).toEqual(['i03', 'i02', 'i01']);
  });
});

describe('分鐘數', () => {
  const plan = (tasks: [string, number][]) => ({ days: [{ date: TODAY, tasks: tasks.map(([kind, minutes], n) => ({ id: `${TODAY}.${n}`, kind, minutes, subject: null, unit: null, done: false })) }] }) as unknown as TutorPlan;
  it('今天的計畫有複習或基礎能力：兩者相加，取不超過的最大選項，最少 5', () => {
    expect(defaultMinutes(10, null, TODAY)).toBe(10);
    expect(defaultMinutes(20, plan([['learn', 40]]), TODAY)).toBe(20);
    expect(defaultMinutes(10, plan([['review', 10], ['foundation', 8], ['learn', 40]]), TODAY)).toBe(15);
    expect(defaultMinutes(10, plan([['review', 3]]), TODAY)).toBe(5);
    expect(defaultMinutes(10, plan([['review', 60]]), TODAY)).toBe(30);
    expect(defaultMinutes(10, plan([['review', 20]]), '2026-12-25')).toBe(10);
  });
  it('按鈕寫實際大約幾分鐘', () => {
    expect(aboutMinutes(80, 10)).toBe(1);
    expect(aboutMinutes(680, 10)).toBe(10);
    expect(aboutMinutes(1200, 10)).toBe(20);
  });
});

describe('做到哪裡', () => {
  beforeEach(() => {
    localStorage.clear();
    reloadTutorStore();
  });
  const state = { ...emptyToday(TODAY), minutes: 15 as const, entries: [{ source: 'unit' as const, key: 'ma/exp_log' }, { source: 'item' as const, key: 'unit:ma.exp_log.b1#1' }], at: 1, tally: { done: 2, alone: 1, recalled: 0, remembered: 0 } };
  it('同一天讀得回來；換日就丟掉重排', () => {
    writeToday(state);
    expect(readToday(TODAY)).toEqual(state);
    expect(readToday('2026-12-25')).toEqual(emptyToday('2026-12-25'));
  });
  it('壞掉的當成沒有，不會丟例外', () => {
    for (const raw of [null, '', '{', 'null', '[]', '{"v":2}', `{"v":1,"day":"${TODAY}","entries":7,"at":-1,"minutes":7,"tally":[]}`]) expect(parseToday(raw, TODAY)).toEqual(emptyToday(TODAY));
    expect(parseToday(JSON.stringify({ ...state, at: 99, entries: [...state.entries, { source: 'x', key: 1 }] }), TODAY)).toMatchObject({ at: 2, entries: state.entries });
  });
});

describe('到期的數字', () => {
  beforeEach(() => {
    localStorage.clear();
    reloadTutorStore();
  });
  it('一題錯題、一次單元確認各一筆；沒到期的不算', () => {
    writeRecord('item', 'unit:ma.exp_log.b1#1', { unit: { subject: 'ma', unit: 'exp_log' }, skill: null, stage: 0, due: TODAY, seen: [], mistake: null });
    writeRecord('unit', 'ma/exp_log', { stage: 0, due: TODAY, seen: [] });
    writeRecord('unit', 'zw/analytic', { stage: 0, self_stage: 1, due: TODAY, seen: [] });
    writeRecord('unit', 'ma/trig', { stage: 0, due: '2026-12-30', seen: [] });
    expect(dueStudy(recordsNow(), TODAY)).toEqual({ units: 3, skills: 0, cards: 0 });
  });
  it('單字：沒有紀錄或壞掉都是 0', async () => {
    expect(await readWordCounts()).toEqual(NO_WORDS);
    localStorage.setItem('gsat-vocab-srs', '{壞掉');
    expect(await readWordCounts()).toMatchObject({ due: 0 });
  });
});
