/**
 * 頁首：標題＋說明＋底下的一行（AI 聲明）。說明長：手機收進標題旁的「說明」，桌機直接顯示；
 * AI 聲明（note）一直看得到。模組頁用 ModulePage 的 PageHeader，這裡給自己排頁首的頁（學習助手、範文）。
 */
import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode, type Ref } from 'react';

export function IntroHeader({
  title,
  headingRef,
  intro,
  children,
  note,
}: {
  title: ReactNode;
  /** 要把焦點移到 h1 的頁面傳進來，h1 會加 tabIndex=-1。 */
  headingRef?: Ref<HTMLHeadingElement>;
  /** 長說明（手機收起來）。 */
  intro?: ReactNode;
  /** 一直顯示的內容（副標題）。 */
  children?: ReactNode;
  note?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <header className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3">
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="min-w-0 text-title break-words focus:outline-none lg:text-title-lg">
          {title}
        </h1>
        {intro && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex min-h-11 items-center gap-0.5 text-meta text-muted underline hover:text-fg lg:hidden"
          >
            說明
            <ChevronDown aria-hidden="true" className={`size-3.5 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {intro && (
        <div id={id} className={`space-y-2 lg:block ${open ? '' : 'hidden'}`}>
          {intro}
        </div>
      )}
      {children}
      {note}
    </header>
  );
}
