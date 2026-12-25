/** 測試用：不看題目內容，只照規則走的假學生。網頁不匯入。 */
import { Rand } from '../generator';
import { fixedRef, genRef, type ItemLevel, type SkillId } from '../ids';
import type { ProgressRow } from '../progress';
import { answerDrill, drillOf, drillStep, finishDrill, newDrill, type Drill, type DrillContext, type DrillStep } from './drill';
import { dueSkills, planSession, type PlanInput, type PlanSkill } from './plan';
import { addDays, daysBetween } from './schedule';
import { addEvidence, FADED_FAMILY, isFirstSeen, type Clock } from './status';
import type { FoundationItem } from '../types';

export interface SimOptions {
  skills: PlanSkill[];
  subjects: PlanInput['subjects'];
  minutes: PlanInput['minutes'];
  days: number;
  /** 每題答錯的機率。 */
  wrong: number;
  seed: number;
  start?: string;
  exam?: string | null;
  rows?: Map<SkillId, ProgressRow>;
  /** 這些能力只有固定題，每級這幾題（practice＋review）。 */
  fixedOnly?: { ids: ReadonlySet<SkillId>; perLevel: number };
  /** 哪幾天沒來。 */
  skipDay?: (i: number) => boolean;
  onDay?: (rows: ReadonlyMap<SkillId, ProgressRow>, i: number) => void;
}
export interface SimResult {
  rows: Map<SkillId, ProgressRow>;
  /** 每天做完之後還留著的到期數。 */
  backlog: number[];
  dueAtStart: number[];
  lessons: Array<SkillId | null>;
}

export function simulate(o: SimOptions): SimResult {
  const r = new Rand(o.seed);
  const rows = new Map(o.rows ?? []);
  const byId = new Map(o.skills.map((s) => [s.id, s]));
  const start = o.start ?? '2026-03-01';
  const out: SimResult = { rows, backlog: [], dueAtStart: [], lessons: [] };
  let n = 0;
  const ctx: DrillContext = { rows, has: (id) => byId.has(id), needs: (id) => (byId.get(id)?.needs ?? []).filter((x) => byId.get(x)?.subject === byId.get(id)?.subject) };
  for (let i = 0; i < o.days; i++) {
    const today = addDays(start, i);
    const clock: Clock = { now: Date.parse(`${today}T10:00:00Z`), today, days_left: o.exam ? daysBetween(today, o.exam) : null };
    const tick = (): Clock => ({ ...clock, now: clock.now + ++n % 100_000 });
    if (o.skipDay?.(i)) {
      out.backlog.push(dueSkills(rows, today, () => true).length);
      out.dueAtStart.push(out.backlog.at(-1)!);
      out.lessons.push(null);
      continue;
    }
    out.dueAtStart.push(dueSkills(rows, today, () => true).length);
    const plan = planSession({ minutes: o.minutes, subjects: o.subjects, skills: o.skills, rows, clock });
    let lesson: SkillId | null = null;
    for (const b of plan.blocks) {
      if (b.kind === 'lesson') {
        lesson ??= b.skill;
        if (b.part === 'a') {
          const c = tick();
          rows.set(b.skill, addEvidence(rows.get(b.skill) ?? { id: b.skill, core: { cycle: 0, phase: 'checked', check: null, stage: 0, due: null, solid_day: null, at: 0 }, ev: [], seen_fixed: {}, updated_at: 0 }, { eid: `f${n}-------`, at: c.now, day: today, ref: null, family: FADED_FAMILY, level: 1, correct: true, hints: 0, first: true, source: 'practice' }, c));
          continue;
        }
      }
      let d: Drill = drillOf(b, n, rows);
      for (let guard = 0; guard < 40; guard++) {
        const step: DrillStep = drillStep(d, ctx);
        if (step.kind === 'done') break;
        if (step.kind !== 'item') {
          d = { ...d, ack: d.turns.length };
          continue;
        }
        const item = fakeItem(step.id, step.level, step.avoidFamily, r, rows, today, step.use === 'review', o.fixedOnly);
        const c = tick();
        const res = answerDrill(d, { item: item.item, first: item.first, correct: r.next() >= o.wrong, hints: 0, wrongSkill: null, eid: `e${n}-------` }, rows, c);
        d = res.drill;
        rows.set(res.row.id, res.row);
      }
      for (const row of finishDrill(d, ctx, tick(), () => `l${++n}-------`)) rows.set(row.id, row);
    }
    out.lessons.push(lesson);
    o.onDay?.(rows, i);
    out.backlog.push(dueSkills(rows, today, () => true).length);
  }
  return out;
}

function fakeItem(id: SkillId, level: ItemLevel, avoid: string | null, r: Rand, rows: ReadonlyMap<SkillId, ProgressRow>, today: string, review: boolean, fixed: SimOptions['fixedOnly']): { item: FoundationItem; first: boolean } {
  const family = avoid === 'one' ? 'two' : 'one';
  const make = (ref: string): FoundationItem => ({ ref, skill: id, level, family }) as unknown as FoundationItem;
  if (fixed?.ids.has(id)) {
    const nos = Array.from({ length: fixed.perLevel }, (_, i) => (level - 1) * fixed.perLevel + i + 1);
    const unseen = nos.filter((no) => isFirstSeen(rows.get(id), fixedRef(id, 1, no), today, review));
    const fresh = unseen.length > 0 ? unseen : nos.filter((no) => isFirstSeen(rows.get(id), fixedRef(id, 1, no), today, true));
    return { item: make(fixedRef(id, 1, r.pick(fresh.length > 0 ? fresh : nos))), first: fresh.length > 0 };
  }
  return { item: make(genRef({ skill: id, family, version: 1, table_rev: null, level, seed: Math.floor(r.next() * 2 ** 32) })), first: true };
}
export { newDrill };
