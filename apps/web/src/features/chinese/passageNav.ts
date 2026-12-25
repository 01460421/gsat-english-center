/** 從題目或詳解跳到選文的某一段：桌機捲左欄，手機打開選文面板。 */
import type { ChinesePassage } from '@gsat/shared';
import { createContext } from 'react';

export interface PassageNav {
  /** 這一題看得到的選文（題組共用的與自己的）。 */
  passages: readonly ChinesePassage[];
  /** from：從哪一題按的，選文那邊會有「回到第 8 題」。 */
  show: (passage: string, paragraph: number | null, from?: string) => void;
}

export const PassageNavContext = createContext<PassageNav>({ passages: [], show: () => undefined });
