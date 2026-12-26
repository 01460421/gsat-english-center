/**
 * 題號列（docs/design/highlighter-redesign.md §4）：作答工具列裡的一排圓圈題號，點了跳題。
 *   作答中  沒答 外框｜已答 塗滿墨色｜目前一題 加外圈（可以同時已答）｜標記 右上角旗號
 *   交卷後  對 綠色塗滿＋勾｜錯 紅色塗滿＋叉｜部分給分 綠框淡底＋橫線｜未作答 虛線外框
 * 狀態也寫在可存取名稱裡（「第 12 題，已答，目前這一題」），不只靠顏色。
 * 排法（桌機）：
 *   預設     一排；放不下時橫向捲動，只露出完整的圓圈，兩端有滑鼠用的箭頭
 *   rows     整份的題號折成兩三行，全部看得到（圓圈 28px）；視窗不到 600px 高時改回一排，把高度留給題目
 *   rail     右邊留白夠寬時（main ≥ 62.5rem）排成三到五欄的方格放在留白裡，不佔題目的高度；不夠寬時同 rows
 *   wrap     面板（Sheet）裡：手機、桌機都折行
 * 手機一律一排、橫向捲動，目前一題自動捲進來。
 * 鍵盤：整組題號只佔一站 Tab（目前一題），方向鍵、Home、End 在裡面移動。
 */
import { Check, ChevronLeft, ChevronRight, Flag, Minus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type QuestionStripState = 'empty' | 'answered' | 'correct' | 'wrong' | 'partial' | 'unanswered';

export interface QuestionStripItem {
  id: string;
  /** 圓圈裡的題號。 */
  number: number | string;
  state: QuestionStripState;
  /** 標記稍後檢查（模擬考）。 */
  flag?: boolean;
}

export interface QuestionStripProps {
  items: readonly QuestionStripItem[];
  currentId?: string | null;
  onSelect: (id: string) => void;
  /** 導覽的名稱，預設「題號」。 */
  label?: string;
  /** 折成多行（面板裡）；預設一行橫向捲動。 */
  wrap?: boolean;
  /** 桌機的排法；預設一排。 */
  layout?: 'line' | 'rows' | 'rail';
  className?: string;
}

/** 桌機、視窗夠高時才折行；矮的視窗維持一排。 */
const ROWS_CLS = 'lg:[@media(min-height:37.5rem)]:flex-wrap lg:[@media(min-height:37.5rem)]:snap-none lg:[@media(min-height:37.5rem)]:gap-y-1 lg:[@media(min-height:37.5rem)]:overflow-visible';
/**
 * 右邊留白裡的方格：跟著黏在頂端的工具列，從工具列的上緣往下排。留白多寬就排幾欄（內容寬 46rem、每題 2rem、離內容 1.5rem）：
 * main ≥ 62.5rem 三欄（1280 的視窗）、≥ 66.5rem 四欄（1366）、≥ 72.5rem 五欄。三欄時 54 題是 18 行、576px，視窗至少 600px 高才放得下。
 */
const RAIL_NAV_CLS =
  'lg:[@media(min-height:37.5rem)]:@min-[62.5rem]/main:absolute lg:[@media(min-height:37.5rem)]:@min-[62.5rem]/main:top-2 lg:[@media(min-height:37.5rem)]:@min-[62.5rem]/main:left-[calc(100cqw-var(--page-px)+1.5rem)] lg:[@media(min-height:37.5rem)]:@min-[62.5rem]/main:w-[6.5rem]!';
const RAIL_WIDTH_CLS = 'lg:[@media(min-height:37.5rem)]:@min-[66.5rem]/main:w-[8.5rem]! lg:[@media(min-height:37.5rem)]:@min-[72.5rem]/main:w-[10.5rem]!';
/** 方格的列距：圓圈 28px、按鈕 32px，本來就有間隔。 */
const RAIL_LIST_CLS = 'lg:[@media(min-height:37.5rem)]:@min-[62.5rem]/main:gap-y-0';

/** 上下鍵：上一行或下一行裡左右位置最近的那一題。 */
function verticalNeighbour(buttons: readonly HTMLElement[], from: number, dir: -1 | 1): number {
  const at = buttons[from]?.getBoundingClientRect();
  if (!at) return from;
  let best = from;
  let bestRow = Infinity;
  let bestDx = Infinity;
  buttons.forEach((b, i) => {
    const r = b.getBoundingClientRect();
    const dy = (r.top - at.top) * dir;
    if (dy < 4) return;
    const dx = Math.abs(r.left - at.left);
    if (dy < bestRow - 4 || (Math.abs(dy - bestRow) <= 4 && dx < bestDx)) {
      best = i;
      bestRow = dy;
      bestDx = dx;
    }
  });
  return best;
}

const STATE_TEXT: Record<QuestionStripState, string> = {
  empty: '還沒答',
  answered: '已答',
  correct: '答對',
  wrong: '答錯',
  partial: '部分給分',
  unanswered: '未作答',
};
const STATE_CLS: Record<QuestionStripState, string> = {
  empty: 'border-line-strong text-fg group-hover:bg-surface-2',
  answered: 'border-primary bg-primary text-on-primary forced-colors:bg-[color:Highlight] forced-colors:text-[color:HighlightText] forced-colors:forced-color-adjust-none',
  correct: 'border-ok bg-ok text-bg',
  wrong: 'border-bad bg-bad text-bg',
  partial: 'border-ok bg-ok-soft text-ok',
  unanswered: 'border-dashed border-line-strong text-muted',
};
/** 交卷後右下角的小圖示（不只靠顏色）。 */
const STATE_MARK: Partial<Record<QuestionStripState, { Icon: typeof Check; cls: string }>> = {
  correct: { Icon: Check, cls: 'text-ok' },
  wrong: { Icon: X, cls: 'text-bad' },
  partial: { Icon: Minus, cls: 'text-ok' },
};

export function QuestionStrip({ items, currentId = null, onSelect, label = '題號', wrap = false, layout = 'line', className }: QuestionStripProps) {
  const listRef = useRef<HTMLOListElement>(null);
  // roving tabindex：焦點在裡面時跟著焦點，離開後回到目前一題（沒有目前一題時是第一題）。
  const [focusId, setFocusId] = useState<string | null>(null);
  const has = (id: string | null) => id !== null && items.some((i) => i.id === id);
  const tabStop = has(focusId) ? focusId : has(currentId) ? currentId : (items[0]?.id ?? null);
  const onKeyDown = (e: KeyboardEvent<HTMLOListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button'));
    const from = buttons.indexOf(document.activeElement as HTMLElement);
    if (from < 0) return;
    let to = from;
    if (e.key === 'ArrowRight') to = Math.min(from + 1, buttons.length - 1);
    else if (e.key === 'ArrowLeft') to = Math.max(from - 1, 0);
    else if (e.key === 'ArrowDown') to = verticalNeighbour(buttons, from, 1);
    else if (e.key === 'ArrowUp') to = verticalNeighbour(buttons, from, -1);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = buttons.length - 1;
    else return;
    // 上下鍵在一排時沒有上一行：不攔，照常捲頁面。
    if (to === from && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return;
    e.preventDefault();
    buttons[to]?.focus();
  };
  // 桌機兩端的箭頭：放不下才出現，捲到底的那一端變淡。
  const [more, setMore] = useState<{ left: boolean; right: boolean } | null>(null);
  const overflowing = more !== null;
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current]');
    if (wrap || !list || !current) return;
    // 只捲這一排，不動頁面（scrollIntoView 會連頁面一起捲）。
    const a = list.getBoundingClientRect();
    const b = current.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) list.scrollLeft += b.left - a.left - a.width / 2 + b.width / 2;
    // 出現箭頭之後清單變窄，再捲一次。
  }, [currentId, wrap, overflowing]);
  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    // 放不放得下，看全部題號的寬度和整個 <nav>：清單在箭頭出現後已經變窄，和它自己比的話視窗拉寬了箭頭也不會消失。
    const first = list.firstElementChild?.getBoundingClientRect();
    const last = list.lastElementChild?.getBoundingClientRect();
    const nav = list.parentElement?.clientWidth ?? list.clientWidth;
    const wrapped = getComputedStyle(list).flexWrap === 'wrap';
    const fits = wrapped || !first || !last || last.right - first.left <= nav + 5;
    const max = list.scrollWidth - list.clientWidth;
    const next = !fits ? { left: list.scrollLeft > 1, right: list.scrollLeft < max - 1 } : null;
    setMore((prev) => (prev?.left === next?.left && prev?.right === next?.right ? prev : next));
  }, []);
  useEffect(() => {
    const list = listRef.current;
    if (wrap || !list || typeof ResizeObserver === 'undefined') return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    if (list.parentElement) observer.observe(list.parentElement);
    return () => observer.disconnect();
  }, [wrap, measure, items.length]);
  const page = (dir: -1 | 1) => {
    const list = listRef.current;
    if (list) list.scrollLeft += dir * list.clientWidth;
  };
  const arrow = (dir: -1 | 1) => {
    if (wrap || !more) return null;
    const Icon = dir < 0 ? ChevronLeft : ChevronRight;
    const on = dir < 0 ? more.left : more.right;
    return (
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => page(dir)}
        className={`hidden h-10 w-6 shrink-0 items-center justify-center rounded-nav lg:inline-flex ${on ? 'text-fg hover:bg-surface-2' : 'text-line-strong opacity-40'}`}
      >
        <Icon className="size-4" />
      </button>
    );
  };
  const compact = !wrap && layout !== 'line';
  return (
    <nav
      aria-label={label}
      data-strip-layout={wrap ? 'wrap' : layout}
      className={`min-w-0${wrap ? '' : ' lg:flex lg:items-center'}${layout === 'rail' ? ` ${RAIL_NAV_CLS} ${RAIL_WIDTH_CLS}` : ''}${className ? ` ${className}` : ''}`}
    >
      {arrow(-1)}
      <ol
        ref={listRef}
        onScroll={wrap ? undefined : measure}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocusId(null);
        }}
        className={
          wrap
            ? '-ml-1.5 flex flex-wrap gap-1 lg:-ml-1'
            : `-ml-1.5 flex overflow-x-auto [scrollbar-width:none] lg:min-w-0 lg:snap-x lg:snap-mandatory lg:[&>li]:snap-start ${compact ? ROWS_CLS : ''} ${layout === 'rail' ? RAIL_LIST_CLS : ''} ${more ? `lg:ml-0 ${compact ? 'lg:w-[round(down,100%-3rem,2rem)]' : 'lg:w-[round(down,100%-3rem,2.5rem)]'}` : compact ? 'lg:-ml-0.5' : 'lg:-ml-1'}`
        }
      >
        {items.map((item) => {
          const current = item.id === currentId;
          const mark = STATE_MARK[item.state];
          return (
            <li key={item.id} className="shrink-0">
              <button
                type="button"
                tabIndex={item.id === tabStop ? 0 : -1}
                onFocus={() => setFocusId(item.id)}
                onClick={() => onSelect(item.id)}
                aria-current={current ? 'step' : undefined}
                aria-label={`第 ${item.number} 題，${STATE_TEXT[item.state]}${item.flag ? '，已標記' : ''}${current ? '，目前這一題' : ''}`}
                className={`group relative inline-flex size-11 items-center justify-center rounded-full ${compact ? 'lg:size-8' : 'lg:size-10'}`}
              >
                <span
                  className={`inline-flex size-8 items-center justify-center rounded-full border-[1.5px] ${compact ? 'text-meta lg:size-7 lg:text-xs' : 'text-meta'} leading-none font-semibold tabular-nums ${STATE_CLS[item.state]} ${
                    current ? 'outline-2 outline-offset-2 outline-fg' : ''
                  }`}
                >
                  {item.number}
                </span>
                {mark && (
                  <span aria-hidden="true" className={`absolute right-0 bottom-0 inline-flex size-4 items-center justify-center rounded-full bg-bg lg:-right-0.5 ${mark.cls}`}>
                    <mark.Icon className="size-3.5" strokeWidth={3} />
                  </span>
                )}
                {item.flag && (
                  <span aria-hidden="true" className={`absolute inline-flex size-4 items-center justify-center rounded-full bg-bg ${wrap ? '-top-1 -right-1' : `top-0 right-0 ${compact ? 'lg:size-3' : ''}`}`}>
                    <Flag className={`size-3 fill-current ${compact ? 'lg:size-2.5' : ''}`} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      {arrow(1)}
    </nav>
  );
}
