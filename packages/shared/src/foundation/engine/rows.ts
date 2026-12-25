/** 進度的檢查：瀏覽器儲存、匯入檔與 API 都走同一支。壞的那一筆丟掉，其他照用。 */
import { addDays } from '../../assist-report';
import { isFoundationSubject, isSkillId, ITEM_LEVELS, parseItemRef, type FoundationSubject, type ItemLevel, type ItemRef, type SkillId } from '../ids';
import { CORE_PHASES, FOUNDATION_LIMITS, type CorePhase, type Evidence, type EvidenceSource, type ProgressCore, type ProgressRow } from '../progress';
import { PLAN_MINUTES, type PlanMinutes } from './plan';

const SOURCES: readonly EvidenceSource[] = ['check', 'practice', 'mixed', 'review', 'fix'];
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** 真的存在的日期（2026-02-30 不算）。 */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v && addDays(v, 0) === v;
}
/** 毫秒：2026 年到 2100 年。 */
const isAt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < 4_102_444_800_000;
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

export function cleanEvidence(v: unknown): Evidence | null {
  const o = obj(v);
  if (!o) return null;
  const { eid, at, day, ref, family, level, correct, hints, first, source } = o;
  if (typeof eid !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(eid) || !isAt(at) || !isDay(day)) return null;
  if (ref !== null && !parseItemRef(ref)) return null;
  if (typeof family !== 'string' || !/^[a-z][a-z0-9-]{1,23}$/.test(family) || !ITEM_LEVELS.includes(level as ItemLevel)) return null;
  if (typeof correct !== 'boolean' || typeof first !== 'boolean' || !int(hints, 0, 9) || !SOURCES.includes(source as EvidenceSource)) return null;
  return { eid, at, day, ref: ref as ItemRef | null, family, level: level as ItemLevel, correct, hints, first, source: source as EvidenceSource };
}
export function cleanCore(v: unknown): ProgressCore | null {
  const o = obj(v);
  if (!o) return null;
  const { cycle, phase, check, stage, due, solid_day, at } = o;
  if (!int(cycle, 0, 9999) || !CORE_PHASES.includes(phase as CorePhase) || !int(stage, 0, 4) || !isAt(at)) return null;
  if (check !== null && check !== 'assumed' && check !== 'confirmed' && check !== 'gap') return null;
  if ((due !== null && !isDay(due)) || (solid_day !== null && !isDay(solid_day))) return null;
  if (phase === 'solid' && solid_day === null) return null;
  return { cycle, phase: phase as CorePhase, check, stage, due, solid_day, at };
}
export function cleanRow(v: unknown): ProgressRow | null {
  const o = obj(v);
  if (!o || !isSkillId(o['id'])) return null;
  const core = cleanCore(o['core']);
  if (!core || !isAt(o['updated_at'])) return null;
  const id: SkillId = o['id'];
  const ev = (Array.isArray(o['ev']) ? o['ev'] : [])
    .slice(0, 64)
    .map(cleanEvidence)
    .filter((e): e is Evidence => e !== null && (e.ref === null || parseItemRef(e.ref)!.skill === id));
  const seen: Record<string, string> = {};
  for (const [no, day] of Object.entries(obj(o['seen_fixed']) ?? {})) if (/^[1-9]\d{0,2}$/.test(no) && isDay(day) && Object.keys(seen).length < 80) seen[no] = day;
  const uniq = [...new Map(ev.map((e) => [e.eid, e])).values()].sort((a, b) => b.at - a.at || (a.eid < b.eid ? -1 : 1)).slice(0, FOUNDATION_LIMITS.evidenceKept);
  return { id, core, ev: uniq, seen_fixed: seen, updated_at: o['updated_at'] };
}

export interface FoundationPrefs {
  /** 選過的科目。 */
  subjects: FoundationSubject[];
  minutes: PlanMinutes;
  /** 問過「你哪一年考」（答案存在家教的偏好，這裡只記問過）。 */
  asked_exam: boolean;
  /** 自己指定、或從考題加入的能力，新的在前，最多 5 個。 */
  picked: SkillId[];
  updated_at: number;
}
export const DEFAULT_PREFS: FoundationPrefs = { subjects: [], minutes: 10, asked_exam: false, picked: [], updated_at: 0 };
export function cleanPrefs(v: unknown): FoundationPrefs | null {
  const o = obj(v);
  if (!o) return null;
  const subjects = Array.isArray(o['subjects']) ? [...new Set(o['subjects'].filter(isFoundationSubject))] : [];
  const minutes = PLAN_MINUTES.includes(o['minutes'] as PlanMinutes) ? (o['minutes'] as PlanMinutes) : DEFAULT_PREFS.minutes;
  const picked = Array.isArray(o['picked']) ? [...new Set(o['picked'].filter(isSkillId))].slice(0, 5) : [];
  return { subjects, minutes, asked_exam: o['asked_exam'] === true, picked, updated_at: isAt(o['updated_at']) ? o['updated_at'] : 0 };
}
/** 兩台裝置的偏好：取新的那一份；時間一樣時用內容排，結果和先後無關。 */
export function mergePrefs(a: FoundationPrefs, b: FoundationPrefs): FoundationPrefs {
  if (a.updated_at !== b.updated_at) return a.updated_at > b.updated_at ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}
