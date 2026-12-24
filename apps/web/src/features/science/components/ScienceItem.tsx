/**
 * 一題與一個題組。單選、多選在本機批改（多選依選項給部分分）；練習模式每題可以看答案，考試模式交卷後才看。
 * 看答案後附全國答對率與本站詳解；非選擇題在紙上寫，看答案後對照本站示範作答自評。
 */
import {
  SCIENCE_FIELD_LABELS,
  SCIENCE_ITEM_TYPE_LABELS,
  SCIENCE_UNIT_LABELS,
  gradeScienceItem,
  scienceAnswerText,
  scienceCorrectRate,
  type ScienceGroup,
  type ScienceItem,
  type ScienceResponse,
} from '@gsat/shared';
import { useId, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { useAttemptSelector, useAttemptStore, useQuestionState } from '../../exams/AttemptContext';
import { FigureFrame, ZoomButton } from '../../social/components/Media';
import { itemName, itemOrigin } from '../sets';
import { SolutionView } from '../solutions';
import { withPlainAlt } from './Media';
import { ScienceInline, ScienceText } from './ScienceText';

export function scienceItemAnchorId(label: string): string {
  return `nq-${label}`;
}

export const STATUS_TEXT = { correct: '答對', partial: '部分給分', wrong: '答錯', unanswered: '未作答' } as const;
export const STATUS_TONE = { correct: 'text-ok', partial: 'text-ok', wrong: 'text-bad', unanswered: 'text-muted' } as const;

export function answerList(value: string | readonly string[] | null | undefined): readonly string[] {
  if (value === null || value === undefined || value === '') return [];
  return typeof value === 'string' ? [value] : value;
}

function Option({ item, letter, name, locked, showFeedback }: { item: ScienceItem; letter: string; name: string; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  const [zoomed, setZoomed] = useState(false);
  const figureId = useId();
  const multi = item.type === 'multi';
  const chosen = answerList(answer);
  const checked = chosen.includes(letter);
  const isCorrect = answerList(item.answer).includes(letter);
  const figure = item.options_figures?.[letter];
  const text = item.options?.[letter] ?? '';
  const result: OptionResult | undefined = !showFeedback ? undefined : isCorrect ? (checked ? 'correct' : 'missed') : checked ? 'wrong' : 'neutral';
  const onChange = (on: boolean) => {
    if (!multi) store.setAnswer(item.label, letter);
    else store.setAnswer(item.label, (on ? [...chosen, letter] : chosen.filter((c) => c !== letter)).sort());
  };
  return (
    <>
      <OptionRow
        type={multi ? 'checkbox' : 'radio'}
        name={name}
        value={letter}
        letter={letter}
        exam={false}
        checked={checked}
        disabled={locked}
        result={result}
        resultText={multi ? { correct: '選對', missed: '答案，漏選', wrong: '選錯', neutral: undefined }[result ?? 'neutral'] : undefined}
        onChange={onChange}
      >
        <span className="block min-w-0 text-body break-words">
          {text !== '' && <ScienceInline text={text} bigFractions />}
          {figure && <FigureFrame figure={withPlainAlt(figure)} zoomed={zoomed} id={figureId} />}
        </span>
      </OptionRow>
      {/* 放大按鈕在 label 外面：按它不會選到這個選項。 */}
      {figure && !figure.removed && (
        <li className="pl-11">
          <ZoomButton name={`選項 ${letter} 的圖`} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={figureId} />
        </li>
      )}
    </>
  );
}

function Feedback({ item }: { item: ScienceItem }) {
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  const outcome = gradeScienceItem(item, answer);
  const rate = scienceCorrectRate(item);
  const units = item.tags.units.map((u) => SCIENCE_UNIT_LABELS[u] ?? u).join('、');
  return (
    <div role="status" className="mt-4 space-y-1">
      {outcome.kind === 'auto' && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`text-card font-bold ${STATUS_TONE[outcome.status]}`}>{STATUS_TEXT[outcome.status]}</span>
          <span className="tabular-nums">
            得分 {outcome.earned}／{outcome.max}
            {item.type === 'multi' && outcome.wrong !== null && outcome.wrong > 0 && <span className="text-muted">（錯 {outcome.wrong} 個選項）</span>}
          </span>
          <span>
            <span className="font-semibold">正確答案：</span>
            {scienceAnswerText(item)}
          </span>
        </p>
      )}
      <p className="text-meta text-muted">
        {rate !== null && <span className="tabular-nums">{item.type === 'multi' ? '全國得分率' : '全國答對率'} {Math.round(rate * 100)}%（官方統計）・</span>}
        {item.level && `${item.level}・`}單元：{units}
      </p>
    </div>
  );
}

const RESPONSE_TEXT: Record<ScienceResponse, string> = { check: '勾選', fill: '填答', formula: '寫式子', calculate: '寫出計算過程', explain: '用文字說明', draw: '作圖' };

function ConstructedNote({ item }: { item: ScienceItem }) {
  const parts = item.constructed?.parts ?? [];
  return (
    <div className={`mt-4 space-y-1 ${calloutCls}`}>
      <p>
        <strong>請在紙上作答</strong>（{item.points} 分），寫完看答案，對照給分點自評。
      </p>
      {parts.length > 0 && (
        <ul className="text-meta">
          {parts.map((p, i) => (
            <li key={i}>
              {p.label && `（${p.label}）`}
              {p.response.map((r) => RESPONSE_TEXT[r]).join('、')}・{p.points} 分
            </li>
          ))}
        </ul>
      )}
      {item.constructed?.sheet_only && <p className="text-meta text-muted">題目提到的表格、方格紙或作圖底圖只印在當年的答題卷，題本沒有，所以這裡看不到。</p>}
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
        document.getElementById(scienceItemAnchorId(label))?.focus({ preventScroll: true });
      }}
      className={btn('secondary', 'sm', 'mt-4')}
    >
      看答案
    </button>
  );
}

export function ScienceItemCard({ item, showField }: { item: ScienceItem; showField: boolean }) {
  const { showFeedback, locked } = useQuestionState(item.label);
  const id = useId();
  const choice = item.type !== 'constructed';
  const origin = itemOrigin(item);
  return (
    <article id={scienceItemAnchorId(item.label)} aria-labelledby={`${id}-h`} tabIndex={-1} className="scroll-mt-16 border-t border-line pt-5 pb-9 lg:scroll-mt-2">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 id={`${id}-h`} className="text-card font-bold">
          {itemName(item)}
        </h3>
        <span className="text-meta text-muted">
          {origin && `${origin}・`}
          {SCIENCE_ITEM_TYPE_LABELS[item.type]}
          {showField && `・${SCIENCE_FIELD_LABELS[item.field]}`}・{item.points} 分
        </span>
      </header>
      <ScienceText text={item.stem} figures={item.figures} tables={item.tables} />
      {choice ? (
        <OptionList type={item.type === 'multi' ? 'checkbox' : 'radio'} labelledBy={`${id}-h`} className="mt-4">
          {Object.keys(item.options ?? {})
            .sort()
            .map((letter) => (
              <Option key={letter} item={item} letter={letter} name={`${id}-o`} locked={locked} showFeedback={showFeedback} />
            ))}
        </OptionList>
      ) : (
        <ConstructedNote item={item} />
      )}
      <RevealButton label={item.label} />
      {showFeedback && (
        <>
          <Feedback item={item} />
          <SolutionView item={item} />
        </>
      )}
    </article>
  );
}

/** 題組：共用題文與圖表在上方。total 是題組原本的題數（篩選後可能只剩幾題）。 */
export function ScienceGroupView({ group, total, showField }: { group: ScienceGroup; total: number; showField: boolean }) {
  const items = group.items.map((item) => <ScienceItemCard key={item.label} item={item} showField={showField} />);
  if (group.stem === null && group.figures.length === 0 && group.tables.length === 0) return <>{items}</>;
  return (
    <div>
      <section aria-label={group.group_label ?? '題組'} className={`mb-6 ${calloutCls} lg:p-5`}>
        {(group.group_label || group.items.length < total) && (
          <p className="mb-2 text-meta font-bold">
            {group.group_label}
            {group.items.length < total && (
              <span className="ml-2 font-normal text-muted">
                這裡列出 {total} 題中的 {group.items.length} 題
              </span>
            )}
          </p>
        )}
        <ScienceText text={group.stem ?? ''} figures={group.figures} tables={group.tables} />
      </section>
      {items}
    </div>
  );
}
