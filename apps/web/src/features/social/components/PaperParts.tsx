/** 卷子頁的區塊：頁首、篩選、各大題、題號一覽、交卷結果、出處。 */
import {
  SOCIAL_SUBJECTS,
  gradeSocialSingle,
  scoreSocialPaper,
  socialItems,
  type SocialPaperScore,
  type SocialSection,
} from '@gsat/shared';
import { SlidersHorizontal } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode, type RefObject } from 'react';
import { resultCardCls } from '../../../components/ui/Card';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { btn } from '../../../components/ui/buttons';
import { Sheet } from '../../../components/ui/Sheet';
import { ChoiceChip } from '../../../components/ui/Tabs';
import { numCls, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { useIsDesktop } from '../../../lib/media';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { compactHeaderCls, compactTitleCls, type AttemptBarSection } from '../../exams/components/AttemptBar';
import { PaperHints } from '../../foundation/hints';
import { EarlierAttempts, ResultHeading, type Redo } from '../../exams/redo/RedoParts';
import { formatDuration } from '../../math/components/PaperToolbar';
import type { SocialPaper } from '../data';
import { LEVELS, LEVEL_LABELS, SUBJECT_SHORT_LABELS, type SocialFilter } from '../filter';
import { SocialGroupView, socialItemAnchorId } from './SocialItem';

/** compact：作答中只留短名稱一行，第一題才看得到。 */
export function PaperHeader({ paper, compact = false }: { paper: SocialPaper; compact?: boolean }) {
  const facts = `${paper.time_minutes} 分鐘・滿分 ${paper.full_score} 分・${socialItems(paper).length} 題`;
  return compact ? (
    <header className={compactHeaderCls}>
      <h1 className={compactTitleCls}>{paper.year} 社會</h1>
      <p className="text-meta text-muted">{facts}</p>
    </header>
  ) : (
    <header className="mb-5">
      <h1 className="text-title lg:text-title-lg">{paper.title}</h1>
      <p className="mt-1 text-meta text-muted">{facts}</p>
    </header>
  );
}

export function Pills<T extends string>({ legend, value, options, onChange }: { legend: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (v: T | null) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-meta font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {[{ value: null, label: '全部' }, ...options].map((o) => (
          <ChoiceChip key={o.value ?? 'all'} name={name} checked={value === o.value} onChange={() => onChange(o.value)}>
            {o.label}
          </ChoiceChip>
        ))}
      </div>
    </fieldset>
  );
}

const FILTER_NOTE = '難度依全國答對率分：難是低於 40%、中是 40–69%、易是 70% 以上。非選擇題沒有公布答對率，選了難度就不會列出。分科由本站依題目內容標示，不是官方分類。';

/** 桌機兩組選項排在題目前面；手機收成一個「篩選」，選項與說明在面板裡，第一題才看得到。 */
export function FilterBar({ filter, onChange, shown, total }: { filter: SocialFilter; onChange: (f: SocialFilter) => void; shown: number; total: number }) {
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const pills = (
    <>
      <Pills legend="分科" value={filter.subject} options={SOCIAL_SUBJECTS.map((s) => ({ value: s, label: SUBJECT_SHORT_LABELS[s] }))} onChange={(subject) => onChange({ ...filter, subject })} />
      <Pills legend="難度" value={filter.level} options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABELS[l] }))} onChange={(level) => onChange({ ...filter, level })} />
    </>
  );
  const count = (
    <p role="status" className="text-meta text-muted tabular-nums">
      {shown === total ? `列出全部 ${total} 題` : `列出 ${total} 題中的 ${shown} 題`}
    </p>
  );
  if (isDesktop) {
    return (
      <section aria-label="篩選題目" className="space-y-3 border-b border-line pb-5">
        <div className="flex flex-wrap gap-x-8 gap-y-3">{pills}</div>
        {count}
        <p className="text-meta text-muted">{FILTER_NOTE}</p>
      </section>
    );
  }
  const picked = [filter.subject && SUBJECT_SHORT_LABELS[filter.subject], filter.level && `難度${LEVEL_LABELS[filter.level]}`].filter(Boolean).join('・');
  return (
    <section aria-label="篩選題目" className="flex items-center justify-between gap-3">
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={btn('secondary', 'sm')}>
        <SlidersHorizontal aria-hidden="true" className="size-4" />
        篩選{picked && `：${picked}`}
      </button>
      {!open && count}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="篩選題目"
        actions={
          <button type="button" onClick={() => setOpen(false)} className={btn('primary', 'md')}>
            看 {shown} 題
          </button>
        }
      >
        {pills}
        {open && count}
        <p className="text-meta text-muted">{FILTER_NOTE}</p>
      </Sheet>
    </section>
  );
}

/** 各大題（題本順序）。sections 是篩選後的，paper 用來查題組原本有幾題。 */
export function PaperSections({ paper, sections }: { paper: SocialPaper; sections: readonly SocialSection[] }) {
  const totals = useMemo(() => new Map(paper.sections.flatMap((s) => s.groups.map((g) => [g.id, g.items.length] as const))), [paper]);
  return (
    <div className="space-y-12">
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`ssec-${section.id}`} >
          <header className="pb-5">
            <h2 id={`ssec-${section.id}`} className="text-section font-bold">
              {section.title}
            </h2>
            {section.instructions && <p className="mt-1 max-w-3xl text-meta whitespace-pre-line text-muted">{section.instructions}</p>}
          </header>
          {section.groups.map((g) => (
            <SocialGroupView key={g.id} group={g} total={totals.get(g.id) ?? g.items.length} />
          ))}
        </section>
      ))}
    </div>
  );
}

export function goToSocialItem(label: string): void {
  const card = document.getElementById(socialItemAnchorId(label));
  if (!card) return;
  scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
}

/** 工具列的題號（篩選後的題目）：看答案或交卷後才有對錯。非選擇題在紙上寫，只放在面板裡。 */
export function useSocialSections(sections: readonly SocialSection[]): { sections: AttemptBarSection[]; currentId: string | null } {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const list = sections.map((s) => ({
    id: s.id,
    label: s.title,
    items: s.groups.flatMap((g) =>
      g.items.map((item) => {
        const show = item.type === 'single' && (submitted || revealed.includes(item.label));
        const state: QuestionStripState = show ? gradeSocialSingle(item, answers[item.label]).status : answers[item.label] !== undefined ? 'answered' : 'empty';
        return { id: item.label, number: item.label, state, ...(item.type === 'constructed' ? { name: `第 ${item.label} 題`, note: '紙上作答' } : {}) };
      }),
    ),
  }));
  const labels = list.flatMap((s) => s.items.map((i) => i.id));
  return { sections: list, currentId: useCurrentItem(labels, socialItemAnchorId) ?? labels[0] ?? null };
}

export function ResultSummary({ paper, headingRef, redo, actions }: { paper: SocialPaper; headingRef: RefObject<HTMLHeadingElement | null>; redo: Redo; actions: ReactNode }) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const score: SocialPaperScore = useMemo(() => scoreSocialPaper(paper, answers), [paper, answers]);
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="border-t border-line pt-6 lg:border-t-0 lg:pt-0">
      <div className={resultCardCls}>
      <ResultHeading id={titleId} headingRef={headingRef} redo={redo} />
      {reason === 'timeout' && <p className="mt-1 font-medium text-bad">時間到，已自動交卷。</p>}
      <div className="mt-3 flex flex-wrap gap-x-12 gap-y-5">
        <div>
          <p className="text-meta text-muted">單選題</p>
          <p className="text-hero-lg tabular-nums">
            {score.earned}
            <span className="text-lg font-normal text-muted">／{score.autoMax}</span>
          </p>
          <p className="text-meta text-muted">
            答對 {score.correctCount}／{score.autoCount} 題，未答 {score.autoCount - score.answeredCount} 題
          </p>
        </div>
        <div>
          <p className="text-meta text-muted">用時</p>
          <p className="text-2xl font-semibold">{formatDuration(elapsed)}</p>
          <p className="text-meta text-muted">{limit === null ? '練習模式' : `限時 ${Math.round(limit / 60)} 分鐘`}</p>
        </div>
      </div>
      </div>
      <EarlierAttempts redo={redo} />
      <table className={`mt-6 max-w-md lg:max-w-none ${tableCls}`}>
        <caption className="sr-only">各分科單選題成績</caption>
        <thead>
          <tr>
            <th scope="col" className={thCls}>分科</th>
            <th scope="col" className={`${thCls} ${numCls}`}>答對</th>
            <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {SOCIAL_SUBJECTS.map((s) => (
            <tr key={s}>
              <th scope="row" className={`${tdCls} font-normal`}>{SUBJECT_SHORT_LABELS[s]}</th>
              <td className={`${tdCls} ${numCls}`}>
                {score.subjects[s].correctCount}／{score.subjects[s].autoCount}
              </td>
              <td className={`${tdCls} ${numCls}`}>
                {score.subjects[s].earned}／{score.subjects[s].autoMax}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PaperHints
        paper={paper.id}
        wrong={socialItems(paper).filter((i) => i.type === 'single' && gradeSocialSingle(i, answers[i.label]).status === 'wrong').map((i) => i.label)}
      />
      <p className="mt-4 text-meta text-muted">
        非選擇題 {score.manualMax} 分在紙上作答，沒有算進上面的分數。每題的正確答案、全國答對率與本站詳解在下方：答對的詳解先收起來，非選擇題附示範答案與自我檢查。
      </p>
      <div className="mt-3">{actions}</div>
    </section>
  );
}

export function SocialSourceNote({ paper }: { paper: SocialPaper }) {
  return (
    <footer className="space-y-2 border-t border-line pt-4 text-meta text-muted">
      <p className="font-medium text-fg">試題來源：官方 {paper.title}試題</p>
      <p>
        文字依官方題本整理，圖從官方題本裁切並附文字描述，圖中的出處照原樣保留；單選題答案與全國答對率取自官方公布的資料。非選擇題不轉載官方參考答案與評分原則；詳解與示範答案是本站寫的，由 AI 撰寫並獨立解題核對。內容如有出入，以官方檔案為準。
      </p>
    </footer>
  );
}
