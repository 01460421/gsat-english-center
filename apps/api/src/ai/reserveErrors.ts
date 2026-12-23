/**
 * 預扣失敗 → 錯誤回應（寫作批改的 /api/ai/* 與學習助手的 /api/assist/* 共用；docs/design/learning-assistant.md §4.4 第 11 步）。
 * 從 routes.ts 搬來，寫作批改的回應一個字都不變。
 *
 *   - 個人額度（點數、篇數、同時任務）429、全站（暫停、預算）503；message 是 AI_ERROR_MESSAGES 的中文。
 *   - 學習助手的家族上限（每天 2 份報告、6 次拍照轉錄、3 篇國寫範文）同樣是 daily_limit，另外帶 error.reason（任務代號），
 *     前端依它改字（「今天已經產生 2 份學習報告」）。作文的 daily_limit 不帶 reason（回應不變）。
 *   - 每日退還上限（guard.ts 的 AI_REFUNDS_PER_DAY）回 429 rate_limited，第一次擋下時寫 ops_events（同一人同一天只寫一次）。
 *   - 學習聊天自己的額度（全站預算的 60%）用完回 503 site_budget，帶 reason＝chat_budget_day 或 chat_budget_month：前端依它說
 *     「聊天額度用完」，不要說成整個 AI 都停了。聊天的退還上限另外計算，回 429 rate_limited、reason＝chat_refunds。
 *     額度還有、只是同時太多人在用，回 429 busy、reason＝chat_busy（和「你自己還有任務在處理」的 busy 分開）。
 */
import { AI_ERROR_MESSAGES, ASSIST_LIMITS, type AiReserveErrorCode, type AiTask } from '@gsat/shared';
import { ApiError } from '../errors';
import { nowSeconds } from '../time';
import { AI_REFUNDS_PER_DAY, CHAT_REFUNDS_PER_DAY, type ReserveFailureCode } from './guard';
import { opsEvent } from './ledger';

/** 預扣失敗代碼 → HTTP 狀態（個人 429、全站 503；設計文件 §2.2）。 */
export const RESERVE_STATUS: Record<AiReserveErrorCode, 429 | 503> = {
  quota_day: 429,
  quota_month: 429,
  daily_limit: 429,
  busy: 429,
  ai_paused: 503,
  site_budget: 503,
};

export const REFUND_LIMIT_MESSAGE = `今天 AI 無法完成的次數太多了（照片看不出是作文、AI 無法批改等，每天最多 ${AI_REFUNDS_PER_DAY} 次），請明天再試`;

export const CHAT_REFUND_LIMIT_MESSAGE = `今天聊天沒有辦法回答的次數太多了（每天最多 ${CHAT_REFUNDS_PER_DAY} 次），請明天再來；查單字和找練習照常`;

/** 學習聊天的額度用完（docs/design/chat.md §8 第 4 點）。 */
export const CHAT_BUDGET_MESSAGES = {
  chat_budget_day: '今天的聊天額度用完了，明天再來；查單字和找練習照常',
  chat_budget_month: '這個月的聊天額度用完了，下個月再來；查單字和找練習照常',
} as const;

export const CHAT_BUSY_MESSAGE = '現在很多人在用聊天，請等一下再送出；查單字和找練習照常';

/** 學習助手家族上限的訊息（前端依 error.reason 顯示自己的文案，這裡給開發者看）。 */
const ASSIST_DAILY_LIMIT_MESSAGES: Partial<Record<AiTask, string>> = {
  assist_report: `今天已經產生 ${ASSIST_LIMITS.reportsPerDay} 份學習報告，明天再試`,
  assist_ocr: `今天的拍照轉錄已經 ${ASSIST_LIMITS.ocrPerDay} 次，可以改用「貼上文字」`,
  assist_zh_exemplar: `今天已經產生 ${ASSIST_LIMITS.zhExemplarsPerDay} 篇國寫範文，明天再試`,
};

/** 預扣失敗 → 錯誤回應。每日退還上限第一次擋下時寫 ops_events（同一人同一天只寫一次）。 */
export async function reserveFailure(db: D1Database, code: ReserveFailureCode, ref: string | null, task: AiTask, nowMs: number): Promise<ApiError> {
  if (code === 'daily_limit') {
    const assistMessage = ASSIST_DAILY_LIMIT_MESSAGES[task];
    if (assistMessage) return new ApiError(429, 'daily_limit', assistMessage, { reason: task });
  }
  if (code === 'chat_budget_day' || code === 'chat_budget_month') return new ApiError(503, 'site_budget', CHAT_BUDGET_MESSAGES[code], { reason: code });
  if (code === 'chat_busy') return new ApiError(429, 'busy', CHAT_BUSY_MESSAGE, { reason: code });
  if (code !== 'refund_limit') return new ApiError(RESERVE_STATUS[code], code, AI_ERROR_MESSAGES[code]);
  const chat = task === 'assist_chat';
  const since = nowSeconds(nowMs) - 86_400;
  const seen = ref
    ? await db
        .prepare(`SELECT 1 AS x FROM ops_events WHERE kind = 'ai_refund_limit' AND created_at > ?1 AND json_extract(detail_json, '$.user_ref') = ?2
                    AND (json_extract(detail_json, '$.task') = 'assist_chat') = ?3 LIMIT 1`)
        .bind(since, ref, chat ? 1 : 0)
        .first<{ x: number }>()
        .catch(() => null)
    : null;
  if (!seen) await opsEvent(db, 'ai_refund_limit', 'warn', { user_ref: ref, task, limit: chat ? CHAT_REFUNDS_PER_DAY : AI_REFUNDS_PER_DAY });
  if (chat) return new ApiError(429, 'rate_limited', CHAT_REFUND_LIMIT_MESSAGE, { reason: 'chat_refunds' });
  return new ApiError(429, 'rate_limited', REFUND_LIMIT_MESSAGE);
}
