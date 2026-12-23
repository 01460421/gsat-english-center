/**
 * 導覽上的兩個小數字（docs/design/highlighter-redesign.md §3）：單字到期的數量、AI 點數。都只是資訊，讀不到就不顯示。
 */
import type { AiQuotaResponse } from '@gsat/shared';
import { useEffect, useRef, useState } from 'react';
import { useAiAccess } from '../../features/writing/lib/access';
import { apiGet } from '../../lib/api';

/** 單字「每日學習」紀錄的鍵（features/vocab/lib/srs.ts 的 SRS_STORAGE_KEY；沒有紀錄的人不必下載那一包，所以先看有沒有這個鍵）。 */
export const SRS_KEY = 'gsat-vocab-srs';

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(SRS_KEY);
  } catch {
    return null;
  }
}

/** 現在到期的單字數；換頁時重算（在單字頁複習完再離開，數字就會變少）。直接讀 localStorage，不建立單字頁的 store。 */
export function useDueWords(enabled: boolean, pathname: string): number {
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const raw = readRaw();
    if (raw === null) {
      setDue(0);
      return;
    }
    let disposed = false;
    import('../../features/vocab/lib/srs').then(
      (m) => {
        if (!disposed) setDue(m.studySummary(m.parseSrsState(raw, Date.now()).state, [], Date.now()).dueNow);
      },
      () => {},
    );
    return () => {
      disposed = true;
    };
  }, [enabled, pathname]);
  return enabled ? due : 0;
}

export interface AiPoints {
  left: number;
  limit: number;
}

/** 同一段時間內換頁不重複讀額度。 */
const REFRESH_MS = 30_000;

/** 今天剩下的 AI 點數；只有可以用 AI 的人才讀 GET /api/ai/quota。 */
export function useAiPoints(enabled: boolean, pathname: string): AiPoints | null {
  const ready = useAiAccess().state === 'ready' && enabled;
  const [points, setPoints] = useState<AiPoints | null>(null);
  const readAt = useRef(0);
  // 還要不要這次的結果：登出或停用之後不要；只是換頁時照用。
  const wanted = useRef(false);
  useEffect(() => {
    wanted.current = ready;
    if (!ready) {
      readAt.current = 0;
      setPoints(null);
    }
    return () => {
      wanted.current = false;
    };
  }, [ready]);
  useEffect(() => {
    if (!ready || Date.now() - readAt.current < REFRESH_MS) return;
    readAt.current = Date.now();
    apiGet('/api/ai/quota').then(
      (body) => {
        const p = (body as Partial<AiQuotaResponse> | null)?.points;
        if (!wanted.current || typeof p?.day_limit !== 'number' || typeof p.day_used !== 'number') return;
        setPoints({ left: Math.max(0, p.day_limit - p.day_used), limit: p.day_limit });
      },
      () => {},
    );
  }, [ready, pathname]);
  return points;
}
