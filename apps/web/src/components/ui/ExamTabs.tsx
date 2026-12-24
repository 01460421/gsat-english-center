/**
 * 歷屆試題的五個分頁（docs/design/highlighter-redesign.md §3）：英文、數學、社會、自然、模擬考。手機與桌機都有。
 * PageHeader 在 /exams、/math、/social、/science、/mock 自動放，頁面不用自己加；清單在 modules.ts 的 EXAM_TABS。
 */
import { EXAM_TABS, type PagePath } from '../../modules';
import { SubNav } from './Tabs';

export function ExamTabs({ current, className }: { current: PagePath; className?: string }) {
  return (
    <SubNav
      label="歷屆試題的科目"
      className={className}
      items={EXAM_TABS.map((t) => ({ to: t.path, label: t.label, current: t.path === current }))}
    />
  );
}
