/**
 * 選文與題目並排（docs/design/highlighter-redesign.md §4）：桌機左邊選文、右邊題目，中間一條直線，選文固定在畫面裡自己捲動；
 * 手機上下排列。閱讀類題組與綜合測驗共用。
 */
import type { ReactNode } from 'react';

/** scrollPane：選文欄標成捲動面板，scrollIntoPane 捲到某一段時只捲這一欄（國綜）。 */
export function SplitView({ passage, children, scrollPane = false }: { passage: ReactNode; children: ReactNode; scrollPane?: boolean }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2">
      {/* 可捲動的區域要能用鍵盤聚焦，才能用方向鍵捲（WCAG 2.1.1）。 */}
      <div
        tabIndex={0}
        data-pane-scroll={scrollPane ? '' : undefined}
        role="region"
        aria-label="選文"
        className="scroll-hint min-w-0 pb-6 break-words lg:sticky lg:top-[calc(var(--session-bar-h,4rem)+1rem)] lg:max-h-[calc(100dvh-var(--session-bar-h,4rem)-2rem)] lg:self-start lg:overflow-y-auto lg:pr-8 lg:pb-2 [scrollbar-width:thin]"
      >
        {passage}
      </div>
      {/* 直線畫在題目這一欄：選文比較短時也一路到底。 */}
      <div className="min-w-0 border-t border-line pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">{children}</div>
    </div>
  );
}

/**
 * 沒有選文的題目在左右對照的考卷裡（columns）：桌機左邊題幹、右邊選項或作答框，中線和選文｜題目那一種對齊，
 * 工具列、題目與選文的左右緣才會是同一組。手機由上往下，和原本一樣。
 */
export function QuestionColumns({ columns, stem, children }: { columns: boolean; stem: ReactNode; children: ReactNode }) {
  if (!columns) {
    return (
      <>
        {stem}
        {children}
      </>
    );
  }
  return (
    <div className="lg:grid lg:grid-cols-2">
      <div className="min-w-0 lg:pr-8">{stem}</div>
      <div className="min-w-0 lg:pl-8 lg:[&>:first-child]:mt-0">{children}</div>
    </div>
  );
}
