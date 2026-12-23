/**
 * 一題與一個題組。單選在本機批改（練習模式每題可以看答案；考試模式交卷後才看），看答案後附全國答對率；
 * 非選擇題只說明紙上作答：本站不提供官方參考答案與評分原則，也不自動給分。目前沒有詳解，看答案的地方照實寫。
 */
import { gradeSocialSingle, type SocialGroup, type SocialItem } from '@gsat/shared';
import { useId, useState } from 'react';
import { useAttemptSelector, useAttemptStore, useQuestionState } from '../../exams/AttemptContext';
import { LEVEL_LABELS, SUBJECT_SHORT_LABELS, itemLevel, ratePercent } from '../filter';
import { InlineText } from './InlineText';
import { isRemovedFigure } from '../data';
import { FigureFrame, ZoomButton } from './Media';
import { SocialText } from './SocialText';

export function socialItemAnchorId(label: string): string {
  return `sq-${label}`;
}

function Option({ item, letter, name, locked, showFeedback }: { item: SocialItem; letter: string; name: string; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const checked = useAttemptSelector((s) => s.answers[item.label] === letter);
  const [zoomed, setZoomed] = useState(false);
  const figureId = useId();
  const figure = item.options_figures?.[letter];
  const isCorrect = item.answer === letter;
  let state = 'border-line has-[:checked]:border-primary has-[:checked]:bg-primary-soft';
  if (showFeedback && isCorrect) state = 'border-ok bg-ok/10';
  else if (showFeedback && checked) state = 'border-bad bg-bad/10';
  return (
    <div className={`min-w-0 rounded-xl border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${state} ${locked ? '' : 'hover:border-primary'}`}>
      <label className={`flex min-h-11 items-start gap-3 px-3 py-2.5 ${locked ? 'cursor-default' : 'cursor-pointer'}`}>
        <input
          type="radio"
          name={name}
          value={letter}
          checked={checked}
          disabled={locked}
          onChange={() => store.setAnswer(item.label, letter)}
          className="mt-1.5 size-4 shrink-0 accent-[var(--primary)]"
        />
        <span className="min-w-0 flex-1 break-words">
          <span className="font-semibold">({letter})</span> <InlineText text={item.options?.[letter] ?? ''} />
          {figure && <FigureFrame figure={figure} zoomed={zoomed} id={figureId} />}
        </span>
        {showFeedback && (isCorrect || checked) && (
          <span className={`shrink-0 text-xs font-semibold ${isCorrect ? 'text-ok' : 'text-bad'}`}>{isCorrect ? '✓ 正確' : '✗ 你的答案'}</span>
        )}
      </label>
      {/* 放大按鈕在 label 外面：按它不會選到這個選項。 */}
      {figure && !isRemovedFigure(figure) && (
        <div className="px-3 pb-1 pl-10">
          <ZoomButton name={`選項 ${letter} 的圖`} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={figureId} />
        </div>
      )}
    </div>
  );
}

const STATUS_TEXT = { correct: '答對', wrong: '答錯', unanswered: '未作答' } as const;
const STATUS_TONE = { correct: 'text-ok', wrong: 'text-bad', unanswered: 'text-muted' } as const;

function Feedback({ item }: { item: SocialItem }) {
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  const outcome = gradeSocialSingle(item, answer);
  const pct = ratePercent(item);
  const level = itemLevel(item);
  return (
    <div role="status" className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`font-semibold ${STATUS_TONE[outcome.status]}`}>{STATUS_TEXT[outcome.status]}</span>
        <span className="tabular-nums">
          得分 {outcome.earned}／{outcome.max}
        </span>
        <span>
          <span className="font-semibold">正確答案：</span>({item.answer})
        </span>
      </p>
      <p className="text-muted">
        {pct === null || level === null ? '這一題沒有全國答對率。' : `全國答對率 ${pct}%（官方統計），難度：${LEVEL_LABELS[level]}。`}
        這一題還沒有詳解。
      </p>
    </div>
  );
}

function ConstructedNote({ item }: { item: SocialItem }) {
  return (
    <div className="mt-3 space-y-1 rounded-xl border border-dashed border-line bg-surface-2 px-3 py-2.5 text-sm">
      <p>
        <strong>請在紙上作答</strong>（{item.points} 分）。{item.constructed?.has_drawing && '這一題要在圖上標示或作圖，請把圖畫在紙上。'}
      </p>
      {item.constructed?.sheet_only && <p>題目提到的作答表格與勾選項目只印在當年的答題卷，題本沒有，所以這裡看不到；請直接寫出你的答案與理由。</p>}
      <p className="text-muted">本站不自動給分，也不提供官方參考答案。</p>
    </div>
  );
}

/** 練習模式的「看答案」：看了就鎖住這一題（同英文歷屆試題）。 */
function RevealButton({ label }: { label: string }) {
  const store = useAttemptStore();
  const visible = useAttemptSelector((s) => s.mode === 'practice' && s.submittedAt === null && !s.revealed.includes(label));
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => {
        store.reveal([label]);
        // 按鈕會消失：焦點移到題目卡，鍵盤與報讀不會掉回頁首。
        document.getElementById(socialItemAnchorId(label))?.focus({ preventScroll: true });
      }}
      className="mt-3 inline-flex min-h-11 items-center rounded-full border border-primary px-4 py-1.5 text-sm font-medium text-primary hover:bg-primary-soft"
    >
      看答案
    </button>
  );
}

export function SocialItemCard({ item }: { item: SocialItem }) {
  const { showFeedback, locked } = useQuestionState(item.label);
  const id = useId();
  const single = item.type === 'single';
  return (
    <article id={socialItemAnchorId(item.label)} aria-labelledby={`${id}-h`} tabIndex={-1} className="scroll-mt-36 rounded-2xl border border-line bg-surface p-4 lg:p-5">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 id={`${id}-h`} className="font-semibold text-primary">
          第 {item.label} 題
        </h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${single ? 'bg-primary-soft text-primary' : 'bg-badge-bg text-badge-fg'}`}>{single ? '單選題' : '非選擇題'}</span>
        <span className="text-xs text-muted">
          {SUBJECT_SHORT_LABELS[item.subject]}・{item.points} 分
        </span>
      </header>
      <SocialText text={item.stem} figures={item.figures} tables={item.tables} />
      {single ? (
        <>
          <div role="radiogroup" aria-labelledby={`${id}-h`} className={`mt-3 grid grid-cols-1 gap-2 ${item.options_figures ? 'sm:grid-cols-2' : ''}`}>
            {Object.keys(item.options ?? {})
              .sort()
              .map((letter) => (
                <Option key={letter} item={item} letter={letter} name={`${id}-o`} locked={locked} showFeedback={showFeedback} />
              ))}
          </div>
          <RevealButton label={item.label} />
          {showFeedback && <Feedback item={item} />}
        </>
      ) : (
        <ConstructedNote item={item} />
      )}
    </article>
  );
}

/** 題組：共用題文與圖表在上方。total 是題組原本的題數（篩選後可能只剩幾題）。 */
export function SocialGroupView({ group, total }: { group: SocialGroup; total: number }) {
  const items = group.items.map((item) => <SocialItemCard key={item.label} item={item} />);
  if (group.stem === null && group.figures.length === 0 && group.tables.length === 0) return <>{items}</>;
  return (
    <div className="space-y-3">
      <section aria-label={group.group_label ?? '題組'} className="rounded-2xl border border-primary/40 bg-surface p-4 lg:p-5">
        {group.group_label && (
          <p className="mb-2 text-sm font-semibold text-primary">
            {group.group_label}
            {group.items.length < total && <span className="ml-2 font-normal text-muted">篩選後列出 {total} 題中的 {group.items.length} 題</span>}
          </p>
        )}
        <SocialText text={group.stem ?? ''} figures={group.figures} tables={group.tables} />
      </section>
      {items}
    </div>
  );
}
