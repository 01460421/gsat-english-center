/**
 * 一題與一個題組。單選在本機批改（練習模式每題可以看答案；考試模式交卷後才看），看答案後附全國答對率；
 * 非選擇題在紙上作答，再對照本站的示範答案與自我檢查；本站不提供官方參考答案與評分原則，也不自動給分。詳解在 Solution.tsx。
 */
import { gradeSocialSingle, type SocialGroup, type SocialItem } from '@gsat/shared';
import { useId, useState, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { ItemHint } from '../../foundation/hints';
import { useAttemptSelector, useAttemptStore, useQuestionState } from '../../exams/AttemptContext';
import { LEVEL_LABELS, SUBJECT_SHORT_LABELS, itemLevel, ratePercent } from '../filter';
import { socialItemKey, useSocialScope } from '../scope';
import { InlineText } from './InlineText';
import { isRemovedFigure } from '../data';
import { FigureFrame, ZoomButton } from './Media';
import { SocialText } from './SocialText';
import { SolutionView } from './Solution';

/** key 是 scope.ts 的 socialItemKey：卷子頁是題號，依主題挑歷屆題是「115-8」。 */
export function socialItemAnchorId(key: string): string {
  return `sq-${key}`;
}

function Option({ item, itemKey, letter, name, locked, showFeedback }: { item: SocialItem; itemKey: string; letter: string; name: string; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const checked = useAttemptSelector((s) => s.answers[itemKey] === letter);
  const [zoomed, setZoomed] = useState(false);
  const figureId = useId();
  const figure = item.options_figures?.[letter];
  const isCorrect = item.answer === letter;
  const result: OptionResult | undefined = !showFeedback ? undefined : isCorrect ? (checked ? 'correct' : 'missed') : checked ? 'wrong' : 'neutral';
  return (
    <>
      <OptionRow name={name} value={letter} letter={letter} exam={false} checked={checked} disabled={locked} result={result} onChange={() => store.setAnswer(itemKey, letter)}>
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

function Feedback({ item, itemKey }: { item: SocialItem; itemKey: string }) {
  const { paperId } = useSocialScope();
  const answer = useAttemptSelector((s) => s.answers[itemKey]);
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
      </p>
      {outcome.status === 'wrong' && <ItemHint paper={paperId} label={item.label} anchor={socialItemAnchorId(itemKey)} />}
    </div>
  );
}

function ConstructedNote({ item, showFeedback }: { item: SocialItem; showFeedback: boolean }) {
  return (
    <div className={`mt-4 space-y-1 ${calloutCls}`}>
      <p>
        <strong>請在紙上作答</strong>（{item.points} 分）。{item.constructed?.has_drawing && '這一題要在圖上標示或作圖，請把圖畫在紙上。'}
      </p>
      {item.constructed?.sheet_only && <p>題目提到的作答表格與勾選項目只印在當年的答題卷，題本沒有，所以這裡看不到；請直接寫出你的答案與理由；詳解會寫出當年要勾選的項目。</p>}
      <p className="text-meta text-muted">{showFeedback ? '對照下面本站寫的示範答案，用自我檢查看看有沒有漏掉重點。' : '寫完再看本站寫的示範答案與自我檢查。'}本站不給分，也不提供官方參考答案。</p>
    </div>
  );
}

/** 練習模式的「看答案」：看了就鎖住這一題（同英文歷屆試題）。 */
function RevealButton({ itemKey, children }: { itemKey: string; children: ReactNode }) {
  const store = useAttemptStore();
  const visible = useAttemptSelector((s) => s.mode === 'practice' && s.submittedAt === null && !s.revealed.includes(itemKey));
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => {
        store.reveal([itemKey]);
        // 按鈕會消失：焦點移到題目卡，鍵盤與報讀不會掉回頁首。
        document.getElementById(socialItemAnchorId(itemKey))?.focus({ preventScroll: true });
      }}
      className={btn('secondary', 'sm', 'mt-4')}
    >
      {children}
    </button>
  );
}

export function SocialItemCard({ item, group }: { item: SocialItem; group: SocialGroup }) {
  const scope = useSocialScope();
  const key = socialItemKey(scope, item.label);
  const { showFeedback, locked } = useQuestionState(key);
  const id = useId();
  const single = item.type === 'single';
  return (
    <article id={socialItemAnchorId(key)} aria-labelledby={`${id}-h`} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-2 border-t border-line pt-5 pb-9">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 id={`${id}-h`} className="text-card font-bold">
          {scope.mixed && `${scope.year} 年`}第 {item.label} 題
        </h3>
        <span className="text-meta text-muted">
          {single ? '單選題' : '非選擇題'}・{SUBJECT_SHORT_LABELS[item.subject]}・{item.points} 分
        </span>
      </header>
      <SocialText text={item.stem} figures={item.figures} tables={item.tables} />
      {single ? (
        <OptionList labelledBy={`${id}-h`} className="mt-4">
          {Object.keys(item.options ?? {})
            .sort()
            .map((letter) => (
              <Option key={letter} item={item} itemKey={key} letter={letter} name={`${id}-o`} locked={locked} showFeedback={showFeedback} />
            ))}
        </OptionList>
      ) : (
        <ConstructedNote item={item} showFeedback={showFeedback} />
      )}
      <RevealButton itemKey={key}>{single ? '看答案與詳解' : '看示範答案與自我檢查'}</RevealButton>
      {showFeedback && single && <Feedback item={item} itemKey={key} />}
      {showFeedback && <SolutionView item={item} group={group} itemKey={key} />}
    </article>
  );
}

/** 題組：共用題文與圖表在上方。total 是題組原本的題數（篩選後可能只剩幾題）。 */
export function SocialGroupView({ group, total }: { group: SocialGroup; total: number }) {
  const { mixed, year } = useSocialScope();
  const items = group.items.map((item) => <SocialItemCard key={item.label} item={item} group={group} />);
  if (group.stem === null && group.figures.length === 0 && group.tables.length === 0) return <>{items}</>;
  return (
    <div>
      <section aria-label={`${mixed ? `${year} 年 ` : ''}${group.group_label ?? '題組'}`} className={`mb-6 ${calloutCls} lg:p-5`}>
        {group.group_label && (
          <p className="mb-2 text-meta font-bold">
            {mixed && `${year} 年 `}
            {group.group_label}
            {group.items.length < total && <span className="ml-2 font-normal text-muted">{mixed ? '這個主題有' : '篩選後列出'} {total} 題中的 {group.items.length} 題</span>}
          </p>
        )}
        <SocialText text={group.stem ?? ''} figures={group.figures} tables={group.tables} />
      </section>
      {items}
    </div>
  );
}
