/**
 * 一題的作答區塊：題號與配分、題幹（[[FILL]] 換成作答格式、[[TABLE:k]] 換成表格）、圖、選項或選填格、非選擇題的說明，
 * 以及看答案／交卷後的批改結果、全國答對率與本站詳解。
 *
 * 作答狀態沿用英文歷屆試題的 AttemptContext（每題只訂閱自己的答案，改一題只重繪那一題）。
 */
import {
  MATH_ITEM_TYPE_LABELS,
  choiceAnswerText,
  gradeMathItem,
  mathCorrectRate,
  referencedTables,
  splitMathStem,
  type MathAutoOutcome,
  type MathGroup,
  type MathItem,
} from '@gsat/shared';
import { Fragment, useId, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { useAttemptSelector, useAttemptStore, useQuestionState } from '../../exams/AttemptContext';
import { ItemHint } from '../../foundation/hints';
import { mathItemKey, useMathItemScope } from '../itemScope';
import { SolutionView } from '../solutions';
import { FillInput, fillAnswerLatex } from './FillInput';
import { MathFigureView, MathTableView } from './Figures';
import { MathText, Tex } from './MathText';

/** key：卷子頁是題號，依主題挑歷屆題加卷子 id（itemScope.ts）。 */
export function mathItemAnchorId(key: string): string {
  return `mq-${key}`;
}

function formatPoints(x: number): string {
  return Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, '');
}

function asList(v: string | readonly string[] | undefined): string[] {
  if (v === undefined) return [];
  return typeof v === 'string' ? [v] : [...v];
}

/** 作答格後面要跟著作答格同一行的標點。 */
const TRAILING_PUNCT = /^[。，、；：？！）」』]+/;

/** 題幹：文字與公式、[[FILL]] 的位置畫作答格式（小方框），[[TABLE:k]] 畫表格；沒有標位置的表格接在後面。題組的共用題文也用這一個；換行照題本。 */
function Stem({ stem, tables, fill }: Pick<MathItem, 'stem' | 'tables' | 'fill'>) {
  const tokens = splitMathStem(stem);
  const placed = referencedTables(stem);
  const nodes: ReactNode[] = [];
  let inline: ReactNode[] = [];
  const flush = (key: string) => {
    if (inline.length > 0) nodes.push(<p key={key} className="leading-relaxed break-words whitespace-pre-line">{inline}</p>);
    inline = [];
  };
  // 作答格後面緊接的標點（「為□□。」的「。」）和作答格綁在同一行，窄螢幕不會讓標點單獨掉到下一行。
  let carry = '';
  tokens.forEach((t, i) => {
    if (t.kind === 'text') {
      let text = carry !== '' ? t.text.slice(carry.length) : t.text;
      // 表格自成一段：前後的換行與空白不再多空一行。
      if (tokens[i - 1]?.kind === 'table') text = text.trimStart();
      if (tokens[i + 1]?.kind === 'table') text = text.trimEnd();
      carry = '';
      if (text !== '') inline.push(<MathText key={i} text={text} />);
    } else if (t.kind === 'fill') {
      const next = tokens[i + 1];
      carry = next?.kind === 'text' ? (TRAILING_PUNCT.exec(next.text)?.[0] ?? '') : '';
      const box = (
        <span className={`mx-0.5 inline-block rounded bg-surface-2 px-1 align-middle whitespace-normal ${carry !== '' ? 'max-w-[calc(100%-1.5em)]' : 'max-w-full'}`}>
          <span className="sr-only">（作答格）</span>
          {fill ? <Tex tex={fillAnswerLatex(fill, [])} /> : '＿＿'}
        </span>
      );
      inline.push(
        carry !== '' ? (
          <span key={i} className="whitespace-nowrap">
            {box}
            {carry}
          </span>
        ) : (
          <Fragment key={i}>{box}</Fragment>
        ),
      );
    } else {
      flush(`p${i}`);
      const table = tables[t.index - 1];
      if (table) nodes.push(<MathTableView key={`t${i}`} table={table} index={t.index} />);
    }
  });
  flush('end');
  tables.forEach((table, i) => {
    if (!placed.has(i + 1)) nodes.push(<MathTableView key={`rest${i}`} table={table} index={i + 1} />);
  });
  return <div className="space-y-2">{nodes}</div>;
}

function ChoiceOptions({ item, locked, showFeedback }: { item: MathItem; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const name = useId();
  const key = mathItemKey(useMathItemScope(), item.label);
  const answer = useAttemptSelector((s) => s.answers[key]);
  const chosen = asList(answer);
  const multi = item.type === 'multi';
  const correct = asList(item.answer ?? undefined);
  const letters = Object.keys(item.options ?? {}).sort();

  const onChange = (letter: string, checked: boolean) => {
    if (!multi) {
      store.setAnswer(key, letter);
      return;
    }
    const next = new Set(chosen);
    if (checked) next.add(letter);
    else next.delete(letter);
    store.setAnswer(key, [...next].sort());
  };

  const resultOf = (letter: string): OptionResult | undefined => {
    if (!showFeedback) return undefined;
    if (correct.includes(letter)) return chosen.includes(letter) ? 'correct' : 'missed';
    return chosen.includes(letter) ? 'wrong' : 'neutral';
  };

  return (
    <OptionList type={multi ? 'checkbox' : 'radio'} label={`第 ${item.label} 題的選項`} className="mt-4">
      {letters.map((letter) => {
        const fig = item.options_figures?.[letter];
        const text = item.options?.[letter] ?? '';
        return (
          <OptionRow
            key={letter}
            type={multi ? 'checkbox' : 'radio'}
            name={name}
            value={letter}
            letter={letter}
            exam={false}
            checked={chosen.includes(letter)}
            disabled={locked}
            result={resultOf(letter)}
            resultText={multi && chosen.includes(letter) && correct.includes(letter) ? '選對' : undefined}
            onChange={(checked) => onChange(letter, checked)}
          >
            <span className="block min-w-0 text-body break-words">
              {text !== '' && <MathText text={text} />}
              {fig && <MathFigureView figure={fig} compact />}
            </span>
          </OptionRow>
        );
      })}
    </OptionList>
  );
}

function FillArea({ item, locked, showFeedback }: { item: MathItem; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const key = mathItemKey(useMathItemScope(), item.label);
  const answer = useAttemptSelector((s) => s.answers[key]);
  if (!item.fill) return null;
  return (
    <FillInput
      label={item.label}
      fill={item.fill}
      values={asList(answer)}
      onChange={(next) => store.setAnswer(key, next.every((v) => v === '') ? null : next)}
      disabled={locked}
      showFeedback={showFeedback}
    />
  );
}

/** 「拍照 AI 批改」的預告（之後的步驟才做；現在不呼叫任何 API）。 */
export function PhotoGradingPlaceholder() {
  return (
    <p className="mt-2 text-meta text-muted">
      <strong className="font-semibold">拍照 AI 批改即將推出</strong>
      <span>。之後可以拍下紙本計算過程，由 AI 依步驟給回饋。</span>
    </p>
  );
}

function ConstructedNote({ item, showFeedback }: { item: MathItem; showFeedback: boolean }) {
  return (
    <div className={`mt-4 ${calloutCls}`}>
      <p>
        <strong>作答區：</strong>非選擇題（{formatPoints(item.points)} 分）請在紙上作答，寫出計算過程或理由。
        {item.constructed?.has_drawing && '本題需要作圖，請在紙上畫出圖形。'}
        {showFeedback ? '對照下方本站詳解自行評分。' : '看答案或交卷後，對照本站詳解自行評分。'}
      </p>
      <PhotoGradingPlaceholder />
    </div>
  );
}

const STATUS_TEXT: Record<MathAutoOutcome['status'], string> = { correct: '答對', partial: '部分得分', wrong: '答錯', unanswered: '未作答' };
const STATUS_TONE: Record<MathAutoOutcome['status'], string> = { correct: 'text-ok', partial: 'text-fg', wrong: 'text-bad', unanswered: 'text-muted' };

function Feedback({ item }: { item: MathItem }) {
  const scope = useMathItemScope();
  const key = mathItemKey(scope, item.label);
  const examId = useAttemptSelector((s) => s.examId);
  const answer = useAttemptSelector((s) => s.answers[key]);
  const outcome = gradeMathItem(item, answer);
  const rate = mathCorrectRate(item);
  const full = item.type === 'multi' ? item.stats?.T : null;
  return (
    <div className="mt-4 space-y-1">
      {outcome.kind === 'auto' && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`text-card font-bold ${STATUS_TONE[outcome.status]}`}>{STATUS_TEXT[outcome.status]}</span>
          <span className="tabular-nums">
            得分 {formatPoints(outcome.earned)}／{formatPoints(outcome.max)}
          </span>
          {item.type === 'multi' && outcome.wrong !== null && outcome.wrong > 0 && <span className="text-muted">（錯 {outcome.wrong} 個選項）</span>}
        </p>
      )}
      {item.type === 'fill' && item.fill ? (
        <p>
          <span className="font-semibold">正確答案：</span>
          <Tex tex={item.fill.answer_latex} />
        </p>
      ) : (
        choiceAnswerText(item) && (
          <p>
            <span className="font-semibold">正確答案：</span>
            {choiceAnswerText(item)}
            {asList(answer).length > 0 && <span className="text-muted">；你的答案：{asList(answer).map((a) => `(${a})`).join('')}</span>}
          </p>
        )
      )}
      {rate !== null && (
        <p className="text-meta text-muted">
          {item.type === 'multi' ? '全國得分率' : '全國答對率'} {Math.round(rate * 100)}%
          {typeof full === 'number' && `、全對率 ${Math.round(full * 100)}%`}（官方統計）
        </p>
      )}
      {outcome.kind === 'auto' && (outcome.status === 'wrong' || outcome.status === 'partial') && (
        <ItemHint paper={scope?.paperId ?? examId} label={item.label} anchor={mathItemAnchorId(key)} />
      )}
    </div>
  );
}

/** 練習模式的「看答案」：看了就鎖住這一題（同英文歷屆試題）。 */
function RevealButton({ itemKey }: { itemKey: string }) {
  const store = useAttemptStore();
  const visible = useAttemptSelector((s) => s.mode === 'practice' && s.submittedAt === null && !s.revealed.includes(itemKey));
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => {
        store.reveal([itemKey]);
        // 按鈕會消失：焦點留在這一題，鍵盤才能接著往下。
        document.getElementById(mathItemAnchorId(itemKey))?.focus({ preventScroll: true });
      }}
      className={btn('secondary', 'sm', 'mt-4')}
    >
      看答案與詳解
    </button>
  );
}

export function MathItemCard({ item, selfAssess }: { item: MathItem; selfAssess?: ReactNode }) {
  const scope = useMathItemScope();
  const key = mathItemKey(scope, item.label);
  const { showFeedback, locked } = useQuestionState(key);
  const headingId = useId();
  const note = scope?.note(item.label);
  // 依主題挑歷屆題的頁面沒有大題標題，題目直接在頁面標題下面一層。
  const Heading = scope ? 'h2' : 'h3';
  return (
    <article id={mathItemAnchorId(key)} aria-labelledby={headingId} tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-2 border-t border-line pt-5 pb-9">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <Heading id={headingId} className="text-card font-bold">
          {scope && `${scope.paperName} `}第 {item.label} 題
        </Heading>
        <span className="text-meta text-muted">
          {MATH_ITEM_TYPE_LABELS[item.type]}・{formatPoints(item.points)} 分{note && `・${note}`}
        </span>
      </header>
      <Stem stem={item.stem} tables={item.tables} fill={item.fill} />
      {item.figures.map((f) => (
        <MathFigureView key={f.id} figure={f} />
      ))}
      {item.type === 'multi' && !showFeedback && (
        <p className="mt-2 text-meta text-muted">
          至少有一個正確選項，每個選項獨立判定；答錯 k 個選項得 (n − 2k)/n 題分（本題 n = {Object.keys(item.options ?? {}).length}），低於 0 以 0 計。
        </p>
      )}
      {(item.type === 'single' || item.type === 'multi') && <ChoiceOptions item={item} locked={locked} showFeedback={showFeedback} />}
      {item.type === 'fill' && <FillArea item={item} locked={locked} showFeedback={showFeedback} />}
      {item.type === 'constructed' && <ConstructedNote item={item} showFeedback={showFeedback} />}
      <RevealButton itemKey={key} />
      {showFeedback && <Feedback item={item} />}
      {showFeedback && selfAssess}
      {showFeedback && <SolutionView item={item} />}
    </article>
  );
}

/** 題組：共用文字、圖、表在上方，小題逐一列出。note 接在題組說明後面（依主題挑歷屆題只列出部分小題時）。 */
export function MathGroupView({ group, note, renderSelfAssess }: { group: MathGroup; note?: ReactNode; renderSelfAssess?: (item: MathItem) => ReactNode }) {
  const scope = useMathItemScope();
  const hasStimulus = group.stem !== null || group.figures.length > 0 || group.tables.length > 0;
  const items = group.items.map((item) => <MathItemCard key={item.label} item={item} selfAssess={renderSelfAssess?.(item)} />);
  if (!hasStimulus) return <>{items}</>;
  return (
    <div>
      <div className={`mb-6 ${calloutCls} lg:p-5`}>
        {group.group_label && (
          <p className="mb-2 text-meta font-bold">
            {scope && `${scope.paperName} `}
            {group.group_label}
          </p>
        )}
        <Stem stem={group.stem ?? ''} tables={group.tables} />
        {group.figures.map((f) => (
          <MathFigureView key={f.id} figure={f} />
        ))}
        {note && <p className="mt-3 text-meta text-muted">{note}</p>}
      </div>
      {items}
    </div>
  );
}
