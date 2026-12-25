/**
 * 作答的選項（docs/design/highlighter-redesign.md §4）：一欄一列、圓圈字母，列與列之間 1px 線。
 *   沒選   圓圈外框（line-strong）
 *   選了   整列淡底＋圓圈塗滿墨色
 *   對     綠底＋綠圓圈＋勾號＋「答案」；你選對時寫「你選的，答對了」
 *   漏選   複選題沒選到的答案：綠底、圓圈只有外框，寫「答案，漏選」，不會看成自己選過
 *   錯     紅底＋叉號＋「你選的」
 *   不標   沒有底色；要寫字（官方公布無答案的題目，學生選的那一個）就給 resultText，不加勾叉
 * 原生 radio／checkbox（sr-only）包在 <label> 裡：方向鍵、空白鍵、表單行為都是瀏覽器原生的。交卷後（result 有值）不再是可以按的欄位：
 * input 停用、不變灰，對錯另外寫成文字（不只靠顏色）。
 *
 *   <OptionList label="第 11 題的選項">
 *     <OptionRow name="q11" value="A" letter="A" checked={pick === 'A'} onChange={() => setPick('A')}>determine</OptionRow>
 *   </OptionList>
 *
 * 英文選項是襯線字（font-exam，lang="en"）；中文、數學、社會的選項給 exam={false}。
 */
import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';

export type OptionResult = 'correct' | 'wrong' | 'missed' | 'neutral';

export interface OptionRowProps {
  type?: 'radio' | 'checkbox';
  /** radio 同一題要同一個 name。 */
  name: string;
  value: string;
  /** 圓圈裡的字（A、B、1、甲…）。 */
  letter: string;
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /**
   * 交卷或看答案之後：correct 你選了而且對、wrong 你選了但錯、missed 這是答案但你沒選、neutral 其他。沒給＝還在作答。
   */
  result?: OptionResult;
  disabled?: boolean;
  /** 英文試題的襯線字與 lang="en"；中文、數學、社會給 false。 */
  exam?: boolean;
  /** 覆寫右邊的文字（預設「你選的，答對了」「你選的」「答案」）。 */
  resultText?: string;
  children: ReactNode;
}

const RESULT_TEXT: Record<OptionResult, string | null> = { correct: '你選的，答對了', wrong: '你選的', missed: '答案', neutral: null };

const ROW = 'relative -mx-3 flex min-h-13 items-center gap-3.5 rounded-control px-3 py-2.5 transition-colors duration-150 motion-reduce:transition-none lg:min-h-12';
const BUBBLE =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] font-sans text-meta leading-none font-semibold tabular-nums transition-colors duration-150 motion-reduce:transition-none';

function rowTone(result: OptionResult | undefined, checked: boolean, disabled: boolean): string {
  if (result === 'correct' || result === 'missed') return 'bg-ok-soft';
  if (result === 'wrong') return 'bg-bad-soft';
  if (result === 'neutral') return '';
  if (disabled) return `cursor-not-allowed text-muted ${checked ? 'bg-surface-2' : ''}`;
  return `cursor-pointer ${checked ? 'bg-primary-soft' : 'hover:bg-surface-2'}`;
}

function bubbleTone(result: OptionResult | undefined, checked: boolean, disabled: boolean, type: 'radio' | 'checkbox'): string {
  const solid = 'forced-colors:bg-[color:Highlight] forced-colors:text-[color:HighlightText] forced-colors:forced-color-adjust-none';
  if (result === 'missed' && type === 'checkbox') return 'border-ok text-ok';
  if (result === 'correct' || result === 'missed') return `border-ok bg-ok text-bg ${solid}`;
  if (result === 'wrong') return `border-bad bg-bad text-bg ${solid}`;
  if (checked) return `${disabled ? 'border-muted bg-muted text-bg' : 'border-primary bg-primary text-on-primary'} ${solid}`;
  return 'border-line-strong text-fg';
}

export function OptionRow({
  type = 'radio',
  name,
  value,
  letter,
  checked,
  onChange,
  result,
  disabled = false,
  exam = true,
  resultText,
  children,
}: OptionRowProps) {
  const done = result !== undefined;
  const missed = result === 'missed' && type === 'checkbox';
  const text = result === undefined ? null : (resultText ?? (missed ? '答案，漏選' : RESULT_TEXT[result]));
  const ok = result === 'correct' || result === 'missed';
  return (
    <li>
      <label
        data-result={result}
        className={`${ROW} ${rowTone(result, checked, disabled)} ${exam ? '' : 'max-[23.4rem]:flex-wrap'} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus-ring)`}
      >
        <input
          type={type}
          name={name}
          value={value}
          checked={checked}
          disabled={disabled || done}
          onChange={(e) => onChange?.(e.target.checked)}
          className="sr-only"
        />
        <span className={`${BUBBLE} ${bubbleTone(result, checked, disabled, type)}`}>{letter}</span>
        <span lang={exam ? 'en' : undefined} className={`min-w-0 flex-1 text-lg leading-normal ${exam ? 'font-exam' : ''}`}>
          {children}
        </span>
        {/* 選項是中文與公式的科目：很窄的螢幕把「答案，漏選」放到下一行，公式才不會被擠成一小條。 */}
        {text !== null && (
          <span className={`inline-flex shrink-0 items-center gap-1 text-meta font-semibold ${exam ? '' : 'max-[23.4rem]:w-full max-[23.4rem]:pl-11'} ${ok ? 'text-ok' : result === 'neutral' ? 'text-muted' : 'text-bad'}`}>
            {ok && !missed && <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />}
            {result === 'wrong' && <X aria-hidden="true" className="size-4" strokeWidth={2.5} />}
            {text}
          </span>
        )}
      </label>
    </li>
  );
}

/** 一題的選項：radio 是 radiogroup、checkbox 是 group；label 寫題號（「第 11 題的選項」）或用 labelledBy 指到題幹。 */
export function OptionList({
  type = 'radio',
  label,
  labelledBy,
  className,
  grid = false,
  children,
}: {
  type?: 'radio' | 'checkbox';
  label?: string;
  labelledBy?: string;
  className?: string;
  /** 選項都很短（詞彙題）：桌機排成 2×2，主要區域夠寬時排成一列；手機照樣一欄。 */
  grid?: boolean;
  children: ReactNode;
}) {
  return (
    <div role={type === 'radio' ? 'radiogroup' : 'group'} aria-label={label} aria-labelledby={labelledBy} className={className}>
      <ul role="presentation" className={`space-y-1${grid ? ' lg:grid lg:grid-cols-2 lg:gap-x-10 lg:gap-y-1 lg:space-y-0 lg:@wide/main:grid-cols-4' : ''}`}>
        {children}
      </ul>
    </div>
  );
}
