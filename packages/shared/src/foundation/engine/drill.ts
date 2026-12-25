/**
 * 一段題目（練習、先試 3 題、確認、複習、混合、自測）的進行方式。能力頁、每天一輪與從考題來的小檢查共用。
 * 狀態只有「做過哪幾題」，存起來就能接著做；下一步永遠由這裡重新算。
 */
import type { ItemLevel, ItemRef, SkillId } from '../ids';
import type { Evidence, EvidenceSource, ProgressCore, ProgressRow } from '../progress';
import type { FoundationItem, ItemUse } from '../types';
import type { PlanBlock } from './plan';
import { LESSON_ITEMS, SHORT_ITEMS } from './plan';
import { pickItem, resolveItem, type SkillPack } from './pick';
import { nearestNeed, practiceNext, type PracticeTurn } from './practice';
import { dueNeeds, finishReview, linkedConfirm, reviewStep, type ReviewTurn } from './review';
import { addEvidence, applyEvent, emptyRow, missedFamilies, selfCorrect, statusOf, todayGoal, type Clock } from './status';

export const DRILL_KINDS = ['practice', 'try3', 'confirm', 'fix', 'review', 'warm', 'mixed', 'selfcheck'] as const;
export type DrillKind = (typeof DRILL_KINDS)[number];
export interface DrillTurn extends PracticeTurn {
  id: SkillId;
  ref: ItemRef;
  family: string;
  first: boolean;
}
export interface Drill {
  kind: DrillKind;
  /** 主角；mixed 是要練穩的那幾個。 */
  skills: SkillId[];
  /** mixed 的陪襯。 */
  partners: SkillId[];
  max: number;
  start: ItemLevel;
  turns: DrillTurn[];
  /** 正在做的那一題。重新打開還是同一題。 */
  current: { id: SkillId; ref: ItemRef; level: ItemLevel; first: boolean } | null;
  /** 做完第幾題時的插話（回例題、先看重點、建議先備）已經看過。 */
  ack: number;
  seed: number;
  /** 複習開始時的進度。做完時已經不一樣，就是另一個分頁或裝置先做過了：這次只留作答，不再往前一格。 */
  from?: DrillStart;
}
/** 只比會決定下一次的這幾欄；錯題與其他能力的作答不會動到它們。 */
type DrillStart = Pick<ProgressCore, 'cycle' | 'phase' | 'stage' | 'due'>;
const startOf = ({ core: { cycle, phase, stage, due } }: ProgressRow): DrillStart => ({ cycle, phase, stage, due });
const movedOn = (from: DrillStart | undefined, row: ProgressRow): boolean => from !== undefined && (Object.keys(from) as Array<keyof DrillStart>).some((k) => from[k] !== row.core[k]);
export function newDrill(kind: DrillKind, skills: readonly SkillId[], seed: number, o: { partners?: readonly SkillId[]; max?: number; start?: ItemLevel } = {}): Drill {
  return { kind, skills: [...skills], partners: [...(o.partners ?? [])], max: o.max ?? 12, start: o.start ?? 1, turns: [], current: null, ack: 0, seed };
}
/** 檢查是「不確定」的從第 2 級開始，其餘從第 1 級。由呼叫端決定；這裡把一塊計畫換成一段題目。rows 是現在存著的進度。 */
export function drillOf(b: PlanBlock, seed: number, rows: ReadonlyMap<SkillId, ProgressRow>): Drill {
  switch (b.kind) {
    case 'review': {
      const row = rows.get(b.skill);
      return { ...newDrill(b.warm ? 'warm' : 'review', [b.skill], seed), ...(row && { from: startOf(row) }) };
    }
    case 'mixed':
      return newDrill('mixed', b.skills, seed, { partners: b.partners });
    case 'confirm':
      return newDrill('confirm', [b.skill], seed);
    case 'lesson':
      return newDrill('practice', [b.skill], seed, { max: b.part === 'a' ? 0 : b.short ? SHORT_ITEMS : LESSON_ITEMS });
  }
}

export type DrillStep =
  | { kind: 'item'; id: SkillId; level: ItemLevel; use: ItemUse; avoidFamily: string | null }
  | { kind: 'example'; id: SkillId }
  | { kind: 'recall'; id: SkillId }
  /** sure＝最近兩次的錯都指到它。 */
  | { kind: 'prereq'; id: SkillId; need: SkillId; sure: boolean }
  | { kind: 'done'; outcome: DrillOutcome };
/** ok 目標達成；half 做到一部分；miss 沒過；max 題數到了。 */
export type DrillOutcome = 'ok' | 'half' | 'miss' | 'max';

export interface DrillContext {
  rows: ReadonlyMap<SkillId, ProgressRow>;
  /** 這個能力的先備（有內容的）。 */
  needs(id: SkillId): readonly SkillId[];
  has(id: SkillId): boolean;
}
const self = (t: DrillTurn): boolean => t.correct && t.first && t.hints === 0;
const reviewTurns = (d: Drill): ReviewTurn[] => d.turns.map((t) => ({ self: self(t), correct: t.correct }));

/** 混合練習的出題順序：每個主角 2 題（第 2、3 級）、陪襯 1 題，錯開排，不連著出同一個。 */
export function mixedOrder(d: Drill): Array<{ id: SkillId; level: ItemLevel }> {
  const first = d.skills.map((id) => ({ id, level: 2 as const }));
  const second = d.skills.map((id) => ({ id, level: 3 as const }));
  return [...first, ...d.partners.map((id) => ({ id, level: 2 as const })), ...second];
}

export function drillStep(d: Drill, ctx: DrillContext): DrillStep {
  const id = d.skills[0]!;
  const last = d.turns[d.turns.length - 1];
  const item = (level: ItemLevel, use: ItemUse, skill = id): DrillStep => ({ kind: 'item', id: skill, level, use, avoidFamily: [...d.turns].reverse().find((t) => t.id === skill)?.family ?? null });
  const n = d.turns.length;
  switch (d.kind) {
    case 'try3': {
      if (last && !self(last)) return { kind: 'done', outcome: 'miss' };
      const level = ([2, 3, 3] as const)[n];
      return level === undefined ? { kind: 'done', outcome: 'ok' } : item(level, 'check');
    }
    case 'confirm':
    case 'fix': {
      if (n < 2) return item(2, 'check');
      const right = d.turns.filter(self).length;
      return { kind: 'done', outcome: right === 2 ? 'ok' : right === 1 ? 'half' : 'miss' };
    }
    case 'review':
    case 'warm': {
      const s = reviewStep(reviewTurns(d), d.kind === 'warm');
      if (s === 'more') return item(n === 0 ? 2 : 3, 'review');
      if (s === 'rescue') return d.ack < n ? { kind: 'recall', id } : item(2, 'review');
      return { kind: 'done', outcome: s === 'ok' ? 'ok' : s === 'miss' ? 'miss' : 'half' };
    }
    case 'mixed': {
      const next = mixedOrder(d)[n];
      if (next) return item(next.level, 'practice', next.id);
      const right = d.turns.filter(self).length;
      return { kind: 'done', outcome: right === n ? 'ok' : right > 0 ? 'half' : 'miss' };
    }
    case 'selfcheck': {
      const level = ([1, 2, 2, 3, 3] as const)[n];
      if (level !== undefined) return item(level, 'practice');
      const right = d.turns.filter(self).length;
      return { kind: 'done', outcome: right >= 4 ? 'ok' : right >= 2 ? 'half' : 'miss' };
    }
    case 'practice': {
      if (d.max === 0) return { kind: 'done', outcome: 'max' };
      const row = ctx.rows.get(id);
      // 今天會了之後再來練的人，至少讓他做滿 3 題再收尾。
      // 還在學習中＝還有題型沒做對過，題數夠了也不算完。
      const goalMet = n >= 3 && row !== undefined && (row.core.phase === 'today' || row.core.phase === 'solid') && todayGoal(row.ev).met;
      const step = practiceNext(d.turns, { start: d.start, goalMet, max: d.max, prereq: nearestNeed(ctx.needs(id), ctx.rows, ctx.has) });
      if (step.kind === 'done') return { kind: 'done', outcome: step.reason === 'today' ? 'ok' : 'max' };
      if (step.kind !== 'item' && d.ack < n) {
        if (step.kind === 'prereq' && step.skill !== null && step.skill !== id && ctx.has(step.skill)) return { kind: 'prereq', id, need: step.skill, sure: step.sure };
        return { kind: 'example', id };
      }
      return item(step.level, 'practice');
    }
  }
}

const SOURCE: Record<DrillKind, EvidenceSource> = { practice: 'practice', try3: 'check', confirm: 'check', fix: 'fix', review: 'review', warm: 'review', mixed: 'mixed', selfcheck: 'fix' };

/** 先出哪些題型：上次做錯的，再來是還沒自己做對過的。 */
export function wantFamilies(pack: SkillPack, row: ProgressRow | undefined): string[][] {
  const ev = row?.ev ?? [];
  return [missedFamilies(ev), pack.lesson.families.filter((f) => !ev.some((e) => e.family === f && selfCorrect(e)))];
}

/** 選好下一題並記下來；已經選好的原樣回來。版本對不上（內容更新過）時換一題，stale=true。 */
export function drillItem(d: Drill, step: Extract<DrillStep, { kind: 'item' }>, pack: SkillPack, ctx: DrillContext, today: string, prefer?: 'input' | 'tap'): { drill: Drill; item: FoundationItem; first: boolean; stale: boolean } | null {
  if (d.current && d.current.id === pack.id) {
    const item = resolveItem(pack, d.current.ref);
    if (item) return { drill: d, item, first: d.current.first, stale: false };
  }
  const stale = d.current !== null;
  const picked = pickItem(pack, {
    level: step.level,
    use: step.use,
    seed: (d.seed + Math.imul(d.turns.length + 1, 0x9e3779b1) + (stale ? 1 : 0)) >>> 0,
    today,
    row: ctx.rows.get(step.id),
    used: d.turns.map((t) => t.ref),
    avoidFamily: step.avoidFamily,
    want: wantFamilies(pack, ctx.rows.get(step.id)),
    ...(prefer && { prefer }),
  });
  if (!picked) return null;
  return { drill: { ...d, current: { id: step.id, ref: picked.item.ref, level: picked.item.level, first: picked.first } }, item: picked.item, first: picked.first, stale };
}

export interface AnswerInput {
  item: FoundationItem;
  first: boolean;
  correct: boolean;
  hints: number;
  /** 錯法標的先備。 */
  wrongSkill: SkillId | null;
  eid: string;
  /** 這個能力一定要會的題型（內容檔的 families）。 */
  must?: readonly string[];
}
/** 記一題：進度立刻往前走；這一段做完時的階段變化由 finishDrill 做。 */
export function answerDrill(d: Drill, a: AnswerInput, rows: ReadonlyMap<SkillId, ProgressRow>, clock: Clock): { drill: Drill; row: ProgressRow } {
  const id = a.item.skill;
  const before = rows.get(id) ?? emptyRow(id);
  let source = SOURCE[d.kind];
  // 陪襯如果只是「先當作會」，多做一題不該把它退回學習中。
  if (d.kind === 'mixed' && d.partners.includes(id) && before.core.phase === 'checked') source = 'check';
  const e: Evidence = { eid: a.eid, at: clock.now, day: clock.today, ref: a.item.ref, family: a.item.family, level: a.item.level, correct: a.correct, hints: a.hints, first: a.first, source };
  const turn: DrillTurn = { id, ref: a.item.ref, family: a.item.family, level: a.item.level, correct: a.correct, hints: a.hints, first: a.first, skill: a.wrongSkill };
  return { drill: { ...d, turns: [...d.turns, turn], current: null }, row: addEvidence(before, e, clock, a.must) };
}

/** 一段做完：把結果寫進狀態。回傳有變的列。 */
export function finishDrill(d: Drill, ctx: DrillContext, clock: Clock, newId: () => string): ProgressRow[] {
  const id = d.skills[0]!;
  const row = ctx.rows.get(id) ?? emptyRow(id);
  const changed = (r: ProgressRow): ProgressRow[] => (r === row ? [] : [r]);
  const step = drillStep(d, ctx);
  if (step.kind !== 'done') return [];
  switch (d.kind) {
    case 'try3':
      // 沒全對不改狀態：學生自己選要不要從短課開始。
      return step.outcome === 'ok' ? changed(confirmed(row, clock)) : [];
    case 'confirm':
    case 'fix':
      if (step.outcome === 'ok') return changed(confirmed(row, clock));
      return changed(applyEvent(row, row.core.phase === 'checked' && row.core.check === null ? 'check_gap' : 'confirm_miss', clock));
    case 'review':
    case 'warm': {
      if (movedOn(d.from, row)) return [];
      const s = reviewStep(reviewTurns(d), d.kind === 'warm');
      const out = changed(finishReview(row, s, clock));
      if (s === 'ok' && d.kind === 'review')
        for (const n of dueNeeds(ctx.needs(id), ctx.rows, clock.today)) {
          const need = ctx.rows.get(n)!;
          const next = linkedConfirm(need, clock, newId());
          if (next !== need) out.push(next);
        }
      return out;
    }
    default:
      return [];
  }
}
/** 還沒看、從這裡補的能力，全部自己做對也直接是「確認過會」。 */
function confirmed(row: ProgressRow, clock: Clock): ProgressRow {
  const s = statusOf(row);
  const ready = s === 'new' || s === 'gap' ? applyEvent(row, 'check_ok', clock) : row;
  return applyEvent(ready, 'confirm_ok', clock);
}
