/**
 * checkbox／radio（docs/design/highlighter-redesign.md §6）：原生元件（20px、accent-primary），整個 <label> 是點擊範圍、至少 44 高。
 * 設定類的單選（作答方式、單字測驗題型、帳號年齡）用 card：一列一個選項、選中的整列淡底、圓圈和作答選項同一種
 * （has-[:checked] 寫在 label 上，不另外存狀態）。
 * 作答的選項不用這個，用 OptionRow.tsx（圓圈字母）。
 */
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';

/** 原生 checkbox／radio 本身。 */
export const checkInputCls = 'size-5 shrink-0 accent-primary';

/** 包住 checkbox／radio 與文字的 label（一般）。 */
export const checkLabelCls = 'flex min-h-11 cursor-pointer items-center gap-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted';

/** 同上，文字好幾行時 checkbox 對齊第一行。 */
export const checkLabelTopCls = 'flex min-h-11 cursor-pointer items-start gap-3 py-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted';

/** 單選清單的一列：沒有框，選中的整列淡底（和作答選項同一種樣子）。selected 不給時看 has-[:checked]。 */
export function choiceRowCls(selected?: boolean): string {
  const on = selected === undefined ? 'has-[:checked]:bg-primary-soft forced-colors:has-[:checked]:outline-2' : selected ? 'bg-primary-soft forced-colors:outline-2' : '';
  return `-mx-3 flex min-h-13 cursor-pointer items-center gap-3.5 rounded-control px-3 py-2.5 text-left transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus-ring) has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted has-[:disabled]:hover:bg-transparent ${on}`;
}

/** 有第二行說明的列：圓圈對齊第一行。 */
export const optionCardCls = choiceRowCls();
export const optionCardTopCls = `${choiceRowCls()} items-start!`;

/** 單選清單：一列一個選項，間距和作答選項（OptionList）相同。 */
export const choiceListCls = 'grid grid-cols-1 gap-1';

/** 單選清單的圓圈：和作答選項（OptionRow）同一種外框，選中塗滿墨色、中間一個點。 */
export const choiceDotCls =
  'grid size-5.5 shrink-0 appearance-none place-content-center rounded-full border-[1.5px] border-line-strong bg-bg outline-none before:size-2 before:scale-0 before:rounded-full before:bg-on-primary checked:border-primary checked:bg-primary checked:before:scale-100 disabled:border-line disabled:bg-surface-2 forced-colors:appearance-auto';

export interface CheckProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  type?: 'checkbox' | 'radio';
  label: ReactNode;
  /** 文字下方的補充說明（muted）。 */
  description?: ReactNode;
  /** 選項卡外觀。 */
  card?: boolean;
  labelClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Check({ type = 'checkbox', label, description, card = false, labelClassName, className, ref, ...rest }: CheckProps) {
  return (
    <label className={`${card ? (description ? optionCardTopCls : optionCardCls) : description ? checkLabelTopCls : checkLabelCls}${labelClassName ? ` ${labelClassName}` : ''}`}>
      <input ref={ref} type={type} {...rest} className={`${card && type === 'radio' ? choiceDotCls : checkInputCls}${description ? ' mt-0.5' : ''}${className ? ` ${className}` : ''}`} />
      <span className="min-w-0">
        <span className="block">{label}</span>
        {description && <span className="mt-0.5 block text-meta text-muted">{description}</span>}
      </span>
    </label>
  );
}
