/**
 * AI 家教（docs/design/tutor.md）：單元課、複習、讀書計畫的規則與紀錄格式，網站與 Worker 共用。
 *
 * 上課、出題、批改、提示、排複習、排計畫全部在瀏覽器裡用站內寫好的內容完成：不登入、不呼叫 AI、斷線也能接著做。
 * 進度是一筆一筆的 TutorRecord，先存這台裝置；學生打開同步後才上傳（同一格式，伺服器只檢查與合併，不重算對錯，
 * 因為進度只影響學生自己的練習）。紀錄只有代號、作答與對錯：不存題目文字，也不存學生打的字。
 */
import { ASSIST_STANDARD_LEVELS } from './assist-report';
import { cleanNote, dropNoteUntil, mergeNotes, noteStarted, sameNote, type TutorUnitNote } from './notes';
import type { Tier } from './tiers';
import {
  cleanTutorAnswer,
  isTutorMistakeKind,
  isTutorRef,
  isTutorSubject,
  isTutorUnitRef,
  parseTutorUnitKey,
  TUTOR_RESULTS,
  type TutorAnswer,
  type TutorMistake,
  type TutorRef,
  type TutorResult,
  type TutorSubject,
  type TutorUnitRef,
} from './tutor-items';

export const TUTOR_LIMITS = {
  /** 可以自動批改的基礎題少於這個數就上短版課：重點、例題、快速自測，沒有「先做」與「練習」。 */
  fullLessonBasic: 3,
  practiceMax: 5,
  /** 練習自己做對幾題就可以整理（而且碰過兩個技能）。 */
  practiceGoal: 3,
  hintsPerItem: 3,
  /** 一題最多作答幾次；第二次還錯就看答案。 */
  tries: 2,
  /** 整理步驟的快速自測題數。 */
  recall: 3,
  /** 紀錄上限：一筆課最多留幾題（只做難題可以一直加，超過丟最舊的）。 */
  lessonItems: 30,
  /** 另外記著「這堂課出過」的題最多幾個。 */
  lessonShown: 60,
  records: { lesson: 200, item: 1000, unit: 200, note: 200, plan: 1, prefs: 1, reset: 1 },
  /** 一次複習預設幾分鐘；做完可以再加一輪。 */
  reviewMinutes: 10,
  planDays: 28,
  planUnits: 30,
  /** 計畫裡「先加強哪幾科」最多幾科。 */
  planFocus: 3,
  /** 同步：一次最多上傳幾筆、一頁最多拿幾筆。 */
  syncBatch: 100,
  syncPage: 200,
} as const;

// ───────────────────────── 提示與計分 ─────────────────────────

export const TUTOR_HINT_LABELS = ['提示一：看哪裡', '提示二：用什麼判斷', '提示三：先做哪一步'] as const;

/** 練習、複習時的一題做得怎麼樣：pass 第一次就自己做對；half 看過提示、第二次才對、多選部分對，或說是用猜的；fail 其他。 */
export type TutorScore = 'pass' | 'half' | 'fail';
export function scoreAttempt(a: Pick<TutorAttempt, 'result' | 'tries' | 'hints' | 'guess'>): TutorScore {
  if (a.result === 'correct') return a.hints > 0 || a.tries > 1 || a.guess ? 'half' : 'pass';
  return a.result === 'partial' ? 'half' : 'fail';
}

// ───────────────────────── 單元課 ─────────────────────────

export const TUTOR_LESSON_STEPS = ['check', 'explain', 'example', 'practice', 'recall', 'done'] as const;
export type TutorLessonStep = (typeof TUTOR_LESSON_STEPS)[number];
export const TUTOR_STEP_LABELS: Record<TutorLessonStep, string> = {
  check: '先試兩題',
  explain: '講重點',
  example: '看一題怎麼解',
  practice: '自己練習',
  recall: '想一想',
  done: '下一步',
};
/** full 從頭學；practice 直接練；hard 只做難題（從頂標題開始，做滿 5 題，可以一直加）。 */
export const TUTOR_LESSON_MODES = ['full', 'practice', 'hard'] as const;
export type TutorLessonMode = (typeof TUTOR_LESSON_MODES)[number];
export const TUTOR_MODE_LABELS: Record<TutorLessonMode, string> = { full: '從頭學', practice: '直接練', hard: '只做難題' };

export const TUTOR_LEVELS = ['start', 'middle', 'strong'] as const;
export type TutorLevel = (typeof TUTOR_LEVELS)[number];

export interface LessonCheck {
  tier: Tier;
  score: TutorScore;
}
/**
 * 先試的下一題要出哪一級；null＝試完了。第一題一定是基礎題，讓每個人都有機會先做對一題：
 * 對→進階；錯→換一個技能的基礎題；連兩題不會就停，不再考。第一題沒過、第二題過了才加第三題確認。
 */
export function nextCheckTier(done: readonly LessonCheck[]): Tier | null {
  const [a, b] = done;
  if (!a) return 'basic';
  if (!b) return a.score === 'pass' ? 'advanced' : 'basic';
  return done.length === 2 && a.score !== 'pass' && b.score === 'pass' ? 'basic' : null;
}
export function tutorLevelOf(done: readonly LessonCheck[]): TutorLevel {
  const passes = done.filter((d) => d.score === 'pass');
  if (passes.length === done.length && passes.some((d) => d.tier !== 'basic')) return 'strong';
  return passes.length === 0 || done.filter((d) => d.score === 'fail').length >= 2 ? 'start' : 'middle';
}

const ORDER: readonly Tier[] = ['basic', 'advanced', 'top'];
export function firstPracticeTier(level: TutorLevel | null, mode: TutorLessonMode): Tier {
  if (mode === 'hard') return 'top';
  return level === 'strong' ? 'top' : level === 'start' ? 'basic' : 'advanced';
}
/** 自己做對升一級，做錯降一級，其他（含多選部分對）不動；只做難題不降級。 */
export function nextPracticeTier(tier: Tier, score: TutorScore, mode: TutorLessonMode): Tier {
  if (mode === 'hard') return 'top';
  const i = ORDER.indexOf(tier) + (score === 'pass' ? 1 : score === 'fail' ? -1 : 0);
  return ORDER[Math.min(2, Math.max(0, i))]!;
}
/** 練習做完了嗎：自己做對 3 題而且碰過兩個技能，或做滿 5 題。earlier 是紀錄放不下、已經丟掉的題數。題目用完由呼叫端直接結束。 */
export function practiceDone(done: ReadonlyArray<{ score: TutorScore; skills: readonly string[] }>, mode: TutorLessonMode, earlier = 0): boolean {
  const n = done.length + earlier;
  if (n >= TUTOR_LIMITS.practiceMax) return n % TUTOR_LIMITS.practiceMax === 0;
  if (mode === 'hard') return false;
  return done.filter((d) => d.score === 'pass').length >= TUTOR_LIMITS.practiceGoal && new Set(done.flatMap((d) => d.skills)).size >= 2;
}

export const TUTOR_OUTCOMES = ['today', 'partly', 'again'] as const;
/** 剛教完馬上做對，不代表記得住：上完課最多說「今天會了」，「熟了」要等隔天以後的確認（tutorUnitStatus）。 */
export type TutorOutcome = (typeof TUTOR_OUTCOMES)[number];
export const TUTOR_OUTCOME_LABELS: Record<TutorOutcome, string> = { today: '今天會了，明天再確認一次', partly: '大致會了，明天再做兩題', again: '這次還不熟' };
export function lessonOutcome(scores: readonly TutorScore[]): TutorOutcome {
  // 短版課沒有練習題，不能說會了。
  if (scores.length === 0) return 'partly';
  const rate = scores.reduce((n, s) => n + (s === 'pass' ? 1 : s === 'half' ? 0.5 : 0), 0) / scores.length;
  return rate >= 0.8 ? 'today' : rate >= 0.5 ? 'partly' : 'again';
}

export interface TutorAttempt {
  ref: TutorRef;
  /** 作答當時的 TutorItem.rev；和現在不同就不顯示舊作答。 */
  rev: string;
  step: 'check' | 'practice';
  /** 第一次的作答；「不會」與簡答（學生打的字）存 null。 */
  answer: TutorAnswer | null;
  /** 第二次才對時是 correct、tries 2。 */
  result: TutorResult;
  tries: number;
  hints: number;
  /** 學生勾了「我是用猜的」。 */
  guess: boolean;
  /** 花了幾秒（上限 3600）；開了「記時間」才用來提醒。 */
  secs: number;
  mistake: TutorMistake | null;
}

/** 一個單元只留最近一堂課（key 是 `科目/單元`），所以不會有兩堂沒上完的課，也不必限制一天開幾堂。 */
export interface TutorLesson {
  mode: TutorLessonMode;
  step: TutorLessonStep;
  level: TutorLevel | null;
  attempts: TutorAttempt[];
  /** 正在做、還沒作答的題；重新打開時回到同一題。 */
  current: TutorRef | null;
  /** 這堂課出過、但不在 attempts 裡的題：例題用的、開著提示做的，以及超過 lessonItems 被丟掉的。這堂課不再出。舊紀錄沒有這一欄。 */
  shown?: TutorRef[];
  /** 拿哪一題的解法當例題（複習檔裡沒有那個技能的例題時）。 */
  example?: TutorRef;
  /** 超過 lessonItems 被丟掉的練習題數：算「做滿 5 題」時要加回去。 */
  dropped?: number;
  /** 快速自測裡學生標「不記得」的是第幾題（review.self_check 的位置）。 */
  forgot: number[];
  /** step 是 done 才有。 */
  outcome: TutorOutcome | null;
}

// ───────────────────────── 複習 ─────────────────────────

/** 第 n 格之後隔幾天；做對往後一格，做錯回到第一格。基礎能力（docs/design/foundation.md §7.4）用同一組。 */
export const TUTOR_REVIEW_DAYS = [1, 3, 7, 14] as const;
export const TUTOR_REVIEW_DONE = TUTOR_REVIEW_DAYS.length;
/** 走完四格後，考前第幾天再看最後一次。 */
export const TUTOR_FINAL_REVIEW_DAYS = 4;

/**
 * 做完一次之後的格子與隔幾天再來。correct 而且 hints > 0（看過提示、第二次才對、用猜的，或單元確認的兩題只對一題）留在原格；
 * partial（多選部分對）退一格；做錯回第一格。
 * days_left（到考試日的天數）有給時，間隔最多是剩下天數的一半，所以一定在考前；考前一天與當天不再排。
 */
export function nextTutorReview(stage: number, o: { correct: boolean; hints: number; partial?: boolean; days_left?: number | null }): { stage: number; in_days: number | null } {
  const at = Math.max(0, stage);
  const next = o.correct ? (o.hints > 0 ? at : at + 1) : o.partial ? Math.max(0, Math.min(at, TUTOR_REVIEW_DONE) - 1) : 0;
  const left = o.days_left ?? null;
  if (next >= TUTOR_REVIEW_DONE) {
    // 走完四格的那一次：離考試還早就排最後一次；最後一次做完就不再排。
    const final = at < TUTOR_REVIEW_DONE && left !== null && left > TUTOR_FINAL_REVIEW_DAYS + 1;
    return { stage: TUTOR_REVIEW_DONE, in_days: final ? left - TUTOR_FINAL_REVIEW_DAYS : null };
  }
  const days = TUTOR_REVIEW_DAYS[next]!;
  if (left === null || left < 0) return { stage: next, in_days: days };
  if (left <= 1) return { stage: next, in_days: null };
  return { stage: next, in_days: Math.max(1, Math.min(days, Math.floor(left / 2))) };
}

/** 做錯（或靠提示、用猜的）的一題；key 是那一題的代號。 */
export interface TutorItemReview {
  unit: TutorUnitRef | null;
  /** 換題時找同一個技能。 */
  skill: string | null;
  /** 0–4（4＝四格都過了）。 */
  stage: number;
  /** YYYY-MM-DD（台灣日期）；不再排是 null。 */
  due: string | null;
  /** 出過的題（含原題，新的在後，最多 8 個）：第一次複習用原題，之後換同技能沒做過的。 */
  seen: TutorRef[];
  mistake: TutorMistake | null;
}
/** 排進複習的單元，隔天起用兩題新題確認；key 是 `科目/單元`。 */
export interface TutorUnitCheck {
  /** 只有兩題新題都自己做對才加一格（docs/design/one-study.md §2.6）。 */
  stage: number;
  due: string | null;
  seen: TutorRef[];
  /** 沒有自動批改題的單元（回想 3 題）走到第幾格，0–4：只用來決定間隔，不改變狀態，stage 一直是 0。 */
  self_stage?: number;
  /** 回想 3 題：上次不記得的是複習檔 self_check 的第幾題、下一次從第幾題開始輪。 */
  recall?: { forgot: number[]; next: number };
}
/** 決定間隔用的格子。 */
export const reviewStage = (c: Pick<TutorUnitCheck, 'stage' | 'self_stage'>): number => c.self_stage ?? c.stage;
/** solid 要隔天以後、沒看提示、換兩題都對過一次；kept 是四格都過了。 */
export type TutorUnitStatus = 'new' | 'learning' | 'solid' | 'kept';
export const TUTOR_UNIT_STATUS_LABELS: Record<TutorUnitStatus, string> = { new: '還沒學', learning: '學習中', solid: '熟了', kept: '記牢了' };
export function tutorUnitStatus(lesson: TutorLesson | null, check: TutorUnitCheck | null, note: TutorUnitNote | null = null): TutorUnitStatus {
  if (check && check.stage >= TUTOR_REVIEW_DONE) return 'kept';
  if (check && check.stage >= 1) return 'solid';
  return lesson || check || noteStarted(note) ? 'learning' : 'new';
}

const DAY = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const dayNumber = (d: string): number => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
/** 到期的一筆有多急：（過期天數 ＋ 1）÷ 那一格的間隔，短間隔的拖不得。基礎能力用同一個公式，兩邊可以直接比。 */
export const reviewUrgency = (r: { stage: number; due: string }, today: string): number => (dayNumber(today) - dayNumber(r.due) + 1) / (TUTOR_REVIEW_DAYS[r.stage] ?? TUTOR_REVIEW_DAYS[3]);
/** 今天到期的，最急的在前。 */
export function dueReviews<T extends { stage: number; due: string | null }>(list: readonly T[], today: string): T[] {
  const late = (r: T): number => reviewUrgency({ stage: r.stage, due: r.due! }, today);
  return list.filter((r) => r.due !== null && r.due <= today).sort((a, b) => late(b) - late(a));
}

// ───────────────────────── 偏好 ─────────────────────────

/** 「準備哪一年的考試」的選項（學年度）。 */
export const TUTOR_EXAM_YEARS = [116, 117, 118] as const;
export type TutorExamYear = (typeof TUTOR_EXAM_YEARS)[number];
/** 今天的複習一輪幾分鐘。 */
export const TUTOR_DAILY_MINUTES = [5, 10, 15, 20, 30] as const;
export type TutorDailyMinutes = (typeof TUTOR_DAILY_MINUTES)[number];

/** 全部是選的，沒有自由文字；存在這台裝置，不送給 AI。 */
export interface TutorPrefs {
  exam: 'gsat' | 'ast' | null;
  /** 沒選是 null：不猜（117、118 的學生不可以被當成 116，docs/design/one-study.md §2.7）。 */
  exam_year: TutorExamYear | null;
  /** 問過「準備哪一個考試」了；選「先不選」也算。 */
  exam_asked: boolean;
  exam_date: string | null;
  /** 目標級分 1–15；頂標、前標、均標的按鈕寫成 ASSIST_STANDARD_LEVELS 的數字，另有「14–15 級分」。 */
  target: number | null;
  math_track: 'ma' | 'mb' | null;
  daily: TutorDailyMinutes;
  /** 記每題時間，整理時列出「答對但花太久」；預設關。 */
  timer: boolean;
  /** 每一科上次選的開始方式。 */
  start: Partial<Record<TutorSubject, TutorLessonMode>>;
}
export const TUTOR_TARGETS: ReadonlyArray<{ level: number; label: string }> = [
  { level: ASSIST_STANDARD_LEVELS.mean, label: '均標' },
  { level: ASSIST_STANDARD_LEVELS.front, label: '前標' },
  { level: ASSIST_STANDARD_LEVELS.top, label: '頂標' },
  { level: 14, label: '14–15 級分' },
];

// ───────────────────────── 讀書計畫 ─────────────────────────

/** 116 學年度學測第一天與最後一天（docs/research/02-gsat-english-spec.md）。計畫排到考試第一天的前一天。 */
export const GSAT_116_FIRST_DATE = '2027-01-22';
export const GSAT_116_LAST_DATE = '2027-01-24';
export const TUTOR_PLAN_MINUTES = [20, 30, 45, 60, 90, 120] as const;
export type TutorPlanMinutes = (typeof TUTOR_PLAN_MINUTES)[number];
/** learn＝單元課到「看一題怎麼解」；practice＝同一堂課的練習與整理；mixed＝不寫單元名稱的混合練習；paper_review＝檢討前一份歷屆；last_minute＝考前重點。 */
export const TUTOR_PLAN_TASKS = ['review', 'foundation', 'learn', 'practice', 'mixed', 'words', 'writing', 'paper', 'paper_review', 'last_minute'] as const;
export type TutorPlanTaskKind = (typeof TUTOR_PLAN_TASKS)[number];

export interface TutorPlanInput {
  minutes: TutorPlanMinutes;
  exam_date: string;
  /** 不排的星期（0＝星期日）。 */
  rest_days: number[];
  /** 哪一天做整份歷屆（0＝星期日）；null＝不排。 */
  paper_day: number | null;
  subjects: TutorSubject[];
  /** 學生指定要先排的單元；空的就照「考得多 × 還不會」排。 */
  units: TutorUnitRef[];
  /** 先加強哪幾科（最多三科）；空的是沒選。 */
  focus: TutorSubject[];
}
export interface TutorPlanTask {
  /** `{日期}.{序號}`，打勾用。 */
  id: string;
  kind: TutorPlanTaskKind;
  subject: TutorSubject | null;
  unit: TutorUnitRef | null;
  minutes: number;
  done: boolean;
}
export interface TutorPlan {
  input: TutorPlanInput;
  days: Array<{ date: string; tasks: TutorPlanTask[] }>;
  /** 時間不夠、沒有排進去的單元（畫面照實列出）。 */
  left_out: TutorUnitRef[];
}

// ───────────────────────── 紀錄與同步 ─────────────────────────

/** 這台裝置存放紀錄的 localStorage 鍵。 */
export const TUTOR_STORE_KEY = 'gsat-tutor:v1';

export interface TutorRecordData {
  lesson: TutorLesson;
  item: TutorItemReview;
  unit: TutorUnitCheck;
  /** 每一題上次對不對與時間、10 分鐘版、小測：逐欄合併（notes.ts），不是整筆取較晚的。 */
  note: TutorUnitNote;
  plan: TutorPlan;
  prefs: TutorPrefs;
  /** 學生按了「刪除帳號裡的家教進度」：這個時間以前的紀錄都不算數，別的裝置不會再把舊的傳上來。 */
  reset: Record<string, never>;
}
export type TutorRecordKind = keyof TutorRecordData;
export const TUTOR_RECORD_KINDS = ['lesson', 'item', 'unit', 'note', 'plan', 'prefs', 'reset'] as const satisfies readonly TutorRecordKind[];
/** 一筆進度。key：lesson、unit、note 是 `科目/單元`，item 是題目代號，其他固定 `me`。at 是學生動作的時間（毫秒）；data null＝刪掉了。 */
export type TutorRecord = { [K in TutorRecordKind]: { kind: K; key: string; at: number; data: TutorRecordData[K] | null } }[TutorRecordKind];

/** 保存天數（從最後一次更新算）；刪掉的記號只留 30 天。 */
export const TUTOR_RETENTION_DAYS: Readonly<Record<TutorRecordKind, number>> = { lesson: 180, plan: 180, prefs: 180, item: 400, unit: 400, note: 400, reset: 400 };
export const TUTOR_TOMBSTONE_DAYS = 30;
/** 時鐘快的裝置不可以永遠贏：伺服器把超過現在 5 分鐘的時間改成現在。 */
export const TUTOR_CLOCK_SKEW_MS = 5 * 60_000;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : null);
const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);
const day = (v: unknown): string | null => (typeof v === 'string' && DAY.test(v) ? v : null);
const unitRef = (v: unknown): TutorUnitRef | null => (isTutorUnitRef(v) ? { subject: v.subject, unit: v.unit } : null);
/** 陣列裡有一個壞的就整筆不收；超過上限也不收。 */
function all<T>(v: unknown, max: number, f: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = v.map(f);
  return out.includes(null) ? null : (out as T[]);
}
const refs = (v: unknown, max: number) => all(v, max, (x) => (isTutorRef(x) ? x : null));
function mistakeOf(v: unknown): TutorMistake | null {
  const o = obj(v);
  const by = oneOf(['site', 'student'] as const, o?.['by']);
  return o && by && isTutorMistakeKind(o['kind']) ? { kind: o['kind'], by } : null;
}

export { attempt as cleanTutorAttempt };
function attempt(v: unknown): TutorAttempt | null {
  const o = obj(v);
  const step = oneOf(['check', 'practice'] as const, o?.['step']);
  const result = oneOf(TUTOR_RESULTS, o?.['result']);
  const tries = int(o?.['tries'], 0, TUTOR_LIMITS.tries);
  const hints = int(o?.['hints'], 0, TUTOR_LIMITS.hintsPerItem);
  const secs = int(o?.['secs'], 0, 3600);
  if (!o || !step || !result || tries === null || hints === null || secs === null || !isTutorRef(o['ref']) || typeof o['rev'] !== 'string' || !/^[0-9a-f]{8}$/.test(o['rev'])) return null;
  return { ref: o['ref'], rev: o['rev'], step, answer: cleanTutorAnswer(o['answer']), result, tries, hints, guess: o['guess'] === true, secs, mistake: mistakeOf(o['mistake']) };
}

const CLEAN: { [K in TutorRecordKind]: (o: Obj) => TutorRecordData[K] | null } = {
  lesson: (o) => {
    const mode = oneOf(TUTOR_LESSON_MODES, o['mode']);
    const step = oneOf(TUTOR_LESSON_STEPS, o['step']);
    const attempts = all(o['attempts'], TUTOR_LIMITS.lessonItems, attempt);
    const forgot = all(o['forgot'], TUTOR_LIMITS.recall, (x) => int(x, 0, 99));
    const outcome = oneOf(TUTOR_OUTCOMES, o['outcome']);
    if (!mode || !step || !attempts || !forgot || (step === 'done') !== (outcome !== null)) return null;
    // 後來才加的欄位：不對就當成沒有，不丟整堂課。
    const shown = refs(o['shown'], TUTOR_LIMITS.lessonShown);
    const dropped = int(o['dropped'], 1, 9_999);
    return {
      mode, step, level: oneOf(TUTOR_LEVELS, o['level']), attempts, current: isTutorRef(o['current']) ? o['current'] : null, forgot, outcome,
      ...(shown && shown.length > 0 ? { shown } : {}),
      ...(isTutorRef(o['example']) ? { example: o['example'] } : {}),
      ...(dropped !== null ? { dropped } : {}),
    };
  },
  item: (o) => {
    const stage = int(o['stage'], 0, TUTOR_REVIEW_DONE);
    const seen = refs(o['seen'], 8);
    if (stage === null || !seen) return null;
    const skill = typeof o['skill'] === 'string' && /^[a-z0-9_:]{1,60}$/.test(o['skill']) ? o['skill'] : null;
    return { unit: unitRef(o['unit']), skill, stage, due: day(o['due']), seen, mistake: mistakeOf(o['mistake']) };
  },
  unit: (o) => {
    const stage = int(o['stage'], 0, TUTOR_REVIEW_DONE);
    const seen = refs(o['seen'], 12);
    if (stage === null || !seen) return null;
    // 後來才加的欄位：不對就當成沒有，不丟整筆。
    const self = int(o['self_stage'], 0, TUTOR_REVIEW_DONE);
    const r = obj(o['recall']);
    const forgot = all(r?.['forgot'], TUTOR_LIMITS.recall, (x) => int(x, 0, 99));
    const next = int(r?.['next'], 0, 99);
    return { stage, due: day(o['due']), seen, ...(self !== null ? { self_stage: self } : {}), ...(forgot && next !== null ? { recall: { forgot, next } } : {}) };
  },
  note: (o) => cleanNote(o, day),
  plan: (o) => {
    const i = obj(o['input']);
    const minutes = TUTOR_PLAN_MINUTES.find((m) => m === i?.['minutes']);
    const exam_date = day(i?.['exam_date']);
    const rest_days = all(i?.['rest_days'], 7, (x) => int(x, 0, 6));
    const subjects = all(i?.['subjects'], 12, (x) => (isTutorSubject(x) ? x : null));
    const units = all(i?.['units'], TUTOR_LIMITS.planUnits, unitRef);
    const left_out = all(o['left_out'], 200, unitRef);
    const days = all(o['days'], TUTOR_LIMITS.planDays, (v) => {
      const d = obj(v);
      const date = day(d?.['date']);
      const tasks = all(d?.['tasks'], 8, (x): TutorPlanTask | null => {
        const t = obj(x);
        const kind = oneOf(TUTOR_PLAN_TASKS, t?.['kind']);
        const mins = int(t?.['minutes'], 1, 240);
        if (!t || !kind || mins === null || typeof t['id'] !== 'string' || !/^\d{4}-\d{2}-\d{2}\.\d$/.test(t['id'])) return null;
        return { id: t['id'], kind, subject: isTutorSubject(t['subject']) ? t['subject'] : null, unit: unitRef(t['unit']), minutes: mins, done: t['done'] === true };
      });
      return date && tasks ? { date, tasks } : null;
    });
    if (!minutes || !exam_date || !rest_days || !subjects || !units || !left_out || !days) return null;
    return { input: { minutes, exam_date, rest_days, paper_day: int(i?.['paper_day'], 0, 6), subjects, units, focus: all(i?.['focus'], TUTOR_LIMITS.planFocus, (x) => (isTutorSubject(x) ? x : null)) ?? [] }, days, left_out };
  },
  prefs: (o) => {
    const start: TutorPrefs['start'] = {};
    for (const [s, m] of Object.entries(obj(o['start']) ?? {})) {
      const mode = oneOf(TUTOR_LESSON_MODES, m);
      if (isTutorSubject(s) && mode) start[s] = mode;
    }
    return {
      exam: oneOf(['gsat', 'ast'] as const, o['exam']),
      exam_year: TUTOR_EXAM_YEARS.find((y) => y === o['exam_year']) ?? null,
      exam_asked: o['exam_asked'] === true,
      exam_date: day(o['exam_date']),
      target: int(o['target'], 1, 15),
      math_track: oneOf(['ma', 'mb'] as const, o['math_track']),
      daily: TUTOR_DAILY_MINUTES.find((m) => m === o['daily']) ?? 10,
      timer: o['timer'] === true,
      start,
    };
  },
  reset: () => ({}),
};

/**
 * 檢查並重新組出一筆紀錄；不對的回 null。輸出只有認得的欄位：不認得的欄位與學生打的字不會進伺服器，
 * localStorage 裡壞掉的那筆也用它丟掉。
 */
export function cleanTutorRecord(v: unknown): TutorRecord | null {
  const o = obj(v);
  const kind = oneOf(TUTOR_RECORD_KINDS, o?.['kind']);
  const at = int(o?.['at'], 1, Number.MAX_SAFE_INTEGER);
  const key = o?.['key'];
  if (!o || !kind || at === null || typeof key !== 'string') return null;
  if (kind === 'lesson' || kind === 'unit' || kind === 'note' ? parseTutorUnitKey(key) === null : kind === 'item' ? !isTutorRef(key) : key !== 'me') return null;
  if (o['data'] === null) return { kind, key, at, data: null };
  const raw = obj(o['data']);
  const data = raw && CLEAN[kind](raw);
  return data ? ({ kind, key, at, data } as TutorRecord) : null;
}

const idOf = (r: TutorRecord): string => `${r.kind} ${r.key}`;
/** 毫秒 → 台灣日期（YYYY-MM-DD）。壞掉的超大數字用最晚的日期，不丟例外。 */
export const taiwanDayOf = (ms: number): string => new Date(Math.min(ms, 253_370_000_000_000) + 8 * 3_600_000).toISOString().slice(0, 10);

type NoteRecord = Extract<TutorRecord, { kind: 'note' }>;
/** 同一個單元的 note 逐欄合併。內容和兩邊都不同時 at 往後一毫秒，保存期限與送出順序才對。 */
function mergeNoteRecord(a: NoteRecord, b: NoteRecord): NoteRecord {
  if (a.data === null || b.data === null) return a.data === null ? b : a;
  const data = mergeNotes(a.data, b.data);
  const at = Math.max(a.at, b.at);
  return { ...a, data, at: sameNote(data, a.data) || sameNote(data, b.data) ? at : at + 1 };
}
/**
 * 合併兩邊的紀錄：同一筆取 at 較晚的，一樣晚以 theirs（伺服器）為準；reset 以前的都丟掉。
 * note 例外：逐欄合併，刪除與 reset 只丟掉不晚於它的那幾題。
 * 重送、換順序、只送到一半，再合併一次結果都一樣，所以不需要版本號或衝突畫面。
 */
export function mergeTutorRecords(mine: readonly TutorRecord[], theirs: readonly TutorRecord[]): TutorRecord[] {
  const out = new Map<string, TutorRecord>();
  /** note 被刪除的時間（取最晚的）。網站自己不會刪單一單元的 note，只有 reset。 */
  const cut = new Map<string, number>();
  for (const r of [...mine, ...theirs]) {
    const id = idOf(r);
    const old = out.get(id);
    if (r.kind === 'note') {
      if (r.data === null) cut.set(id, Math.max(r.at, cut.get(id) ?? 0));
      out.set(id, old ? mergeNoteRecord(old as NoteRecord, r) : r);
    } else if (!old || r.at >= old.at) out.set(id, r);
  }
  const reset = out.get('reset me')?.at ?? 0;
  const kept: TutorRecord[] = [];
  for (const [id, r] of out) {
    if (r.kind !== 'note') {
      if (r.kind === 'reset' || r.at > reset) kept.push(r);
      continue;
    }
    const gone = cut.get(id) ?? 0;
    const until = Math.max(gone, reset);
    const data = r.data === null || until === 0 ? r.data : dropNoteUntil(r.data, until, taiwanDayOf(until));
    if (data === null) {
      if (gone > reset) kept.push({ ...r, at: gone, data });
    } else kept.push(until === 0 ? r : { ...r, data, at: Math.max(r.at, until + 1) });
  }
  return kept;
}

/** GET /api/tutor/records?cursor=：自己的全部紀錄，一頁 syncPage 筆。PUT 回同一個形狀：這次上傳的那幾筆合併後的樣子。 */
export interface TutorRecordsResponse {
  records: TutorRecord[];
  next_cursor: string | null;
}
/** PUT /api/tutor/records：最多 syncBatch 筆。一筆不對就整包 400，不存一半。 */
export interface PutTutorRecordsBody {
  records: TutorRecord[];
}
/** /api/me/export 的 tutor。 */
export interface TutorExport {
  records: TutorRecord[];
}
