/** 一段對話的輪詢：有進行中的一輪才繼續問；沿用寫作批改的 Poller（每 2 秒，3 分鐘後每 15 秒），分頁看不到時暫停。 */
import type { ChatThreadDetail } from '@gsat/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Poller, type PollSnapshot } from '../../writing/lib/polling';
import { getChatThread } from './chatApi';

export type ThreadSnapshot = PollSnapshot<ChatThreadDetail>;

export function useThreadPoller(id: string | null): { snapshot: ThreadSnapshot; restart: () => void } {
  const [snapshot, setSnapshot] = useState<ThreadSnapshot>({ phase: 'loading', detail: null, speed: 'fast', error: null });
  const ref = useRef<Poller<ChatThreadDetail> | null>(null);
  useEffect(() => {
    if (id === null) return;
    const poller = new Poller<ChatThreadDetail>({ load: (signal) => getChatThread(id, signal), isPending: (d) => d.pending !== null, onChange: setSnapshot });
    ref.current = poller;
    poller.start();
    const onVisibility = () => {
      if (poller.current.phase !== 'polling') return;
      if (document.visibilityState === 'hidden') poller.stop();
      else poller.start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      poller.stop();
      ref.current = null;
    };
  }, [id]);
  const restart = useCallback(() => ref.current?.restart(), []);
  return { snapshot, restart };
}
