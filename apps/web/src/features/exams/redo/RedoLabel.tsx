/** 「再寫一次」按鈕的圖示與文字：歷屆試題的交卷結果與各科模擬卷的成績單共用。 */
import { RotateCcw } from 'lucide-react';

export function RedoLabel() {
  return (
    <>
      <RotateCcw aria-hidden="true" className="size-4" />
      再寫一次
    </>
  );
}
