/**
 * 選填題的「仿答題卷」作答（docs/design/math.md §4.3）。
 *
 * 每一格（13-1、13-2…）是一列劃記：1 2 3 4 5 6 7 8 9 0 − ±（和答題卷相同的 12 種），用原生 radio 做：
 *   - Tab 進到某一列、方向鍵在這一列裡移動並選取（瀏覽器內建）；
 *   - 焦點在某一列時直接按數字鍵或減號就劃記那一格，並跳到下一列；Backspace／Delete 清除這一列；
 *   - 每一列有「清除」按鈕（radio 選了就不能用點的取消）。
 * 上方用 KaTeX 排出作答格式（每一格標格號），下方即時預覽「你的答案」，讓學生確認帶分數、根號位置這類格式。
 * 格號：108 課綱寫「13-1」；舊課綱（fill.official_cells）與分科測驗只有一格的選填，用題本的圈號「⑭」（fillCellLabel）。
 * 手機：12 個劃記排成兩排各 6 個（可以點的範圍 44 px 高），320 px 寬也放得下；lg 以上排成一排。
 */
import { fillCellDisplay, fillCellLabel, fillCellLatex, fillExpectedCells, fillTemplateLatex, FILL_CELL_VALUES, type MathFill } from '@gsat/shared';
import { useId, useRef, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { btn } from '../../../components/ui/buttons';
import { Tex } from './MathText';

/** 作答格式：每一格是標了格號的小方框。 */
export function fillFormatLatex(fill: Pick<MathFill, 'template' | 'cells' | 'official_cells'>): string {
  // 舊課綱的圈號（⑭）KaTeX 字型沒有，會退回系統字型而且沒有字高資料：用一般字級並加 \vphantom 撐出方框高度，
  // 否則方框會縮成一條線、圈號又小到看不清。108 課綱的「13-1」照舊用小字。
  const box = (id: string) =>
    fill.official_cells ? `\\boxed{\\vphantom{(}\\text{${fillCellLabel(fill, id)}}}` : `\\boxed{\\scriptstyle\\text{${id}}}`;
  return `\\displaystyle ${fillTemplateLatex(fill.template, box)}`;
}

/** 螢幕報讀用的格名：舊課綱唸「第 14 列」，108 課綱唸「13-1」。 */
function cellSpoken(fill: Pick<MathFill, 'cells' | 'official_cells'>, id: string): string {
  const row = fill.official_cells?.[fill.cells.indexOf(id)];
  return row !== undefined ? `第 ${row} 列` : id;
}

/** 目前的作答：劃了的格子放數值，沒劃的放空方框。 */
export function fillAnswerLatex(fill: Pick<MathFill, 'template' | 'cells'>, values: readonly string[]): string {
  return fillTemplateLatex(fill.template, (id) => {
    const v = values[fill.cells.indexOf(id)] ?? '';
    return v === '' ? '\\boxed{\\phantom{0}}' : fillCellLatex(v);
  });
}

const KEY_TO_VALUE: Record<string, string> = { '-': '-', '−': '-', '±': '±', '_': '-' };

export function FillInput({
  label,
  fill,
  values,
  onChange,
  disabled,
  showFeedback,
}: {
  /** 題號（「第 13 題」的 13），用在無障礙名稱。 */
  label: string;
  fill: MathFill;
  values: readonly string[];
  onChange: (next: string[]) => void;
  disabled: boolean;
  showFeedback: boolean;
}) {
  const base = useId();
  const rowsRef = useRef<HTMLDivElement>(null);
  const valueAt = (i: number) => values[i] ?? '';
  const expectedCells = fillExpectedCells(fill, values);

  const set = (i: number, v: string) => {
    const next = fill.cells.map((_, k) => valueAt(k));
    next[i] = v;
    onChange(next);
  };

  /** 焦點移到第 i 列（選中的那一顆，沒有就第一顆）；超過最後一列就不動。 */
  const focusRow = (i: number) => {
    const row = rowsRef.current?.querySelectorAll<HTMLElement>('[data-fill-row]')[i];
    const target = row?.querySelector<HTMLInputElement>('input:checked') ?? row?.querySelector<HTMLInputElement>('input');
    target?.focus();
  };

  const onRowKeyDown = (i: number) => (e: KeyboardEvent<HTMLFieldSetElement>) => {
    if (disabled || e.altKey || e.ctrlKey || e.metaKey) return;
    const v = /^[0-9]$/.test(e.key) ? e.key : KEY_TO_VALUE[e.key];
    if (v !== undefined) {
      e.preventDefault();
      // 先畫好新的勾選狀態再移焦點，「選中的那一顆」才會是對的；要在這次按鍵裡做完，連續快打時下一個數字才不會落在同一列。
      flushSync(() => set(i, v));
      focusRow(Math.min(i + 1, fill.cells.length - 1));
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      set(i, '');
    }
  };

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
        <span className="text-muted">作答格式</span>
        <span className="min-w-0 text-base" aria-hidden="true">
          <Tex tex={fillFormatLatex(fill)} />
        </span>
        <span className="sr-only">
          本題有 {fill.cells.length} 格：{fill.cells.map((c) => cellSpoken(fill, c)).join('、')}
        </span>
      </div>
      <div ref={rowsRef} className="space-y-2">
        {fill.cells.map((cell, i) => {
          const value = valueAt(i);
          const expected = expectedCells[cell] ?? '';
          const ok = value === expected;
          return (
            <fieldset key={cell} data-fill-row onKeyDown={onRowKeyDown(i)} className="min-w-0" disabled={disabled}>
              <legend className="sr-only">
                第 {label} 題{fill.official_cells ? cellSpoken(fill, cell) : `第 ${cell} 格`}，{value === '' ? '尚未劃記' : `目前 ${fillCellDisplay(value)}`}
              </legend>
              <div className="grid grid-cols-[3rem_minmax(0,18rem)] items-start gap-x-1 lg:flex lg:gap-x-2">
                <span aria-hidden="true" className={`w-12 shrink-0 font-semibold tabular-nums text-muted ${fill.official_cells ? 'pt-2 text-xl leading-7 lg:pt-1' : 'pt-2.5 text-meta lg:pt-1.5'}`}>
                  {fillCellLabel(fill, cell)}
                </span>
                <div className="row-span-2 grid min-w-0 grid-cols-6 lg:w-108 lg:grid-cols-12">
                  {FILL_CELL_VALUES.map((v) => {
                    const checked = value === v;
                    let tone = checked ? 'border-primary bg-primary text-on-primary' : 'border-line-strong group-hover/cell:bg-surface-2';
                    if (showFeedback && v === expected) tone = checked ? 'border-ok bg-ok text-bg' : 'border-ok text-ok outline-2 outline-offset-1 outline-ok';
                    else if (showFeedback && checked) tone = 'border-bad bg-bad text-bg';
                    else if (showFeedback) tone = 'border-line text-muted';
                    return (
                      <label key={v} className={`group/cell relative flex h-11 items-center justify-center select-none lg:h-9 ${disabled ? 'cursor-default' : 'cursor-pointer'}`}>
                        <input
                          type="radio"
                          name={`${base}-${cell}`}
                          value={v}
                          checked={checked}
                          onChange={() => set(i, v)}
                          // 透明地蓋滿整顆劃記（不用 sr-only 的 1px）：點擊、觸控與輔助工具看到的位置就是這顆圓圈。
                          className="peer absolute inset-0 size-full cursor-[inherit] appearance-none opacity-0"
                          aria-label={v === '-' ? '負號' : v === '±' ? '正負號' : v}
                        />
                        <span
                          aria-hidden="true"
                          className={`inline-flex size-8 items-center justify-center rounded-full border-[1.5px] text-meta font-semibold tabular-nums peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus-ring) forced-colors:peer-checked:bg-[color:Highlight] ${tone}`}
                        >
                          {fillCellDisplay(v)}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {!disabled && value !== '' && (
                  <button
                    type="button"
                    onClick={() => set(i, '')}
                    className={btn('link', 'sm', 'col-start-1 row-start-2 lg:ml-2')}
                    aria-label={`清除${fill.official_cells ? cellSpoken(fill, cell) : `第 ${cell} 格`}`}
                  >
                    清除
                  </button>
                )}
                {showFeedback && (
                  <span className={`self-center text-meta font-semibold max-lg:col-start-2 lg:ml-2 ${ok ? 'text-ok' : 'text-bad'}`}>
                    {ok ? '✓' : `✗ 正確：${fillCellDisplay(expected)}`}
                  </span>
                )}
              </div>
            </fieldset>
          );
        })}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta" aria-live="polite">
        <span className="text-muted">你的答案</span>
        <span className="text-lg">
          <Tex tex={`\\displaystyle ${fillAnswerLatex(fill, values)}`} />
        </span>
      </p>
      {!disabled && (
        <p className="text-meta text-muted">點選每一格的數字或符號；焦點在某一格時也可以直接按鍵盤的數字或減號，會自動跳到下一格。</p>
      )}
    </div>
  );
}
