/** 考卷清單（數學、社會、模擬考共用）：最上面是寫到一半的那一份，下面一份一列。 */
import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { Row } from '../../../components/ui/Card';
import { Mark } from '../../../components/ui/Mark';
import { ProgressBar } from '../../../components/ui/ProgressBar';

/** 「上次寫到這裡」：整頁唯一的螢光筆與實心按鈕。extra 放剩餘時間之類的補充。 */
export function ResumePaper({
  name,
  to,
  state,
  answered,
  total,
  extra,
  cta = '繼續寫',
}: {
  name: string;
  to: To;
  state?: unknown;
  answered: number;
  /** 還沒下載考卷、不知道題數時不給（模擬考）：只寫已答幾題，不畫進度條。 */
  total?: number;
  extra?: ReactNode;
  cta?: string;
}) {
  return (
    <section aria-label="上次寫到這裡" className="pb-2">
      <p className="text-meta text-muted">上次寫到這裡</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-8 gap-y-3 sm:flex-nowrap">
        <p className="min-w-0 flex-1 text-hero leading-tight whitespace-nowrap lg:flex-none">
          <Mark>{name}</Mark>
        </p>
        <Link to={to} state={state} className={btn('primary', 'lg', 'shrink-0')}>
          {cta}
          <span className="sr-only">：{name}</span>
        </Link>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
        {total === undefined ? (
          <span>已答 {answered} 題</span>
        ) : (
          <>
            <span>
              已答 {answered}／{total} 題
            </span>
            <ProgressBar value={answered} max={total} className="w-32 lg:w-48" />
          </>
        )}
        {extra && <span className="text-meta text-muted">{extra}</span>}
      </p>
    </section>
  );
}

/** 一份考卷一列：年度是大數字，後面是考試名稱，右邊是作答狀態。 */
export function PaperRow({
  year,
  label = '學年度',
  inline,
  to,
  state,
  note,
  end,
}: {
  year: ReactNode;
  label?: ReactNode;
  /** 接在名稱後面的小字（英文的清單很長，一份一行）。 */
  inline?: ReactNode;
  to: To;
  state?: unknown;
  note?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <Row
      to={to}
      state={state}
      title={
        <>
          <span className="text-2xl leading-snug font-extrabold tabular-nums">{year}</span>
          <span> {label}</span>
          {inline && <span className="ml-2 text-meta font-normal text-muted tabular-nums">{inline}</span>}
        </>
      }
      note={note}
      end={end}
    />
  );
}
