/**
 * 從哪裡來：清單、頂標題、單元頁把自己的網址放在連結的 state，點進去那一頁的返回連結就回到那裡（篩選也還在）。
 * 直接打網址、從外面進來沒有 state，返回連結照原本的分類。
 */
import { useState } from 'react';
import { useLocation } from 'react-router';

export interface Origin {
  to: string;
  label: string;
  /** 那一頁自己又是從哪裡來的。 */
  back?: Origin;
}
export const fromHere = (to: string, label: string, back?: Origin | null): { from: Origin } => ({ from: { to, label, ...(back ? { back } : {}) } });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** state 存在瀏覽器的上一頁紀錄裡，改版前的可能長得不一樣：只收站內網址。 */
export function originOf(state: unknown): Origin | null {
  const from = isObject(state) ? state['from'] : null;
  if (!isObject(from) || typeof from['to'] !== 'string' || !/^\/(?!\/)/.test(from['to']) || typeof from['label'] !== 'string') return null;
  const back = originOf({ from: from['back'] });
  return { to: from['to'], label: from['label'], ...(back ? { back } : {}) };
}
/** 打開這一頁時的來處；在頁面裡換分頁、改篩選（網址換了）不會忘記。 */
export function useOrigin(): Origin | null {
  const { state } = useLocation();
  const [first] = useState(() => originOf(state));
  return first;
}
