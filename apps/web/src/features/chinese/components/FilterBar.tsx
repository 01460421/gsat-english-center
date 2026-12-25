/** 篩選：題型、主題、難度，交卷後加「沒拿滿分」。桌機排在題目前面；手機收成一個「篩選」，選項在面板裡。 */
import {
  CHINESE_DIFFICULTY_LEVELS,
  CHINESE_ITEM_TYPES,
  CHINESE_ITEM_TYPE_LABELS,
  CHINESE_UNITS,
  type ChineseItem,
  type ChineseUnit,
} from '@gsat/shared';
import { SlidersHorizontal } from 'lucide-react';
import { useId, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { Check } from '../../../components/ui/Check';
import { Select } from '../../../components/ui/Field';
import { labelCls } from '../../../components/ui/fields';
import { Sheet } from '../../../components/ui/Sheet';
import { ChoiceChip } from '../../../components/ui/Tabs';
import { useIsDesktop } from '../../../lib/media';
import { listUnits, unitCounts, type ChineseFilter } from '../filter';

function Pills<T extends string>({ legend, value, options, onChange }: { legend: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (v: T | null) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={labelCls}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {[{ value: null, label: '全部' }, ...options].map((o) => (
          <ChoiceChip key={o.value ?? 'all'} name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="min-h-11! lg:min-h-9!">
            {o.label}
          </ChoiceChip>
        ))}
      </div>
    </fieldset>
  );
}

const NOTE = '主題與難度是本站標示的，不是官方分類；選擇題的難度參考全國答對率。';

export function FilterBar({
  items,
  filter,
  onChange,
  shown,
  submitted,
  byUnit,
}: {
  /** 沒篩選前的全部題目：只列出有題目的題型與主題。 */
  items: readonly ChineseItem[];
  filter: ChineseFilter;
  /** 只給改了的條件。 */
  onChange: (patch: Partial<ChineseFilter>) => void;
  shown: number;
  submitted: boolean;
  /** 能不能依主題篩選（主題題組本來就只有一個主題）。 */
  byUnit: boolean;
}) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const unitId = useId();
  const types = CHINESE_ITEM_TYPES.filter((t) => items.some((i) => i.type === t));
  const units = listUnits(unitCounts(items));
  const levels = CHINESE_DIFFICULTY_LEVELS.filter((l) => items.some((i) => i.level === l));
  const controls = (
    <>
      {types.length > 1 && (
        <Pills legend="題型" value={filter.type} options={types.map((t) => ({ value: t, label: CHINESE_ITEM_TYPE_LABELS[t] }))} onChange={(type) => onChange({ type })} />
      )}
      {levels.length > 0 && <Pills legend="難度" value={filter.level} options={levels.map((l) => ({ value: l, label: l }))} onChange={(level) => onChange({ level })} />}
      {byUnit && (
        <div className="min-w-0">
          <label htmlFor={unitId} className={labelCls}>
            主題
          </label>
          <Select compact id={unitId} wrapperClassName="w-full sm:w-72" className="w-full" value={filter.unit ?? ''} onChange={(e) => onChange({ unit: (e.currentTarget.value || null) as ChineseUnit | null })}>
            <option value="">全部主題</option>
            {units.map((u) => (
              <option key={u.unit} value={u.unit}>
                {u.name}（{u.count} 題）
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
  const miss = submitted && <Check checked={filter.miss} onChange={(e) => onChange({ miss: e.currentTarget.checked })} label="只看沒拿滿分的選擇題" />;
  const count = (
    <p role="status" className="text-meta text-muted tabular-nums">
      {shown === items.length ? `列出全部 ${items.length} 題` : `列出 ${items.length} 題中的 ${shown} 題`}
    </p>
  );
  if (isDesktop) {
    return (
      <section aria-label="篩選題目" className="space-y-3 border-b border-line pb-5">
        <div className="flex flex-wrap gap-x-8 gap-y-3">{controls}</div>
        {miss}
        {count}
        <p className="text-meta text-muted">{NOTE}</p>
      </section>
    );
  }
  const picked = [filter.type && CHINESE_ITEM_TYPE_LABELS[filter.type], filter.unit && CHINESE_UNITS[filter.unit], filter.level, filter.miss && '沒拿滿分'].filter(Boolean).join('・');
  return (
    <section aria-label="篩選題目" className="flex items-center justify-between gap-3">
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={btn('secondary', 'sm', 'min-w-0')}>
        <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 truncate">篩選{picked && `：${picked}`}</span>
      </button>
      {!open && <div className="shrink-0">{count}</div>}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="篩選題目"
        actions={
          <button type="button" onClick={() => setOpen(false)} className={btn('primary', 'md')}>
            看 {shown} 題
          </button>
        }
      >
        <div className="space-y-4">
          {controls}
          {miss}
          {open && count}
          <p className="text-meta text-muted">{NOTE}</p>
        </div>
      </Sheet>
    </section>
  );
}
