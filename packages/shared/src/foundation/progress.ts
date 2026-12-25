/**
 * 進度的形狀與狀態規則（docs/design/foundation.md §7、§12）。這裡只有型別、數值與狀態表；
 * 找起點、選題、排今天這一輪與 API 由 engine 照這份契約實作。
 * 這裡只存「能力」。單元的下次複習、這個單元的錯題、考試日與數學分卷是家教的紀錄（gsat-tutor:v1），讀那一份，不另存。
 */
import type { ItemLevel, ItemRef, SkillId } from './ids';

export const FOUNDATION_LIMITS = {
  /** 第一次檢查：3 條路線、每條最多 2 站、每站 2 題，加 1 題暖身。 */
  checkItems: 13,
  /** 往前推定最多幾步，而且只沿同學科的 needs。 */
  inferSteps: 2,
  /** 可以往下學：第 2 級以上自己做對 3 題，而且最近 5 題對 4 題。 */
  ready: { level2: 3, window: 5, correct: 4 },
  /** 練穩：最近 6 題對 5 題、第 2 級以上 3 題、第 3 級 1 題、2 個家族、2 個不同的台灣日期、其中一次在混合練習裡。 */
  solid: { window: 6, correct: 5, level2: 3, level3: 1, families: 2, days: 2 },
  reviewDays: [1, 3, 7, 14],
  /** 記牢：走完四格，而且最後一次成功距離練穩至少這麼多天；考前縮短時不到就寫「考前複習做完了」。 */
  keptDays: 21,
  /** 記牢之後的保溫：各隔這麼多天抽 1 題，只用當天剩下的位置，不擋新能力。 */
  keepWarmDays: [30, 60, 120],
  /** 隔這麼多天再遇到的舊固定題，在複習裡可以算；不算練穩。 */
  reseeDays: 21,
  /** 同一個能力最多連排幾天，之後換先備或另一條路線。 */
  sameSkillDays: 2,
  practiceMax: 12,
  evidenceKept: 16,
  minutes: [5, 10, 15],
  retentionDays: 400,
} as const;

export type EvidenceSource = 'check' | 'practice' | 'mixed' | 'review' | 'fix';
/** 一次作答。eid 在作答當下隨機產生，合併與重送都靠它去重；時間只用來排序，伺服器不改寫。 */
export interface Evidence {
  eid: string;
  at: number;
  /** 台灣日期 YYYY-MM-DD。 */
  day: string;
  ref: ItemRef | null;
  family: string;
  level: ItemLevel;
  correct: boolean;
  hints: number;
  /** 第一次看到這一題（複習時含隔了 reseeDays 天的舊題）。 */
  first: boolean;
  source: EvidenceSource;
}

/** 階段由低到高；同一個 cycle 裡只會往後走。assumed、confirmed、gap 是檢查的結果，同一階，以時間新的為準。 */
export const CORE_PHASES = ['checked', 'learning', 'today', 'solid'] as const;
export type CorePhase = (typeof CORE_PHASES)[number];
export interface ProgressCore {
  /** 每次「複習沒過」加 1、回到 learning。合併時整組比：cycle → phase → stage → at。 */
  cycle: number;
  phase: CorePhase;
  /** 只有 phase=checked 才看。 */
  check: 'assumed' | 'confirmed' | 'gap' | null;
  /** 複習的格子 0–4；phase=solid 才有意義。 */
  stage: number;
  /** 台灣日期；沒有要排是 null。 */
  due: string | null;
  /** 練穩那一天（算記牢用）；還沒練穩是 null。 */
  solid_day: string | null;
  at: number;
}
/** 瀏覽器與資料表的一列：一個能力一列，沒有題目文字。 */
export interface ProgressRow {
  id: SkillId;
  core: ProgressCore;
  ev: Evidence[];
  /** 做過的固定題：題號 → 最後一次的台灣日期。21 天內不重出；也用來判斷複習時算不算數。 */
  seen_fixed: Record<string, string>;
  updated_at: number;
}

export const SKILL_STATUSES = ['new', 'gap', 'assumed', 'confirmed', 'learning', 'ready', 'today', 'solid', 'kept', 'precram'] as const;
export type SkillStatus = (typeof SKILL_STATUSES)[number];
/** 畫面文字：和單元同一組說法（docs/design/one-study.md §1.1）。new 只代表沒資料，不寫「不會」；細的差別寫在「為什麼」裡。 */
export const SKILL_STATUS_LABELS: Record<SkillStatus, string> = {
  new: '還沒學',
  gap: '從這裡補',
  assumed: '學習中',
  confirmed: '學習中',
  learning: '學習中',
  ready: '學習中',
  today: '學習中',
  solid: '熟了',
  kept: '記牢了',
  precram: '熟了',
};
/** 這些狀態的能力，同學科後面的能力可以開始排。 */
export const OPENS_NEXT: readonly SkillStatus[] = ['assumed', 'confirmed', 'ready', 'today', 'solid', 'kept', 'precram'];

export const PROGRESS_EVENTS = ['check_ok', 'check_gap', 'confirm_ok', 'confirm_miss', 'practice', 'practice_goal', 'solid_goal', 'review_ok', 'review_half', 'review_miss'] as const;
export type ProgressEvent = (typeof PROGRESS_EVENTS)[number];
/**
 * 狀態轉移表：列是現在的階段，欄是發生的事；沒列的事件不改階段。
 *   recall＝階段不變，但把下次複習提前到今天；next＝stage 加 1；same＝同一格再排一次；lapse＝cycle 加 1、回 learning。
 */
export type Transition = CorePhase | 'assumed' | 'confirmed' | 'gap' | 'recall' | 'next' | 'same' | 'lapse';
export const TRANSITIONS: Record<'new' | 'assumed' | 'confirmed' | 'gap' | 'learning' | 'today' | 'solid', Partial<Record<ProgressEvent, Transition>>> = {
  new: { check_ok: 'assumed', check_gap: 'gap', practice: 'learning' },
  assumed: { check_ok: 'assumed', check_gap: 'gap', confirm_ok: 'confirmed', confirm_miss: 'gap', practice: 'learning' },
  confirmed: { check_gap: 'gap', confirm_miss: 'gap', practice: 'learning' },
  gap: { check_ok: 'assumed', practice: 'learning' },
  learning: { practice_goal: 'today' },
  today: { solid_goal: 'solid' },
  solid: { check_gap: 'recall', confirm_miss: 'recall', review_ok: 'next', review_half: 'same', review_miss: 'lapse' },
};

const coreKey = (c: ProgressCore): readonly [number, number, number, number] => [c.cycle, CORE_PHASES.indexOf(c.phase), c.stage, c.at];
/** 哪一份比較新：cycle → phase → stage → at；全部一樣時用內容排，結果才不受先後順序影響。 */
export function compareCore(a: ProgressCore, b: ProgressCore): number {
  const [x, y] = [coreKey(a), coreKey(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  const text = (c: ProgressCore): string => [c.check, c.due, c.solid_day].join('|');
  return text(a) < text(b) ? -1 : text(a) > text(b) ? 1 : 0;
}
/**
 * 合併同一個能力的兩份進度。瀏覽器與伺服器用同一個函式：
 * 誰先誰後、合併幾次，結果都一樣；core 整組取一份，不會湊出「忘記了卻還在第 2 格」這種狀態。
 */
export function mergeProgress(a: ProgressRow, b: ProgressRow): ProgressRow {
  if (a.id !== b.id) throw new Error('只能合併同一個能力');
  const seen: Record<string, string> = { ...a.seen_fixed };
  for (const [no, day] of Object.entries(b.seen_fixed)) if (!(seen[no]! >= day)) seen[no] = day;
  const ev = new Map([...a.ev, ...b.ev].map((e) => [e.eid, e]));
  return {
    ...a,
    core: compareCore(a.core, b.core) >= 0 ? a.core : b.core,
    ev: [...ev.values()].sort((x, y) => y.at - x.at || (x.eid < y.eid ? -1 : 1)).slice(0, FOUNDATION_LIMITS.evidenceKept),
    seen_fixed: seen,
    updated_at: Math.max(a.updated_at, b.updated_at),
  };
}
