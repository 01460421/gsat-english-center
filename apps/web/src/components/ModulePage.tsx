/**
 * 學習模組頁的共用外殼：標題、「開發中」標記、一句話說明，以及各頁自己的說明內容。
 * 模組實作完成後，頁面可以繼續用這個外殼，只把 children 換成實際功能，並把 modules.ts 的 status 改成 'ready'。
 */
import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { EXAM_TABS, documentTitle, getPage, isDevPage, type PageMeta } from '../modules';
import { cardCls } from './ui/Card';
import { badgeCls } from './ui/Badge';
import { ExamTabs } from './ui/ExamTabs';

export function DevBadge() {
  return (
    <span className={badgeCls('warn')}>
      開發中
    </span>
  );
}

/** 說明在這個字數以內就直接顯示成一行；更長的收進標題旁的「說明」。 */
const SUMMARY_LINE_MAX = 30;

/**
 * 頁首（docs/design/highlighter-redesign.md §1 第 4 點）：標題（手機 28px、桌機 30px）與必要的分頁，沒有圖示方塊。
 * 說明短的顯示一行；長的收進標題旁的「說明」，按了在標題下面展開。<title> 由 React 19 自動移到 <head>。
 * 歷屆試題的四頁（/exams、/math、/social、/mock）自動帶科目分頁（ExamTabs）。
 *
 *   actions  標題右邊的控制項（桌機放不下時折到下一行）
 *   tabs     標題下面的分頁（SubNav）；歷屆試題的四頁不用給
 *   summary  覆寫 page.summary；給 null 就沒有說明
 *   tight    手機頁首下面只留 8px（題型頁打開就是題目）
 *   className 加在 <header>（只能是 lg: 起的 class）
 */
export function PageHeader({
  page,
  actions,
  tabs,
  summary = page.summary,
  tight = false,
  className,
}: {
  page: PageMeta;
  actions?: ReactNode;
  tabs?: ReactNode;
  summary?: string | null;
  tight?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const summaryId = useId();
  const long = summary !== null && Array.from(summary).length > SUMMARY_LINE_MAX;
  /** 題型頁打開就是題目：手機連短的說明也收起來。 */
  const folded = !long && tight;
  const examPath = EXAM_TABS.find((t) => t.path === page.path)?.path;
  return (
    <header className={`${tight ? 'mb-2 lg:mb-6' : 'mb-6'}${className ? ` ${className}` : ''}`}>
      <title>{documentTitle(page)}</title>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          <h1 className="text-title lg:text-title-lg">
            {/* 歷屆試題的四頁同一個標題，科目看分頁；讀屏仍聽得到是哪一頁。 */}
            {examPath && examPath !== '/exams' ? (
              <>
                {getPage('/exams').title}
                <span className="sr-only">：{page.title}</span>
              </>
            ) : (
              page.title
            )}
          </h1>
          {isDevPage(page) && <DevBadge />}
          {(long || folded) && (
            <button type="button" aria-expanded={open} aria-controls={summaryId} onClick={() => setOpen((v) => !v)} className={`inline-flex min-h-11 items-center gap-0.5 text-meta text-muted underline hover:text-fg lg:min-h-0 lg:py-1 ${folded ? 'lg:hidden' : ''}`}>
              說明
              <ChevronDown aria-hidden="true" className={`size-3.5 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
        {actions && <div className="min-w-0 lg:shrink-0">{actions}</div>}
      </div>
      {summary !== null && (
        <p id={summaryId} hidden={long && !open} className={`mt-1 max-w-3xl text-muted ${folded && !open ? 'max-lg:hidden' : ''}`}>
          {summary}
        </p>
      )}
      {examPath ? <ExamTabs current={examPath} className="mt-3" /> : tabs && <div className="mt-3">{tabs}</div>}
    </header>
  );
}

/**
 * 說明區塊：標題＋內文，模組頁用來寫考試說明、現在能怎麼練習等。
 * 區塊用標題命名（aria-labelledby），螢幕閱讀器的地標清單與測試都能用標題找到這一區。
 */
export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cardCls}>
      <h2 id={titleId} className="text-section font-bold">
        {title}
      </h2>
      <div className="mt-2 max-w-3xl space-y-2 [&_ol]:space-y-1 [&_ol>li]:ml-5 [&_ol>li]:list-decimal [&_ul]:space-y-1 [&_ul>li]:ml-5 [&_ul>li]:list-disc">{children}</div>
    </section>
  );
}

/**
 * className、headerClassName：桌機版面用的選項（只能放 lg: 起的 class，手機像素不變）；
 * 題型頁（features/practice/SectionPractice.tsx 的 SectionModulePage）把難度切換放到頁首右邊時用。
 */
export function ModulePage({
  page,
  children,
  className,
  headerClassName,
  actions,
  tight,
}: {
  page: PageMeta;
  children: ReactNode;
  actions?: ReactNode;
  tight?: boolean;
  className?: string;
  headerClassName?: string;
}) {
  return (
    <article className={className}>
      <PageHeader page={page} actions={actions} tight={tight} className={headerClassName} />
      {isDevPage(page) && (
        <p className="mb-6 rounded-control bg-surface-2 px-4 py-3 text-meta text-muted">
          這個模組還在開發中，目前只有功能說明，練習功能會陸續上線。
        </p>
      )}
      {/*
        grid-cols-1 是 minmax(0, 1fr)：預設的隱含欄寬是 auto，會被內容的最小寬度撐開（例如模擬考頁的配分表），
        區塊裡的 overflow-x-auto 就失效，整頁在 320px 寬（WCAG 1.4.10 重排的基準）出現水平捲動。
      */}
      <div className="grid grid-cols-1 gap-6 [&>:first-child]:border-t-0 [&>:first-child]:pt-0">{children}</div>
    </article>
  );
}
