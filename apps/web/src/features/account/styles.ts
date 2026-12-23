/**
 * 帳號、AI 申請與後台頁共用的 Tailwind 類別字串。只用 index.css 的語意化顏色，深淺色主題自動跟著換；
 * 按鈕高度至少 44px（min-h-11），手機上手指點得準。
 */

import { btn } from '../../components/ui/buttons';
import { checkInputCls } from '../../components/ui/Check';
import { fieldCls as baseFieldCls } from '../../components/ui/fields';

export { calloutCls } from '../../components/ui/Card';

/** 按鈕：共用元件（components/ui/buttons.ts，設計文件 css-overhaul §4.1）。btnDanger 是觸發破壞性動作的紅字按鈕（danger-ghost）。 */
export const btnPrimary = btn('primary', 'md');
export const btnSecondary = btn('secondary', 'md');
export const btnDanger = btn('danger-ghost', 'md');

/** 桌機（≥ lg）限寬 28rem：窄版頁面的內容仍有 50rem 寬，暱稱這類短欄位不必拉滿（docs/design/desktop-ui.md §5.12）。 */
export const fieldCls = `${baseFieldCls} lg:max-w-md`;

/** 標籤：共用元件（components/ui/fields.ts）。 */
export { labelCls } from '../../components/ui/fields';

export const sectionTitleCls = 'text-section font-bold';

/** 文字旁的 checkbox（同意條款）：共用的 20px 原生元件，和第一行字對齊。 */
export const checkboxCls = `mt-0.5 ${checkInputCls}`;

export const pageTitleCls = 'text-title lg:text-title-lg';

/** 標題下面的內容：一段接一段，第一段不畫上緣線（標題已經分開了）。 */
export const pageBodyCls = 'mt-6 grid grid-cols-1 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0 [&>section+section]:border-t [&>section+section]:border-line [&>section+section]:pt-6 lg:[&>section+section]:pt-8';
