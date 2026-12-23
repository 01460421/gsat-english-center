/** 聊天的錯誤文案：依代碼改寫幾種，其他（登入、同意、額度、連線）沿用寫作頁的 describeError。 */
import { CHAT_LIMITS } from '@gsat/shared';
import { ApiRequestError, isGatewayError } from '../../../lib/api';
import type { ChatQuotaPeriod } from './access';
import type { ErrorView } from '../../writing/lib/errors';
import { useErrorView } from '../../writing/lib/useErrorView';
import { useCallback } from 'react';

type Doing = 'send' | 'load' | 'delete';

/** 送出後沒收到回應：伺服器可能其實收到了。 */
export function isUncertain(err: unknown): boolean {
  return !(err instanceof ApiRequestError) || isGatewayError(err);
}

/**
 * 聊天的額度用完了（全站預算分給聊天的那一份，docs/design/chat.md §8 第 4 點）；不是就回 null。
 * 聊天不扣點，quota_day／quota_month 理論上不會出現，出現時也照這個說法，不提點數。
 */
export function chatQuotaPeriodOf(err: unknown): ChatQuotaPeriod | null {
  if (!(err instanceof ApiRequestError)) return null;
  if (err.code === 'quota_month') return 'month';
  if (err.code === 'site_budget') return err.reason?.includes('month') ? 'month' : 'day';
  return err.code === 'quota_day' || err.code === 'daily_limit' ? 'day' : null;
}

export function chatErrorMessage(err: unknown, doing: Doing): string | null {
  if (isUncertain(err)) return doing === 'send' ? '沒有收到伺服器的回應，你的問題還留在輸入框。請先看對話列表裡有沒有這一則，沒有再送一次。' : null;
  // 聊天沒辦法回答的次數另外計算（伺服器的 chat_refunds）：今天不能再請 AI，本站資料照常。
  if ((err as ApiRequestError).reason === 'chat_refunds') return '今天 AI 沒辦法回答的次數太多了，請明天再來；查單字和找練習照常。';
  // 額度還有，只是同時太多人在用（不是自己還有任務沒完成）。
  if ((err as ApiRequestError).reason === 'chat_busy') return '現在很多人在用聊天，請等一下再送出；查單字和找練習照常。';
  switch ((err as ApiRequestError).code) {
    case 'busy':
      return '請等前一個 AI 任務完成再送出。';
    case 'conflict':
      return doing === 'delete' ? '這段對話還有回答在進行中，完成後再刪除。' : '上一則還在回答，或這段對話剛剛有變動。請稍候再送出。';
    case 'not_found':
      return '找不到這段對話，可能已經刪除或超過保存期限（180 天）。';
    case 'assist_limit':
      return (err as ApiRequestError).reason === 'rounds_per_thread'
        ? `這段對話已經問了 ${CHAT_LIMITS.roundsPerThread} 輪，請開新對話繼續問。`
        : '現在不能再開新對話，請接著之前的對話問，或明天再試。';
    case 'assist_source_unavailable':
      return '現在讀不到這一題，問題沒有送出。請稍後再試，或不附題目直接問。';
    case 'assist_input_invalid':
    case 'bad_request':
    case 'payload_too_large':
      return `這則問題沒有辦法送出，請縮短或換個說法（最多 ${CHAT_LIMITS.messageMaxChars} 字）。`;
    case 'not_configured':
      return 'AI 講解目前沒有開放。查單字和找練習照常。';
    default:
      return null;
  }
}

export function useChatErrorView(): (err: unknown, doing: Doing) => Promise<ErrorView> {
  const errorView = useErrorView();
  return useCallback(
    async (err, doing) => {
      const own = chatErrorMessage(err, doing);
      if (own !== null) return { message: own };
      const view = await errorView(err);
      return view.action?.to === '/ai/apply' && view.action.label === '申請 AI 批改' ? { ...view, action: { label: '申請使用 AI', to: '/ai/apply' } } : view;
    },
    [errorView],
  );
}
