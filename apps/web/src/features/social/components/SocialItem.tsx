/**
 * 一題與一個題組。單選在本機批改（練習模式每題可以看答案；考試模式交卷後才看），看答案後附全國答對率；
 * 非選擇題只說明紙上作答：本站不提供官方參考答案與評分原則，也不自動給分。目前沒有詳解，看答案的地方照實寫。
 */
import { gradeSocialSingle, type SocialGroup, type SocialItem } from '@gsat/shared';
import { useId, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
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
  const result: OptionResult | undefined = !showFeedback ? undefined : isCorrect ? (checked ? 'correct' : 'missed') : checked ? 'wrong' : 'neutral';
  return (
    <>
      <OptionRow name={name} value={letter} letter={letter} exam={false} checked={checked} disabled={locked} result={result} onChange={() => store.setAnswer(item.label, letter)}>
        <span className="block min-w-0 text-body break-words">
          <InlineText text={item.options?.[letter] ?? ''} />
          {figure && <FigureFrame figure={figure} zoomed={zoomed} id={figureId} />}
        </span>
      </OptionRow>
      {/* 放大按鈕在 label 外面：按它不會選到這個選項。 */}
      {figure && !isRemovedFigure(figure) && (
        <li className="pl-11">
          <ZoomButton name={`選項 ${letter} 的圖`} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={figureId} />
        </li>
      )}
    </>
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
    <div role="status" className="mt-4 space-y-1">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`text-card font-bold ${STATUS_TONE[outcome.status]}`}>{STATUS_TEXT[outcome.status]}</span>
        <span className="tabular-nums">
          得分 {outcome.earned}／{outcome.max}
        </span>
        <span>
          <span className="font-semibold">正確答案：</span>({item.answer})
        </span>
      </p>
      <p className="text-meta text-muted">
        {pct === null || level === null ? '這一題沒有全國答對率。' : `全國答對率 ${pct}%（官方統計），難度：${LEVEL_LABELS[level]}。`}
        這一題還沒有詳解。
      </p>
    </div>
  );
}

function ConstructedNote({ item }: { item: SocialItem }) {
  return (
    <div className={`mt-4 space-y-1 ${calloutCls}`}>
      <p>
        <strong>請在紙上作答</strong>（{item.points} 分）。{item.constructed?.has_drawing && '這一題要在圖上標示或作圖，請把圖畫在紙上。'}
      </p>
      {item.constructed?.sheet_only && <p>題目提到的作答表格與勾選項目只印在當年的答題卷，題本沒有，所以這裡看不到；請直接寫出你的答案與理由。</p>}
      <p className="text-meta text-muted">本站不自動給分，也不提供官方參考答案。</p>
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
      className={btn('secondary', 'sm', 'mt-4')}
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
    <article id={socialItemAnchorId(item.label)} aria-labelledby={`${id}-h`} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-2 border-t border-line pt-5 pb-9">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 id={`${id}-h`} className="text-card font-bold">
          第 {item.label} 題
        </h3>
        <span className="text-meta text-muted">
          {single ? '單選題' : '非選擇題'}・{SUBJECT_SHORT_LABELS[item.subject]}・{item.points} 分
        </span>
      </header>
      <SocialText text={item.stem} figures={item.figures} tables={item.tables} />
      {single ? (
        <>
          <OptionList labelledBy={`${id}-h`} className="mt-4">
            {Object.keys(item.options ?? {})
              .sort()
              .map((letter) => (
                <Option key={letter} item={item} letter={letter} name={`${id}-o`} locked={locked} showFeedback={showFeedback} />
              ))}
          </OptionList>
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
    <div>
      <section aria-label={group.group_label ?? '題組'} className={`mb-6 ${calloutCls} lg:p-5`}>
        {group.group_label && (
          <p className="mb-2 text-meta font-bold">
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
