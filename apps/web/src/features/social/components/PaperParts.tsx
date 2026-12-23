/** 卷子頁的區塊：頁首、篩選、各大題、題號一覽、交卷結果、出處。 */
import {
  SOCIAL_SUBJECTS,
  gradeSocialSingle,
  iterateSocialItems,
  scoreSocialPaper,
  socialItems,
  type SocialPaperScore,
  type SocialSection,
} from '@gsat/shared';
import { useId, useMemo, type ReactNode, type RefObject } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { formatDuration } from '../../math/components/PaperToolbar';
import type { SocialPaper } from '../data';
import { LEVELS, LEVEL_LABELS, SUBJECT_SHORT_LABELS, type SocialFilter } from '../filter';
import { SocialGroupView, socialItemAnchorId } from './SocialItem';

export function PaperHeader({ paper }: { paper: SocialPaper }) {
  return (
    <header className="mb-4">
      <p className="text-sm text-muted">社會歷屆試題</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight lg:text-3xl">{paper.title}</h1>
      <p className="mt-1 text-sm text-muted">
        {paper.time_minutes} 分鐘・滿分 {paper.full_score} 分・{socialItems(paper).length} 題
      </p>
    </header>
  );
}

const pillCls =
  'flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 py-1.5 text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-on-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary [&:not(:has(:checked))]:hover:border-primary';

function Pills<T extends string>({ legend, value, options, onChange }: { legend: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (v: T | null) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {[{ value: null, label: '全部' }, ...options].map((o) => (
          <label key={o.value ?? 'all'} className={pillCls}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function FilterBar({ filter, onChange, shown, total }: { filter: SocialFilter; onChange: (f: SocialFilter) => void; shown: number; total: number }) {
  return (
    <section aria-label="篩選題目" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <Pills legend="分科" value={filter.subject} options={SOCIAL_SUBJECTS.map((s) => ({ value: s, label: SUBJECT_SHORT_LABELS[s] }))} onChange={(subject) => onChange({ ...filter, subject })} />
        <Pills legend="難度" value={filter.level} options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABELS[l] }))} onChange={(level) => onChange({ ...filter, level })} />
      </div>
      <p role="status" className="text-sm font-medium tabular-nums">
        {shown === total ? `列出全部 ${total} 題` : `列出 ${total} 題中的 ${shown} 題`}
      </p>
      <p className="text-xs text-muted">
        難度依全國答對率分：難是低於 40%、中是 40–69%、易是 70% 以上。非選擇題沒有公布答對率，選了難度就不會列出。分科由本站依題目內容標示，不是官方分類。
      </p>
    </section>
  );
}

/** 各大題（題本順序）。sections 是篩選後的，paper 用來查題組原本有幾題。 */
export function PaperSections({ paper, sections }: { paper: SocialPaper; sections: readonly SocialSection[] }) {
  const totals = useMemo(() => new Map(paper.sections.flatMap((s) => s.groups.map((g) => [g.id, g.items.length] as const))), [paper]);
  return (
    <div className="space-y-8">
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`ssec-${section.id}`} className="space-y-4">
          <header className="border-b border-line pb-2">
            <h2 id={`ssec-${section.id}`} className="text-xl font-bold">
              {section.title}
            </h2>
            {section.instructions && <p className="mt-1 text-sm whitespace-pre-line text-muted">{section.instructions}</p>}
          </header>
          {section.groups.map((g) => (
            <SocialGroupView key={g.id} group={g} total={totals.get(g.id) ?? g.items.length} />
          ))}
        </section>
      ))}
    </div>
  );
}

function goToItem(label: string): void {
  const card = document.getElementById(socialItemAnchorId(label));
  if (!card) return;
  scrollIntoPane(card, { block: 'start' });
  card.focus({ preventScroll: true });
}

/** 題號一覽（篩選後的題目）：作答前後的狀態用底色、符號與報讀文字一起表示。 */
export function QuestionNav({ sections }: { sections: readonly SocialSection[] }) {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  return (
    <nav aria-label="題號一覽">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
        {[...iterateSocialItems({ sections: [...sections] })].map(({ item }) => {
          const answered = answers[item.label] !== undefined;
          let state = answered ? '已作答' : '未作答';
          let tone = answered ? 'border-primary bg-primary text-on-primary' : 'border-line hover:border-primary';
          let mark = '';
          if (item.type === 'constructed') {
            state = '紙上作答';
            tone = 'border-dashed border-line text-muted';
          } else if (submitted || revealed.includes(item.label)) {
            const { status } = gradeSocialSingle(item, answers[item.label]);
            state = status === 'correct' ? '答對' : status === 'wrong' ? '答錯' : '未作答，已看答案';
            tone = status === 'correct' ? 'border-ok text-ok' : status === 'wrong' ? 'border-bad text-bad' : 'border-line text-muted';
            mark = status === 'correct' ? '✓' : status === 'wrong' ? '✗' : '';
          }
          return (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => goToItem(item.label)}
                aria-label={`第 ${item.label} 題（${state}）`}
                className={`flex h-11 w-full items-center justify-center rounded-md border text-sm tabular-nums ${tone}`}
              >
                {item.label}
                {mark && <span aria-hidden="true">{mark}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ResultSummary({ paper, headingRef, actions }: { paper: SocialPaper; headingRef: RefObject<HTMLHeadingElement | null>; actions: ReactNode }) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const score: SocialPaperScore = useMemo(() => scoreSocialPaper(paper, answers), [paper, answers]);
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="rounded-2xl border-2 border-primary bg-surface p-5 lg:p-6">
      <h2 id={titleId} ref={headingRef} tabIndex={-1} className="text-xl font-bold">
        交卷結果
      </h2>
      {reason === 'timeout' && <p className="mt-1 font-medium text-bad">時間到，已自動交卷。</p>}
      <div className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
        <div>
          <p className="text-sm text-muted">單選題</p>
          <p className="text-4xl font-bold tabular-nums">
            {score.earned}
            <span className="text-lg font-normal text-muted">／{score.autoMax}</span>
          </p>
          <p className="text-sm text-muted">
            答對 {score.correctCount}／{score.autoCount} 題，未答 {score.autoCount - score.answeredCount} 題
          </p>
        </div>
        <div>
          <p className="text-sm text-muted">用時</p>
          <p className="text-2xl font-semibold">{formatDuration(elapsed)}</p>
          <p className="text-sm text-muted">{limit === null ? '練習模式' : `限時 ${Math.round(limit / 60)} 分鐘`}</p>
        </div>
      </div>
      <table className="mt-5 w-full max-w-md border-collapse text-sm">
        <caption className="sr-only">各分科單選題成績</caption>
        <thead>
          <tr className="border-b border-line text-left text-muted">
            <th scope="col" className="py-2 pr-3 font-medium">分科</th>
            <th scope="col" className="py-2 pr-3 font-medium">答對</th>
            <th scope="col" className="py-2 font-medium">得分</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {SOCIAL_SUBJECTS.map((s) => (
            <tr key={s} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-3 text-left font-normal">{SUBJECT_SHORT_LABELS[s]}</th>
              <td className="py-2 pr-3">
                {score.subjects[s].correctCount}／{score.subjects[s].autoCount}
              </td>
              <td className="py-2">
                {score.subjects[s].earned}／{score.subjects[s].autoMax}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm text-muted">
        非選擇題 {score.manualMax} 分在紙上作答，沒有算進上面的分數。每題的正確答案與全國答對率在下方；目前還沒有詳解。
      </p>
      <div className="mt-3">{actions}</div>
    </section>
  );
}

export function SocialSourceNote({ paper }: { paper: SocialPaper }) {
  return (
    <footer className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
      <p className="font-medium text-fg">試題來源：官方 {paper.title}試題</p>
      <p>
        文字依官方題本整理，圖從官方題本裁切並附文字描述，圖中的出處照原樣保留；單選題答案與全國答對率取自官方公布的資料。非選擇題不轉載官方參考答案與評分原則。內容如有出入，以官方檔案為準。
      </p>
    </footer>
  );
}
