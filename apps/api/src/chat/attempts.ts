/**
 * 學習聊天的花費護欄（docs/design/chat.md §8 第 4 點）。
 *
 *   chatPaidAttempts     這一則還能付費產生幾次：最多 CHAT_PAID_ATTEMPTS（2）次，跨 Queue 投遞累計。沒有它，「付費的截斷 → API 錯誤 →
 *                        重送」每次投遞都重新拿到 2 次，實際花費會超過預扣，60% 上限就擋不準。同作文範文的 exemplars/attempts.ts；
 *                        差別是聊天的語意失敗（整則空白）也收費，而且沒有另外的欄位可記，所以直接數有成本的呼叫。
 *                        API 錯誤與逾時記成 0 元，不算在內（照既有規則最多 4 次投遞）。
 *   alertHeavyChatUser   聊天不限則數，一位使用者就可能用掉大半額度：今天的花費到聊天每日額度的 CHAT_USER_ALERT_PERCENT 時寫一筆
 *                        ops_events（一人一天一筆，只有假名與金額）。只通知，不擋。
 *   alertChatMonth       這個月全站的 AI 費用到聊天月額度的 50%、80%（CHAT_MONTH_ALERT_PERCENTS）時各寫一筆 ops_events：每天都用滿的話，
 *                        月額度會比月底早用完，站主要提早知道（docs/design/tutor.md §10 第 1 點）。只通知，不擋、不配速。
 */
import { CHAT_USER_ALERT_PERCENT } from '../ai/guard';
import { CHAT_PAID_ATTEMPTS } from '../ai/tasks';
import { taiwanDayStart } from '../assist/repo';
import { taiwanDay, taiwanMonth } from '../time';

export interface PaidAttempts {
  remaining: number;
  /** 用完時的退還原因：最後一次付費的呼叫是截斷，或內容不能用。 */
  reason: 'max_tokens' | 'invalid_output';
}

export async function chatPaidAttempts(db: D1Database, opId: string): Promise<PaidAttempts> {
  const { results } = await db.prepare('SELECT stop_reason FROM ai_calls WHERE op_id = ?1 AND cost_micros > 0 ORDER BY id').bind(opId).all<{ stop_reason: string | null }>();
  return { remaining: Math.max(0, CHAT_PAID_ATTEMPTS - results.length), reason: results.at(-1)?.stop_reason === 'max_tokens' ? 'max_tokens' : 'invalid_output' };
}

export async function alertHeavyChatUser(db: D1Database, o: { userId: number; userRef: string | null; dayShareMicros: number; nowMs: number }): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO ops_events (kind, severity, detail_json)
         SELECT 'chat_user_heavy', 'warn', json_object('user_ref', ?1, 'usd_micros', spent, 'percent', ?5)
           FROM (SELECT COALESCE(SUM(usd_actual_micros), 0) AS spent FROM ai_ops WHERE user_id = ?2 AND tw_day = ?3 AND task = 'assist_chat')
          WHERE spent * 100 >= ?4 * ?5
            AND NOT EXISTS (SELECT 1 FROM ops_events WHERE kind = 'chat_user_heavy' AND created_at >= ?6 AND json_extract(detail_json, '$.user_ref') IS ?1)`,
      )
      .bind(o.userRef, o.userId, taiwanDay(o.nowMs), Math.max(1, o.dayShareMicros), CHAT_USER_ALERT_PERCENT, taiwanDayStart(o.nowMs))
      .run();
  } catch (err) {
    // 通知寫不進去不影響已經完成的回答。
    console.error(JSON.stringify({ event: 'chat_user_heavy_failed', error: err instanceof Error ? err.name : 'unknown' }));
  }
}

export const CHAT_MONTH_ALERT_PERCENTS = [50, 80] as const;

/** 算的是全部 AI 的費用（和預扣擋聊天用的同一個數字），不只聊天的；一個月、一個門檻各一筆。 */
export async function alertChatMonth(db: D1Database, o: { monthShareMicros: number; nowMs: number }): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO ops_events (kind, severity, detail_json)
         SELECT 'chat_month_budget', 'warn', json_object('tw_month', ?1, 'percent', p.value, 'usd_micros', m.spent, 'limit_micros', ?2)
           FROM json_each(?3) p, (SELECT COALESCE(SUM(online_usd_micros), 0) AS spent FROM ai_budget_daily WHERE tw_day BETWEEN ?1 || '-01' AND ?1 || '-31') m
          WHERE m.spent * 100 >= ?2 * p.value
            AND NOT EXISTS (SELECT 1 FROM ops_events e WHERE e.kind = 'chat_month_budget' AND json_extract(e.detail_json, '$.tw_month') = ?1 AND json_extract(e.detail_json, '$.percent') = p.value)`,
      )
      .bind(taiwanMonth(o.nowMs), Math.max(1, o.monthShareMicros), JSON.stringify(CHAT_MONTH_ALERT_PERCENTS))
      .run();
  } catch (err) {
    console.error(JSON.stringify({ event: 'chat_month_budget_failed', error: err instanceof Error ? err.name : 'unknown' }));
  }
}
