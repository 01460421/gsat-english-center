/**
 * 讀書計畫（docs/design/tutor.md §7.2）：固定規則，同樣的輸入一定得到同樣的計畫。純函式。
 * 沒做完的不累積：「重新安排」就是用今天再算一次。
 */
import {
  TUTOR_LIMITS,
  TUTOR_SUBJECTS,
  tutorUnitKey,
  type TutorCatalog,
  type TutorPlan,
  type TutorPlanInput,
  type TutorPlanTask,
  type TutorPlanTaskKind,
  type TutorSubject,
  type TutorUnitRef,
  type TutorUnitStatus,
} from '@gsat/shared';
import { addDays, daysBetween, weekdayOf } from './day';

/** 計畫要的一個單元。subject 是學生看到的科目，ref 是紀錄用的（數B 共用單元的 ref.subject 是 ma）。 */
export interface PlanUnit {
  subject: TutorSubject;
  ref: TutorUnitRef;
  name: string;
  exam_count: number;
  status: TutorUnitStatus;
  /** 前面要不要先補一次基礎能力（基礎能力頁上線前一律 false）。 */
  foundation: boolean;
}
export function planUnits(catalog: TutorCatalog, subjects: readonly TutorSubject[], statusOf: (u: TutorUnitRef) => TutorUnitStatus): PlanUnit[] {
  const seen = new Set<string>();
  const out: PlanUnit[] = [];
  for (const s of catalog.subjects) {
    if (!subjects.includes(s.subject)) continue;
    for (const u of s.units) {
      const ref = { subject: u.home ?? s.subject, unit: u.code };
      // 數A、數B 都選時，共用的單元只排一次。
      if (!u.ready || seen.has(tutorUnitKey(ref))) continue;
      seen.add(tutorUnitKey(ref));
      out.push({ subject: s.subject, ref, name: u.name, exam_count: u.exam_count, status: statusOf(ref), foundation: false });
    }
  }
  return out;
}

const NEED: Readonly<Record<TutorUnitStatus, number>> = { new: 1, learning: 0.8, solid: 0.3, kept: 0 };
/** 考得多 × 還不會；沒有考題統計的科目當成考過 1 題，照單元順序。 */
export const unitWeight = (u: Pick<PlanUnit, 'exam_count' | 'status'>): number => Math.max(1, u.exam_count) * NEED[u.status];

/** 指定的先；其餘照權重，各科輪流。記牢了的不排。 */
export function orderUnits(units: readonly PlanUnit[], input: Pick<TutorPlanInput, 'subjects' | 'units'>): PlanUnit[] {
  const wanted = input.units.map((w) => units.find((u) => tutorUnitKey(u.ref) === tutorUnitKey(w))).filter((u) => u !== undefined);
  const queues = input.subjects.map((s) => units.filter((u) => u.subject === s && !wanted.includes(u) && unitWeight(u) > 0).sort((a, b) => unitWeight(b) - unitWeight(a)));
  const out = [...wanted];
  while (queues.some((q) => q.length > 0)) for (const q of queues) if (q.length > 0) out.push(q.shift()!);
  return out;
}
/** 「近五年約考 11 題，你還沒學」 */
export function unitReason(u: Pick<PlanUnit, 'exam_count' | 'status'>, wanted = false): string {
  const state = { new: '你還沒學', learning: '你學到一半', solid: '再確認一次', kept: '已經記牢' }[u.status];
  if (wanted) return `你指定先排，${state}`;
  return u.exam_count > 0 ? `近五年約考 ${u.exam_count} 題，${state}` : state;
}

/** 各種項目幾分鐘（設計值）。 */
export const TASK_MINUTES = { review: 10, foundation: 10, mixed: 15, words: 5, writing: 30, paper_review: 25, paper: 100 } as const;
const learnMinutes = (s: TutorSubject): number => (['math', 'science'].includes(TUTOR_SUBJECTS[s].family) ? 20 : 15);
const PRACTICE_MINUTES = 15;
/** 一天最多開幾個新單元。 */
const LEARN_MAX = 3;
/** 站上有整份歷屆卷可以做的科目。 */
export const PAPER_SUBJECTS: readonly TutorSubject[] = ['en', 'ma', 'mb', 'so'];
const TASKS_MAX = 8;
/** 練習與複習最多可以加長到幾分鐘（把當天剩的時間用完）。 */
const PRACTICE_LONG = 30;
const REVIEW_LONG = 20;
/** 每天讀不到一小時的，整份考卷分幾天做完；一小時以上的照考試時間一次做完。 */
export const WHOLE_PAPER_MINUTES = 60;
/** 整份考卷分成幾段、幾週做一份：每段不超過一天的時間，考卷最多用掉三分之一左右的讀書時間。 */
export function paperRhythm(minutes: number): { parts: number; part: number; weeks: number } {
  if (minutes >= WHOLE_PAPER_MINUTES) return { parts: 1, part: TASK_MINUTES.paper, weeks: 1 };
  const parts = Math.ceil(TASK_MINUTES.paper / minutes);
  return { parts, part: Math.ceil(TASK_MINUTES.paper / parts / 5) * 5, weeks: Math.ceil(TASK_MINUTES.paper / (minutes * 7 * 0.35)) };
}

export function buildPlan(input: TutorPlanInput, today: string, units: readonly PlanUnit[]): TutorPlan {
  const left = daysBetween(today, input.exam_date);
  const count = Math.min(TUTOR_LIMITS.planDays, Math.max(0, left));
  const queue = orderUnits(units, input);
  const papers = PAPER_SUBJECTS.filter((s) => input.subjects.includes(s));
  const writers = input.subjects.filter((s) => s === 'en' || s === 'zw');
  const known = units.filter((u) => u.status !== 'new').length;

  let next = 0;
  let learned = 0;
  let paperNo = 0;
  let writeNo = 0;
  let sinceMixed = 0;
  let study = 0;
  let owedPaper: TutorSubject | null = null;
  const rhythm = paperRhythm(input.minutes);
  /** 做到一半的考卷。 */
  let openPaper: { subject: TutorSubject; left: number } | null = null;
  let paperDays = 0;
  let lastWriting: string | null = null;
  /** 學過、下一個讀書日要練習的。 */
  let owed: PlanUnit[] = [];
  let foundationDone: PlanUnit | null = null;

  const days: TutorPlan['days'] = [];
  for (let i = 0; i < count; i += 1) {
    const date = addDays(today, i);
    const tasks: TutorPlanTask[] = [];
    const add = (kind: TutorPlanTaskKind, minutes: number, subject: TutorSubject | null = null, unit: TutorUnitRef | null = null): void => {
      tasks.push({ id: `${date}.${tasks.length + 1}`, kind, subject, unit, minutes, done: false });
    };
    days.push({ date, tasks });
    const weekday = weekdayOf(date);
    if (input.rest_days.includes(weekday)) continue;
    const toExam = left - i;
    const ending = toExam <= 3;
    // 考前三天只複習：到那之前做不完的考卷不開始。
    if (papers.length > 0 && input.paper_day === weekday) {
      const due = paperDays % rhythm.weeks === 0;
      paperDays += 1;
      if (due && !openPaper && toExam - rhythm.parts > 3 - (rhythm.parts === 1 ? 1 : 0)) {
        const s = papers[paperNo % papers.length]!;
        paperNo += 1;
        if (rhythm.parts === 1) {
          owedPaper = s;
          add('paper', TASK_MINUTES.paper, s);
          continue;
        }
        openPaper = { subject: s, left: rhythm.parts };
      }
    }
    study += 1;
    let free: number = input.minutes;
    const put = (kind: TutorPlanTaskKind, minutes: number, subject?: TutorSubject | null, unit?: TutorUnitRef | null): boolean => {
      if (free < minutes || tasks.length >= TASKS_MAX) return false;
      add(kind, minutes, subject ?? null, unit ?? null);
      free -= minutes;
      return true;
    };
    if (openPaper && !ending) {
      put('paper', rhythm.part, openPaper.subject);
      openPaper.left -= 1;
      if (openPaper.left === 0) {
        owedPaper = openPaper.subject;
        openPaper = null;
      }
      // 剩的時間只複習；新單元等考卷做完。
      put('review', TASK_MINUTES.review);
      continue;
    }
    // 每天只有 20 分鐘時，複習和其他項目隔天輪流；檢討考卷的那一天先檢討。
    if (owedPaper && !ending) {
      put('paper_review', Math.min(TASK_MINUTES.paper_review, free), owedPaper);
      owedPaper = null;
    }
    const alternate = input.minutes === 20 && !ending;
    if (!alternate || study % 2 === 1) put('review', TASK_MINUTES.review);
    if (ending) {
      put('mixed', TASK_MINUTES.mixed);
      if (input.subjects.includes('en')) put('words', TASK_MINUTES.words);
      continue;
    }

    const practices = owed;
    owed = [];
    for (const u of practices) if (!put('practice', PRACTICE_MINUTES, u.subject, u.ref)) owed.push(u);
    const learn = (): boolean => {
      const u = queue[next];
      if (!u || owed.length > 0) return false;
      const mins = learnMinutes(u.subject);
      if (u.foundation && foundationDone !== u) {
        if (!put('foundation', TASK_MINUTES.foundation, u.subject, u.ref)) return false;
        foundationDone = u;
      }
      if (!put('learn', mins, u.subject, u.ref)) return false;
      next += 1;
      learned += 1;
      owed.push(u);
      return true;
    };
    // 一週一篇寫作：先排，不然每天都被新單元佔滿。第一天留給第一課。
    if (writers.length > 0 && daysBetween(lastWriting ?? addDays(today, -5), date) >= 7 && put('writing', TASK_MINUTES.writing, writers[writeNo % writers.length]!)) {
      lastWriting = date;
      writeNo += 1;
    }
    // 一課新的、當週該做的幾樣，剩下的時間再多開一課。同一天開的課都留到下一個讀書日練習。
    const before = owed.length;
    learn();
    sinceMixed += 1;
    if (known + learned >= 3 && sinceMixed >= 3 && put('mixed', TASK_MINUTES.mixed)) sinceMixed = 0;
    if (input.subjects.includes('en') && input.minutes >= 30) put('words', TASK_MINUTES.words);
    // 第二、第三課要留得出下一次的練習時間：這幾課的練習加複習也放得下才開。
    for (let n = 2; n <= LEARN_MAX && owed.length === before + n - 1; n += 1) {
      if (TASK_MINUTES.review + PRACTICE_MINUTES * n > input.minutes) break;
      const fresh: PlanUnit[] = owed;
      owed = [];
      learn();
      owed = [...fresh, ...owed];
    }
    // 還有剩：練習做久一點，再來是複習；選了幾分鐘就排幾分鐘。
    for (const [kind, max] of [['practice', PRACTICE_LONG], ['review', REVIEW_LONG]] as const) {
      for (const t of tasks) {
        if (t.kind !== kind) continue;
        const more = Math.min(max - t.minutes, Math.floor(free / 5) * 5);
        if (more <= 0) continue;
        t.minutes += more;
        free -= more;
      }
    }
  }
  return { input, days, left_out: queue.slice(next).map((u) => u.ref).slice(0, 200) };
}

/** 上完課、做完複習時自動打勾：今天的同一種、同一個單元。 */
export function markDone(plan: TutorPlan, today: string, kind: TutorPlanTaskKind, unit: TutorUnitRef | null): TutorPlan | null {
  let hit = false;
  const days = plan.days.map((d) =>
    d.date !== today ? d : {
      ...d,
      tasks: d.tasks.map((t) => {
        if (hit || t.done || t.kind !== kind || (unit && (!t.unit || tutorUnitKey(t.unit) !== tutorUnitKey(unit)))) return t;
        hit = true;
        return { ...t, done: true };
      }),
    },
  );
  return hit ? { ...plan, days } : null;
}
export const toggleTask = (plan: TutorPlan, id: string): TutorPlan => ({ ...plan, days: plan.days.map((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) })) });
