/**
 * 題目放在哪一頁。卷子頁只有一卷，題號就是作答紀錄與錨點的鍵；依主題挑歷屆題把各卷的題目放在同一頁，題號會重複，
 * 鍵前面加卷子 id（「gsat-matha-115:3」），標題前面加卷子名稱（「115 數A 第 3 題」）。
 */
import { mathUnitItemKey } from '@gsat/shared';
import { createContext, use } from 'react';

export interface MathItemScope {
  paperId: string;
  /** 卷子的短名稱：「115 數A」。 */
  paperName: string;
  /** 題號旁邊的補充：答對率、難度、是否超出現行學測範圍。 */
  note: (label: string) => string | null;
}

/** null＝卷子頁。 */
export const MathItemScopeContext = createContext<MathItemScope | null>(null);

export function useMathItemScope(): MathItemScope | null {
  return use(MathItemScopeContext);
}

export function mathItemKey(scope: MathItemScope | null, label: string): string {
  return scope ? mathUnitItemKey(scope.paperId, label) : label;
}
