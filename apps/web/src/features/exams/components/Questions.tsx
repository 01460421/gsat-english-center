/**
 * 各種作答方式的題目區塊：
 *   - 選擇題（單選 radio、多選 checkbox）
 *   - 混合題的摘要句填充（題幹裡的 [[題號]] 變成行內輸入框）
 *   - 簡答、填充（單行）、中譯英（多行）、英文作文（含字數統計）、表格填寫
 *
 * 文字作答一律關掉拼字檢查與自動大寫：實際考試沒有拼字提示，瀏覽器的紅色波浪線等於直接告訴學生哪個字拼錯了。
 */
import { Fragment, useId, type ReactNode } from 'react';
import type { OptionMap, Question, QuestionGroup } from '../../../data/exams';
import { useAttemptStore, useAttemptSelector, useQuestionState } from '../AttemptContext';
import { useExam } from '../ExamContext';
import { useQuestionExtras } from '../QuestionExtras';
import { useAiGradingOpen } from './AiGrading';
import { countParagraphs, countWords, questionErratum, wordCountLabel } from '../labels';
import { isBlankCell } from '../paper';
import { questionRangeTitle, questionTitle, resolveBlankQuestion } from '../richText';
import { acceptedLetters, formatPoints, type AnswerValue, type AutoScoredQuestion } from '../scoring';
import { ChoiceFeedback, OpenFeedback, sortedLetters } from './QuestionFeedback';
import { RichText } from './RichText';
import { btn } from '../../../components/ui/buttons';
import { fieldCls, textareaCls } from '../../../components/ui/fields';
import { badgeCls } from '../../../components/ui/Badge';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';

/** 題目區塊的 DOM id：綜合測驗的空格按鈕、結果頁的「檢討」連結都靠它捲動過去。 */
export function questionAnchorId(label: string): string {
  return `q-${label}`;
}

/** 一題：題與題之間一條線，第一題上面沒有（外層已經有標題或分隔線）。 */
export const cardClass = 'scroll-mt-16 lg:scroll-mt-2 border-t border-line py-5 first:border-t-0 first:pt-1 lg:py-6 lg:first:pt-1';

/**
 * 沒有選文的題目在左右對照的考卷裡（columns）：桌機左邊題幹、右邊選項或作答框，中線和選文｜題目那一種對齊，
 * 工具列、題目與選文的左右緣才會是同一組。手機由上往下，和原本一樣。
 */
function QuestionColumns({ columns, stem, children }: { columns: boolean; stem: ReactNode; children: ReactNode }) {
  if (!columns) {
    return (
      <>
        {stem}
        {children}
      </>
    );
  }
  return (
    <div className="lg:grid lg:grid-cols-2">
      <div className="min-w-0 lg:pr-8">{stem}</div>
      <div className="min-w-0 lg:pl-8 lg:[&>:first-child]:mt-0">{children}</div>
    </div>
  );
}

/** 題幹：18px 襯線；有選文的題目加粗，和選文分得開。 */
const stemCls = 'mt-2 block text-lg leading-relaxed break-words';

export function QuestionHeading({
  title,
  points,
  extra,
  labels,
  id,
}: {
  title: string;
  /** 給選項清單的 aria-labelledby 用。 */
  id?: string;
  points: number | null;
  extra?: ReactNode;
  /** 這個區塊的題號；有提供時，題號旁畫 QuestionExtras.renderHeadingAccessory 的附加元件（模擬考的「標記」）。 */
  labels?: readonly string[];
}) {
  const accessory = useQuestionExtras()?.renderHeadingAccessory;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
      <span id={id} className="text-card font-bold">
        {title}
      </span>
      {points !== null && <span className="text-meta text-muted tabular-nums">{formatPoints(points)} 分</span>}
      {extra}
      {accessory && labels && labels.length > 0 && accessory(labels)}
    </span>
  );
}

/**
 * 原卷勘誤（labels.ts 的 QUESTION_ERRATA／GROUP_ERRATA）。用文字標「原卷勘誤」，不只靠底色。
 */
export function ErratumNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <span className="mt-2 block rounded-nav bg-badge-bg px-3 py-2 text-meta font-normal text-badge-fg">
      <strong>原卷勘誤：</strong>
      {text}
    </span>
  );
}

const revealButtonClass = btn('secondary', 'sm', 'mt-3');

/** 練習模式的「看答案」按鈕；考試模式或已看過時不顯示。 */
export function RevealButton({ labels, children = '看答案' }: { labels: readonly string[]; children?: ReactNode }) {
  const store = useAttemptStore();
  const visible = useAttemptSelector(
    (s) => s.mode === 'practice' && s.submittedAt === null && labels.some((l) => !s.revealed.includes(l)),
  );
  if (!visible) return null;
  return (
    <button type="button" className={revealButtonClass} onClick={() => store.reveal(labels)}>
      {children}
    </button>
  );
}

/** 選項都是一兩個字（詞彙題）：放在題幹下面排成 2×2 或一列，不用另外開一欄。 */
const SHORT_OPTION_MAX = 24;

function asLetters(value: AnswerValue | undefined): string[] {
  if (value === undefined) return [];
  return typeof value === 'string' ? [value] : [...value];
}

/** 交卷或看答案後，一個選項的對錯。 */
function optionResult(isCorrect: boolean, checked: boolean): OptionResult {
  if (isCorrect) return checked ? 'correct' : 'missed';
  return checked ? 'wrong' : 'neutral';
}

export function ChoiceQuestionBlock({
  q,
  options,
  highlighted = false,
  strongStem = false,
  columns = false,
}: {
  q: AutoScoredQuestion;
  options: OptionMap | null;
  /** 綜合測驗：目前選中的空格對應的題目加淡底，讓人知道選項在哪。 */
  highlighted?: boolean;
  /** 有選文的題組：題幹加粗。 */
  strongStem?: boolean;
  /** 桌機左題幹、右選項（QuestionColumns）。 */
  columns?: boolean;
}) {
  const store = useAttemptStore();
  const exam = useExam();
  const extras = useQuestionExtras();
  const { answer, showFeedback, locked } = useQuestionState(q.label);
  const name = useId();
  const multi = q.mode === 'multi_select';
  const chosen = asLetters(answer);
  const correct = multi ? q.answer : acceptedLetters(q);
  const letters = sortedLetters(options);
  const short = columns && letters.length === 4 && letters.every((l) => (options?.[l] ?? '').length <= SHORT_OPTION_MAX);

  const onChange = (letter: string, checked: boolean) => {
    if (!multi) {
      store.setAnswer(q.label, letter);
      return;
    }
    const next = new Set(chosen);
    if (checked) next.add(letter);
    else next.delete(letter);
    store.setAnswer(q.label, [...next].sort());
  };

  const titleId = `${name}-title`;
  const stemId = `${name}-stem`;
  return (
    <div id={questionAnchorId(q.label)} data-question={q.label} className={`${cardClass} ${highlighted ? '-mx-3 rounded-control border-transparent bg-surface-2 px-3' : ''}`}>
      <QuestionColumns
        columns={columns && !short}
        stem={
          <>
            <QuestionHeading
              id={titleId}
              title={questionTitle(q.label)}
              points={q.points}
              labels={[q.label]}
              extra={multi ? <span className={badgeCls('neutral')}>多選</span> : null}
            />
            {q.stem && (
              <div id={stemId} className={`${stemCls} ${strongStem ? 'font-semibold' : ''}`}>
                <RichText text={q.stem} variant="inline" lang="en" />
              </div>
            )}
            <ErratumNote text={questionErratum(exam.id, q.label)} />
            {multi && (
              <p className="mt-1 text-meta text-muted">
                至少有一個正確選項，每個選項獨立判定；答錯 k 個選項得 (n − 2k)/n 題分（本題 n = {letters.length}）。
              </p>
            )}
          </>
        }
      >
        <OptionList type={multi ? 'checkbox' : 'radio'} labelledBy={q.stem ? `${titleId} ${stemId}` : titleId} grid={short} className="mt-3 max-w-3xl lg:max-w-none">
          {letters.map((letter) => {
            const checked = chosen.includes(letter);
            return (
              <OptionRow
                key={letter}
                type={multi ? 'checkbox' : 'radio'}
                name={name}
                value={letter}
                letter={letter}
                checked={checked}
                disabled={locked}
                onChange={(next) => onChange(letter, next)}
                result={showFeedback ? optionResult(correct.includes(letter), checked) : undefined}
              >
                {/* wrap-anywhere：「Middle East→Greece→England…」這種不能斷行的長字串不撐開版面（gsat-101）。 */}
                <RichText text={options?.[letter] ?? ''} variant="inline" className="inline wrap-anywhere" lang="en" />
              </OptionRow>
            );
          })}
        </OptionList>
        <RevealButton labels={[q.label]} />
        {!showFeedback && extras?.renderWhileAnswering?.(q)}
        {showFeedback && <ChoiceFeedback q={q} answer={answer} options={options} inOptions />}
      </QuestionColumns>
    </div>
  );
}

/** 英文作答的多行與單行輸入框：共用元件（components/ui/fields.ts）。 */
const textInputClass = textareaCls;

/** 英文作答框共用的屬性：關掉拼字檢查、自動大寫、自動完成（理由見檔頭）。 */
const englishInputProps = {
  spellCheck: false,
  autoCapitalize: 'none',
  autoCorrect: 'off',
  autoComplete: 'off',
  lang: 'en',
} as const;

/** 填充題的作答超過一個單詞（中間有空白）：即時提示「每格只能填一個單詞」（SPEC §4.1 OpenInput）。 */
function hasMultipleWords(value: string): boolean {
  return /\S\s+\S/.test(value.trim());
}

/** 題幹裡的行內輸入框（混合題摘要句的 [[47]]）。 */
function InlineBlankInput({ q }: { q: Question }) {
  const store = useAttemptStore();
  const { answer, locked } = useQuestionState(q.label);
  const extras = useQuestionExtras();
  const value = typeof answer === 'string' ? answer : '';
  const tooMany = Boolean(extras?.singleWordFill) && !locked && hasMultipleWords(value);
  return (
    <input
      type="text"
      aria-label={`${questionTitle(q.label)}作答`}
      data-question={q.label}
      aria-invalid={tooMany || undefined}
      value={value}
      disabled={locked}
      onChange={(e) => store.setAnswer(q.label, e.currentTarget.value)}
      placeholder={q.label}
      className={`mx-1 my-1 inline-block min-h-11 w-36 max-w-full rounded-nav border bg-surface px-2 py-0.5 font-exam text-fg lg:min-h-9 placeholder:text-muted disabled:bg-surface-2 disabled:text-muted ${tooMany ? 'border-bad' : 'border-line-strong'}`}
      {...englishInputProps}
    />
  );
}

/** 填充題組裡超過一個單詞的格子（即時提示，交卷前就看得到）。 */
function MultiWordWarning({ questions }: { questions: readonly Question[] }) {
  const answers = useAttemptSelector((s) => s.answers);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const enabled = Boolean(useQuestionExtras()?.singleWordFill);
  if (!enabled) return null;
  const bad = submitted ? [] : questions.filter((q) => q.mode === 'fill_in_blank' && typeof answers[q.label] === 'string' && hasMultipleWords(answers[q.label] as string));
  return (
    <p aria-live="polite" className={bad.length > 0 ? 'mt-2 text-sm font-medium text-bad' : 'sr-only'}>
      {bad.length > 0 ? `${bad.map((q) => questionTitle(q.label)).join('、')}：每格只能填一個單詞（中間不能有空格）。` : ''}
    </p>
  );
}

/** 依 label 取作答狀態（RevealButton 之外，回饋區要知道每一題是否已顯示答案）。 */
function OpenFeedbackFor({ q }: { q: Question }) {
  const { answer, showFeedback } = useQuestionState(q.label);
  const extras = useQuestionExtras();
  if (!showFeedback) return null;
  return (
    <div>
      {/* 多題併在一起時標出是哪一題的回饋。 */}
      <p className="mt-5 text-meta font-semibold">{questionTitle(q.label)}</p>
      {extras?.renderOpenFeedback ? extras.renderOpenFeedback(q, answer) : <OpenFeedback q={q} answer={answer} />}
      {extras?.renderAfterOpenFeedback?.(q, answer)}
    </div>
  );
}

/** 混合題的摘要句填充：共用題幹畫一次，裡面的 [[題號]] 各自是輸入框。 */
export function FillClusterBlock({ stem, questions }: { stem: string; questions: Question[] }) {
  const extras = useQuestionExtras();
  const showFeedback = useAttemptSelector((s) => s.submittedAt !== null || (s.mode === 'practice' && questions.every((q) => s.revealed.includes(q.label))));
  const labels = questions.map((q) => q.label);
  const points = questions.reduce((acc, q) => acc + (q.points ?? 0), 0);
  return (
    <div id={questionAnchorId(labels[0] ?? '')} data-question={labels[0] ?? ''} className={cardClass}>
      <QuestionHeading title={questionRangeTitle(labels)} points={points} labels={labels} />
      <div className="mt-2 text-lg leading-loose break-words">
        <RichText
          text={stem}
          lang="en"
          zhClassName="text-base leading-relaxed"
          renderBlank={(token) => {
            const q = resolveBlankQuestion(token, questions);
            return q ? <InlineBlankInput q={q} /> : undefined;
          }}
        />
      </div>
      <MultiWordWarning questions={questions} />
      <p className="mt-2 text-meta text-muted">{extras?.openAnswerNote ? extras.openAnswerNote(questions[0] as Question) : '每格限填一個單詞；非選擇題不自動計分。'}</p>
      {!showFeedback && questions.map((q) => <Fragment key={q.label}>{extras?.renderWhileAnswering?.(q)}</Fragment>)}
      <RevealButton labels={labels}>看參考答案</RevealButton>
      {questions.map((q) => (
        <OpenFeedbackFor key={q.label} q={q} />
      ))}
    </div>
  );
}

/** 單行（填充、簡答）或多行（中譯英）的文字作答。 */
export function TextAnswerBlock({ q, multiline, columns = false }: { q: Question; multiline: boolean; columns?: boolean }) {
  const store = useAttemptStore();
  const extras = useQuestionExtras();
  const { answer, showFeedback, locked } = useQuestionState(q.label);
  const id = useId();
  const value = typeof answer === 'string' ? answer : '';
  const translation = q.mode === 'translation';
  const aiOpen = useAiGradingOpen();
  return (
    <div id={questionAnchorId(q.label)} data-question={q.label} className={cardClass}>
      <QuestionColumns
        columns={columns}
        stem={
          <>
            <QuestionHeading title={questionTitle(q.label)} points={q.points} labels={[q.label]} />
            {q.stem && (
              <div className={stemCls}>
                <RichText text={q.stem} lang="en" />
              </div>
            )}
          </>
        }
      >
        <label htmlFor={id} className="mt-4 block text-meta font-semibold">
          {translation ? '英文譯文' : '你的答案'}
        </label>
        {multiline ? (
          <textarea id={id} rows={3} value={value} disabled={locked} onChange={(e) => store.setAnswer(q.label, e.currentTarget.value)} className={`mt-1 font-exam text-lg leading-relaxed ${textInputClass}`} {...englishInputProps} />
        ) : (
          <input id={id} type="text" value={value} disabled={locked} onChange={(e) => store.setAnswer(q.label, e.currentTarget.value)} className={`mt-1 font-exam ${fieldCls}`} {...englishInputProps} />
        )}
        {q.mode === 'fill_in_blank' && <MultiWordWarning questions={[q]} />}
        <p className="mt-2 text-meta text-muted">
          {translation
            ? `答案只存在這台裝置；${aiOpen ? '想請 AI 批改，可以到「寫作練習」作答送出。' : 'AI 批改即將推出。'}`
            : extras?.openAnswerNote
              ? extras.openAnswerNote(q)
              : '非選擇題不自動計分，看參考答案後自行對照。'}
        </p>
        {!showFeedback && !translation && extras?.renderWhileAnswering?.(q)}
        {/* 中譯英不顯示官方參考譯文（D8），按鈕只帶出評分原則的連結，不叫「看參考答案」以免誤會。 */}
        <RevealButton labels={[q.label]}>{translation ? '看說明' : '看參考答案'}</RevealButton>
        {showFeedback &&
          (!translation && extras?.renderOpenFeedback ? extras.renderOpenFeedback(q, answer) : <OpenFeedback q={q} answer={answer} />)}
        {showFeedback && !translation && extras?.renderAfterOpenFeedback?.(q, answer)}
      </QuestionColumns>
    </div>
  );
}

/** 英文作文：題目、字數與段數統計。 */
export function CompositionBlock({ q, columns = false }: { q: Question; columns?: boolean }) {
  const store = useAttemptStore();
  const { answer, showFeedback, locked } = useQuestionState(q.label);
  const id = useId();
  const countId = useId();
  const value = typeof answer === 'string' ? answer : '';
  const words = countWords(value);
  const paragraphs = countParagraphs(value);
  const requirement = wordCountLabel(q.tags.word_count);
  const minWords = q.tags.word_count?.min ?? q.tags.word_count?.approx ?? null;
  const aiOpen = useAiGradingOpen();
  return (
    <div id={questionAnchorId(q.label)} data-question={q.label} className={cardClass}>
      <QuestionColumns
        columns={columns}
        stem={
          <>
            <QuestionHeading title={questionTitle(q.label)} points={q.points} labels={[q.label]} />
            {q.stem && (
              <div className={stemCls}>
                <RichText text={q.stem} lang="en" />
              </div>
            )}
            {(requirement || q.tags.paragraphs) && (
              <p className="mt-2 text-sm text-muted">
                要求：{[requirement, q.tags.paragraphs ? `${q.tags.paragraphs} 段` : null].filter(Boolean).join('、')}
              </p>
            )}
          </>
        }
      >
        <label htmlFor={id} className="mt-4 block text-meta font-semibold">
          你的作文（段落之間空一行）
        </label>
        <textarea
          id={id}
          rows={14}
          value={value}
          disabled={locked}
          aria-describedby={countId}
          onChange={(e) => store.setAnswer(q.label, e.currentTarget.value)}
          className={`mt-1 font-exam text-lg leading-relaxed ${textInputClass}`}
          {...englishInputProps}
        />
        <p id={countId} className="mt-1 text-sm text-muted tabular-nums">
          <span className={minWords !== null && words < minWords ? 'text-bad' : ''}>{words} 個單詞</span>・{paragraphs} 段
        </p>
        <p className="mt-2 text-meta text-muted">
          {aiOpen ? '作文只存在這台裝置，不會上傳；想請 AI 批改，可以到「寫作練習」作答送出。' : 'AI 批改即將推出。作文目前只存在這台裝置，不會上傳。'}
        </p>
        <RevealButton labels={[q.label]}>看說明</RevealButton>
        {showFeedback && <OpenFeedback q={q} answer={answer} />}
      </QuestionColumns>
    </div>
  );
}

/** 表格填寫：把題組裡帶「______」格子的表格畫成可以輸入的表格；答案依待填格的順序存成字串陣列。 */
export function TableAnswerBlock({ q, group }: { q: Question; group: QuestionGroup }) {
  const store = useAttemptStore();
  const { answer, showFeedback, locked } = useQuestionState(q.label);
  const figure = group.figures.find((f) => f.rows?.some((row) => row.some(isBlankCell)));
  const rows = figure?.rows ?? null;
  if (!rows) return <TextAnswerBlock q={q} multiline />;
  const values = typeof answer === 'string' ? [] : [...(answer ?? [])];
  const [head, ...body] = rows;
  let blankIndex = 0;
  return (
    <div id={questionAnchorId(q.label)} data-question={q.label} className={cardClass}>
      <QuestionHeading title={questionTitle(q.label)} points={q.points} labels={[q.label]} />
      {q.stem && (
        <div className={stemCls}>
          <RichText text={q.stem} lang="en" />
        </div>
      )}
      <div className="mt-3 overflow-x-auto border-y border-line" tabIndex={0} role="region" aria-label="作答表格">
        <table className="w-full border-collapse text-sm">
          {head && (
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th key={i} scope="col" className="border-b border-line px-3 py-2 text-left font-semibold">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((row, r) => (
              <tr key={r} className="border-b border-line last:border-0">
                {row.map((cell, c) => {
                  if (!isBlankCell(cell)) {
                    return (
                      <td key={c} className="px-3 py-2 align-top">
                        {cell}
                      </td>
                    );
                  }
                  const index = blankIndex++;
                  const label = `${row[0] ?? ''} ${head?.[c] ?? ''}`.trim();
                  return (
                    <td key={c} className="px-2 py-1.5 align-top">
                      <input
                        type="text"
                        aria-label={`${questionTitle(q.label)}：${label}`}
                        value={values[index] ?? ''}
                        disabled={locked}
                        onChange={(e) => {
                          const next = [...values];
                          while (next.length <= index) next.push('');
                          next[index] = e.currentTarget.value;
                          store.setAnswer(q.label, next);
                        }}
                        className={`min-w-32 font-exam ${fieldCls}`}
                        {...englishInputProps}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-meta text-muted">非選擇題不自動計分，看參考答案後自行對照。</p>
      <RevealButton labels={[q.label]}>看參考答案</RevealButton>
      {showFeedback && <OpenFeedback q={q} answer={answer} />}
    </div>
  );
}
