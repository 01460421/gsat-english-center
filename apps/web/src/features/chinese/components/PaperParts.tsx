/** 作答畫面的區塊：各大題、工具列的題號、出處。 */
import { gradeChineseItem, type ChineseSection } from '@gsat/shared';
import { memo } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useAttemptSelector } from '../../exams/AttemptContext';
import type { AttemptBarSection } from '../../exams/components/AttemptBar';
import { writtenKey } from '../attempt';
import { useSelfScores } from '../../exams/selfScores';
import { itemName, type ChineseSet } from '../sets';
import { ChineseGroupView, chineseItemAnchorId } from './ChineseItem';

const MULTI_RULE = '每題 4 分，各選項分開計：錯一個選項得 2.4 分，錯兩個得 0.8 分，錯三個以上或沒作答 0 分。';

/** 大題的短名稱：「單選題」「多選題」「混合題或非選擇題」。題本的標題有「一、」「第貳部分、」與配分。 */
export function sectionName(s: Pick<ChineseSection, 'title'>): string {
  return s.title.replace(/^(?:[一二三四]、|第[壹貳]部分[、：:])/, '').replace(/（占.*?分）$/, '');
}

/** 大題的說明：說和網站作答有關的，畫卡、鉛筆的規定不列。 */
function sectionNote(s: ChineseSection): string {
  if (s.type === 'multi') return MULTI_RULE;
  if (s.type === 'single') return '每題只有一個答案，答錯不倒扣。';
  return '配分標在每一題；非選擇題寫完看答案，對照給分點自評。';
}

/** memo：打字與計時不必重畫整份卷子。 */
export const PaperSections = memo(function PaperSections({ set, sections }: { set: ChineseSet; sections: readonly ChineseSection[] }) {
  const unit = set.kind === 'unit';
  return (
    <div className="space-y-8">
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`zs-${s.id}`}>
          <div className="mb-3">
            <h2 id={`zs-${s.id}`} className="text-section font-bold">
              {unit ? s.title : sectionName(s)}
            </h2>
            <p className="mt-1 text-meta text-muted">{unit ? `${s.points_total} 分` : `占 ${s.points_total} 分。${sectionNote(s)}`}</p>
          </div>
          {s.groups.map((g) => (
            <ChineseGroupView key={g.id} group={g} total={set.groupTotals.get(g.id) ?? g.items.length} labels={set.groupLabels.get(g.id) ?? g.items.map((i) => i.label)} renumbered={unit} />
          ))}
        </section>
      ))}
    </div>
  );
});

/** instant：從連結進來時直接到位，不從頁首一路捲下去。題目沒有列出來（被篩掉）時回傳 false。 */
export function goToChineseItem(label: string, instant = false): boolean {
  const card = document.getElementById(chineseItemAnchorId(label));
  if (!card) return false;
  if (instant) card.scrollIntoView({ block: 'start', behavior: 'instant' });
  else scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
  return true;
}

/** 工具列的題號（篩選後的題目）：看答案或交卷後才有對錯。非選擇題只有寫了沒寫；面板裡另外寫自評。 */
export function useChineseSections(sections: readonly ChineseSection[]): { sections: AttemptBarSection[]; currentId: string | null } {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const { scores } = useSelfScores();
  const list = sections.map((s) => ({
    id: s.id,
    label: sectionName(s),
    items: s.groups.flatMap((g) =>
      g.items.map((item) => {
        const base = { id: item.label, number: item.no };
        if (item.type === 'constructed') {
          const self = scores[item.label];
          const written = answers[writtenKey(item.label)];
          const wrote = Array.isArray(written) && written.some((t) => t.trim() !== '');
          return { ...base, state: (self || wrote ? 'answered' : 'empty') as QuestionStripState, inStrip: true, name: itemName(item), note: self ? `自評 ${self.score}／${item.points}` : wrote ? '已寫' : '非選擇題' };
        }
        const outcome = submitted || revealed.includes(item.label) ? gradeChineseItem(item, answers[item.label]) : null;
        const state: QuestionStripState = outcome?.kind === 'auto' ? outcome.status : answers[item.label] !== undefined ? 'answered' : 'empty';
        return { ...base, state };
      }),
    ),
  }));
  const labels = list.flatMap((s) => s.items.map((i) => i.id));
  return { sections: list, currentId: useCurrentItem(labels, chineseItemAnchorId) ?? labels[0] ?? null };
}

export function SourceNote({ title }: { title: string }) {
  return (
    <footer className="space-y-2 border-t border-line pt-4 text-meta text-muted">
      <p className="font-medium text-fg">試題來源：官方 {title}試題</p>
      <p>
        文字依官方題本整理，圖從官方題本裁切並附文字描述；選擇題答案與全國答對率取自官方公布的資料。段號、詩句的行號是本站加的；題本用頭像代表說話的人時，這裡寫成「學徒頭像」這樣的稱呼。詳解、語譯、非選擇題的示範作答與給分點是本站寫的，不是官方解答，也不轉載官方參考答案與評分原則。內容如有出入，以官方檔案為準。
      </p>
    </footer>
  );
}
