/**
 * 面板（docs/design/highlighter-redesign.md §6）：手機從底部升起、桌機是置中的對話框。放設定、題號一覽、篩選這類「看一下、改一下就關」的東西。
 * 就是 Dialog 加 sheet：焦點、Esc、背景 inert、關閉後焦點回到按鈕都一樣；確認（刪除、交卷）用 Dialog，不要用這個。
 */
import { Dialog, type DialogProps } from './Dialog';

export type SheetProps = Omit<DialogProps, 'sheet' | 'dim'>;

export function Sheet(props: SheetProps) {
  return <Dialog {...props} sheet />;
}
