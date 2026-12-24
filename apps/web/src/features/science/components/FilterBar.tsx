/** 篩選：領域、單元、難度，交卷後加「沒拿滿分」。桌機排在題目前面；手機收成一個「篩選」，選項在面板裡。 */
import {
  SCIENCE_DIFFICULTY_LEVELS,
  SCIENCE_FIELDS,
  SCIENCE_FIELD_LABELS,
  SCIENCE_UNIT_LABELS,
  type ScienceField,
  type ScienceItem,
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
import { groupUnits, unitCounts, type ScienceFilter } from '../filter';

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

export const fieldGroupLabel = (field: ScienceField | 'common') => (field === 'common' ? '跨領域' : SCIENCE_FIELD_LABELS[field]);

const NOTE = '領域、單元與難度是本站標示的，不是官方分類；選擇題的難度參考全國答對率。';

export function FilterBar({
  items,
  filter,
  onChange,
  shown,
  submitted,
  byUnit,
}: {
  /** 沒篩選前的全部題目：只列出有題目的領域與單元。 */
  items: readonly ScienceItem[];
  filter: ScienceFilter;
  onChange: (f: ScienceFilter) => void;
  shown: number;
  submitted: boolean;
  /** 能不能依領域與單元篩選（單元題組本來就只有一個單元）。 */
  byUnit: boolean;
}) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const unitId = useId();
  const fields = SCIENCE_FIELDS.filter((f) => items.some((i) => i.field === f));
  const inField = (field: ScienceField | null) => unitCounts(items.filter((i) => field === null || i.field === field));
  const units = groupUnits(inField(filter.field));
  const levels = SCIENCE_DIFFICULTY_LEVELS.filter((l) => items.some((i) => i.level === l));
  const controls = (
    <>
      {byUnit && fields.length > 1 && (
        <Pills
          legend="領域"
          value={filter.field}
          options={fields.map((f) => ({ value: f, label: SCIENCE_FIELD_LABELS[f] }))}
          // 換領域後那個領域沒有原本選的單元，就一起放掉，不會篩到剩 0 題。
          onChange={(field) => onChange({ ...filter, field, unit: filter.unit !== null && inField(field)[filter.unit] ? filter.unit : null })}
        />
      )}
      {levels.length > 0 && <Pills legend="難度" value={filter.level} options={levels.map((l) => ({ value: l, label: l }))} onChange={(level) => onChange({ ...filter, level })} />}
      {byUnit && (
        <div className="min-w-0">
          <label htmlFor={unitId} className={labelCls}>
            單元
          </label>
          <Select compact id={unitId} wrapperClassName="w-full sm:w-72" className="w-full" value={filter.unit ?? ''} onChange={(e) => onChange({ ...filter, unit: e.currentTarget.value || null })}>
            <option value="">全部單元</option>
            {units.map((g) => (
              <optgroup key={g.field} label={fieldGroupLabel(g.field)}>
                {g.units.map((u) => (
                  <option key={u.unit} value={u.unit}>
                    {u.name}（{u.count} 題）
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
      )}
    </>
  );
  const miss = submitted && <Check checked={filter.miss} onChange={(e) => onChange({ ...filter, miss: e.currentTarget.checked })} label="只看沒拿滿分的選擇題" />;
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
  const picked = [filter.field && SCIENCE_FIELD_LABELS[filter.field], filter.unit && SCIENCE_UNIT_LABELS[filter.unit], filter.level, filter.miss && '沒拿滿分'].filter(Boolean).join('・');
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
