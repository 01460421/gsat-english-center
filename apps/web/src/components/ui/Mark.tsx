/**
 * 螢光筆（docs/design/highlighter-redesign.md §1、§2）。一個畫面最多一處，標在「現在該看的地方」：下一件事的數量或名稱、
 * 正在問的空格、答案、文章裡被問到的詞、作答中的考卷。導覽、按鈕、標章都不用；沒有該標的東西就不標。
 *   預設   不換行的短字：微斜邊的色塊（.mark）
 *   run    會換行的英文：平的底色，每一行各自完整（.mark-run）
 * 用 <mark>：讀屏與高對比模式都認得；顏色、高對比與列印的底線在 index.css。數量、答案這些意思要寫在文字裡，不能只靠標記。
 */
import type { HTMLAttributes, ReactNode } from 'react';

export interface MarkProps extends HTMLAttributes<HTMLElement> {
  run?: boolean;
  children: ReactNode;
}

export function Mark({ run = false, className, children, ...rest }: MarkProps) {
  return (
    <mark {...rest} className={`${run ? 'mark-run' : 'mark'}${className ? ` ${className}` : ''}`}>
      {children}
    </mark>
  );
}
