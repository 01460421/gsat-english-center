/** 作答畫面的區塊：各大題、工具列的題號、參考資料、出處。 */
import { gradeScienceItem, type ScienceBlock, type ScienceSection } from '@gsat/shared';
import { TableProperties } from 'lucide-react';
import { memo, useState } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import { btn } from '../../../components/ui/buttons';
import { Disclosure } from '../../../components/ui/Disclosure';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { Sheet } from '../../../components/ui/Sheet';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { useCloseOnSubmit, type AttemptBarSection } from '../../exams/components/AttemptBar';
import { useSelfScores } from '../../exams/selfScores';
import { itemName, itemNumber, type ScienceSet } from '../sets';
import { parseElements } from '../elements';
import { ElementTable } from './ElementTable';
import { ScienceGroupView, scienceItemAnchorId } from './ScienceItem';
import { ScienceText } from './ScienceText';

/** 參考資料的內容：週期表重排成看得清楚的格子，其餘照題本。 */
function ReferenceContent({ reference }: { reference: ScienceBlock }) {
  const first = reference.figures[0];
  const cells = first && reference.figures.length === 1 ? parseElements(first) : null;
  if (!cells) return <ScienceText text={reference.stem ?? ''} figures={reference.figures} tables={reference.tables} />;
  const [before = '', after = ''] = (reference.stem ?? '').split('[[FIG:1]]');
  return (
    <div className="space-y-3">
      <ScienceText text={before} />
      <ElementTable cells={cells} />
      <ScienceText text={after} tables={reference.tables} />
    </div>
  );
}

/**
 * 工具列的「參考資料」：寫到一半要查原子量，不必捲回卷首。手機只放圖示；不到 375px 寬的畫面工具列放不下，
 * 改放在「已答」打開的題號面板最上面（inSheet）。
 */
export function ReferenceButton({ reference, inSheet = false }: { reference: ScienceBlock; inSheet?: boolean }) {
  const [open, setOpen] = useState(false);
  useCloseOnSubmit(setOpen);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={
          inSheet
            ? btn('secondary', 'sm', 'min-[23.4rem]:hidden')
            : 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 text-meta whitespace-nowrap underline decoration-1 hover:decoration-2 max-lg:-mx-3 max-[23.4rem]:hidden lg:min-h-9'
        }
      >
        <TableProperties aria-hidden="true" className="size-5 shrink-0 lg:hidden" />
        <span className={inSheet ? undefined : 'max-lg:sr-only'}>參考資料</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="參考資料" size="lg">
        {open && <ReferenceContent reference={reference} />}
      </Sheet>
    </>
  );
}

/** 封面的參考資料（化學的原子量、常數）：要查時才打開。 */
export function ReferenceBlock({ reference }: { reference: ScienceBlock | null }) {
  if (!reference) return null;
  return (
    <Disclosure summary="參考資料" className="border-y border-line">
      <div className="pb-4">
        <ReferenceContent reference={reference} />
      </div>
    </Disclosure>
  );
}

/**
 * 各大題（題本順序）。sections 是篩選後的，set 用來查題組原本的題目。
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
            <ScienceGroupView key={g.id} group={g} siblings={set.groupItems.get(g.id) ?? g.items} showField={set.kind === 'paper' && set.subject === 'science'} />
          ))}
        </section>
      ))}
    </div>
  );
});

/** 跳到某一題；這一題現在沒列出來（被篩選藏起來）時回傳 false。 */
export function goToScienceItem(label: string): boolean {
  const card = document.getElementById(scienceItemAnchorId(label));
  if (!card) return false;
  scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
  return true;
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
        const base = { id: item.label, number: itemNumber(item) };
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

export function SourceNote({ title, rates }: { title: string; rates: boolean }) {
  return (
    <footer className="space-y-2 border-t border-line pt-4 text-meta text-muted">
      <p className="font-medium text-fg">試題來源：官方 {title}試題</p>
      <p>
        文字與公式依官方題本整理，圖從官方題本裁切並附文字描述；選擇題答案{rates && '與全國答對率'}取自官方公布的資料。{!rates && '難度是本站估計的，沒有全國答對率可以對照。'}詳解、非選擇題的示範作答與給分點是本站寫的，不是官方解答，也不轉載官方參考答案與評分原則。內容如有出入，以官方檔案為準。
      </p>
    </footer>
  );
}
