/**
 * 點數與美元的原子預扣、結算、退還（DB_SCHEMA §3.7；ARCHITECTURE §6.4）。負責：後端 AI A2。
 *
 * - 預扣：一句 INSERT … SELECT … WHERE 同時檢查每人每日／每月點數、任務家族每日篇數、同時任務數、全站暫停、
 *   全站今日與本月美元（已結算＋所有進行中的預扣＋這次 ≤ 上限）。D1 的寫入是序列化的，單一敘述就是原子操作，
 *   meta.changes === 1 才算成功；失敗再跑唯讀查詢判斷是哪個條件擋下，回固定代碼。
 * - 結算與退還在同一個 db.batch()（D1 的 batch 是交易）：先以 settle_token 條件式更新 ai_ops，再「只認這個 token」
 *   累加 ai_budget_daily；Queue 重送同一則訊息時第一句更新 0 列、第二句找不到 token，預算不會重複累加。
 *   呼叫端附帶的其他語句（例如把提交改成 graded）也要用 token 當條件。
 * - 退還時 points_charged=0，但 usd_actual_micros 是實際成本、照樣累加進全站預算（拒答也收費，§6.2 第 10 條）。
 * - 管理員與 unlimited 等級不受點數與篇數限制（傳很大的上限），但照樣記帳、受同時任務數與全站預算限制（§6.4）。
 * - 每日退還上限（DB_SCHEMA §3.7 原文之外多的一個條件；設計文件 §10「A2 修正（第二輪審查）」）：退還的任務不算點數，
 *   所以「內容造成的退還」（拒答、截斷、輸出格式不符、照片看不出是作文）每人每天最多 AI_REFUNDS_PER_DAY 次，
 *   超過就不再預扣（429 rate_limited），否則可以零成本反覆呼叫 Claude、耗光全站預算。系統原因的退還
 *   （API 錯誤、逾時、暫停、排隊太久、內部錯誤）不算。
 * - 學習聊天是 0 點（docs/design/chat.md §8），多四條規則：
 *     1. 只能用到全站今日與本月預算的 60%（siteLimitsFor）：預扣時傳較低的 ?15、?16，和其他任務同一句 SQL；預扣涵蓋這一則可能的
 *        全部付費產生（tasks.ts 的 paidAttempts），所以同時送出也不會超過。其他任務照舊用到 100%，聊天用完不影響它們。
 *        管理員與 unlimited 等級也一樣。只是被進行中的預扣擠到（已結算的還沒滿）時說「稍等」（chat_busy），不說今天用完。
 *     2. 內容退還分開算：聊天的退還不佔批改與學習助手的 5 次，反過來也是；聊天自己每天最多 CHAT_REFUNDS_PER_DAY 次。
 *     3. 全站同時處理中的聊天最多 CHAT_ACTIVE_LIMIT 則（?18）：和批改共用一個佇列，不能讓聊天把批改擠到逾時。
 *     4. 0 點的任務不看點數上限（pointCaps）：個別調低上限、或當天點數已經用過頭的學生，仍然可以聊天。
 */
import { isAssistTask, isExemplarTask, type AiReserveErrorCode, type AiTask } from '@gsat/shared';
import { refundWithAssistRef } from '../assist/refund';
import { refundWithExemplarSet } from '../exemplars/refund';
import type { SessionUser } from '../auth/session';
import type { AppConfig } from '../config';
import { nowSeconds, taiwanDay, taiwanMonth } from '../time';
import { ASSIST_FAMILY_DAY_CAPS, type FamilyCapKey, type TaskFamily } from './tasks';

/** 「不限」的上限值（SQLite INTEGER 放得下、遠大於任何實際用量）。 */
export const UNLIMITED = 1_000_000_000;

/**
 * 每人每天「內容造成的退還」上限（設計值）。正常使用每天最多十幾個任務，這幾種退還很少見；
 * 上限內每次的成本最多是一次預扣（作文 US$0.544），所以一個帳號一天最多讓全站多花約 US$2.7。
 * 例外：作文範文的一個操作最多付費產生兩次（內容失敗跨 Queue 投遞累計，docs/design/model-essays.md §3.6），
 * 每次最多兩倍預扣（2 × US$0.36），一個帳號一天最壞約 US$3.6。
 */
export const AI_REFUNDS_PER_DAY = 5;

/**
 * 學習聊天每人每天「內容造成的退還」上限（設計值；和上面那一個分開算）。聊天 0 點、輪數多，偶爾擋下一則不該讓學生整天不能問；
 * 但每一次退還都花了錢（跨投遞最多 CHAT_PAID_ATTEMPTS 次產生），所以仍然要有上限。全部聊天另外受 60% 預算限制。
 */
export const CHAT_REFUNDS_PER_DAY = 10;

/** 學習聊天最多用到全站預算的百分之幾（docs/design/chat.md §8 第 4 點）；其餘留給作文批改等扣點功能。 */
export const CHAT_BUDGET_PERCENT = 60;

/**
 * 全站同時處理中的聊天最多幾則（設計值）。佇列一次處理 5 則（wrangler.toml 的 max_concurrency），聊天一則最久占 90 秒 × 3：
 * 20 ÷ 5 × 270 秒＝18 分鐘，小於 housekeeping 把沒人處理的預扣收回的 30 分鐘，所以排在後面的批改一定輪得到。
 */
export const CHAT_ACTIVE_LIMIT = 20;

/** 一位使用者今天的聊天花到聊天每日額度的百分之幾時，寫一筆 ops_events（只通知，不擋）。 */
export const CHAT_USER_ALERT_PERCENT = 20;

const CHAT_TASK = 'assist_chat' satisfies AiTask;

/** 算進每日退還上限的退還原因（RESERVE_SQL 與 usageSnapshot 裡寫死同一組字串）。 */
export const COUNTED_REFUND_REASONS = ['refusal', 'invalid_output', 'max_tokens'] as const;

export interface UserLimits {
  capDay: number;
  capMonth: number;
  /**
   * 任務家族的每日上限；0＝不限（docs/design/learning-assistant.md §4.7.2）：作文篇數（AI_ESSAY_USER_DAY）、
   * 學習報告份數、拍照轉錄次數、國寫範文篇數（ASSIST_LIMITS）。RESERVE_SQL 一個字都不改，只是依任務傳不同的清單與上限。
   */
  familyCaps: Record<FamilyCapKey, number>;
  capConc: number;
  unlimited: boolean;
  /** 每日「內容造成的退還」上限，不含學習聊天（沒給＝AI_REFUNDS_PER_DAY）。 */
  refundCap?: number;
  /** 學習聊天的每日內容退還上限（沒給＝CHAT_REFUNDS_PER_DAY）。 */
  chatRefundCap?: number;
}

/** 依等級與個別覆寫算出這位使用者的上限（ARCHITECTURE §6.3；users.ai_points_day／_month 可個別覆寫）。 */
export function userLimits(config: AppConfig, user: Pick<SessionUser, 'role' | 'aiTier' | 'aiPointsDay' | 'aiPointsMonth'>): UserLimits {
  const l = config.ai.limits;
  const unlimited = user.role === 'admin' || user.aiTier === 'unlimited';
  if (unlimited) {
    return {
      capDay: UNLIMITED,
      capMonth: UNLIMITED,
      familyCaps: { essay: 0, assist_report: 0, assist_ocr: 0, assist_zh_exemplar: 0 },
      capConc: Math.max(1, l.concurrentUser),
      unlimited,
      refundCap: UNLIMITED,
      chatRefundCap: UNLIMITED,
    };
  }
  const dayDefault = user.aiTier === 'trial' ? l.pointsTrialDay : l.pointsUserDay;
  return {
    capDay: user.aiPointsDay ?? dayDefault,
    capMonth: user.aiPointsMonth ?? l.pointsUserMonth,
    familyCaps: { essay: Math.max(0, Math.floor(l.essayUserDay)), ...ASSIST_FAMILY_DAY_CAPS },
    capConc: Math.max(1, Math.floor(l.concurrentUser)),
    unlimited,
    refundCap: AI_REFUNDS_PER_DAY,
    chatRefundCap: CHAT_REFUNDS_PER_DAY,
  };
}

/** 全站美元上限（微美元）。 */
export function siteLimitsMicros(config: AppConfig): { day: number; month: number } {
  return { day: Math.floor(config.ai.budget.siteUsdDay * 1_000_000), month: Math.floor(config.ai.budget.siteUsdMonth * 1_000_000) };
}

/** 這個任務可以用到的全站上限（微美元）：學習聊天是 60%，其他任務是 100%。先乘再除，整數運算、無條件捨去。 */
export function siteLimitsFor(config: AppConfig, task: AiTask): { day: number; month: number } {
  const site = siteLimitsMicros(config);
  if (task !== CHAT_TASK) return site;
  const share = (micros: number) => Math.floor((micros * CHAT_BUDGET_PERCENT) / 100);
  return { day: share(site.day), month: share(site.month) };
}

export interface ReserveInput {
  opId: string;
  userId: number;
  task: AiTask;
  refId: string;
  points: number;
  usdMicros: number;
  family: TaskFamily | null;
  limits: UserLimits;
  site: { day: number; month: number };
  nowMs: number;
}

/**
 * 預扣的 SQL（DB_SCHEMA §3.7 原文，具名參數改成 D1 支援的 ?N；最後多「每日退還上限」與「聊天同時處理數」兩個條件，見檔頭）：
 *   ?1 id ?2 uid ?3 task ?4 ref ?5 pts ?6 usd ?7 day ?8 month ?9 now ?10 cap_day ?11 cap_month
 *   ?12 family_cap ?13 family_tasks(JSON) ?14 cap_conc ?15 site_day ?16 site_month ?17 refund_cap ?18 chat_active
 * 退還次數分兩邊算：這次是學習聊天就只數聊天的退還，否則只數其他任務的。
 */
export const RESERVE_SQL = `INSERT INTO ai_ops (id, user_id, task, ref_id, status, points_reserved, usd_reserved_micros, tw_day, tw_month, created_at)
SELECT ?1, ?2, ?3, ?4, 'reserved', ?5, ?6, ?7, ?8, ?9
WHERE (SELECT COALESCE(SUM(COALESCE(points_charged, points_reserved)), 0) FROM ai_ops
        WHERE user_id = ?2 AND tw_day = ?7 AND status <> 'refunded') + ?5 <= ?10
  AND (SELECT COALESCE(SUM(COALESCE(points_charged, points_reserved)), 0) FROM ai_ops
        WHERE user_id = ?2 AND tw_month = ?8 AND status <> 'refunded') + ?5 <= ?11
  AND (?12 = 0 OR (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?2 AND tw_day = ?7
        AND task IN (SELECT value FROM json_each(?13)) AND status <> 'refunded') < ?12)
  AND (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?2 AND status = 'reserved') < ?14
  AND COALESCE((SELECT paused FROM ai_budget_daily WHERE tw_day = ?7), 0) = 0
  AND COALESCE((SELECT online_usd_micros FROM ai_budget_daily WHERE tw_day = ?7), 0)
      + (SELECT COALESCE(SUM(usd_reserved_micros), 0) FROM ai_ops WHERE status = 'reserved') + ?6 <= ?15
  AND (SELECT COALESCE(SUM(online_usd_micros), 0) FROM ai_budget_daily
        WHERE tw_day BETWEEN ?8 || '-01' AND ?8 || '-31')
      + (SELECT COALESCE(SUM(usd_reserved_micros), 0) FROM ai_ops WHERE status = 'reserved') + ?6 <= ?16
  AND (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?2 AND tw_day = ?7 AND status = 'refunded'
        AND (task = 'assist_chat') = (?3 = 'assist_chat')
        AND refund_reason IN ('refusal', 'invalid_output', 'max_tokens')) < ?17
  AND (?3 <> 'assist_chat' OR (SELECT COUNT(*) FROM ai_ops WHERE status = 'reserved' AND task = 'assist_chat') < ?18)`;

/**
 * 預扣失敗的原因：共用的 AI_RESERVE_ERROR_CODES，另加每日退還上限（路由回 429 rate_limited），以及學習聊天自己的今日／本月額度
 * （路由回 503 site_budget，帶 reason）與暫時太多人在用（429 busy，reason＝chat_busy）。
 */
export type ReserveFailureCode = AiReserveErrorCode | 'refund_limit' | 'chat_budget_day' | 'chat_budget_month' | 'chat_busy';

export type ReserveResult = { ok: true } | { ok: false; code: ReserveFailureCode };

/** 原子預扣；失敗時回傳原因代碼。 */
export async function reserveOp(db: D1Database, input: ReserveInput): Promise<ReserveResult> {
  const day = taiwanDay(input.nowMs);
  const month = taiwanMonth(input.nowMs);
  const familyCap = familyCapOf(input);
  const points = pointCaps(input);
  const res = await db
    .prepare(RESERVE_SQL)
    .bind(
      input.opId,
      input.userId,
      input.task,
      input.refId,
      input.points,
      input.usdMicros,
      day,
      month,
      nowSeconds(input.nowMs),
      points.day,
      points.month,
      familyCap,
      JSON.stringify(input.family?.tasks ?? []),
      input.limits.capConc,
      input.site.day,
      input.site.month,
      refundCapOf(input),
      CHAT_ACTIVE_LIMIT,
    )
    .run();
  if (res.meta.changes === 1) return { ok: true };
  return { ok: false, code: await diagnoseReserveFailure(db, input) };
}

function refundCapOf({ limits, task }: Pick<ReserveInput, 'limits' | 'task'>): number {
  return task === CHAT_TASK ? (limits.chatRefundCap ?? CHAT_REFUNDS_PER_DAY) : (limits.refundCap ?? AI_REFUNDS_PER_DAY);
}

/** 這次預扣適用的點數上限：0 點的任務不看點數（「已用＋0 ≤ 上限」在已經用過頭時仍然會擋）。 */
function pointCaps(input: Pick<ReserveInput, 'points' | 'limits'>): { day: number; month: number } {
  return input.points === 0 ? { day: UNLIMITED, month: UNLIMITED } : { day: input.limits.capDay, month: input.limits.capMonth };
}

/** 這次預扣適用的家族上限：任務在家族清單裡才算（0＝不限）。 */
function familyCapOf(input: Pick<ReserveInput, 'family' | 'task' | 'limits'>): number {
  return input.family && input.family.tasks.includes(input.task) ? input.limits.familyCaps[input.family.capKey] : 0;
}

export interface UsageSnapshot {
  paused: boolean;
  dayPoints: number;
  monthPoints: number;
  familyToday: number;
  active: number;
  siteDaySettled: number;
  siteMonthSettled: number;
  siteReserved: number;
  /** 今天「內容造成的退還」次數（COUNTED_REFUND_REASONS），不含學習聊天。 */
  refundsToday: number;
  /** 今天學習聊天的「內容造成的退還」次數。 */
  chatRefundsToday: number;
  /** 全站正在處理的學習聊天。 */
  chatActive: number;
}

/** 唯讀查詢目前的用量（預扣失敗的原因判斷、GET /api/ai/quota 共用）。 */
export async function usageSnapshot(db: D1Database, userId: number, family: readonly AiTask[], nowMs: number): Promise<UsageSnapshot> {
  const day = taiwanDay(nowMs);
  const month = taiwanMonth(nowMs);
  const row = await db
    .prepare(
      `SELECT
         COALESCE((SELECT paused FROM ai_budget_daily WHERE tw_day = ?2), 0) AS paused,
         (SELECT COALESCE(SUM(COALESCE(points_charged, points_reserved)), 0) FROM ai_ops
            WHERE user_id = ?1 AND tw_day = ?2 AND status <> 'refunded') AS day_points,
         (SELECT COALESCE(SUM(COALESCE(points_charged, points_reserved)), 0) FROM ai_ops
            WHERE user_id = ?1 AND tw_month = ?3 AND status <> 'refunded') AS month_points,
         (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?1 AND tw_day = ?2
            AND task IN (SELECT value FROM json_each(?4)) AND status <> 'refunded') AS family_today,
         (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?1 AND status = 'reserved') AS active,
         COALESCE((SELECT online_usd_micros FROM ai_budget_daily WHERE tw_day = ?2), 0) AS site_day,
         (SELECT COALESCE(SUM(online_usd_micros), 0) FROM ai_budget_daily WHERE tw_day BETWEEN ?3 || '-01' AND ?3 || '-31') AS site_month,
         (SELECT COALESCE(SUM(usd_reserved_micros), 0) FROM ai_ops WHERE status = 'reserved') AS site_reserved,
         (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?1 AND tw_day = ?2 AND status = 'refunded'
            AND task <> 'assist_chat' AND refund_reason IN ('refusal', 'invalid_output', 'max_tokens')) AS refunds_today,
         (SELECT COUNT(*) FROM ai_ops WHERE user_id = ?1 AND tw_day = ?2 AND status = 'refunded'
            AND task = 'assist_chat' AND refund_reason IN ('refusal', 'invalid_output', 'max_tokens')) AS chat_refunds_today,
         (SELECT COUNT(*) FROM ai_ops WHERE status = 'reserved' AND task = 'assist_chat') AS chat_active`,
    )
    .bind(userId, day, month, JSON.stringify(family))
    .first<Record<string, number>>();
  const n = (k: string) => Number(row?.[k] ?? 0);
  return {
    paused: n('paused') === 1,
    dayPoints: n('day_points'),
    monthPoints: n('month_points'),
    familyToday: n('family_today'),
    active: n('active'),
    siteDaySettled: n('site_day'),
    siteMonthSettled: n('site_month'),
    siteReserved: n('site_reserved'),
    refundsToday: n('refunds_today'),
    chatRefundsToday: n('chat_refunds_today'),
    chatActive: n('chat_active'),
  };
}

/** 預扣失敗後判斷原因（全站暫停優先；其次是個人的點數、篇數、同時任務、退還次數；最後是全站預算）。 */
export async function diagnoseReserveFailure(db: D1Database, input: ReserveInput): Promise<ReserveFailureCode> {
  const s = await usageSnapshot(db, input.userId, input.family?.tasks ?? [], input.nowMs);
  if (s.paused) return 'ai_paused';
  const points = pointCaps(input);
  if (s.dayPoints + input.points > points.day) return 'quota_day';
  if (s.monthPoints + input.points > points.month) return 'quota_month';
  const familyCap = familyCapOf(input);
  if (familyCap > 0 && s.familyToday >= familyCap) return 'daily_limit';
  if (s.active >= input.limits.capConc) return 'busy';
  const chat = input.task === CHAT_TASK;
  if ((chat ? s.chatRefundsToday : s.refundsToday) >= refundCapOf(input)) return 'refund_limit';
  if (chat) {
    // 已結算的就放不下這一則才算用完；預扣是最壞情況，做完多半會還回來，只是被它擠到時請學生稍等。本月也滿了就說本月。
    if (s.siteMonthSettled + input.usdMicros > input.site.month) return 'chat_budget_month';
    if (s.siteDaySettled + input.usdMicros > input.site.day) return 'chat_budget_day';
    return 'chat_busy';
  }
  if (s.siteMonthSettled + s.siteReserved + input.usdMicros > input.site.month) return 'site_budget';
  if (s.siteDaySettled + s.siteReserved + input.usdMicros > input.site.day) return 'site_budget';
  // 兩次查詢之間狀態變了（例如另一個任務剛結算）：當成暫時忙碌，請前端稍後再試。
  return 'busy';
}

function settleToken(): string {
  return crypto.randomUUID();
}

export interface FinishInput {
  opId: string;
  nowMs: number;
  /** 依這次的 settle_token 產生附帶語句（例如更新提交）；每一句都要以 token 當條件才會冪等。 */
  extra?: (token: string) => D1PreparedStatement[];
  /**
   * 只在「對應的提交（或學習助手的 turn、報告、作文範文）沒有有效租約」時才結算或退還（回收卡住的預扣用）：consumer 已經搶到租約、
   * 正在處理的操作不會被回收退還；反過來 consumer 搶租約時也要求操作仍是 reserved，兩邊互斥（D1 的寫入是序列化的）。
   */
  onlyIfUnleased?: boolean;
}

const FINISH_SQL = `UPDATE ai_ops SET status = ?1,
     points_charged = CASE WHEN ?1 = 'settled' THEN points_reserved ELSE 0 END,
     usd_actual_micros = (SELECT COALESCE(SUM(cost_micros), 0) FROM ai_calls WHERE op_id = ?2),
     settle_token = ?3, refund_reason = ?4, settled_at = ?5
   WHERE id = ?2 AND status = 'reserved'`;

const FINISH_UNLEASED_SQL = `UPDATE ai_ops SET status = ?1,
     points_charged = CASE WHEN ?1 = 'settled' THEN points_reserved ELSE 0 END,
     usd_actual_micros = (SELECT COALESCE(SUM(cost_micros), 0) FROM ai_calls WHERE op_id = ?2),
     settle_token = ?3, refund_reason = ?4, settled_at = ?5
   WHERE id = ?2 AND status = 'reserved'
     AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.id = ai_ops.ref_id AND s.op_id = ?2 AND s.lease_until IS NOT NULL AND s.lease_until > ?5)
     AND NOT EXISTS (SELECT 1 FROM assist_turns t WHERE t.id = ai_ops.ref_id AND t.op_id = ?2 AND t.lease_until IS NOT NULL AND t.lease_until > ?5)
     AND NOT EXISTS (SELECT 1 FROM assist_reports r WHERE r.id = ai_ops.ref_id AND r.op_id = ?2 AND r.lease_until IS NOT NULL AND r.lease_until > ?5)
     AND NOT EXISTS (SELECT 1 FROM exemplar_sets e WHERE e.id = ai_ops.ref_id AND e.op_id = ?2 AND e.lease_until IS NOT NULL AND e.lease_until > ?5)`;

async function finishOp(db: D1Database, input: FinishInput, outcome: { status: 'settled' } | { status: 'refunded'; reason: string }): Promise<boolean> {
  const token = settleToken();
  const now = nowSeconds(input.nowMs);
  const day = taiwanDay(input.nowMs);
  const reason = outcome.status === 'refunded' ? outcome.reason : null;
  const statements = [
    db.prepare(input.onlyIfUnleased ? FINISH_UNLEASED_SQL : FINISH_SQL).bind(outcome.status, input.opId, token, reason, now),
    db
      .prepare(
        `INSERT INTO ai_budget_daily (tw_day, online_usd_micros, calls, paused, updated_at)
         SELECT ?1, usd_actual_micros, (SELECT COUNT(*) FROM ai_calls WHERE op_id = ?2), 0, ?4
           FROM ai_ops WHERE id = ?2 AND settle_token = ?3
         ON CONFLICT(tw_day) DO UPDATE SET
           online_usd_micros = online_usd_micros + excluded.online_usd_micros,
           calls = calls + excluded.calls,
           updated_at = excluded.updated_at`,
      )
      .bind(day, input.opId, token, now),
    ...(input.extra?.(token) ?? []),
  ];
  const results = await db.batch(statements);
  return results[0]?.meta.changes === 1;
}

/** 結算：實扣預扣的點數、累加實際美元。回傳這次是否真的結算（false＝已經結算或退還過）。 */
export function settleOp(db: D1Database, input: FinishInput): Promise<boolean> {
  return finishOp(db, input, { status: 'settled' });
}

/** 退還：點數全退、實際美元照記。 */
export function refundOp(db: D1Database, input: FinishInput & { reason: string }): Promise<boolean> {
  return finishOp(db, input, { status: 'refunded', reason: input.reason });
}

/** refundWithSubmission 需要的 ai_ops 欄位。 */
export interface OpRef {
  id: string;
  user_id: number | null;
  task: string;
  ref_id: string | null;
}

/**
 * 退還並把提交標成 failed、放掉租約（OCR 另外刪照片）；全部以 settle_token 為條件，重送不會重複。
 * consumer 的失敗結算、死信佇列、回收卡住的預扣（onlyIfUnleased）共用這一支。
 */
export async function refundWithSubmission(db: D1Database, op: OpRef, reason: string, nowMs: number, options: { onlyIfUnleased?: boolean } = {}): Promise<boolean> {
  const now = nowSeconds(nowMs);
  return refundOp(db, {
    opId: op.id,
    reason,
    nowMs,
    ...(options.onlyIfUnleased ? { onlyIfUnleased: true } : {}),
    extra: (token) => {
      if (op.user_id === null || op.ref_id === null) return [];
      const statements = [
        db
          .prepare(
            `UPDATE submissions SET status = 'failed', lease_until = NULL, updated_at = ?1
             WHERE id = ?2 AND user_id = ?3 AND op_id = ?4 AND EXISTS (SELECT 1 FROM ai_ops WHERE id = ?4 AND settle_token = ?5)`,
          )
          .bind(now, op.ref_id, op.user_id, op.id, token),
      ];
      if (op.task === 'essay_ocr') {
        statements.push(
          db
            .prepare(
              `DELETE FROM submission_photo_temp WHERE submission_id = ?1 AND user_id = ?2
                 AND EXISTS (SELECT 1 FROM ai_ops WHERE id = ?3 AND settle_token = ?4)`,
            )
            .bind(op.ref_id, op.user_id, op.id, token),
        );
      }
      return statements;
    },
  });
}

/**
 * 依任務退還（死信佇列、回收卡住的預扣共用；docs/design/learning-assistant.md §4.8）：學習助手的任務退還並把 turn 或報告
 * 標成 failed（assist/refund.ts 的 refundWithAssistRef）；作文範文退還並把 exemplar_sets 的那一列標成 failed
 * （exemplars/refund.ts 的 refundWithExemplarSet，docs/design/model-essays.md §7.4）；其他任務照舊 refundWithSubmission。
 */
export function refundForOp(db: D1Database, op: OpRef, reason: string, nowMs: number, options: { onlyIfUnleased?: boolean } = {}): Promise<boolean> {
  if (isAssistTask(op.task)) return refundWithAssistRef(db, op, reason, nowMs, options);
  if (isExemplarTask(op.task)) return refundWithExemplarSet(db, op, reason, nowMs, options);
  return refundWithSubmission(db, op, reason, nowMs, options);
}

/** 全站暫停或恢復（今天的 ai_budget_daily.paused；一天一列，隔天自動恢復）。 */
export function setPausedStatement(db: D1Database, paused: boolean, nowMs: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO ai_budget_daily (tw_day, paused, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT(tw_day) DO UPDATE SET paused = excluded.paused, updated_at = excluded.updated_at`,
    )
    .bind(taiwanDay(nowMs), paused ? 1 : 0, nowSeconds(nowMs));
}
