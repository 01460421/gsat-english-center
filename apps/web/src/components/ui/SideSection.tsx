import { useId, type ReactNode } from 'react';

/**
 * 設定類頁面的一段：手機標題在上；桌機標題在左邊一欄、內容在右邊（帳號、AI 申請、設定、條款、關於共用）。
 * aside 接在標題旁（桌機在標題下面）：狀態、版本。
 */
export function SideSection({
  title,
  aside,
  live,
  children,
}: {
  title: string;
  aside?: ReactNode;
  live?: 'polite';
  children?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      aria-live={live}
      className="min-w-0 border-t border-line py-6 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-x-10 lg:py-8"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:block lg:space-y-1.5">
        <h2 id={titleId} className="text-section font-bold">
          {title}
        </h2>
        {aside}
      </div>
      <div className="mt-3 min-w-0 lg:mt-0.5">{children}</div>
    </section>
  );
}
