/** 給聊天的錢用完了沒（GET /api/ai/quota 的 chat.budget_available）：打開聊天頁時讀一次。讀不到當成還有，送出時伺服器仍會擋。 */
import { useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';

export function useChatBudgetOut(enabled: boolean): boolean {
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    apiGet('/api/ai/quota').then(
      (body) => {
        const chat = (body as { chat?: { budget_available?: unknown } } | null)?.chat;
        if (current) setOut(chat?.budget_available === false);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [enabled]);
  return enabled && out;
}
