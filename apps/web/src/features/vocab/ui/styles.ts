/**
 * 單字模組共用的 Tailwind 類別字串。只用 index.css 定義的語意化顏色（bg-surface、text-muted…），
 * 深淺色主題自動跟著換。按鈕高度至少 44px（min-h-11）：手機上手指點得準（WCAG 2.5.8 的建議尺寸）。
 */

import { btn, iconBtnCls } from '../../../components/ui/buttons';

/** 按鈕：共用元件（components/ui/buttons.ts，設計文件 css-overhaul §4.1）。 */
export const btnPrimary = btn('primary', 'md');
export const btnSecondary = btn('secondary', 'md');
export const btnText = btn('ghost', 'md');
/** 單獨一行的底線文字動作（返回、查看單字卡）。 */
export const btnLink = btn('link', 'sm');
export const iconBtn = iconBtnCls;

/**
 * 輸入框、標籤：共用元件（components/ui/fields.ts，設計文件 css-overhaul §4.2）。fieldBaseCls 不含邊框顏色：要依狀態換邊框色
 * （答對綠、答錯紅）時用它再自己加顏色（同一個元素同時有 border-line-strong 和 border-bad 時，CSS 裡排在後面的 border-line-strong 會贏）。
 */
export { fieldBaseCls, fieldCls, labelCls } from '../../../components/ui/fields';

export const sectionTitleCls = 'text-section font-bold';

/** 英文單字：和試題一樣用襯線字。 */
export const wordCls = 'font-exam font-bold';
/** 單字卡、翻卡與測驗裡最大的那個英文字。 */
export const bigWordCls = `${wordCls} max-w-full text-5xl leading-tight break-words lg:text-6xl`;

/** 新分頁連結旁的補充說明（螢幕閱讀器才唸）。 */
export const NEW_TAB_HINT = '（另開新分頁）';
