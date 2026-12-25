import { describe, expect, it } from 'vitest';
import type { ItemLevel, SkillId } from '../ids';
import { genRef } from '../ids';
import { Rand } from '../generator';
import { CORE_PHASES, mergeProgress, type Evidence, type EvidenceSource, type ProgressRow } from '../progress';
import type { CheckRoute } from '../types';
import { applyCheck, nextCheck, stationResult, summarizeCheck, type CheckAnswer, type CheckAsk, type CheckSkill } from './check';
import { pickBridge, type BridgeItem } from './data';
import { drillOf, drillStep, finishDrill, mixedOrder, newDrill, type Drill, type DrillContext } from './drill';
import { blockItems, chooseLesson, planSession, practiceStreak, type PlanInput, type PlanSkill } from './plan';
import { practiceNext, suggestPrereq, type PracticeTurn } from './practice';
import { isKeepWarm, linkedConfirm, reviewStep } from './review';
import { cleanPrefs, cleanRow, DEFAULT_PREFS, isDay, mergePrefs } from './rows';
import { addDays, daysBetween, nextKeepWarm, nextReview } from './schedule';
import { addEvidence, applyEvent, clockAt, emptyRow, hardShaky, missedFamilies, reschedule, solidGoal, statusOf, todayGoal, type Clock } from './status';
import { cleanSnapshot, parsePutBody } from './sync';
import { simulate } from './sim';

const id = (s: string): SkillId => `f.math.${s}` as SkillId;
const A = id('aa');
const clock = (day: string, exam: string | null = null, sec = 0): Clock => ({ now: Date.parse(`${day}T04:00:00Z`) + sec * 1000, today: day, days_left: exam ? daysBetween(day, exam) : null });
let n = 0;
const ev = (o: Partial<Evidence> & { day: string; level: ItemLevel; correct?: boolean; source?: EvidenceSource }): Evidence => {
  n++;
  return { eid: `test-${n}`, at: Date.parse(`${o.day}T04:00:00Z`) + n, ref: genRef({ skill: A, family: 'one', version: 1, table_rev: null, level: o.level, seed: n }), family: 'one', correct: true, hints: 0, first: true, source: 'practice', ...o };
};
const feed = (row: ProgressRow, list: Evidence[]): ProgressRow => list.reduce((r, e) => addEvidence(r, e, { now: e.at, today: e.day, days_left: null }), row);
const good = (day: string, source: EvidenceSource = 'practice'): Evidence[] =>
  ([[1, 'one'], [2, 'two'], [2, 'one'], [3, 'two'], [3, 'one']] as const).map(([level, family]) => ev({ day, level, family, source }));

describe('間隔', () => {
  it('1、3、7、14；考前最多剩下天數的一半，考前一天起不排', () => {
    expect([0, 1, 2, 3].map((s) => nextReview(s, 'same', null).in_days)).toEqual([1, 3, 7, 14]);
    expect([0, 1, 2, 3].map((s) => nextReview(s, 'ok', null))).toEqual([{ stage: 1, in_days: 3 }, { stage: 2, in_days: 7 }, { stage: 3, in_days: 14 }, { stage: 4, in_days: null }]);
    expect(nextReview(2, 'ok', 10)).toEqual({ stage: 3, in_days: 5 });
    for (const left of [1, 0]) expect(nextReview(0, 'ok', left).in_days).toBeNull();
    expect(nextReview(0, 'ok', -1).in_days).toBe(3);
    expect(nextReview(3, 'ok', 20)).toEqual({ stage: 4, in_days: 16 });
    expect([null, 30, 60, 120, 16].map(nextKeepWarm)).toEqual([30, 60, 120, 120, 30]);
  });
  it('排的日子一定在考試日之前', () => {
    for (let left = 2; left <= 60; left++) for (let s = 0; s <= 4; s++) for (const r of ['ok', 'same'] as const) {
      const d = nextReview(s, r, left).in_days;
      if (d !== null) expect(d).toBeLessThan(left);
    }
  });
});

describe('證據 → 狀態', () => {
  it('學習中 → 可以往下學 → 今天會了 → 隔天混合練習 → 練穩了', () => {
    let row = feed(emptyRow(A), [ev({ day: '2026-03-01', level: 1 })]);
    expect(statusOf(row)).toBe('learning');
    row = feed(row, [2, 2, 2, 2].map((level) => ev({ day: '2026-03-01', level: level as ItemLevel })));
    expect(statusOf(row)).toBe('ready');
    row = feed(row, [ev({ day: '2026-03-01', level: 3, family: 'two' })]);
    expect(statusOf(row)).toBe('today');
    expect(row.core.due).toBe('2026-03-02');
    row = feed(row, [ev({ day: '2026-03-02', level: 2, source: 'mixed' })]);
    expect(statusOf(row)).toBe('solid');
    expect(row.core).toMatchObject({ stage: 0, due: '2026-03-03', solid_day: '2026-03-02' });
  });
  it('一天之內、不管做幾題，都不會練穩', () => {
    const row = feed(emptyRow(A), [...good('2026-03-01'), ...good('2026-03-01', 'mixed'), ...good('2026-03-01', 'mixed')]);
    expect(statusOf(row)).toBe('today');
  });
  it('只練習、沒有混合練習，不會練穩', () => {
    expect(statusOf(feed(emptyRow(A), [...good('2026-03-01'), ...good('2026-03-02')]))).toBe('today');
  });
  it.each<[string, Partial<Evidence>]>([
    ['只用提示', { hints: 1 }],
    ['重複看過的題', { first: false }],
  ])('%s：不推進', (_name, over) => {
    const list = ['2026-03-01', '2026-03-02', '2026-03-03'].flatMap((d) => good(d, 'mixed').map((e) => ({ ...e, ...over })));
    expect(statusOf(feed(emptyRow(A), list))).toBe('learning');
  });
  it('只做第 1 級、只做一種家族：不會是今天會了', () => {
    const only = (o: Partial<Evidence> & { level: ItemLevel }): string => statusOf(feed(emptyRow(A), Array.from({ length: 12 }, () => ev({ day: '2026-03-01', ...o }))));
    expect(only({ level: 1 })).toBe('learning');
    expect(only({ level: 3, family: 'one' })).toBe('ready');
  });
  it('看過的舊題不會把視窗擠掉', () => {
    const row = feed(emptyRow(A), [...good('2026-03-01'), ...Array.from({ length: 4 }, () => ev({ day: '2026-03-01', level: 2, first: false, correct: false }))]);
    expect(todayGoal(row.ev)).toMatchObject({ met: true, window: 5 });
  });
  it('一定要會的題型沒做對過，題數夠了也不是今天會了；補上那一種才算', () => {
    const must = ['one', 'two', 'three'];
    const put = (row: ProgressRow, list: Evidence[]): ProgressRow => list.reduce((r, e) => addEvidence(r, e, { now: e.at, today: e.day, days_left: null }, must), row);
    const row = put(emptyRow(A), good('2026-03-01'));
    expect(statusOf(row)).toBe('ready');
    expect(todayGoal(row.ev, must)).toMatchObject({ met: false, missing: ['three'] });
    expect(statusOf(put(row, [ev({ day: '2026-03-01', level: 2, family: 'three' })]))).toBe('today');
  });
  it('最近一次做錯的題型排前面；做對了就拿掉', () => {
    const e = (family: string, correct: boolean): Evidence => ev({ day: '2026-03-01', level: 2, family, correct });
    expect(missedFamilies([e('one', false), e('two', false), e('one', true)])).toEqual(['two']);
  });
  it('練穩了，但第 3 級的複習連兩次沒過：要說得出來', () => {
    const r3 = (day: string, correct: boolean): Evidence => ev({ day, level: 3, correct, source: 'review' });
    const row = (list: Evidence[]): ProgressRow => ({ ...solid(), ev: list });
    expect(hardShaky(row([r3('2026-03-05', false), r3('2026-03-08', false)]))).toBe(true);
    expect(hardShaky(row([r3('2026-03-05', false), r3('2026-03-08', true)]))).toBe(false);
    expect(hardShaky(row([r3('2026-03-08', false)]))).toBe(false);
  });
  it('同一筆重送不會算兩次', () => {
    const e = ev({ day: '2026-03-01', level: 2 });
    expect(feed(emptyRow(A), [e, e, e]).ev).toHaveLength(1);
  });

  const solid = (day = '2026-03-02'): ProgressRow => ({ ...feed(emptyRow(A), [...good(addDays(day, -1)), ev({ day, level: 2, source: 'mixed' })]) });
  it('練穩的再檢查答錯：只把複習提前，不降級', () => {
    const row = applyEvent({ ...solid(), core: { ...solid().core, stage: 2, due: '2026-04-01' } }, 'check_gap', clock('2026-03-10'));
    expect(row.core).toMatchObject({ phase: 'solid', stage: 2, due: '2026-03-10' });
  });
  it('複習沒過回學習中；舊證據不能讓它立刻又變成今天會了', () => {
    let row = solid();
    row = feed(row, [ev({ day: '2026-03-03', level: 2, correct: false, source: 'review' }), ev({ day: '2026-03-03', level: 3, correct: false, source: 'review' })]);
    row = applyEvent(row, 'review_miss', { ...clock('2026-03-03'), now: row.updated_at + 1 });
    expect(row.core).toMatchObject({ cycle: 1, phase: 'learning', stage: 0, due: null, solid_day: null });
    row = feed(row, [ev({ day: '2026-03-03', level: 3, family: 'two' })]);
    expect(statusOf(row)).toBe('learning');
    expect(todayGoal(row.ev).window).toBe(1);
  });
  it('四格都過、隔滿 21 天是記牢；考前壓縮的寫考前複習做完了', () => {
    const run = (exam: string | null): ProgressRow => {
      let row = solid('2026-12-01');
      for (let i = 0; i < 4; i++) {
        const day = row.core.due!;
        row = feed(row, [ev({ day, level: 2, source: 'review' }), ev({ day, level: 3, source: 'review' })]);
        row = applyEvent(row, 'review_ok', { ...clock(day, exam), now: row.updated_at + 1 });
      }
      return row;
    };
    const free = run(null);
    expect(statusOf(free)).toBe('kept');
    expect(free.core.due).toBe('2027-01-25');
    const crammed = run('2026-12-20');
    expect(statusOf(crammed)).toBe('precram');
    expect(crammed.core.due === null || crammed.core.due < '2026-12-20').toBe(true);
    // 考完之後接著排保溫。
    expect(reschedule({ ...crammed, core: { ...crammed.core, due: null } }, clock('2026-12-21', '2026-12-20')).core.due).toBe('2027-01-20');
  });
  it('改考試日：到期日超過考試日的往前拉；考前沒排的，考完重排', () => {
    const row = { ...solid(), core: { ...solid().core, stage: 3, due: '2026-04-20' } };
    const moved = reschedule(row, clock('2026-04-08', '2026-04-15'));
    expect(moved.core.due).toBe('2026-04-11');
    const none = { ...row, core: { ...row.core, due: null } };
    expect(reschedule(none, clock('2026-04-15', '2026-04-15')).core.due).toBeNull();
    expect(reschedule(none, clock('2026-04-16', '2026-04-15')).core.due).toBe('2026-04-30');
  });
  it('保溫答錯：明天做完整的 2 題，不直接退回學習中', () => {
    let row: ProgressRow = { ...solid(), core: { ...solid().core, stage: 4, due: '2026-04-20' } };
    expect(isKeepWarm(row, '2026-04-20')).toBe(true);
    row = feed(row, [ev({ day: '2026-04-20', level: 2, correct: false, source: 'review' })]);
    row = applyEvent(row, 'review_half', { ...clock('2026-04-20'), now: row.updated_at + 1 }, { tomorrow: true });
    expect(row.core).toMatchObject({ phase: 'solid', stage: 4, due: '2026-04-21' });
    expect(isKeepWarm(row, '2026-04-21')).toBe(false);
  });
  it('連帶確認最多一次', () => {
    const row = { ...solid(), core: { ...solid().core, due: '2026-03-03' } };
    const once = linkedConfirm(row, { ...clock('2026-03-03'), now: row.updated_at + 5 }, 'link-0001');
    expect(once.core.stage).toBe(1);
    const again = linkedConfirm({ ...once, core: { ...once.core, due: '2026-03-06' } }, { ...clock('2026-03-06'), now: once.updated_at + 5 }, 'link-0002');
    expect(again.core.stage).toBe(1);
  });
  it('事件的先後：任兩件事照任何順序發生，狀態都合法、練穩的不會被檢查弄掉', () => {
    const events = ['check_ok', 'check_gap', 'confirm_ok', 'confirm_miss', 'practice', 'practice_goal', 'solid_goal', 'review_ok', 'review_half', 'review_miss'] as const;
    for (const a of events) for (const b of events) for (const c of events) {
      const c0 = clock('2026-03-01');
      let row = emptyRow(A);
      let was = 0;
      for (const [i, e] of [a, b, c].entries()) {
        row = applyEvent(row, e, { ...c0, now: c0.now + i });
        const at = row.core.cycle * 10 + CORE_PHASES.indexOf(row.core.phase);
        expect(at, `${a} ${b} ${c}`).toBeGreaterThanOrEqual(was);
        was = at;
        expect(cleanRow(JSON.parse(JSON.stringify({ ...row, core: { ...row.core } })))).toEqual(row);
      }
    }
  });
  it('兩台裝置各做各的，合併後的狀態和順序無關', () => {
    const base = feed(emptyRow(A), good('2026-03-01'));
    const x = feed(base, [ev({ day: '2026-03-02', level: 2, source: 'mixed' })]);
    const y = feed(base, [ev({ day: '2026-03-02', level: 3, correct: false })]);
    expect(mergeProgress(x, y)).toEqual({ ...mergeProgress(y, x), id: A });
    expect(statusOf(mergeProgress(x, y))).toBe('solid');
  });
});

// ───────────────────────── 找起點 ─────────────────────────

const ladder = (name: string, stations: string[], kind: CheckRoute['kind'] = 'ladder'): CheckRoute => ({ name, kind, optional: false, stations: stations.map(id), next_units: [] });
const ROUTES = [ladder('一', ['a0', 'a1', 'a2']), ladder('二', ['b0', 'b1', 'b2']), ladder('三', ['c0', 'c1', 'c2'], 'sample')];
const SKILLS = new Map<SkillId, CheckSkill>(
  (
    [['z0', []], ['z1', ['z0']], ['a0', ['z1']], ['a1', ['a0']], ['a2', ['a1']], ['b0', ['a0']], ['b1', ['b0']], ['b2', ['b1']], ['c0', []], ['c1', ['c0']], ['c2', ['c1']]] as Array<[string, string[]]>
  ).map(([s, needs]) => [id(s), { id: id(s), subject: 'math', needs: needs.map(id) }]),
);
/** 走遍每一種作答組合。 */
export function enumerate(routes: readonly CheckRoute[], mode: 'main' | 'single', visit: (asks: CheckAsk[]) => void, step?: (asks: CheckAsk[], next: NonNullable<ReturnType<typeof nextCheck>>) => void): number {
  let count = 0;
  const go = (asks: CheckAsk[]): void => {
    const next = nextCheck(routes, asks, mode);
    if (!next) {
      count++;
      visit(asks);
      return;
    }
    step?.(asks, next);
    for (const answer of ['right', 'wrong', 'unknown'] as CheckAnswer[]) go([...asks, { skill: next.skill, route: next.route, level: next.level, role: next.role, answer, family: next.avoidFamily === 'one' ? 'two' : 'one' }]);
  };
  go([]);
  return count;
}

describe('找起點', () => {
  it('兩條路線的所有作答組合：題數、方向、推定步數都守規則', () => {
    const two = ROUTES.slice(0, 2);
    let max = 0;
    const total = enumerate(
      two,
      'main',
      (asks) => {
        max = Math.max(max, asks.length);
        const s = summarizeCheck(two, asks, SKILLS);
        for (const r of [0, 1]) {
          const st = [...new Set(asks.filter((a) => a.route === r && a.role === 'station').map((a) => a.skill))];
          if (st.length > 2) throw new Error('一條路線超過 2 站');
          if (st.length === 2) {
            const [p, q] = st.map((x) => two[r]!.stations.indexOf(x)) as [number, number];
            const res = stationResult(asks.filter((a) => a.skill === st[0]));
            // 答錯不往後走。
            if (res !== 'known' && q > p) throw new Error(`${JSON.stringify(asks)}`);
          }
        }
        if (s.start && !s.gap.includes(s.start) && !s.unsure.includes(s.start)) throw new Error('起點不是缺的能力');
        if (!s.all_known && !s.start) throw new Error('沒有起點');
        for (const x of s.inferred) if (s.gap.includes(x) || s.unsure.includes(x)) throw new Error('推定蓋過直接問的');
      },
      (asks, next) => {
        const lastTwo = asks.slice(-2);
        if (lastTwo.length === 2 && lastTwo.every((a) => a.answer === 'unknown') && next.role === 'station') {
          const depth = two[next.route]!.stations.indexOf(next.skill);
          const front = two.some((r, i) => !asks.some((a) => a.skill === r.stations[0]! && (a.role === 'station' || a.answer === 'unknown')) && new Set(asks.filter((a) => a.route === i && a.role === 'station').map((a) => a.skill)).size < 2);
          if (front && depth !== 0) throw new Error('連兩次還沒學過卻沒有換更前面的');
        }
      },
    );
    expect(total).toBeGreaterThan(1000);
    expect(max).toBeLessThanOrEqual(13);
  });
  it('三條路線隨機走 5,000 次：最多 13 題、路線輪流、一定會結束', () => {
    const r = new Rand(7);
    let max = 0;
    for (let k = 0; k < 5000; k++) {
      const asks: CheckAsk[] = [];
      for (;;) {
        const next = nextCheck(ROUTES, asks);
        if (!next) break;
        const x = r.next();
        asks.push({ skill: next.skill, route: next.route, level: next.level, role: next.role, answer: x < 0.5 ? 'right' : x < 0.8 ? 'wrong' : 'unknown', family: 'one' });
        expect(asks.length).toBeLessThanOrEqual(13);
      }
      max = Math.max(max, asks.length);
    }
    expect(max).toBe(13);
  });
  const run = (answers: Partial<Record<string, CheckAnswer>>, fallback: CheckAnswer): CheckAsk[] => {
    const asks: CheckAsk[] = [];
    for (let next = nextCheck(ROUTES, asks); next; next = nextCheck(ROUTES, asks)) asks.push({ skill: next.skill, route: next.route, level: next.level, role: next.role, answer: answers[next.skill.slice(7)] ?? fallback, family: 'one' });
    return asks;
  };
  it('第一題是暖身的第 1 級；第 2 題換家族；答錯時第 2 題降一級', () => {
    const asks = run({}, 'wrong');
    expect(asks[0]).toMatchObject({ role: 'warmup', skill: id('a0'), level: 1 });
    const warm = (answer: CheckAnswer): CheckAsk[] => [{ ...asks[0]!, answer }];
    expect(nextCheck(ROUTES, warm('right'))).toMatchObject({ skill: id('a1'), level: 2 });
    const one = { ...asks[0]!, skill: id('a1'), role: 'station' as const, level: 2 as const };
    expect(nextCheck(ROUTES, [...warm('right'), one])).toMatchObject({ skill: id('a1'), level: 1, avoidFamily: 'one' });
  });
  it('暖身沒做對：先把那一個問完，其他路線從第一站的第 1 級開始', () => {
    const asks = run({}, 'wrong');
    expect(asks.slice(0, 2)).toMatchObject([{ role: 'warmup', skill: id('a0') }, { role: 'station', skill: id('a0'), level: 1 }]);
    expect(asks.slice(2).filter((a) => a.role === 'station').map((a) => `${a.skill.slice(7)}:${a.level}`)).toEqual(['b0:1', 'b0:1', 'c0:1', 'c0:1']);
    // 從第 1 級做對，第 2 題出第 2 級才算會。
    expect(run({ a0: 'unknown' }, 'right').slice(1, 3)).toMatchObject([{ skill: id('b0'), level: 1 }, { skill: id('b0'), level: 2 }]);
  });
  it('暖身可以用路線以外、更前面的能力；做錯時起點就是它', () => {
    const routes = [{ ...ROUTES[0]!, warmup: id('z0') }, ROUTES[2]!];
    expect(nextCheck(routes, [])).toMatchObject({ skill: id('z0'), level: 1, role: 'warmup' });
    const go = (first: CheckAnswer, rest: CheckAnswer): CheckAsk[] => {
      const asks: CheckAsk[] = [];
      for (let next = nextCheck(routes, asks); next; next = nextCheck(routes, asks)) asks.push({ skill: next.skill, route: next.route, level: next.level, role: next.role, answer: asks.length === 0 ? first : rest, family: 'one' });
      return asks;
    };
    expect(summarizeCheck(routes, go('wrong', 'wrong'), SKILLS).start).toBe(id('z0'));
    // 暖身做對不代表會；它也不是缺口。
    const s = summarizeCheck(routes, go('right', 'wrong'), SKILLS);
    expect([...s.known, ...s.gap, ...s.unsure]).not.toContain(id('z0'));
  });
  it('暖身做對之後推定的能力：寫得進「先當作會」，不會因為留過一筆紀錄就擋住後面的', () => {
    const s = summarizeCheck(ROUTES, run({}, 'right'), SKILLS);
    const warm = feed(emptyRow(id('a0')), [ev({ day: '2026-03-01', level: 1, source: 'check' })]);
    expect(statusOf(warm)).toBe('new');
    const out = applyCheck(new Map([[id('a0'), warm]]), s, clock('2026-03-01'));
    expect(statusOf(out.find((r) => r.id === id('a0')))).toBe('assumed');
  });
  it('全部會：沒有起點，建議單元；階梯路線往前推兩步，抽樣路線不推', () => {
    const s = summarizeCheck(ROUTES, run({}, 'right'), SKILLS);
    expect(s).toMatchObject({ start: null, all_known: true, none_right: false });
    // a1 → a0、z1（兩步）；z0 是第三步，不推。
    expect(s.inferred).toContain(id('z1'));
    expect(s.inferred).not.toContain(id('z0'));
    expect(s.inferred).not.toContain(id('c0'));
  });
  it('全部不會：起點是先備最少的', () => {
    const s = summarizeCheck(ROUTES, run({}, 'unknown'), SKILLS);
    expect(s.none_right).toBe(true);
    expect(s.start).toBe(id('c0'));
  });
  it('寫進進度：推定的不蓋掉已經有的狀態；練穩的只提前複習', () => {
    const asks = run({}, 'right');
    const s = summarizeCheck(ROUTES, asks, SKILLS);
    const learning = feed(emptyRow(id('a0')), []);
    const rows = new Map<SkillId, ProgressRow>([[id('a0'), { ...learning, core: { ...learning.core, phase: 'learning', at: 5 } }]]);
    const out = applyCheck(rows, s, clock('2026-03-01'));
    expect(out.some((r) => r.id === id('a0'))).toBe(false);
    expect(out.filter((r) => statusOf(r) === 'assumed').map((r) => r.id)).toEqual(expect.arrayContaining([id('a1'), id('a2'), id('z1')]));
  });
  it('自己選的一塊：最多 6 題，抽樣路線三站都看', () => {
    const asks: CheckAsk[] = [];
    for (let next = nextCheck([ROUTES[2]!], asks, 'single'); next; next = nextCheck([ROUTES[2]!], asks, 'single')) asks.push({ skill: next.skill, route: 0, level: next.level, role: next.role, answer: 'wrong', family: 'one' });
    expect(asks).toHaveLength(6);
    expect(new Set(asks.map((a) => a.skill)).size).toBe(3);
  });
});

// ───────────────────────── 練習與一段題目 ─────────────────────────

const turn = (correct: boolean, o: Partial<PracticeTurn> = {}): PracticeTurn => ({ level: 1, correct, hints: 0, skill: null, ...o });
describe('練習的升降', () => {
  it('連對 2 題升、連錯 2 題降；第 1 級再連錯回例題，又連錯建議先備', () => {
    const next = (...t: boolean[]): unknown => practiceNext(t.map((x) => turn(x)), { goalMet: false, prereq: id('need') });
    expect(next()).toEqual({ kind: 'item', level: 1 });
    expect(next(true, true)).toEqual({ kind: 'item', level: 2 });
    expect(next(true, true, true, true)).toEqual({ kind: 'item', level: 3 });
    expect(next(true, true, false, false)).toEqual({ kind: 'item', level: 1 });
    expect(next(false, false)).toEqual({ kind: 'example', level: 1 });
    expect(next(false, false, false, false)).toEqual({ kind: 'prereq', level: 1, skill: id('need'), sure: false });
    expect(next(false, false, true)).toEqual({ kind: 'item', level: 1 });
  });
  it('連續 3 題都用到第三層提示：回例題', () => {
    expect(practiceNext([1, 2, 3].map(() => turn(true, { hints: 3 })), { goalMet: false }).kind).toBe('example');
  });
  it('建議的先備以錯法標的為準', () => {
    expect(suggestPrereq([turn(false, { skill: id('trap') }), turn(false)], id('need'))).toEqual({ skill: id('trap'), sure: false });
    expect(suggestPrereq([turn(false), turn(false)], id('need'))).toEqual({ skill: id('need'), sure: false });
    // 兩次都指到同一個，才說得出「都卡在這裡」。
    expect(suggestPrereq([turn(false, { skill: id('trap') }), turn(true), turn(false, { skill: id('trap') })], null)).toEqual({ skill: id('trap'), sure: true });
  });
  it('題數到了就收尾；今天會了先收尾', () => {
    expect(practiceNext(Array.from({ length: 12 }, () => turn(true)), { goalMet: false })).toEqual({ kind: 'done', reason: 'max' });
    expect(practiceNext([turn(true)], { goalMet: true })).toEqual({ kind: 'done', reason: 'today' });
  });
});

describe('一段題目', () => {
  const ctx = (rows: ProgressRow[] = []): DrillContext => ({ rows: new Map(rows.map((r) => [r.id, r])), needs: () => [], has: () => true });
  const walk = (d: Drill, answers: boolean[], c = ctx()): { d: Drill; steps: string[] } => {
    const steps: string[] = [];
    let i = 0;
    for (let guard = 0; guard < 30; guard++) {
      const s = drillStep(d, c);
      steps.push(s.kind === 'item' ? `${s.id.slice(7)}:${s.level}` : s.kind === 'done' ? `done:${s.outcome}` : s.kind);
      if (s.kind === 'done') break;
      if (s.kind !== 'item') d = { ...d, ack: d.turns.length };
      else d = { ...d, turns: [...d.turns, { id: s.id, ref: genRef({ skill: s.id, family: 'one', version: 1, table_rev: null, level: s.level, seed: i }), family: 'one', level: s.level, correct: answers[i++] ?? false, hints: 0, first: true, skill: null }] };
    }
    return { d, steps };
  };
  it('先試 3 題：第 2、3、3 級；一錯就停', () => {
    expect(walk(newDrill('try3', [A], 1), [true, true, true]).steps).toEqual(['aa:2', 'aa:3', 'aa:3', 'done:ok']);
    expect(walk(newDrill('try3', [A], 1), [true, false]).steps).toEqual(['aa:2', 'aa:3', 'done:miss']);
    const { d } = walk(newDrill('try3', [A], 1), [true, true, true]);
    expect(statusOf(finishDrill(d, ctx(), clock('2026-03-01'), () => 'x')[0])).toBe('confirmed');
  });
  it('複習：都錯先看重點再出 1 題第 2 級', () => {
    expect(walk(newDrill('review', [A], 1), [false, false, true]).steps).toEqual(['aa:2', 'aa:3', 'recall', 'aa:2', 'done:half']);
    expect(walk(newDrill('review', [A], 1), [false, false, false]).steps.at(-1)).toBe('done:miss');
    const [yes, no, hinted] = [{ self: true, correct: true }, { self: false, correct: false }, { self: false, correct: true }];
    expect(reviewStep([yes, no])).toBe('half');
    expect(reviewStep([no, no, yes])).toBe('half_tomorrow');
    // 看過提示才對、或最近做過的舊題：留在原格，不當成忘記。
    expect(reviewStep([hinted, hinted])).toBe('half');
    expect(reviewStep([hinted], true)).toBe('half_tomorrow');
  });
  it('複習開始之後，別的分頁先做完了：作答留著，不再往前一格；沒有動過的照常', () => {
    const due = solidRow('aa', 1, '2026-03-10');
    const start = drillOf({ kind: 'review', skill: A, warm: false }, 1, new Map([[A, due]]));
    const { d } = walk(start, [true, true], ctx([due]));
    const now = clock('2026-03-10');
    expect(finishDrill(d, ctx([due]), now, () => 'x')[0]!.core).toMatchObject({ stage: 2, due: '2026-03-17' });
    const elsewhere = applyEvent(due, 'review_ok', now);
    expect(finishDrill(d, ctx([elsewhere]), now, () => 'x')).toEqual([]);
    // 只多了作答（別的分頁做到一半）不算動過。
    const evidence = feed(due, [ev({ day: '2026-03-10', level: 2, source: 'review' })]);
    expect(finishDrill(d, ctx([evidence]), now, () => 'x')[0]!.core.stage).toBe(2);
  });
  it('混合練習：能力錯開，陪襯夾在中間', () => {
    expect(mixedOrder(newDrill('mixed', [id('x1'), id('y1')], 1, { partners: [id('p1')] })).map((x) => `${x.id.slice(7)}${x.level}`)).toEqual(['x12', 'y12', 'p12', 'x13', 'y13']);
  });
  it('從考題來的小檢查沒過：還沒看過的記成從這裡補', () => {
    const { d } = walk(newDrill('fix', [A], 1), [true, false]);
    expect(statusOf(finishDrill(d, ctx(), clock('2026-03-01'), () => 'x')[0])).toBe('gap');
  });
});

// ───────────────────────── 今天這一輪 ─────────────────────────

const plan = (name: string, needs: string[] = [], o: Partial<PlanSkill> = {}): PlanSkill => ({ id: id(name), subject: 'math', needs: needs.map(id), seconds: 40, exam_count: 0, ...o });
const base = (over: Partial<PlanInput> = {}): PlanInput => ({ minutes: 10, subjects: ['math'], skills: [plan('s1'), plan('s2', ['s1']), plan('s3', ['s2'])], rows: new Map(), clock: clock('2026-03-10'), ...over });
const solidRow = (s: string, stage: number, due: string): ProgressRow => ({ ...emptyRow(id(s)), core: { cycle: 0, phase: 'solid', check: null, stage, due, solid_day: '2026-03-01', at: 1 } });

describe('今天這一輪', () => {
  it('新的人：先學最前面的，先備沒開放的不排', () => {
    expect(planSession(base({ minutes: 5 })).blocks).toEqual([{ kind: 'lesson', skill: id('s1'), part: 'a' }]);
    // 10 分鐘沒有到期的：短課接著練習；只剩練習時不再加一課。
    for (const minutes of [10, 15] as const) expect(planSession(base({ minutes })).blocks.map((b) => (b.kind === 'lesson' ? b.part : b.kind))).toEqual(['a', 'b']);
  });
  it('到期的先放；太多就不排主課', () => {
    const rows = new Map([solidRow('s1', 3, '2026-03-05'), solidRow('s2', 0, '2026-03-09'), solidRow('s3', 1, '2026-03-10')].map((r) => [r.id, r]));
    const p = planSession(base({ minutes: 5, rows }));
    expect(p.overloaded).toBe(true);
    // 1 天的格子晚 1 天，比 14 天的格子晚 5 天急。
    expect(p.blocks).toEqual([{ kind: 'review', skill: id('s2'), warm: false }, { kind: 'review', skill: id('s1'), warm: false }]);
    expect(p).toMatchObject({ due: 3, items: 4 });
  });
  it('5 分鐘：到期 1 個時再排半段新課，2 個就排滿了', () => {
    const one = new Map([[id('s1'), solidRow('s1', 0, '2026-03-10')]]);
    expect(planSession(base({ minutes: 5, rows: one })).blocks).toEqual([{ kind: 'review', skill: id('s1'), warm: false }, { kind: 'lesson', skill: id('s2'), part: 'a' }]);
    expect(planSession(base({ minutes: 10, rows: one })).blocks.map((b) => b.kind)).toEqual(['review', 'lesson']);
    const two = new Map([...one, [id('s2'), solidRow('s2', 0, '2026-03-10')]]);
    expect(planSession(base({ minutes: 5, rows: two })).blocks.map((b) => b.kind)).toEqual(['review', 'review']);
    // 看過短課的那天練 3 題。
    const learning = addEvidence(emptyRow(id('s2')), ev({ day: '2026-03-09', level: 1, ref: null, family: 'one' }), clock('2026-03-09'));
    const p = planSession(base({ minutes: 5, rows: new Map([...one, [id('s2'), learning]]) }));
    expect(p.blocks[1]).toEqual({ kind: 'lesson', skill: id('s2'), part: 'b', short: true });
    expect(blockItems(p.blocks[1]!)).toBe(3);
  });
  it('連兩次都只有複習：第三次少複習一個，換一段短的新課', () => {
    const past = (s: string, day: string): ProgressRow => ({ ...solidRow(s, 0, '2026-03-10'), ev: [ev({ day, level: 2, source: 'review' })] });
    const rows = new Map([past('s1', '2026-03-08'), past('s2', '2026-03-09')].map((r) => [r.id, r]));
    expect(planSession(base({ minutes: 5, rows })).blocks.map((b) => b.kind)).toEqual(['review', 'lesson']);
  });
  it('混合練習兩天都沒過：隔 3 天再試，先把位置讓出來', () => {
    let row = feed(emptyRow(A), good('2026-03-01'));
    const miss = (day: string): Evidence[] => [2, 3].map((level) => ev({ day, level: level as ItemLevel, correct: false, source: 'mixed' }));
    row = feed(row, miss('2026-03-02'));
    expect(row.core).toMatchObject({ phase: 'today', due: '2026-03-03' });
    expect(feed(row, miss('2026-03-03')).core.due).toBe('2026-03-06');
  });
  it('連練兩天，第 3 天換它卡住的先備', () => {
    let row = emptyRow(id('s2'));
    for (const day of ['2026-03-08', '2026-03-09']) row = addEvidence(row, { ...ev({ day, level: 1, correct: false }), ref: null }, clock(day));
    const rows = new Map([[id('s2'), row], [id('s1'), { ...emptyRow(id('s1')), core: { ...emptyRow(id('s1')).core, check: 'assumed' as const } }]]);
    expect(practiceStreak(row, '2026-03-10')).toBe(2);
    expect(chooseLesson(base({ rows }))).toBe(id('s1'));
  });
  it('一科連學兩天、別科三天沒碰：第三天換科；正在學的不超過 3 個', () => {
    const skills = [plan('s1'), plan('s2'), plan('s3'), plan('e1', [], { subject: 'en' })];
    const wrong = (name: string, days: string[]): [SkillId, ProgressRow] => [id(name), days.reduce((r, day) => addEvidence(r, { ...ev({ day, level: 1, correct: false }), ref: null }, clock(day)), emptyRow(id(name)))];
    const both = { skills, subjects: ['math', 'en'] as PlanInput['subjects'] };
    const two = ['2026-03-08', '2026-03-09'];
    expect(chooseLesson(base({ ...both, rows: new Map([wrong('s1', two)]) }))).toBe(id('e1'));
    // 只學了一天：先把它學完。
    expect(chooseLesson(base({ ...both, rows: new Map([wrong('s1', ['2026-03-09'])]) }))).toBe(id('s1'));
    // 另一科正在學的先接著做，不另開新的。
    expect(chooseLesson(base({ ...both, skills: [...skills, plan('e2', [], { subject: 'en' })], rows: new Map([wrong('s1', two), wrong('e2', ['2026-03-01'])]) }))).toBe(id('e2'));
    // 已經有 3 個在學：不開第 4 個。
    expect(chooseLesson(base({ ...both, rows: new Map([wrong('s1', two), wrong('s2', ['2026-03-01']), wrong('s3', ['2026-03-02'])]) }))).toBe(id('s3'));
  });
  it('學生指定的優先；只給數B 的能力不排給數A', () => {
    const skills = [plan('s1'), plan('b1', [], { tracks: ['b'] }), plan('s9')];
    expect(chooseLesson(base({ skills, picked: [id('s9')] }))).toBe(id('s9'));
    expect(chooseLesson(base({ skills: [plan('b1', [], { tracks: ['b'] })], track: 'a' }))).toBeNull();
  });
  it('缺的能力先排，考前也一樣；沒有缺口時由淺到深，同一階段才看考得多不多', () => {
    const check = (s: string, to: 'gap' | 'assumed', at = 1): [SkillId, ProgressRow] => [id(s), { ...emptyRow(id(s)), core: { ...emptyRow(id(s)).core, check: to, at } }];
    const skills = [plan('s1', [], { exam_count: 1 }), plan('s4', [], { exam_count: 9 }), plan('s5', [], { exam_count: 90, stage: 3 })];
    for (const exam of [null, '2026-04-01']) {
      expect(chooseLesson(base({ skills, rows: new Map([check('s1', 'gap')]), clock: clock('2026-03-10', exam) }))).toBe(id('s1'));
      expect(chooseLesson(base({ skills, clock: clock('2026-03-10', exam) }))).toBe(id('s4'));
    }
    // 有缺口的科目先；兩科都有、都沒練過時，剛找過起點的先。
    const two = { skills: [...skills, plan('p1', [], { subject: 'phy' }), plan('p2', ['p1'], { subject: 'phy' })], subjects: ['math', 'phy'] as PlanInput['subjects'] };
    expect(chooseLesson(base({ ...two, rows: new Map([check('p2', 'gap')]) }))).toBe(id('p2'));
    expect(chooseLesson(base({ ...two, rows: new Map([check('s1', 'gap', 1), check('p2', 'gap', 2)]) }))).toBe(id('p2'));
    // 先備也是缺口：先補先備。
    expect(chooseLesson(base({ ...two, rows: new Map([check('p1', 'gap'), check('p2', 'gap')]) }))).toBe(id('p1'));
  });
  it('剩下的位置確認「先當作會」；時間用這位學生的秒數', () => {
    const rows = new Map([[id('s1'), { ...emptyRow(id('s1')), core: { ...emptyRow(id('s1')).core, check: 'assumed' as const } }]]);
    const p = planSession(base({ rows, pace: 30 }));
    expect(p.blocks).toEqual([{ kind: 'lesson', skill: id('s2'), part: 'a' }, { kind: 'lesson', skill: id('s2'), part: 'b' }, { kind: 'confirm', skill: id('s1') }]);
    expect(p.seconds).toBe(30 + 150 + 180 + 60);
    expect(p.items).toBe(p.blocks.reduce((s, b) => s + blockItems(b), 0));
  });
});

describe('模擬', () => {
  const chain = Array.from({ length: 60 }, (_, i) => plan(`k${i}`, i % 5 === 0 ? [] : [`k${i - 1}`]));
  it.each([5, 10, 15] as const)('%i 分鐘、每題錯兩成、400 天：積壓不會越來越多', (minutes) => {
    let sum = 0;
    let days = 0;
    let max = 0;
    const cap = { 5: 2, 10: 3, 15: 4 }[minutes];
    for (let seed = 1; seed <= 3; seed++) {
      const r = simulate({ skills: chain, subjects: ['math'], minutes, days: 400, wrong: 0.2, seed });
      sum += r.backlog.reduce((a, b) => a + b, 0);
      days += r.backlog.length;
      max = Math.max(max, ...r.backlog);
    }
    expect(sum / days / cap, '平均幾天份').toBeLessThan(1);
    expect(max / cap, '最多幾天份').toBeLessThanOrEqual(5);
  }, 60_000);
  it('60 天、全對：每天都有事做，學得到東西', () => {
    const r = simulate({ skills: chain, subjects: ['math'], minutes: 15, days: 60, wrong: 0, seed: 3 });
    const done = [...r.rows.values()].filter((x) => ['solid', 'kept'].includes(statusOf(x)));
    expect(done.length).toBeGreaterThan(15);
    expect(Math.max(...r.backlog)).toBeLessThanOrEqual(8);
  });
  it('只有固定題、每題錯兩成、400 天：忘過也練得回來，不會因為題目用完卡在學習中', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const skills = [plan('fx1', [], { fixed: 30 }), plan('fx2', ['fx1'], { fixed: 30 })];
      const stuck = new Map<SkillId, number>();
      let longest = 0;
      const reached = new Set<SkillId>();
      simulate({
        skills, subjects: ['math'], minutes: 10, days: 400, wrong: 0.2, seed, fixedOnly: { ids: new Set(skills.map((s) => s.id)), perLevel: 10 },
        onDay: (rows) => {
          for (const x of rows.values()) {
            const s = statusOf(x);
            stuck.set(x.id, ['learning', 'ready', 'today'].includes(s) ? (stuck.get(x.id) ?? 0) + 1 : 0);
            longest = Math.max(longest, stuck.get(x.id)!);
            if (s === 'kept') reached.add(x.id);
          }
        },
      });
      expect(longest, `seed ${seed}`).toBeLessThan(75);
      expect(reached.size, `seed ${seed}`).toBe(2);
    }
  }, 60_000);
  it('考試日之前：每個到期日都在考試日以前', () => {
    const r = simulate({ skills: chain, subjects: ['math'], minutes: 15, days: 30, wrong: 0.1, seed: 5, start: '2026-12-24', exam: '2027-01-22' });
    for (const row of r.rows.values()) if (row.core.phase === 'solid' && row.core.due) expect(row.core.due < '2027-01-22').toBe(true);
  });
});

describe('接到考題', () => {
  const item = (n: number, rate: number | null): BridgeItem => ({ id: `q${n}`, rate }) as unknown as BridgeItem;
  const rates = (list: readonly BridgeItem[]): (number | null)[] => list.map((x) => x.rate);
  it('剛學會：只給六成以上的人答對的；確認過會才給難的', () => {
    const list = [item(1, 0.2), item(2, 0.4), item(3, 0.7), item(4, 0.9)];
    expect(rates(pickBridge(list, false))).toEqual([0.9, 0.7]);
    expect(pickBridge([item(1, 0.2), item(2, 0.59)], false)).toEqual([]);
    // 沒有公布答對率的（分科），看不出難不難，也不給剛學會的人。
    expect(pickBridge([item(1, null)], false)).toEqual([]);
    expect(rates(pickBridge([item(1, null)], true))).toEqual([null]);
    expect(rates(pickBridge([item(1, 0.2), item(2, 0.3)], true))).toHaveLength(2);
  });
});

describe('讀進來的資料', () => {
  const row = feed(emptyRow(A), good('2026-03-01'));
  it('好的一列原樣回來；壞的證據只丟那一筆；整列不對回 null', () => {
    expect(cleanRow(JSON.parse(JSON.stringify(row)))).toEqual(row);
    expect(cleanRow({ ...row, ev: [...row.ev, { eid: 'x' }, null] })!.ev).toHaveLength(row.ev.length);
    // 別的能力的題目不能混進來。
    expect(cleanRow({ ...row, id: id('other') })!.ev).toHaveLength(0);
    for (const bad of [null, [], { ...row, id: 'x' }, { ...row, core: { ...row.core, stage: 9 } }, { ...row, core: { ...row.core, due: '2026-02-30' } }, { ...row, core: { ...row.core, at: -1 } }]) expect(cleanRow(bad)).toBeNull();
    expect(cleanRow({ ...row, seen_fixed: { __proto__: 'x', '3': '2026-03-01', '0': '2026-03-01' } })!.seen_fixed).toEqual({ '3': '2026-03-01' });
  });
  it('日期要真的存在', () => {
    expect([isDay('2026-02-28'), isDay('2026-02-30'), isDay('2026-2-3'), isDay(5)]).toEqual([true, false, false, false]);
  });
  it('偏好：認不得的科目拿掉；合併取新的', () => {
    expect(cleanPrefs({ subjects: ['math', 'xx', 'math'], minutes: 7, picked: [A, 'bad'] })).toEqual({ ...DEFAULT_PREFS, subjects: ['math'], picked: [A] });
    const a = { ...DEFAULT_PREFS, updated_at: 2 };
    expect(mergePrefs(a, { ...DEFAULT_PREFS, minutes: 5, updated_at: 3 }).minutes).toBe(5);
  });
  it('同步的請求：一列不對就整個拒絕，說得出是哪一列', () => {
    expect(parsePutBody({ epoch: 1, rows: [row] })).toMatchObject({ ok: true });
    expect(parsePutBody({ epoch: 1, rows: [row, { id: 'x' }] })).toEqual({ ok: false, reason: 'rows[1]' });
    expect(parsePutBody({ epoch: 1, rows: [row, row] })).toEqual({ ok: false, reason: 'duplicate' });
    expect(parsePutBody({ epoch: 0, rows: [] })).toEqual({ ok: false, reason: 'epoch' });
    expect(parsePutBody({ epoch: 1, rows: Array.from({ length: 61 }, () => row) })).toEqual({ ok: false, reason: 'rows' });
    expect(cleanSnapshot({ epoch: 2, rows: [row, 3], prefs: null })).toEqual({ epoch: 2, rows: [row], prefs: null });
    expect(cleanSnapshot('<html>')).toBeNull();
  });
  it('時間換成台灣日期', () => {
    expect(clockAt(Date.parse('2026-03-01T17:00:00Z'), '2026-03-05')).toMatchObject({ today: '2026-03-02', days_left: 3 });
    expect(solidGoal([], '2026-03-01').met).toBe(false);
  });
});

describe('找起點：路線上只發布了一站', () => {
  it('從那一站開始問，不會一題都沒問到就說做完', () => {
    const routes = [{ name: '必做', kind: 'ladder' as const, optional: false, stations: [A], next_units: [] }];
    const ask = (role: 'warmup' | 'station', answer: 'right' | 'unknown') => ({ skill: A, route: 0, level: 1 as const, role, answer, family: 'one' });
    expect(nextCheck(routes, [ask('warmup', 'right')])).toMatchObject({ skill: A, role: 'station' });
    expect(nextCheck(routes, [ask('warmup', 'right'), ask('station', 'right'), ask('station', 'right')])).toBeNull();
    expect(nextCheck(routes, [ask('warmup', 'unknown')])).toBeNull();
  });
});
