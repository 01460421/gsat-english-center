/** 今天的複習裡基礎能力的那幾段：有哪些可以排、做到哪裡、收尾說哪一件事。排時間與先後在 study/today.ts，全站只有那一份每日清單。 */
import type { TutorDailyMinutes } from '@gsat/shared';
import type { FoundationSubject, ProgressRow, SkillId, SkillStatus } from '@gsat/shared/foundation';
import { FOUNDATION_SUBJECTS } from '@gsat/shared/foundation';
import { blockItems, blockSeconds, chooseLesson, drillOf, dueSkills, isKeepWarm, lessonHalf, mixedPartners, onlyReviewing, skillUrgency, statusOf, type PlanBlock, type PlanInput } from '@gsat/shared/foundation/engine';
import { examOf, type ExamDates } from '../study/examDate';
import { prefsOf, recordsNow } from '../tutor/store';
import type { SkillMap } from './data';
import { dueNow, dueRows, dueView } from './due';
import { clockNow, foundationState, newSeed, pace, type BlockStage, type DaySession, type FoundationState } from './store';
import { studyPrefs } from './tutorStore';

/** 選過而且有內容的科目，照固定順序。共用的「讀題與資料」跟著任何一科走。 */
export function activeSubjects(map: SkillMap, picked: readonly FoundationSubject[]): FoundationSubject[] {
  const have = new Set(map.index.subjects.map((s) => s.subject));
  const mine = FOUNDATION_SUBJECTS.filter((s) => picked.includes(s) && have.has(s));
  return mine.length > 0 && have.has('common') && !mine.includes('common') ? [...mine, 'common'] : mine;
}
const planInput = (map: SkillMap, state: FoundationState, rows: FoundationState['rows'], minutes: number): PlanInput => ({
  // 只有 planSession 看這一欄；這裡用的函式不看。
  minutes: minutes <= 5 ? 5 : minutes <= 10 ? 10 : 15,
  subjects: activeSubjects(map, state.prefs.subjects),
  skills: map.plan,
  rows,
  clock: clockNow(),
  picked: state.prefs.picked,
  track: studyPrefs().track,
  pace: pace(),
});

// ───────────────────────── 今天的複習要用的（docs/design/one-study.md §3.3） ─────────────────────────

/** 今天該複習的一個能力。secs 照單獨做算，合成混合練習只會更短。 */
export interface DueSkill {
  id: SkillId;
  urgency: number;
  secs: number;
}
/** 到期的做完、還有時間才做的一段。 */
export interface FreshSkill {
  kind: 'lesson' | 'confirm' | 'warm';
  block: PlanBlock;
  secs: number;
}
export interface SkillSource {
  due: DueSkill[];
  /** 選好到期的那幾個之後，剩下的時間可以做什麼。沒選過科目的人是空的：不替他塞新東西。 */
  fresh: (taken: ReadonlySet<SkillId>) => FreshSkill[];
  /** 連兩天只有複習時，拿掉一筆換這一段短的新課；不需要換是 null。 */
  instead: FreshSkill | null;
  /** 選好的能力合成段落：熟了的各一段，剛過隔天的每三個混在一起。 */
  blocks: (ids: readonly SkillId[]) => PlanBlock[];
}
const LESSONS_MAX = 2;
const EXTRAS_MAX = 2;

export function skillSource(map: SkillMap, state: FoundationState, minutes: number, exam: ExamDates | null): SkillSource {
  const { today } = clockNow();
  const rows = dueRows(state.rows, today, exam);
  const input = planInput(map, state, rows, minutes);
  const secs = (b: PlanBlock): number => blockSeconds(input, b);
  const has = (id: SkillId): boolean => map.skills.has(id);
  const mixed = (skills: SkillId[]): PlanBlock => ({ kind: 'mixed', skills, partners: skills.length > 1 ? [] : mixedPartners(skills[0]!, input) });
  const alone = (id: SkillId): PlanBlock => (rows.get(id)!.core.phase === 'today' ? mixed([id]) : { kind: 'review', skill: id, warm: false });
  const lesson = (id: SkillId, part: 'a' | 'b', short = false): FreshSkill => {
    const block: PlanBlock = { kind: 'lesson', skill: id, part, ...(short && part === 'b' && { short: true as const }) };
    return { kind: 'lesson', block, secs: secs(block) };
  };
  const due = dueNow(rows, today, has);
  const chosen = input.subjects.length > 0;
  const swap = chosen && onlyReviewing(rows, today) ? chooseLesson(input, new Set(due)) : null;
  return {
    due: due.map((id) => ({ id, urgency: skillUrgency(rows.get(id)!, today), secs: secs(alone(id)) })),
    blocks: (ids) => {
      const again = ids.filter((id) => rows.get(id)!.core.phase === 'today');
      const groups = Array.from({ length: Math.ceil(again.length / 3) }, (_, i) => mixed(again.slice(i * 3, i * 3 + 3)));
      return [...ids.filter((id) => !again.includes(id)).map(alone), ...groups];
    },
    fresh: (taken) => {
      if (!chosen) return [];
      const skip = new Set(taken);
      const lessons: FreshSkill[] = [];
      while (lessons.length < LESSONS_MAX) {
        const id = chooseLesson(input, skip);
        if (!id) break;
        skip.add(id);
        const part = lessonHalf(rows.get(id));
        lessons.push(lesson(id, part));
        // 看完短課接著練，不然只有三分鐘。
        if (part === 'a' && lessons.length < LESSONS_MAX) lessons.push(lesson(id, 'b'));
      }
      // 後面的題做對、還沒直接考過的抽兩題確認：現在正在用到的先備先。
      const active = new Set(lessons.flatMap((f) => (f.block.kind === 'lesson' ? (map.skills.get(f.block.skill)?.needs ?? []) : [])));
      const confirm = input.skills
        .filter((s) => input.subjects.includes(s.subject) && !skip.has(s.id) && statusOf(rows.get(s.id)) === 'assumed')
        .sort((a, b) => Number(active.has(b.id)) - Number(active.has(a.id)))
        .slice(0, EXTRAS_MAX)
        .map((s): FreshSkill => ({ kind: 'confirm', block: { kind: 'confirm', skill: s.id }, secs: secs({ kind: 'confirm', skill: s.id }) }));
      const warm = dueSkills(rows, today, has)
        .filter((id) => !due.includes(id) && !skip.has(id))
        .slice(0, EXTRAS_MAX)
        .map((id): FreshSkill => ({ kind: 'warm', block: { kind: 'review', skill: id, warm: true }, secs: secs({ kind: 'review', skill: id, warm: true }) }));
      return [...lessons, ...confirm, ...warm];
    },
    instead: swap ? lesson(swap, lessonHalf(rows.get(swap)), true) : null,
  };
}

// ───────────────────────── 做這幾段 ─────────────────────────

const firstStage = (b: PlanBlock): BlockStage => (b.kind === 'lesson' && b.part === 'a' ? 'lesson' : 'drill');
/** 這一塊用到的能力：開始前先下載。 */
export const skillsOf = (b: PlanBlock): SkillId[] => (b.kind === 'mixed' ? [...b.skills, ...b.partners] : [b.skill]);

/** 存著的那幾段看得懂嗎（gsat-study-today:v1 的 skillBlocks）；能力已經拿掉的那一段不要。 */
export const knownBlocks = (list: readonly unknown[], map: SkillMap): PlanBlock[] =>
  list.filter((v): v is PlanBlock => {
    const b = v as PlanBlock | null;
    if (typeof b !== 'object' || b === null) return false;
    if (b.kind === 'mixed' ? !Array.isArray(b.skills) || !Array.isArray(b.partners) || b.skills.length === 0 : !['review', 'lesson', 'confirm'].includes(b.kind) || typeof b.skill !== 'string') return false;
    return skillsOf(b).every((id) => map.skills.has(id));
  });

/** 開始做：別的分頁剛做完、不再到期的不排；都不用做是 null。 */
export function newSession(list: readonly PlanBlock[], minutes: TutorDailyMinutes): DaySession | null {
  const { rows } = foundationState();
  const { today } = clockNow();
  const blocks = list.filter((b) => stillDue(b, today));
  const first = blocks[0];
  if (!first) return null;
  const before: Record<string, string> = {};
  for (const b of blocks) for (const id of skillsOf(b)) before[id] = statusOf(rows.get(id));
  return { day: today, minutes, blocks, at: 0, stage: firstStage(first), drill: firstStage(first) === 'drill' ? drillOf(first, newSeed(), rows) : null, done: [], before, total: blocks.reduce((n, b) => n + blockItems(b), 0) };
}
/** 做到一半的找起點留幾天。 */
export const KEEP_CHECK_DAYS = 7;
/** 今天的、還沒做完的那幾段；昨天的不接，重新排。 */
export const liveSession = (s: DaySession | null, today: string): DaySession | null => (s && s.day === today && s.at < s.blocks.length ? s : null);

/** 這一塊還要不要做：別的裝置或「連帶確認」已經處理過的複習就跳過。 */
function stillDue(b: PlanBlock, today: string): boolean {
  const { rows } = foundationState();
  const exam = examOf(prefsOf(recordsNow()), today);
  const row = (id: SkillId): ProgressRow | undefined => {
    const r = rows.get(id);
    return r && dueView(r, today, exam);
  };
  const due = (id: SkillId): boolean => {
    const d = row(id)?.core.due;
    return d !== undefined && d !== null && d <= today;
  };
  if (b.kind === 'review') return due(b.skill) && (!b.warm || isKeepWarm(row(b.skill)!, today));
  if (b.kind === 'confirm') return statusOf(rows.get(b.skill)) === 'assumed';
  if (b.kind === 'mixed') return b.skills.some(due);
  return true;
}
/** 下一塊；全部做完時 at＝blocks.length。 */
export function nextBlock(s: DaySession): DaySession {
  let at = s.at + 1;
  let total = s.total;
  while (at < s.blocks.length && !stillDue(s.blocks[at]!, s.day)) {
    total -= blockItems(s.blocks[at]!);
    at++;
  }
  const b = s.blocks[at];
  if (!b) return { ...s, at: s.blocks.length, stage: 'done', drill: null, total };
  return { ...s, at, stage: firstStage(b), drill: firstStage(b) === 'drill' ? drillOf(b, newSeed(), foundationState().rows) : null, total };
}

export interface DaySummary {
  /** 狀態往前走的能力。 */
  up: Array<{ id: SkillId; status: SkillStatus }>;
  answered: number;
  self: number;
  hinted: number;
}
const ORDER: readonly SkillStatus[] = ['new', 'gap', 'assumed', 'learning', 'ready', 'confirmed', 'today', 'solid', 'precram', 'kept'];
export function summarizeDay(s: DaySession, rows: FoundationState['rows']): DaySummary {
  const up = Object.entries(s.before).flatMap(([id, was]) => {
    const now = statusOf(rows.get(id as SkillId));
    return ORDER.indexOf(now) > ORDER.indexOf(was as SkillStatus) && ORDER.indexOf(now) >= ORDER.indexOf('ready') ? [{ id: id as SkillId, status: now }] : [];
  });
  up.sort((a, b) => ORDER.indexOf(b.status) - ORDER.indexOf(a.status));
  return { up, answered: s.done.length, self: s.done.filter((t) => t.correct && t.hints === 0).length, hinted: s.done.filter((t) => t.correct && t.hints > 0).length };
}
export function blockTitle(b: PlanBlock, map: SkillMap): string {
  const name = (id: SkillId): string => map.skills.get(id)?.name ?? '';
  switch (b.kind) {
    case 'review':
      return `複習「${name(b.skill)}」`;
    case 'mixed':
      return '混合練習';
    case 'confirm':
      return `確認「${name(b.skill)}」`;
    case 'lesson':
      return b.part === 'a' ? `學「${name(b.skill)}」` : `練習「${name(b.skill)}」`;
  }
}
