/**
 * 證據 → 狀態（docs/design/foundation.md §7）。全部是純函式：同樣的輸入永遠得到同樣的一列。
 * 階段只從 TRANSITIONS 走；這裡決定「發生了哪一件事」與下次複習的日期。
 */
import { FOUNDATION_LIMITS, TRANSITIONS, type Evidence, type ProgressCore, type ProgressEvent, type ProgressRow, type SkillStatus } from '../progress';
import type { ItemRef, SkillId } from '../ids';
import { parseItemRef } from '../ids';
import { addDays, daysBetween, nextKeepWarm, nextReview, REVIEW_DONE, taiwanToday } from './schedule';

export interface Clock {
  /** 毫秒。 */
  now: number;
  /** 台灣日期。 */
  today: string;
  /** 距離考試幾天；沒有考試日是 null。 */
  days_left: number | null;
}
export const clockAt = (now: number, examDate: string | null = null): Clock => {
  const today = taiwanToday(now);
  return { now, today, days_left: examDate === null ? null : daysBetween(today, examDate) };
};

const NEW_CORE: ProgressCore = { cycle: 0, phase: 'checked', check: null, stage: 0, due: null, solid_day: null, at: 0 };
export const emptyRow = (id: SkillId): ProgressRow => ({ id, core: { ...NEW_CORE }, ev: [], seen_fixed: {}, updated_at: 0 });

/** 補一步與「連帶確認」的記號：不是一題，不參加任何門檻。 */
export const FADED_FAMILY = 'faded';
export const LINKED_FAMILY = 'linked';

/** 自己做對：第一次看到、沒看提示、做對。 */
export const selfCorrect = (e: Evidence): boolean => e.correct && e.first && e.hints === 0 && e.ref !== null;

/**
 * 這一輪（cycle）裡算數的作答，新的在前。複習只發生在練穩之後，所以最近一次複習以前的都是上一輪；
 * 重複看到的題目不推進也不拖累，直接不看。
 */
function counted(ev: readonly Evidence[]): Evidence[] {
  const sorted = [...ev].sort((a, b) => b.at - a.at || (a.eid < b.eid ? -1 : 1));
  const cut = sorted.findIndex((e) => e.source === 'review');
  return (cut < 0 ? sorted : sorted.slice(0, cut)).filter((e) => e.ref !== null && e.first && e.source !== 'check');
}

export interface GoalCheck {
  met: boolean;
  /** 給畫面說明用：最近幾題、自己做對幾題。 */
  window: number;
  right: number;
  level2: number;
  level3: number;
  families: number;
  days: number;
  mixed: boolean;
  /** 這個能力一定要會的題型裡，還沒自己做對過的。 */
  missing: string[];
}
function goal(ev: readonly Evidence[], today: string | null, must: readonly string[]): GoalCheck {
  const L = FOUNDATION_LIMITS.solid;
  const list = counted(ev);
  const last = list.slice(0, L.window);
  const right = last.filter(selfCorrect);
  const all = list.filter(selfCorrect);
  const g = {
    window: last.length,
    right: right.length,
    level2: right.filter((e) => e.level >= 2).length,
    level3: right.filter((e) => e.level === 3).length,
    families: new Set(right.map((e) => e.family)).size,
    days: new Set(all.map((e) => e.day)).size,
    mixed: all.some((e) => e.source === 'mixed'),
    missing: must.filter((f) => !all.some((e) => e.family === f)),
  };
  const base = last.length >= L.correct && g.right >= L.correct && g.level2 >= L.level2 && g.level3 >= L.level3 && g.families >= L.families && g.missing.length === 0;
  return { ...g, met: today === null ? base : base && g.days >= L.days && g.mixed };
}
/** 今天會了：最近 6 題對 5 題、第 2 級以上 3 題、第 3 級 1 題、兩種家族，而且 must 的每一種題型都自己做對過。 */
export const todayGoal = (ev: readonly Evidence[], must: readonly string[] = []): GoalCheck => goal(ev, null, must);
/** 練穩：再加上兩個不同的日子，其中一次在混合練習裡。 */
export const solidGoal = (ev: readonly Evidence[], today: string, must: readonly string[] = []): GoalCheck => goal(ev, today, must);
/** 最近一次做錯的題型（新的在前）：下次先出這幾種。 */
export function missedFamilies(ev: readonly Evidence[]): string[] {
  const last = new Map<string, boolean>();
  for (const e of [...ev].sort((a, b) => b.at - a.at)) if (e.ref !== null && !last.has(e.family)) last.set(e.family, e.correct);
  return [...last].filter(([, ok]) => !ok).map(([f]) => f);
}
/** 練穩了，但最近兩次第 3 級的複習都沒做對：狀態不降，畫面要說。 */
export function hardShaky(row: ProgressRow | undefined): boolean {
  if (!row || row.core.phase !== 'solid') return false;
  const hard = [...row.ev].sort((a, b) => b.at - a.at).filter((e) => e.source === 'review' && e.level === 3).slice(0, 2);
  return hard.length === 2 && hard.every((e) => !e.correct);
}
/** 混合練習卡了幾天（這一輪裡）。 */
const mixedDays = (ev: readonly Evidence[]): number => new Set(counted(ev).filter((e) => e.source === 'mixed').map((e) => e.day)).size;

function isReady(ev: readonly Evidence[]): boolean {
  const R = FOUNDATION_LIMITS.ready;
  const list = counted(ev);
  const last = list.slice(0, R.window);
  return last.length === R.window && last.filter(selfCorrect).length >= R.correct && list.filter((e) => e.level >= 2 && selfCorrect(e)).length >= R.level2;
}

/** 最後一次複習成功是哪一天；只有「連帶確認」以外的證據已被擠掉時才用 core.at。 */
function lastSuccessDay(row: ProgressRow): string {
  const days = row.ev.filter((e) => e.source === 'review' && e.correct).map((e) => e.day);
  return days.length > 0 ? days.sort().at(-1)! : taiwanToday(row.core.at);
}

export function statusOf(row: ProgressRow | undefined): SkillStatus {
  if (!row) return 'new';
  const c = row.core;
  switch (c.phase) {
    case 'checked':
      return c.check ?? 'new';
    case 'learning':
      return isReady(row.ev) ? 'ready' : 'learning';
    case 'today':
      return 'today';
    case 'solid':
      if (c.stage < REVIEW_DONE) return 'solid';
      return c.solid_day !== null && daysBetween(c.solid_day, lastSuccessDay(row)) >= FOUNDATION_LIMITS.keptDays ? 'kept' : 'precram';
  }
}

/** 走完四格之後的保溫日；考試日還沒到時不排（考前最後一次已經排過）。 */
function keepWarmDue(core: ProgressCore, clock: Clock): string | null {
  if (clock.days_left !== null && clock.days_left >= 0) {
    const day = nextKeepWarm(null);
    return day < clock.days_left - 1 ? addDays(clock.today, day) : null;
  }
  const gap = core.stage >= REVIEW_DONE && core.due !== null ? daysBetween(taiwanToday(core.at), core.due) : null;
  return addDays(clock.today, nextKeepWarm(gap));
}

/** opts.tomorrow：都錯、看過重點後補對一題 → 格子不變、明天再複習。 */
export function applyEvent(row: ProgressRow, event: ProgressEvent, clock: Clock, opts: { tomorrow?: boolean } = {}): ProgressRow {
  const c = row.core;
  const from = c.phase === 'checked' ? (c.check ?? 'new') : c.phase;
  const to = TRANSITIONS[from][event];
  if (to === undefined) return row;
  const put = (core: Partial<ProgressCore>): ProgressRow => ({ ...row, core: { ...c, ...core, at: Math.max(clock.now, c.at) }, updated_at: Math.max(clock.now, row.updated_at) });
  const inDays = (n: number | null): string | null => (n === null ? null : addDays(clock.today, n));
  switch (to) {
    case 'assumed':
    case 'confirmed':
    case 'gap':
      return put({ phase: 'checked', check: to, due: null });
    case 'checked':
      return row;
    case 'learning':
      return put({ phase: 'learning', check: null, stage: 0, due: null });
    case 'today':
      // 明天換幾題、放在混合練習裡再試一次。
      return put({ phase: 'today', check: null, stage: 0, due: addDays(clock.today, 1) });
    case 'solid': {
      const n = nextReview(0, 'same', clock.days_left);
      return put({ phase: 'solid', check: null, stage: 0, due: inDays(n.in_days), solid_day: clock.today });
    }
    case 'recall':
      return put({ due: clock.today });
    case 'same': {
      if (opts.tomorrow || c.stage >= REVIEW_DONE) return put({ due: clock.days_left !== null && clock.days_left >= 0 && clock.days_left <= 1 ? null : addDays(clock.today, 1) });
      return put({ due: inDays(nextReview(c.stage, 'same', clock.days_left).in_days) });
    }
    case 'next': {
      const n = nextReview(c.stage, 'ok', clock.days_left);
      const due = n.in_days !== null ? inDays(n.in_days) : n.stage >= REVIEW_DONE ? keepWarmDue(c, clock) : null;
      return put({ stage: n.stage, due });
    }
    case 'lapse':
      return put({ cycle: c.cycle + 1, phase: 'learning', check: null, stage: 0, due: null, solid_day: null });
  }
}

/** 記一次作答，並依門檻往前走。複習與檢查的階段變化由 finishReview、applyEvent 決定，這裡只存證據。 */
export function addEvidence(row: ProgressRow, e: Evidence, clock: Clock, must: readonly string[] = []): ProgressRow {
  if (row.ev.some((x) => x.eid === e.eid)) return row;
  const p = e.ref === null ? null : parseItemRef(e.ref);
  let next: ProgressRow = {
    ...row,
    ev: [...row.ev, e].sort((a, b) => b.at - a.at || (a.eid < b.eid ? -1 : 1)).slice(0, FOUNDATION_LIMITS.evidenceKept),
    seen_fixed: p?.kind === 'fx' ? { ...row.seen_fixed, [String(p.no)]: e.day } : row.seen_fixed,
    updated_at: Math.max(row.updated_at, e.at),
  };
  if (e.source === 'check' || e.source === 'review' || e.source === 'fix') return next;
  next = applyEvent(next, 'practice', clock);
  if (next.core.phase === 'learning' && todayGoal(next.ev, must).met) next = applyEvent(next, 'practice_goal', clock);
  if (next.core.phase === 'today') {
    if (solidGoal(next.ev, clock.today, must).met) next = applyEvent(next, 'solid_goal', clock);
    else if (next.core.due === null || next.core.due <= clock.today) {
      // 混合練習兩天都沒過：隔 3 天再試，先把位置讓給別的能力。
      const wait = mixedDays(next.ev) >= 2 && (clock.days_left === null || clock.days_left < 0 || clock.days_left > 4) ? 3 : 1;
      next = { ...next, core: { ...next.core, due: addDays(clock.today, wait) } };
    }
  }
  return next;
}

/** 固定題算不算第一次看到。複習時隔了 21 天以上的舊題也算；其他情況看過就不算。 */
export function isFirstSeen(row: ProgressRow | undefined, ref: ItemRef, today: string, forReview: boolean): boolean {
  if (!row) return true;
  const p = parseItemRef(ref);
  if (p?.kind === 'fx') {
    const day = row.seen_fixed[String(p.no)];
    return day === undefined || (forReview && daysBetween(day, today) >= FOUNDATION_LIMITS.reseeDays);
  }
  return !row.ev.some((e) => e.ref === ref);
}

/** 改了考試日、或考試日已過：還沒走完、卻沒有到期日的能力重新排；太晚的往前拉到考前。 */
export function reschedule(row: ProgressRow, clock: Clock): ProgressRow {
  const c = row.core;
  if (c.phase !== 'solid') return row;
  const left = clock.days_left;
  const set = (due: string | null): ProgressRow => (due === c.due ? row : { ...row, core: { ...c, due }, updated_at: Math.max(row.updated_at, clock.now) });
  if (c.stage >= REVIEW_DONE) return c.due === null && (left === null || left < 0) ? set(addDays(clock.today, nextKeepWarm(null))) : row;
  const n = nextReview(c.stage, 'same', left);
  if (c.due === null) return set(n.in_days === null ? null : addDays(clock.today, n.in_days));
  if (left !== null && left > 1 && c.due > clock.today && daysBetween(clock.today, c.due) >= left) return set(addDays(clock.today, n.in_days ?? 1));
  return row;
}
