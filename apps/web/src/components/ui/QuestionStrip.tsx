/**
 * 題號列（docs/design/highlighter-redesign.md §4）：作答工具列裡的一排圓圈題號，點了跳題。
 *   作答中  沒答 外框｜已答 塗滿墨色｜目前一題 加外圈（可以同時已答）｜標記 右上角旗號
 *   交卷後  對 綠色塗滿＋勾｜錯 紅色塗滿＋叉｜部分給分 綠框淡底＋橫線｜未作答 虛線外框
 * 狀態也寫在可存取名稱裡（「第 12 題，已答，目前這一題」），不只靠顏色。
 * 一排放不下時橫向捲動，目前一題自動捲進來；桌機只露出完整的圓圈，兩端有滑鼠用的箭頭（鍵盤按 Tab 就會捲，不多佔兩站）；題數多（整份考卷）時放進 Sheet，用 wrap 折成多行。
 */
import { Check, ChevronLeft, ChevronRight, Flag, Minus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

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
  className?: string;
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

export function QuestionStrip({ items, currentId = null, onSelect, label = '題號', wrap = false, className }: QuestionStripProps) {
  const listRef = useRef<HTMLOListElement>(null);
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
    const max = list.scrollWidth - list.clientWidth;
    const next = max > 1 ? { left: list.scrollLeft > 1, right: list.scrollLeft < max - 1 } : null;
    setMore((prev) => (prev?.left === next?.left && prev?.right === next?.right ? prev : next));
  }, []);
  useEffect(() => {
    const list = listRef.current;
    if (wrap || !list || typeof ResizeObserver === 'undefined') return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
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
  return (
    <nav aria-label={label} className={`min-w-0${wrap ? '' : ' lg:flex lg:items-center'}${className ? ` ${className}` : ''}`}>
      {arrow(-1)}
      <ol
        ref={listRef}
        onScroll={wrap ? undefined : measure}
        className={
          wrap
            ? '-ml-1.5 flex flex-wrap gap-1 lg:-ml-1'
            : `-ml-1.5 flex overflow-x-auto [scrollbar-width:none] lg:min-w-0 lg:snap-x lg:snap-mandatory lg:[&>li]:snap-start ${more ? 'lg:ml-0 lg:w-[round(down,100%-3rem,2.5rem)]' : 'lg:-ml-1'}`
        }
      >
        {items.map((item) => {
          const current = item.id === currentId;
          const mark = STATE_MARK[item.state];
          return (
            <li key={item.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={current ? 'step' : undefined}
                aria-label={`第 ${item.number} 題，${STATE_TEXT[item.state]}${item.flag ? '，已標記' : ''}${current ? '，目前這一題' : ''}`}
                className="group relative inline-flex size-11 items-center justify-center rounded-full lg:size-10"
              >
                <span
                  className={`inline-flex size-8 items-center justify-center rounded-full border-[1.5px] text-meta leading-none font-semibold tabular-nums ${STATE_CLS[item.state]} ${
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
                  <span aria-hidden="true" className="absolute top-0 right-0 inline-flex size-4 items-center justify-center rounded-full bg-bg">
                    <Flag className="size-3 fill-current" />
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
