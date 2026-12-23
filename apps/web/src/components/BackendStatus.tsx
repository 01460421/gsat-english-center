/**
 * 後端連線狀態（首頁）。呼叫 GET /api/health；連得上時什麼都不顯示，連不上才說明哪些功能暫時不能用。
 *
 * 不把錯誤細節丟給學生：單字、題庫、歷屆試題不靠後端，後端掛掉不該讓整頁看起來壞掉。
 * 逾時設 8 秒：Worker 冷啟動通常不到 1 秒，超過這麼久多半是根本連不到。
 */
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { fetchHealth } from '../lib/api';
import { btn } from './ui/buttons';

const TIMEOUT_MS = 8000;

export function BackendStatus() {
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // disposed：元件卸載（或 StrictMode 開發模式的第一次掛載被拆掉）時，不要再更新狀態，
    // 也不要把「我們自己取消的請求」誤判成後端未連線。
    let disposed = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const settle = (failed: boolean) => {
      if (disposed) return;
      setOffline(failed);
      setChecking(false);
    };
    fetchHealth({ signal: controller.signal })
      .then(
        () => settle(false),
        () => settle(true),
      )
      .finally(() => clearTimeout(timer));
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    if (checking) return;
    setChecking(true);
    setAttempt((n) => n + 1);
  }, [checking]);

  return (
    // 外層一直在：螢幕閱讀器才會唸出之後放進來的訊息。
    <div role="status" aria-live="polite">
      {offline && (
        <div className="mt-3 flex max-w-3xl flex-wrap items-center gap-x-3 rounded-control border border-line bg-surface-2 px-3 py-1 text-meta">
          <p className="min-w-0 py-1">
            <span className="font-semibold">後端未連線</span>
            ，登入與 AI 功能暫時不能用；單字、題庫和歷屆試題照常。
          </p>
          {/* 檢查中不用 disabled：焦點才會留在按鈕上。 */}
          <button type="button" onClick={retry} aria-disabled={checking || undefined} className={btn('link', 'sm', 'gap-1')}>
            <RefreshCw aria-hidden="true" className="size-3.5" />
            {checking ? '檢查中…' : '重新檢查'}
          </button>
        </div>
      )}
    </div>
  );
}
