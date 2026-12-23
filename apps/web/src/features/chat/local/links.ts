/** 第一層能指路的頁面：和 AI 能選的是同一份清單。 */
import { CHAT_LINKS, type ChatLinkCode } from '@gsat/shared';

export type LocalLinkCode = ChatLinkCode;

export const LOCAL_LINKS: Record<LocalLinkCode, { path: string; label: string }> = CHAT_LINKS;
