/**
 * 批改結果的一個錯誤（中譯英與作文共用）：編號、類型、位置在第一行，原文 → 建議改法，再一行說明。
 * 放在 <Rows as="ol"> 裡，一列一個；id 給原文上的編號與「先改這幾個」連過來。
 */
import type { ReactNode } from 'react';
import { badgeShapeCls } from '../../../components/ui/Badge';
import { ERROR_CATEGORY_LABELS, categoryClass, type ErrorCategory } from './HighlightedText';

/** 原文（刪除線）→ 建議改法。 */
export function Correction({ excerpt, suggestion }: { excerpt: string; suggestion: string | null | undefined }) {
  return (
    <span lang="en" className="break-words font-exam">
      <span className="rounded-sm bg-bad-soft px-1 line-through decoration-bad/60">{excerpt}</span>
      {suggestion && (
        <>
          <span aria-hidden="true" className="mx-1.5 text-muted">
            →
          </span>
          <span className="sr-only" lang="zh-Hant-TW">
            建議改成
          </span>
          <span className="rounded-sm bg-ok-soft px-1 text-ok">{suggestion}</span>
        </>
      )}
    </span>
  );
}

export function ErrorRow({
  id,
  n,
  category,
  where,
  end,
  excerpt,
  suggestion,
  children,
}: {
  id: string;
  n: number;
  category: ErrorCategory;
  /** 第幾部分、第幾段。 */
  where?: ReactNode;
  /** 右邊的扣分。 */
  end?: ReactNode;
  excerpt: string;
  suggestion: string | null | undefined;
  /** 說明。 */
  children: ReactNode;
}) {
  return (
    <li id={id} className="scroll-mt-20 py-4">
      <p className="flex flex-wrap items-center gap-2 text-meta">
        <span className="font-bold tabular-nums">{n}.</span>
        <span className={`${badgeShapeCls('xs')} ${categoryClass(category)}`}>{ERROR_CATEGORY_LABELS[category]}</span>
        {where && <span className="text-muted">{where}</span>}
        {end && <span className="ml-auto tabular-nums text-muted">{end}</span>}
      </p>
      <p className="mt-1.5 text-lg">
        <Correction excerpt={excerpt} suggestion={suggestion} />
      </p>
      <p className="mt-1 max-w-3xl">{children}</p>
    </li>
  );
}
