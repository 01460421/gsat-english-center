/**
 * 區塊（docs/design/highlighter-redesign.md §1、§6）：沒有「白底加細框的卡片」，分塊靠留白、上緣一條 1px 分隔線或淡底。
 *   Section   一段內容：標題（20px）＋內容；和上一段之間一條線（divided，預設）。新頁面優先用這個
 *   Rows／Row 同類的東西一列一個（考卷、題型、批改紀錄）：列與列之間 1px 線，標題、一行說明、右邊放進度或箭頭
 *   Card      variant="callout" 是淡底的小區塊（說明、空白提示、頁尾出處）；block、compact 等於一段有分隔線的內容
 *
 * 原本的 class 名稱都還在，只換外觀：
 *   cardFrameCls／cardCls／cardCompactCls  上緣分隔線、左右貼齊頁面（px-0；呼叫端寫 p-4 時只剩上下內距）
 *   cardLinkCls    可以點的一塊：淡底、hover 更深一點
 *   calloutCls、insetBoxCls                淡底區塊
 *   resultCardCls＋resultCardHeadCls       結果：總分那一行放在淡底的標題列
 */
import { ChevronRight } from 'lucide-react';
import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { Link, type To } from 'react-router';

export const cardFrameCls = 'border-t border-line px-0';
export const cardCls = `${cardFrameCls} py-5 lg:py-6`;
export const cardCompactCls = `${cardFrameCls} py-4 lg:py-5`;
export const cardLinkCls =
  'rounded-control bg-surface-2 p-4 transition-colors duration-150 hover:bg-primary-soft motion-reduce:transition-none forced-colors:border';
export const calloutCls = 'rounded-control bg-surface-2 p-4';
export const resultCardHeadCls = 'mb-5 rounded-control bg-surface-2 px-4 py-3';
/** 內容裡的小框（引文、題目預覽）。 */
export const insetBoxCls = 'rounded-control bg-surface-2 p-3';

export type CardVariant = 'block' | 'compact' | 'callout';

const VARIANT_CLS: Record<CardVariant, string> = { block: cardCls, compact: cardCompactCls, callout: calloutCls };

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'aside' | 'li';
  variant?: CardVariant;
  children?: ReactNode;
}

/** 靜態的區塊（不能點）。 */
export function Card({ as: Tag = 'div', variant = 'block', className, children, ...rest }: CardProps) {
  return (
    <Tag {...rest} className={`${VARIANT_CLS[variant]}${className ? ` ${className}` : ''}`}>
      {children}
    </Tag>
  );
}

/** 可以點的列或區塊右邊的箭頭（裝飾；可存取名稱由連結文字決定）。 */
export function CardChevron({ className = '' }: { className?: string }) {
  return <ChevronRight aria-hidden="true" className={`size-5 shrink-0 text-muted transition-colors group-hover:text-fg ${className}`} />;
}

export interface SectionProps {
  title: ReactNode;
  /** 標題右邊的一個動作（「看全部」）。 */
  aside?: ReactNode;
  /** 標題下面一行灰字。 */
  note?: ReactNode;
  /** 和上一段之間的分隔線；頁面的第一段給 false。 */
  divided?: boolean;
  level?: 2 | 3;
  id?: string;
  className?: string;
  children?: ReactNode;
}

/** 一段內容：用標題命名的 <section>。段落之間靠留白與一條線，不包框。 */
export function Section({ title, aside, note, divided = true, level = 2, id, className, children }: SectionProps) {
  const titleId = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section id={id} aria-labelledby={titleId} className={`min-w-0 ${divided ? 'border-t border-line pt-6' : ''} pb-2${className ? ` ${className}` : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <Heading id={titleId} className={level === 2 ? 'text-section font-bold' : 'text-card font-bold'}>
          {title}
        </Heading>
        {aside}
      </div>
      {note && <p className="mt-1 max-w-3xl text-meta text-muted">{note}</p>}
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** 一列一個的清單：列與列之間 1px 線，頭尾沒有線。ordered 給有順序的（步驟）。 */
export const rowsCls = 'divide-y divide-line';

export function Rows({ as: Tag = 'ul', className, children, ...rest }: HTMLAttributes<HTMLElement> & { as?: 'ul' | 'ol' }) {
  return (
    <Tag {...rest} className={`${rowsCls}${className ? ` ${className}` : ''}`}>
      {children}
    </Tag>
  );
}

/** 分組標題列（依年度、題型分段）：放在兩段 Rows 之間。手機是淡底的一條；桌機沒有底色、下面一條線，字和標題、每一列對齊。 */
export const rowsGroupCls = 'rounded-nav bg-surface-2 px-3 py-1.5 text-meta font-semibold text-muted lg:rounded-none lg:border-b lg:border-line lg:bg-transparent lg:px-0';

export interface RowProps {
  /** 整列是一個連結；不給就是靜態的列。 */
  to?: To;
  state?: unknown;
  title: ReactNode;
  /** 標題下面一行（14px 灰字）。 */
  note?: ReactNode;
  /** 右邊的東西：進度條、分數、狀態文字。 */
  end?: ReactNode;
  /** 標題前面（圖示、題號）。 */
  start?: ReactNode;
  className?: string;
}

const rowBodyCls = 'flex min-h-16 items-center gap-4 py-3';
/** 整列可點：hover 時淡底往左右各多 12px，文字不動。 */
export const rowLinkCls = `group ${rowBodyCls} -mx-3 rounded-nav px-3 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none`;

/** Rows 的一列（<li>）。連結的可存取名稱＝標題＋說明＋右邊的文字。 */
export function Row({ to, state, title, note, end, start, className }: RowProps) {
  const body = (
    <>
      {start}
      <span className="min-w-0 flex-1">
        <span className="block text-card font-bold">{title}</span>
        {note && <span className="block text-meta text-muted">{note}</span>}
      </span>
      {end && <span className="flex shrink-0 items-center gap-3 text-meta text-muted tabular-nums">{end}</span>}
      {to !== undefined && <CardChevron />}
    </>
  );
  return (
    <li className={className}>
      {to === undefined ? (
        <div className={rowBodyCls}>{body}</div>
      ) : (
        <Link to={to} state={state} className={rowLinkCls}>
          {body}
        </Link>
      )}
    </li>
  );
}

/** 交卷結果的成績區（所有科目）：桌機整塊淡底；手機照各頁原本的樣子，沒有底色。 */
export const resultCardCls = 'lg:rounded-card lg:bg-surface-2 lg:px-6 lg:py-5';
