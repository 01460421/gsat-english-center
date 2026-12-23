/** 聊天的錯誤文案：依代碼改寫幾種，其他（登入、同意、額度、連線）沿用寫作頁的 describeError。 */
import { CHAT_LIMITS } from '@gsat/shared';
import { ApiRequestError, isGatewayError } from '../../../lib/api';
import type { ErrorView } from '../../writing/lib/errors';
import { useErrorView } from '../../writing/lib/useErrorView';
import { useCallback } from 'react';

type Doing = 'send' | 'load' | 'delete';

/** 送出後沒收到回應：伺服器可能其實收到了。 */
export function isUncertain(err: unknown): boolean {
  return !(err instanceof ApiRequestError) || isGatewayError(err);
}

export function chatErrorMessage(err: unknown, doing: Doing): string | null {
  if (isUncertain(err)) return doing === 'send' ? '沒有收到伺服器的回應，你的問題還留在輸入框。請先看對話列表裡有沒有這一則，沒有再送一次。' : null;
  switch ((err as ApiRequestError).code) {
    case 'busy':
      return '請等前一個 AI 任務完成再送出。';
    case 'conflict':
      return doing === 'delete' ? '這段對話還有回答在進行中，完成後再刪除。' : '上一則還在回答，或這段對話剛剛有變動。請稍候再送出；這次沒有扣點。';
    case 'not_found':
      return '找不到這段對話，可能已經刪除或超過保存期限（180 天）。';
    case 'assist_limit':
      return (err as ApiRequestError).reason === 'rounds_per_thread'
        ? `這段對話已經問了 ${CHAT_LIMITS.roundsPerThread} 輪，請開新對話繼續問。`
        : `今天已經開了 ${CHAT_LIMITS.threadsPerDay} 段新對話，請接著之前的對話問，或明天再開。`;
    case 'assist_input_invalid':
    case 'bad_request':
    case 'payload_too_large':
      return `這則問題沒有辦法送出，請縮短或換個說法（最多 ${CHAT_LIMITS.messageMaxChars} 字）。`;
    case 'not_configured':
      return 'AI 講解目前沒有開放，這次沒有扣點。';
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
