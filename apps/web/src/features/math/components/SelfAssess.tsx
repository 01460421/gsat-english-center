/** 非選擇題的自評分數（成績頁與依主題挑歷屆題共用）：0～配分，看完詳解後自己選。 */
import type { MathItem } from '@gsat/shared';
import { useId } from 'react';
import { Select } from '../../../components/ui/Field';

export function SelfAssess({ item, value, onChange }: { item: MathItem; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const id = useId();
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <label htmlFor={id} className="font-semibold">
        自評分數
      </label>
      <Select
        compact
        wrapperClassName="w-24"
        id={id}
        value={value === undefined ? '' : String(value)}
        onChange={(e) => onChange(e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))}
      >
        <option value="">未評</option>
        {Array.from({ length: item.points + 1 }, (_, k) => (
          <option key={k} value={k}>
            {k} 分
          </option>
        ))}
      </Select>
      <span className="text-meta text-muted">／{item.points} 分：看完詳解後，依自己的計算過程與答案給分（只存在這台裝置，不列入自動批改）。</span>
    </div>
  );
}
