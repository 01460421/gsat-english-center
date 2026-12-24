/** 作答畫面的區塊：各大題、工具列的題號、參考資料、出處。 */
import { gradeScienceItem, type ScienceBlock, type ScienceSection } from '@gsat/shared';
import { memo } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import { Disclosure } from '../../../components/ui/Disclosure';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useAttemptSelector } from '../../exams/AttemptContext';
import type { AttemptBarSection } from '../../exams/components/AttemptBar';
import { useSelfScores } from '../selfScores';
import { itemName, type ScienceSet } from '../sets';
import { ScienceGroupView, scienceItemAnchorId } from './ScienceItem';
import { ScienceText } from './ScienceText';

/** 封面的參考資料（化學的原子量、常數）：要查時才打開。 */
export function ReferenceBlock({ reference }: { reference: ScienceBlock | null }) {
  if (!reference) return null;
  return (
    <Disclosure summary="參考資料" className="border-y border-line">
      <div className="pb-4">
        <ScienceText text={reference.stem ?? ''} figures={reference.figures} tables={reference.tables} />
      </div>
    </Disclosure>
  );
}

/**
 * 各大題（題本順序）。sections 是篩選後的，set 用來查題組原本有幾題。
 * memo：作答、捲動時工具列一直在更新，題目不必跟著整份重畫（每一題自己訂閱自己的作答）。
 */
export const PaperSections = memo(function PaperSections({ set, sections }: { set: ScienceSet; sections: readonly ScienceSection[] }) {
  return (
    <div className="space-y-12">
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`nsec-${section.id}`}>
          <header className="pb-5">
            <h2 id={`nsec-${section.id}`} className="text-section font-bold">
              {section.title}
            </h2>
            {section.instructions && <p className="mt-1 text-meta whitespace-pre-line text-muted">{section.instructions}</p>}
          </header>
          {section.groups.map((g) => (
            <ScienceGroupView key={g.id} group={g} total={set.groupTotals.get(g.id) ?? g.items.length} showField={set.kind === 'paper' && set.subject === 'science'} />
          ))}
        </section>
      ))}
    </div>
  );
});

export function goToScienceItem(label: string): void {
  const card = document.getElementById(scienceItemAnchorId(label));
  if (!card) return;
  scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
}

/** 工具列的題號（篩選後的題目）：看答案或交卷後才有對錯。非選擇題在紙上寫，只放在面板裡。 */
export function useScienceSections(sections: readonly ScienceSection[]): { sections: AttemptBarSection[]; currentId: string | null } {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const { scores } = useSelfScores();
  const list = sections.map((s) => ({
    id: s.id,
    label: s.title,
    items: s.groups.flatMap((g) =>
      g.items.map((item) => {
        const base = { id: item.label, number: item.no };
        if (item.type === 'constructed') {
          const self = scores[item.label];
          return { ...base, state: 'empty' as QuestionStripState, name: itemName(item), note: self ? `自評 ${self.score}／${item.points}` : '紙上作答' };
        }
        const outcome = submitted || revealed.includes(item.label) ? gradeScienceItem(item, answers[item.label]) : null;
        const state: QuestionStripState = outcome?.kind === 'auto' ? outcome.status : answers[item.label] !== undefined ? 'answered' : 'empty';
        return { ...base, state };
      }),
    ),
  }));
  const labels = list.flatMap((s) => s.items.map((i) => i.id));
  return { sections: list, currentId: useCurrentItem(labels, scienceItemAnchorId) ?? labels[0] ?? null };
}

export function SourceNote({ title }: { title: string }) {
  return (
    <footer className="space-y-2 border-t border-line pt-4 text-meta text-muted">
      <p className="font-medium text-fg">試題來源：官方 {title}試題</p>
      <p>
        文字與公式依官方題本整理，圖從官方題本裁切並附文字描述；選擇題答案與全國答對率取自官方公布的資料。詳解、非選擇題的示範作答與給分點是本站寫的，不是官方解答，也不轉載官方參考答案與評分原則。內容如有出入，以官方檔案為準。
      </p>
    </footer>
  );
}
