/**
 * 題目列表的一列（中譯英、英文作文、本站仿真題共用；docs/design/highlighter-redesign.md §4「列表」）：
 * 桌機左邊固定一欄放考卷或主題與標章，右邊放題目開頭；手機上下排。整列是一個連結，列與列之間由 Rows 畫線。
 */
import type { ReactNode, Ref } from 'react';
import { Link, type To } from 'react-router';
import { CardChevron, rowLinkCls } from '../../../components/ui/Card';

export function PromptRow({
  to,
  state,
  title,
  badges,
  end,
  linkRef,
  children,
}: {
  to: To;
  state?: unknown;
  title: ReactNode;
  /** 標題旁的小標章（補考、題型）。 */
  badges?: ReactNode;
  /** 右邊的狀態（已完成、草稿）。 */
  end?: ReactNode;
  linkRef?: Ref<HTMLAnchorElement>;
  /** 題目開頭。 */
  children?: ReactNode;
}) {
  return (
    <li className="min-w-0">
      <Link ref={linkRef} to={to} state={state} className={rowLinkCls}>
        <span className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-1 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-baseline">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-card font-bold">{title}</span>
            {badges}
          </span>
          {children && <span className="block min-w-0 max-w-3xl text-meta text-muted lg:text-base">{children}</span>}
        </span>
        {end}
        <CardChevron />
      </Link>
    </li>
  );
}

/** 列表的分組標題（學測、指考…），右邊接數量。 */
export const listHeadingCls = 'text-section font-bold';

/** 兩句一組的中文題目：手機每句一行截斷，桌機完整顯示。 */
export function StemLines({ stems }: { stems: readonly string[] }) {
  return (
    <>
      {stems.map((s, i) => (
        <span key={s} className="flex gap-2">
          <span className="shrink-0 tabular-nums">{i + 1}.</span>
          <span className="min-w-0 break-words max-lg:line-clamp-1">{s}</span>
        </span>
      ))}
    </>
  );
}
