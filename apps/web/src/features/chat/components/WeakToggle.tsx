/** 「參考我的錯題」開關：關著時寫明打開會送什麼，打開後列出實際送出的數字。 */
import type { ChatWeakSpot } from '@gsat/shared';
import { Check } from '../../../components/ui/Check';
import { WEAK_DAYS, weakText } from '../lib/weak';

export function WeakToggle({ on, spots, onChange }: { on: boolean; spots: readonly ChatWeakSpot[]; onChange: (on: boolean) => void }) {
  return (
    <Check
      checked={on}
      onChange={(e) => onChange(e.currentTarget.checked)}
      label={<span className="text-meta font-semibold">參考我的錯題</span>}
      description={
        !on
          ? `打開後，每次請 AI 講解都會附上這台裝置最近 ${WEAK_DAYS} 天各大題的作答數與答錯數；不含題目、分數與姓名。`
          : spots.length > 0
            ? `每次請 AI 講解會附上：${weakText(spots)}。不含題目、分數與姓名。`
            : `這台裝置最近 ${WEAK_DAYS} 天沒有答錯的紀錄，目前不會附上任何資料。`
      }
    />
  );
}
