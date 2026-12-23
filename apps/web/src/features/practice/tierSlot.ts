/** 題型頁頁首右邊放難度按鈕的位置（手機）：頁首在 SectionPractice.tsx，按鈕在按需載入的 BankPractice.tsx，用 portal 接起來。 */
import { createContext } from 'react';

export const TierSlotContext = createContext<HTMLElement | null>(null);
