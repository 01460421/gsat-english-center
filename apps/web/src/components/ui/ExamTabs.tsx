/**
 * 歷屆試題的六個分頁（docs/design/highlighter-redesign.md §3）：英文、數學、國文、社會、自然、模擬考。手機與桌機都有。
 * PageHeader 在 /exams、/math、/chinese、/social、/science、/mock 自動放，頁面不用自己加；清單在 modules.ts 的 EXAM_TABS。
 */
import { EXAM_TABS, type PagePath } from '../../modules';
import { SubNav } from './Tabs';

/** 六個分頁在 400px 以內的手機照原本的內距放不下，最後的模擬考會整個看不到：內距縮小、平均分開（320px 剛好一列）。 */
const NARROW = 'max-[25rem]:[&_a]:px-1.5 max-[25rem]:[&_ul]:justify-between max-[25rem]:[&_ul]:gap-0';

export function ExamTabs({ current, className }: { current: PagePath; className?: string }) {
  return (
    <SubNav
      label="歷屆試題的科目"
      className={className ? `${NARROW} ${className}` : NARROW}
      items={EXAM_TABS.map((t) => ({ to: t.path, label: t.label, current: t.path === current }))}
    />
  );
}
