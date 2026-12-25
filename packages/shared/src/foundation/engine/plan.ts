/**
 * 今天這一輪（docs/design/foundation.md §8）：到期的先、主課一到兩段、剩下的位置拿去確認「先當作會」的。
 * 純函式：只排「做哪些能力」，題目在開始時才選好。
 */
import { FOUNDATION_LIMITS, OPENS_NEXT, type ProgressRow } from '../progress';
import type { FoundationSubject, SkillId } from '../ids';
import { addDays, daysBetween, stageInterval } from './schedule';
import { startOrder } from './order';
import { isKeepWarm } from './review';
import { FADED_FAMILY, statusOf, type Clock } from './status';

export interface PlanSkill {
  id: SkillId;
  subject: FoundationSubject;
  needs: readonly SkillId[];
  after?: readonly SkillId[] | undefined;
  tracks?: readonly ('a' | 'b')[] | undefined;
  /** 階段 1–3：沒有缺口時由淺到深。 */
  stage?: number | undefined;
  /** 內容檔的平均每題秒數。 */
  seconds: number;
  /** 對應單元近五年考過幾題。 */
  exam_count: number;
  /** 只有固定題的能力：練習題一共幾題。程式能出題的沒有這一欄。 */
  fixed?: number | undefined;
}
/** 固定題最近都做過了：再練也只是記答案，休息到舊題滿 21 天。 */
export function isResting(s: PlanSkill, row: ProgressRow | undefined, today: string): boolean {
  if (s.fixed === undefined || !row) return false;
  const recent = Object.values(row.seen_fixed).filter((d) => daysBetween(d, today) < FOUNDATION_LIMITS.reseeDays).length;
  return recent > s.fixed - 3;
}
export const PLAN_MINUTES = [5, 10, 15] as const;
export type PlanMinutes = (typeof PLAN_MINUTES)[number];
/** 最多幾個到期的能力（每個 2 題）、主課幾段。 */
const ROOM: Record<PlanMinutes, { due: number; lesson: number; spare: number }> = { 5: { due: 2, lesson: 1, spare: 1 }, 10: { due: 3, lesson: 1, spare: 1 }, 15: { due: 4, lesson: 2, spare: 2 } };
export const LESSON_ITEMS = 6;
export const SHORT_ITEMS = 3;
const LESSON_SECONDS = 150;

export type PlanBlock =
  /** 到期複習 2 題；warm＝保溫 1 題。 */
  | { kind: 'review'; skill: SkillId; warm: boolean }
  /** 今天會了的隔天：和別的能力混在一起，不寫是哪一個。partners 只是陪襯，也算練習。 */
  | { kind: 'mixed'; skills: SkillId[]; partners: SkillId[] }
  /** a 短課＋例題＋補一步；b 練習。short＝只練 3 題（5 分鐘又有到期的那天）。 */
  | { kind: 'lesson'; skill: SkillId; part: 'a' | 'b'; short?: true }
  /** 確認「先當作會」：2 題。 */
  | { kind: 'confirm'; skill: SkillId };
export interface DayPlan {
  blocks: PlanBlock[];
  /** 到期超過上限，今天不排主課。 */
  overloaded: boolean;
  /** 到期總數（含今天沒排進去的）。 */
  due: number;
  items: number;
  seconds: number;
}
export interface PlanInput {
  minutes: PlanMinutes;
  /** 選過的科目，照固定順序。 */
  subjects: readonly FoundationSubject[];
  skills: readonly PlanSkill[];
  rows: ReadonlyMap<SkillId, ProgressRow>;
  clock: Clock;
  /** 學生自己指定、或從考題加入的能力（新的在前）。 */
  picked?: readonly SkillId[] | undefined;
  track?: 'a' | 'b' | null | undefined;
  /** 這位學生每題的秒數；資料少於 10 題時是 null，改用內容檔的 1.3 倍。 */
  pace?: number | null | undefined;
}

/** 到期多久了 ÷ 這一格的間隔：1 天的格子晚 2 天，比 14 天的格子晚 5 天更急。 */
export function skillUrgency(row: ProgressRow, today: string): number {
  const late = daysBetween(row.core.due!, today);
  return (late + 1) / (row.core.phase === 'today' ? 1 : stageInterval(row.core.stage));
}
/** 到昨天為止連續練了幾天（今天不算）。 */
export function practiceStreak(row: ProgressRow | undefined, today: string): number {
  const days = new Set((row?.ev ?? []).filter((e) => e.source === 'practice' || e.source === 'mixed').map((e) => e.day));
  let n = 0;
  while (days.has(addDays(today, -1 - n))) n++;
  return n;
}
/** 看過短課、做過補一步，但還沒開始練習。 */
export function lessonHalf(row: ProgressRow | undefined): 'a' | 'b' {
  if (!row) return 'a';
  return row.core.phase === 'learning' && row.ev.some((e) => e.source === 'practice') ? 'b' : 'a';
}
export function dueSkills(rows: ReadonlyMap<SkillId, ProgressRow>, today: string, has: (id: SkillId) => boolean): SkillId[] {
  return [...rows.values()]
    .filter((r) => has(r.id) && (r.core.phase === 'solid' || r.core.phase === 'today') && r.core.due !== null && r.core.due <= today)
    .sort((a, b) => skillUrgency(b, today) - skillUrgency(a, today) || (a.id < b.id ? -1 : 1))
    .map((r) => r.id);
}

/** 今天可以學的：同學科先備都開放。 */
const canLearn = (s: PlanSkill, byId: ReadonlyMap<SkillId, PlanSkill>, rows: ReadonlyMap<SkillId, ProgressRow>): boolean =>
  s.needs.every((n) => {
    const need = byId.get(n);
    return !need || need.subject !== s.subject || OPENS_NEXT.includes(statusOf(rows.get(n)));
  });

export function chooseLesson(input: PlanInput, skip: ReadonlySet<SkillId> = new Set()): SkillId | null {
  const { rows, clock, subjects } = input;
  const today = clock.today;
  const byId = new Map(input.skills.map((s) => [s.id, s]));
  const mine = input.skills.filter((s) => subjects.includes(s.subject) && !skip.has(s.id) && (!s.tracks || !input.track || s.tracks.includes(input.track)));
  const status = (id: SkillId): ReturnType<typeof statusOf> => statusOf(rows.get(id));
  const tired = (id: SkillId): boolean => practiceStreak(rows.get(id), today) >= 2;
  const open = (s: PlanSkill): boolean => (status(s.id) === 'learning' || status(s.id) === 'ready') && !isResting(s, rows.get(s.id), today);
  const lastDay = (id: SkillId): string => (rows.get(id)?.ev ?? []).map((e) => e.day).sort().at(-1) ?? '';

  // 昨天只看了短課、還沒練的最優先。
  const half = mine.filter((s) => status(s.id) === 'learning' && !(rows.get(s.id)?.ev ?? []).some((e) => e.source === 'practice' && e.family !== FADED_FAMILY)).sort((a, b) => (lastDay(b.id) < lastDay(a.id) ? -1 : 1));
  if (half[0]) return half[0].id;
  // 學生自己指定的：不限選過的科目。
  for (const id of input.picked ?? []) {
    const s = byId.get(id);
    if (s && !skip.has(id) && !tired(id) && ['new', 'gap', 'assumed', 'confirmed', 'learning', 'ready'].includes(status(id))) return id;
  }
  const practised = (s: PlanSkill): string[] => (rows.get(s.id)?.ev ?? []).filter((e) => e.source === 'practice').map((e) => e.day);
  // 缺的能力：先備只是「還沒看」不擋——不然找起點說從這裡開始，隔一頁卻排別的。先備確定也不會時，先補那一個。
  const blocked = (s: PlanSkill): boolean => s.needs.some((n) => byId.get(n)?.subject === s.subject && ['gap', 'learning'].includes(status(n)));
  const newIn = (subject: string): SkillId | undefined => {
    const here = mine.filter((s) => s.subject === subject);
    const gaps = here.filter((s) => status(s.id) === 'gap' && !blocked(s)).map((s) => s.id);
    if (gaps.length > 0) return startOrder(gaps, byId)[0];
    // 沒有缺口：由淺到深，同一階段才看考得多不多。
    return here
      .map((s, order) => ({ s, order }))
      .filter(({ s }) => status(s.id) === 'new' && canLearn(s, byId, rows))
      .sort((a, b) => (a.s.stage ?? 1) - (b.s.stage ?? 1) || b.s.exam_count - a.s.exam_count || a.order - b.order)[0]?.s.id;
  };
  const ongoing = mine.filter((s) => open(s)).sort((a, b) => (lastDay(b.id) < lastDay(a.id) ? -1 : 1));
  // 同一科連學兩天、別科三天以上沒碰：換科。不然卡在一科的學生，另一科永遠輪不到。
  const recent = [addDays(today, -1), addDays(today, -2)].map((d) => new Set(input.skills.filter((s) => practised(s).includes(d)).map((s) => s.subject)));
  if (recent.every((set) => set.size === 1) && [...recent[0]!][0] === [...recent[1]!][0]) {
    const since = (subject: string): string => mine.filter((s) => s.subject === subject).flatMap(practised).sort().at(-1) ?? '';
    const waiting = subjects.filter((x) => since(x) < addDays(today, -2)).sort((a, b) => (since(a) < since(b) ? -1 : since(a) > since(b) ? 1 : 0));
    for (const subject of waiting) {
      // 正在學的最多 3 個，再多就先回去做完舊的。
      const id = ongoing.find((s) => s.subject === subject && !tired(s.id))?.id ?? (ongoing.length < 3 ? newIn(subject) : undefined);
      if (id) return id;
    }
  }
  const fresh = ongoing.find((s) => !tired(s.id));
  if (fresh) return fresh.id;
  // 連練兩天還沒到：第 3 天換它卡住的先備。
  for (const s of ongoing) {
    const need = s.needs.map((n) => byId.get(n)).find((n) => n && !skip.has(n.id) && ['new', 'gap', 'assumed'].includes(status(n.id)) && canLearn(n, byId, rows));
    if (need) return need.id;
  }
  // 換一科：有缺口的科目先；再來是最久沒練的；都沒練過時，剛找過起點的先（共同能力在各科後面）。
  const gapAt = (subject: string): number => Math.max(-1, ...mine.filter((s) => s.subject === subject && status(s.id) === 'gap').map((s) => rows.get(s.id)!.core.at));
  const lastPractice = (subject: string): string => mine.filter((s) => s.subject === subject).flatMap(practised).sort().at(-1) ?? '';
  const turn = subjects
    .map((subject, order) => ({ subject, order, gap: gapAt(subject), last: lastPractice(subject) }))
    .sort((a, b) => Number(b.gap >= 0) - Number(a.gap >= 0) || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0) || Number(a.subject === 'common') - Number(b.subject === 'common') || b.gap - a.gap || a.order - b.order);
  for (const { subject } of turn) {
    const id = newIn(subject);
    if (id) return id;
  }
  // 沒有別的可以學：連練第三天也比什麼都不做好。
  return ongoing[0]?.id ?? null;
}

/** 最近兩個有做題的日子都只有複習：再這樣下去學不到新的。 */
export function onlyReviewing(rows: ReadonlyMap<SkillId, ProgressRow>, today: string): boolean {
  const days = new Map<string, boolean>();
  for (const r of rows.values()) for (const e of r.ev) if (e.day < today && (e.source === 'practice' || e.source === 'mixed' || e.source === 'review')) days.set(e.day, (days.get(e.day) ?? false) || e.source === 'practice');
  const last = [...days.keys()].sort().slice(-2);
  return last.length === 2 && last.every((d) => !days.get(d));
}
const seconds = (input: PlanInput, s: PlanSkill | undefined, n: number): number => Math.round(n * (input.pace ?? (s?.seconds ?? 60) * 1.3));
/** 一塊大約幾秒。今天的複習把單元的題和這些放在一起排時間（docs/design/one-study.md §3.3）。 */
export function blockSeconds(input: PlanInput, b: PlanBlock): number {
  const of = (id: SkillId): PlanSkill | undefined => input.skills.find((s) => s.id === id);
  const n = blockItems(b);
  if (b.kind === 'mixed') return [...b.skills, ...b.partners].reduce((sum, id) => sum + seconds(input, of(id), n / (b.skills.length + b.partners.length)), 0);
  return seconds(input, of(b.skill), n) + (b.kind === 'lesson' && b.part === 'a' ? LESSON_SECONDS : 0);
}

export function planSession(input: PlanInput): DayPlan {
  const { rows, clock, minutes } = input;
  const room = ROOM[minutes];
  const byId = new Map(input.skills.map((s) => [s.id, s]));
  const due = dueSkills(rows, clock.today, (id) => byId.has(id));
  const warm = due.filter((id) => isKeepWarm(rows.get(id)!, clock.today));
  const must = due.filter((id) => !warm.includes(id));
  // 連兩次都只有複習：少複習一個，換一段短的新課。積了更多的時候不換，不然會越積越多。
  const full = minutes === 5 ? must.length >= room.due : must.length > room.due;
  const starved = full && must.length <= room.due + 1 && onlyReviewing(rows, clock.today);
  const now = must.slice(0, starved ? room.due - 1 : room.due);
  const overloaded = must.length > room.due && !starved;
  const blocks: PlanBlock[] = [];

  for (const id of now) if (rows.get(id)!.core.phase === 'solid') blocks.push({ kind: 'review', skill: id, warm: false });
  const again = now.filter((id) => rows.get(id)!.core.phase === 'today');
  for (let i = 0; i < again.length; i += 3) {
    const skills = again.slice(i, i + 3);
    blocks.push({ kind: 'mixed', skills, partners: skills.length > 1 ? [] : mixedPartners(skills[0]!, input) });
  }
  if (!overloaded) {
    const taken = new Set<SkillId>(now);
    // 10 分鐘而且沒有到期的：短課接著練習，不然只有 3 分鐘。
    const both = minutes === 10 && now.length === 0;
    // 5 分鐘：到期 2 個就排滿了；只有 1 個時排半段，不然每天都只有複習。
    // 三天內要複習的已經很多時不排，留給複習。
    const soon = dueSkills(rows, addDays(clock.today, 3), (id) => byId.has(id)).length;
    const short = starved || (minutes === 5 && now.length > 0);
    const parts = minutes === 5 && now.length > 0 && !starved && (now.length > 1 || soon > 2 * room.due) ? 0 : both ? 2 : short ? 1 : room.lesson;
    if (parts > 0) {
      const id = chooseLesson(input, taken);
      if (id) {
        taken.add(id);
        const part = lessonHalf(rows.get(id));
        blocks.push({ kind: 'lesson', skill: id, part, ...(short && part === 'b' && { short: true as const }) });
        if (parts === 2 && part === 'a') blocks.push({ kind: 'lesson', skill: id, part: 'b' });
        else if (parts === 2 && !both) {
          const more = chooseLesson(input, taken);
          if (more) {
            taken.add(more);
            blocks.push({ kind: 'lesson', skill: more, part: lessonHalf(rows.get(more)) });
          }
        }
      }
    }
    // 剩下的位置：確認「先當作會」的，再來才是保溫。
    let spare = room.due - now.length > 0 && !(short && taken.size > now.length) ? room.spare : 0;
    const assumed = input.skills.filter((s) => input.subjects.includes(s.subject) && !taken.has(s.id) && statusOf(rows.get(s.id)) === 'assumed');
    // 先確認學生現在正在用到的先備，再照順序。
    const active = new Set(blocks.flatMap((b) => (b.kind === 'lesson' ? (byId.get(b.skill)?.needs ?? []) : [])));
    for (const s of [...assumed].sort((a, b) => Number(active.has(b.id)) - Number(active.has(a.id)))) {
      if (spare === 0) break;
      blocks.push({ kind: 'confirm', skill: s.id });
      spare--;
    }
    for (const id of warm) {
      if (spare === 0) break;
      blocks.push({ kind: 'review', skill: id, warm: true });
      spare--;
    }
  }
  const sum = (of: (b: PlanBlock) => number): number => blocks.reduce((n, b) => n + of(b), 0);
  return { blocks, overloaded, due: due.length, items: sum(blockItems), seconds: sum((b) => blockSeconds(input, b)) };
}
/** 這一塊固定有幾題。複習兩題都錯時會多 1 題，不先算進來。 */
export function blockItems(b: PlanBlock): number {
  switch (b.kind) {
    case 'review':
      return b.warm ? 1 : 2;
    case 'mixed':
      return b.skills.length * 2 + b.partners.length;
    case 'lesson':
      return b.part === 'a' ? 1 : b.short ? SHORT_ITEMS : LESSON_ITEMS;
    case 'confirm':
      return 2;
  }
}
/** 只有一個能力要混合時，找同學科已經開放的能力來陪；沒有就找其他選過的科目。各出 1 題。 */
export function mixedPartners(id: SkillId, input: PlanInput): SkillId[] {
  const me = input.skills.find((s) => s.id === id);
  if (!me) return [];
  const ok = input.skills.filter((s) => s.id !== id && OPENS_NEXT.includes(statusOf(input.rows.get(s.id))));
  const close = (s: PlanSkill): number => (me.needs.includes(s.id) || (me.after ?? []).includes(s.id) || s.needs.includes(id) ? 0 : s.subject === me.subject ? 1 : input.subjects.includes(s.subject) ? 2 : 9);
  return ok
    .filter((s) => close(s) < 9)
    .sort((a, b) => close(a) - close(b))
    .slice(0, 1)
    .map((s) => s.id);
}
