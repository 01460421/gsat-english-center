/**
 * 找起點（docs/design/foundation.md §4）。整個過程只由「已經問過哪些題、答得怎樣」決定，所以中途離開可以接著做，也可以逐一列舉測試。
 */
import { FOUNDATION_LIMITS, type ProgressRow } from '../progress';
import type { ItemLevel, SkillId } from '../ids';
import type { CheckRoute } from '../types';
import type { UnitRef } from '../units';
import { startOrder, type OrderSkill } from './order';
import { applyEvent, emptyRow, statusOf, type Clock } from './status';

export type CheckSkill = OrderSkill;
export type CheckAnswer = 'right' | 'wrong' | 'unknown';
export type CheckRole = 'warmup' | 'station' | 'bonus';
export interface CheckAsk {
  skill: SkillId;
  /** routes 的索引。 */
  route: number;
  level: ItemLevel;
  role: CheckRole;
  answer: CheckAnswer;
  /** 出的題型家族：第 2 題要換一種。 */
  family: string;
}
export interface CheckPlanItem {
  skill: SkillId;
  route: number;
  level: ItemLevel;
  role: CheckRole;
  avoidFamily: string | null;
}
/** main：第一次檢查（3 條必做路線）；single：學生自己選的一塊。 */
export type CheckMode = 'main' | 'single';
export type StationResult = 'known' | 'unsure' | 'gap';

const MAX_STATIONS = 2;
const SINGLE_MAX = 6;

/** 算數的題：暖身做對只是熱身；沒做對就當成那一站的第 1 題。 */
const counts = (a: CheckAsk): boolean => a.role === 'station' || (a.role === 'warmup' && a.answer !== 'right');
/** 一站的結果；還沒問完是 null。 */
export function stationResult(asks: readonly CheckAsk[]): StationResult | null {
  const list = asks.filter(counts);
  if (list.length === 0) return null;
  if (list.some((a) => a.answer === 'unknown')) return 'gap';
  if (list.length < 2) return null;
  const right = list.filter((a) => a.answer === 'right').length;
  return right === 2 ? 'known' : right === 1 ? 'unsure' : 'gap';
}
const resultOf = (skill: SkillId, asks: readonly CheckAsk[]): StationResult | null => stationResult(asks.filter((a) => a.skill === skill));

/** 暖身沒做對。 */
const shaky = (asks: readonly CheckAsk[]): boolean => asks[0]?.role === 'warmup' && asks[0].answer !== 'right';

/** 這條路線接下來要看哪一站；看完了是 null。 */
function nextStation(route: CheckRoute, r: number, asks: readonly CheckAsk[], mode: CheckMode): SkillId | null {
  const s = route.stations;
  const done = (id: SkillId): StationResult | null => resultOf(id, asks);
  if (mode === 'single' && route.kind === 'sample') return s.find((x) => done(x) === null) ?? null;
  const mine = asks.filter((a) => a.route === r && counts(a) && s.includes(a.skill));
  const used = new Set(mine.map((a) => a.skill)).size;
  if (used >= MAX_STATIONS) return null;
  // 從第二站開始（只有一站發布時就是那一站）；暖身就不順的人從第一站開始。這條路線已經從別的站開始時，從那一站接。
  let at = mine.length > 0 ? s.indexOf(mine[0]!.skill) : shaky(asks) ? 0 : Math.min(1, s.length - 1);
  let dir = 0;
  while (at >= 0 && at < s.length) {
    const res = done(s[at]!);
    if (res === null) return s[at]!;
    // 會 → 往後；不會 → 往前。別條路線問過的站直接沿用結果。只往一個方向走，不來回。
    const step = res === 'known' ? 1 : -1;
    if (dir !== 0 && step !== dir) return null;
    dir = step;
    at += step;
  }
  return null;
}

/** 連續兩次「還沒學過」：換成最前面、還沒問過的站。 */
function easiest(routes: readonly CheckRoute[], asks: readonly CheckAsk[]): { skill: SkillId; route: number } | null {
  const asked = new Set(asks.filter(counts).map((a) => a.skill));
  for (const [route, r] of routes.entries()) {
    const skill = r.stations[0];
    const used = new Set(asks.filter((a) => a.route === route && a.role === 'station').map((a) => a.skill)).size;
    if (skill && !asked.has(skill) && used < MAX_STATIONS) return { skill, route };
  }
  return null;
}

/** 下一題；null＝做完了。 */
export function nextCheck(routes: readonly CheckRoute[], asks: readonly CheckAsk[], mode: CheckMode = 'main'): CheckPlanItem | null {
  if (routes.length === 0) return null;
  const max = mode === 'main' ? FOUNDATION_LIMITS.checkItems : SINGLE_MAX;
  if (asks.length >= max) return null;
  if (mode === 'main' && asks.length === 0) {
    const route = Math.max(0, routes.findIndex((r) => r.warmup !== undefined));
    return { skill: routes[route]!.warmup ?? routes[route]!.stations[0]!, route, level: 1, role: 'warmup', avoidFamily: null };
  }
  const stuck = asks.length >= 2 && asks.slice(-2).every((a) => a.answer === 'unknown');
  const station = (skill: SkillId, route: number): CheckPlanItem => {
    const first = asks.find((a) => a.skill === skill && counts(a));
    // 暖身就不順、或連兩題還沒學過的人：先出第 1 級，做對了再出第 2 級。
    const level = first ? (first.answer === 'right' ? 2 : 1) : shaky(asks) || (mode === 'main' && stuck) ? 1 : 2;
    return { skill, route, role: 'station', level, avoidFamily: first?.family ?? null };
  };
  const last = asks[asks.length - 1];
  // 這一站還沒問完，先問完。
  if (last && counts(last) && resultOf(last.skill, asks) === null) return station(last.skill, last.route);
  // 剩下的題數不夠問完一站，就不開新的一站。
  const room = asks.length + 2 <= max;
  if (mode === 'main' && stuck && room) {
    const e = easiest(routes, asks);
    if (e) return station(e.skill, e.route);
  }
  // 三條路線輪流：先問看過最少站的。
  const order = routes
    .map((r, i) => ({ r, i, n: new Set(asks.filter((a) => a.route === i && a.role === 'station').map((a) => a.skill)).size }))
    .sort((a, b) => a.n - b.n || a.i - b.i);
  if (room) for (const { r, i } of order) {
    const skill = nextStation(r, i, asks, mode);
    if (skill) return station(skill, i);
  }
  // 最後一題做錯：還有題數就補一題他做得出來的。
  if (last && last.role !== 'bonus' && last.answer !== 'right') {
    const can = asks.find((a) => a.answer === 'right' && a.role === 'station') ?? asks.find((a) => a.answer === 'right');
    if (can) return { skill: can.skill, route: can.route, level: 1, role: 'bonus', avoidFamily: null };
  }
  return null;
}

export interface CheckSummary {
  known: SkillId[];
  /** 往前推定、沒有直接問的。 */
  inferred: SkillId[];
  unsure: SkillId[];
  gap: SkillId[];
  /** 只有一個；全部都會時是 null。 */
  start: SkillId | null;
  all_known: boolean;
  none_right: boolean;
  /** 全部都會時，接著建議複習的單元。 */
  next_units: UnitRef[];
}
export function summarizeCheck(routes: readonly CheckRoute[], asks: readonly CheckAsk[], skills: ReadonlyMap<SkillId, CheckSkill>): CheckSummary {
  const out: CheckSummary = { known: [], inferred: [], unsure: [], gap: [], start: null, all_known: false, none_right: !asks.some((a) => a.answer === 'right'), next_units: [] };
  const asked = [...new Set(asks.filter((a) => a.role !== 'bonus').map((a) => a.skill))];
  const results = new Map(asked.map((id) => [id, resultOf(id, asks)]));
  for (const [id, r] of results) if (r) out[r].push(id);
  const inferred = new Set<SkillId>();
  for (const id of out.known) {
    const route = routes[asks.find((a) => a.skill === id)!.route]!;
    if (route.kind !== 'ladder') continue;
    let level: SkillId[] = [id];
    for (let step = 0; step < FOUNDATION_LIMITS.inferSteps; step++) {
      level = level.flatMap((x) => (skills.get(x)?.needs ?? []).filter((n) => skills.get(n)?.subject === skills.get(x)?.subject));
      // 直接問過的以直接問的為準。
      for (const n of level) if (!results.get(n)) inferred.add(n);
    }
  }
  out.inferred = [...inferred];
  const missing = [...out.gap, ...out.unsure];
  // 和今天這一輪同一套順序。先這一科自己的，再來才是共同能力（讀圖、讀表）。
  const own = missing.filter((id) => skills.get(id)?.subject !== 'common');
  out.start = startOrder(own.length > 0 ? own : missing, skills)[0] ?? null;
  out.all_known = out.known.length > 0 && missing.length === 0;
  if (out.all_known) out.next_units = [...new Set(routes.flatMap((r) => r.next_units))];
  return out;
}

/** 把結果寫進進度：推定的只補「還沒看」的，不改別的狀態。 */
export function applyCheck(rows: ReadonlyMap<SkillId, ProgressRow>, s: CheckSummary, clock: Clock): ProgressRow[] {
  const out: ProgressRow[] = [];
  const put = (id: SkillId, event: 'check_ok' | 'check_gap'): void => {
    const before = rows.get(id) ?? emptyRow(id);
    const after = applyEvent(before, event, clock);
    if (after !== before) out.push(after);
  };
  for (const id of s.known) put(id, 'check_ok');
  // 看狀態、不看有沒有這一列：暖身做對時已經留了一筆紀錄，但能力還是「還沒看」。
  for (const id of s.inferred) if (statusOf(rows.get(id)) === 'new') put(id, 'check_ok');
  for (const id of [...s.unsure, ...s.gap]) put(id, 'check_gap');
  return out;
}
