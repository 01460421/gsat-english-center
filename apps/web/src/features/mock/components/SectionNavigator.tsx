/** 模擬考的大題導覽（一次顯示一個大題）：已答與標記數來自這次的作答；畫面在 exams/components/SectionTabs.tsx。 */
import { useAttemptSelector } from '../../exams/AttemptContext';
import { SectionTabs } from '../../exams/components/SectionTabs';
import { isAnswered } from '../../exams/scoring';
import { useMockMeta } from '../MockSessionContext';
import type { PaperIndex } from '../paperIndex';

export function SectionNavigator({ index, onGo }: { index: PaperIndex; onGo: (sectionId: string) => void }) {
  const active = useMockMeta((m) => m.activeSectionId);
  const marked = useMockMeta((m) => m.marked);
  const answers = useAttemptSelector((s) => s.answers);
  return (
    <SectionTabs
      activeId={active}
      onGo={onGo}
      tabs={index.sections.map((s) => ({
        id: s.id,
        label: s.label,
        answered: s.labels.filter((l) => isAnswered(answers[l])).length,
        total: s.labels.length,
        flags: s.labels.filter((l) => marked.includes(l)).length,
      }))}
    />
  );
}
