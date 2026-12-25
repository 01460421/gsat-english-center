/** 用真的能力表與示範能力跑引擎：路線、選題與一整輪。 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FOUNDATION_SUBJECTS, parseItemRef, type FoundationSubject, type SkillId } from '../ids';
import { ALL_GENERATORS } from '../gen/all';
import { gradeFoundation } from '../grade';
import type { LessonFile, SkillInfo, SkillMapFile, TableFile } from '../types';
import type { ProgressRow } from '../progress';
import { Rand } from '../generator';
import { applyCheck, nextCheck, summarizeCheck, type CheckAnswer, type CheckAsk, type CheckSkill } from './check';
import { answerDrill, drillItem, drillStep, newDrill, type DrillContext } from './drill';
import { pickItem, resolveItem, type SkillPack } from './pick';
import { chooseLesson, planSession, type PlanSkill } from './plan';
import { simulate } from './sim';
import { addDays, clockAt, emptyRow } from './index';

const ROOT = fileURLToPath(new URL('../../../../../data/foundation/', import.meta.url));
const read = <T>(p: string): T => JSON.parse(readFileSync(ROOT + p, 'utf8')) as T;
const maps = FOUNDATION_SUBJECTS.map((s) => read<SkillMapFile>(`${s}/skills.json`));
const all = new Map<SkillId, SkillInfo & { subject: FoundationSubject }>(maps.flatMap((m) => m.groups.flatMap((g) => g.skills.map((k) => [k.id, { ...k, subject: m.subject }] as const))));
const skills: ReadonlyMap<SkillId, CheckSkill> = all;

function pack(subject: FoundationSubject, slug: string): SkillPack {
  const lesson = read<LessonFile>(`${subject}/lessons/${slug}.json`);
  const dir = `${ROOT}${subject}/tables`;
  const tables = Object.fromEntries((existsSync(dir) ? readdirSync(dir) : []).map((f) => [f.replace('.json', ''), read<TableFile>(`${subject}/tables/${f}`)]));
  return { id: lesson.id, lesson, specs: ALL_GENERATORS[subject] ?? [], tables };
}
const EXAMPLES = [pack('math', 'linear-eq'), pack('phy', 'motion'), pack('en', 'passive'), pack('his', 'tw-periods'), pack('zh', 'locate')];

describe('真的檢查路線', () => {
  it.each(maps.filter((m) => m.routes.length > 0).flatMap((m) => m.routes.map((r) => [`${m.name} ${r.name}`, r] as const)))('%s：每一種作答組合都會結束、最多兩站、有起點', (_n, route) => {
    let count = 0;
    const go = (asks: CheckAsk[]): void => {
      const next = nextCheck([route], asks);
      if (!next) {
        count++;
        const s = summarizeCheck([route], asks, skills);
        if (!s.all_known && !s.start) throw new Error(JSON.stringify(asks));
        if (s.start && !skills.has(s.start)) throw new Error('起點不在能力表');
        for (const x of s.inferred) if (skills.get(x)!.subject !== skills.get(s.known[0]!)!.subject) throw new Error('推到別的學科');
        if (new Set(asks.filter((a) => a.role === 'station' && a.skill !== route.warmup).map((a) => a.skill)).size > 2 || asks.length > 7) throw new Error('太多題');
        return;
      }
      for (const answer of ['right', 'wrong', 'unknown'] as CheckAnswer[]) go([...asks, { skill: next.skill, route: 0, level: next.level, role: next.role, answer, family: 'one' }]);
    };
    go([]);
    expect(count).toBeGreaterThan(30);
  });
});

describe('找起點之後第一課學什麼', () => {
  const planSkills: PlanSkill[] = [...all.values()].map((s) => ({ id: s.id, subject: s.subject, needs: s.needs, after: s.after, stage: s.stage, seconds: 40, exam_count: s.stage * 10 }));
  const check = (subject: FoundationSubject, r: Rand, at: string, before: ReadonlyMap<SkillId, ProgressRow> = new Map()): { start: SkillId | null; asks: CheckAsk[]; rows: Map<SkillId, ProgressRow> } => {
    const routes = maps.find((m) => m.subject === subject)!.routes.filter((x) => !x.optional);
    const right = r.next();
    const asks: CheckAsk[] = [];
    for (let next = nextCheck(routes, asks); next; next = nextCheck(routes, asks)) {
      const x = r.next();
      asks.push({ skill: next.skill, route: next.route, level: next.level, role: next.role, answer: x < right ? 'right' : x < (right + 1) / 2 ? 'wrong' : 'unknown', family: 'one' });
    }
    const s = summarizeCheck(routes, asks, skills);
    const rows = new Map(before);
    for (const row of applyCheck(rows, s, clockAt(Date.parse(at)))) rows.set(row.id, row);
    return { start: s.start, asks, rows };
  };
  it.each(maps.filter((m) => m.routes.length > 0).map((m) => [m.name, m.subject] as const))('%s：500 次隨機作答，第一課就是結果頁的起點（考前 30 天內也一樣）', (_n, subject) => {
    const r = new Rand(11);
    for (let k = 0; k < 500; k++) {
      const { start, rows, asks } = check(subject, r, '2026-12-24T03:00:00Z');
      if (!start) continue;
      for (const exam of [null, '2027-01-22']) {
        const clock = clockAt(Date.parse('2026-12-24T04:00:00Z'), exam);
        expect(chooseLesson({ minutes: 5, subjects: subject === 'common' ? ['common'] : [subject, 'common'], skills: planSkills, rows, clock }), JSON.stringify(asks)).toBe(start);
        // 還選了別科：先學剛找過起點的這一科。
        const blocks = planSession({ minutes: 5, subjects: FOUNDATION_SUBJECTS.filter((x) => ['math', 'en', 'phy', 'common', subject].includes(x)), skills: planSkills, rows, clock }).blocks;
        expect(blocks[0]).toMatchObject({ kind: 'lesson', skill: start });
      }
    }
  });
  it('數學的第一題是正負數第 1 級；暖身就不會的人，起點也是它', () => {
    const routes = maps.find((m) => m.subject === 'math')!.routes.filter((x) => !x.optional);
    expect(nextCheck(routes, [])).toMatchObject({ skill: 'f.math.integers', level: 1, role: 'warmup' });
    const asks: CheckAsk[] = [];
    for (let next = nextCheck(routes, asks); next; next = nextCheck(routes, asks)) asks.push({ skill: next.skill, route: next.route, level: next.level, role: next.role, answer: 'unknown', family: 'one' });
    expect(summarizeCheck(routes, asks, skills).start).toBe('f.math.integers');
    expect(asks.every((a) => a.level === 1)).toBe(true);
  });
  it('考前四週、三科各有缺口、每天 10 分鐘：每一科的缺口在頭幾天就教到', () => {
    const r = new Rand(3);
    let rows = new Map<SkillId, ProgressRow>();
    const gaps = ['f.phy.circuit', 'f.chem.redox', 'f.bio.division'] as unknown as SkillId[];
    for (const [i, id] of gaps.entries()) rows.set(id, { ...emptyRow(id), core: { ...emptyRow(id).core, check: 'gap', at: i + 1 } });
    const known = new Set(['phy', 'chem', 'bio']);
    const res = simulate({ skills: planSkills, subjects: ['phy', 'chem', 'bio', 'common'], minutes: 10, days: 14, wrong: 0.2, seed: Math.floor(r.next() * 1000), start: '2026-12-25', exam: '2027-01-22', rows });
    rows = res.rows;
    for (const id of gaps) expect(res.lessons.indexOf(id), id).toBeGreaterThanOrEqual(0);
    expect(known.has(all.get(res.lessons.find((x) => x !== null)!)!.subject)).toBe(true);
    expect(Math.max(...gaps.map((id) => res.lessons.indexOf(id)))).toBeLessThanOrEqual(8);
  });
});

describe('選題', () => {
  it.each(EXAMPLES.map((p) => [p.id, p] as const))('%s：每一級都選得出、重做同一個代號是同一題、答案自己批得過', (_id, p) => {
    for (const use of ['practice', 'review', 'check'] as const) for (const level of [1, 2, 3] as const) for (let seed = 0; seed < 25; seed++) {
      const got = pickItem(p, { level, use, seed, today: '2026-12-24' });
      expect(got).not.toBeNull();
      expect(got!.first).toBe(true);
      expect(got!.item.level).toBe(level);
      expect(resolveItem(p, got!.item.ref)).toEqual(got!.item);
      const it = got!.item;
      const ok = it.kind === 'single' ? { kind: 'single' as const, key: it.answer } : it.kind === 'multi' ? { kind: 'multi' as const, keys: it.answer } : it.kind === 'number' ? { kind: 'number' as const, value: it.answer, ...(it.unit && { unit: it.unit.answer }) } : it.kind === 'text' ? { kind: 'text' as const, text: it.accepted[0]! } : { kind: 'order' as const, keys: it.answer };
      expect(gradeFoundation(it, ok).ok).toBe(true);
    }
  });
  it('練習不會先用掉留給複習、檢查的題；全部做過之後舊題不算第一次', () => {
    const p = EXAMPLES[4]!;
    let row: ProgressRow = emptyRow(p.id);
    const practice = p.lesson.items.filter((i) => i.use === 'practice').map((i) => i.no);
    const got = new Set<number>();
    for (let i = 0; i < practice.length; i++) {
      const x = pickItem(p, { level: 2, use: 'practice', seed: i, today: '2026-12-24', row })!;
      const ref = parseItemRef(x.item.ref)!;
      if (ref.kind === 'fx') got.add(ref.no);
      expect(x.first).toBe(true);
      row = { ...row, seen_fixed: { ...row.seen_fixed, [String((ref as { no: number }).no)]: '2026-12-24' } };
    }
    expect([...got].sort((a, b) => a - b)).toEqual([...practice].sort((a, b) => a - b));
    expect(pickItem(p, { level: 2, use: 'practice', seed: 1, today: '2026-12-25', row })!.first).toBe(false);
    expect(pickItem(p, { level: 2, use: 'practice', seed: 1, today: addDays('2026-12-24', 21), row })!.first).toBe(true);
  });
  it('上次做錯的題型先出；還沒做對過的題型接著出', () => {
    const p = EXAMPLES[1]!;
    const [one, two] = p.lesson.families as [string, string];
    for (let seed = 0; seed < 30; seed++) {
      expect(pickItem(p, { level: 2, use: 'practice', seed, today: '2026-12-24', want: [[two], [one]] })!.item.family).toBe(two);
      expect(pickItem(p, { level: 2, use: 'practice', seed, today: '2026-12-24', avoidFamily: two, want: [[two], [one]] })!.item.family).toBe(one);
    }
  });
  it('代號的版本不對：換一題並說明，不會壞掉', () => {
    const p = EXAMPLES[0]!;
    const ctx: DrillContext = { rows: new Map(), needs: () => [], has: () => true };
    let d = newDrill('practice', [p.id], 5);
    const step = drillStep(d, ctx);
    if (step.kind !== 'item') throw new Error('要有題目');
    const one = drillItem(d, step, p, ctx, '2026-12-24')!;
    expect(drillItem(one.drill, step, p, ctx, '2026-12-24')).toMatchObject({ stale: false, item: { ref: one.item.ref } });
    d = { ...one.drill, current: { ...one.drill.current!, ref: one.item.ref.replace(/@\d+/, '@99') as typeof one.item.ref } };
    const two = drillItem(d, step, p, ctx, '2026-12-24')!;
    expect(two.stale).toBe(true);
    expect(two.item.ref).not.toBe(d.current!.ref);
    const done = answerDrill(two.drill, { item: two.item, first: true, correct: true, hints: 0, wrongSkill: null, eid: 'abcdef-1' }, new Map(), clockAt(Date.parse('2026-12-24T03:00:00Z')));
    expect(done.drill).toMatchObject({ current: null, turns: [{ correct: true }] });
    expect(done.row.core.phase).toBe('learning');
  });
});
