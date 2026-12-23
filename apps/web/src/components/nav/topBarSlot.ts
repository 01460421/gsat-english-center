/**
 * 手機頂端列裡給頁面放標題與按鈕的位置（docs/design/highlighter-redesign.md §4 聊天）：對話 /chat/:id 的標題、對話列表與開新對話
 * 放進頂端列，不另外占一列。元素由 Layout 提供；不在 Layout 裡（元件測試）時是 null，頁面照原本的位置 render。
 */
import { createContext, useContext } from 'react';

export const TopBarSlotContext = createContext<HTMLElement | null>(null);

export function useTopBarSlot(): HTMLElement | null {
  return useContext(TopBarSlotContext);
}
