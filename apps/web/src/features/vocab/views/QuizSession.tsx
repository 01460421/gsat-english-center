/**
 * 測驗的執行：載入資料並出題（useQuizLauncher）、逐題作答與立即回饋、結束時的成績與錯題清單（QuizSession）。
 * 「測驗」分頁與「錯題本」分頁共用。
 *
 * 每答一題就寫入錯題本（不是等整份做完），中途離開也不會漏記答錯的字。
 * 鍵盤：選擇題按 1–4 作答；答完後焦點移到「下一題」，按 Enter 繼續。
 */
import { Check, RotateCcw, X } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import { dataErrorMessage, forgetFailedLoads } from '../../../data/client';
import { levelFromEntryId, type VocabLevel } from '../../../data/vocab';
import { isFormControlTarget, isModalOpen, useHotkeys, type HotkeyDef } from '../../../lib/hotkeys';
import { useIsDesktop } from '../../../lib/media';
import { recordAnswer } from '../lib/mistakes';
import { buildFormMap } from '../lib/forms';
import {
  buildQuiz,
  correctAnswerText,
  createQuizPool,
  gradeSpelling,
  isChoiceCorrect,
  quizModeLabel,
  type ChoiceQuestion,
  type ClozeQuestion,
  type QuizMode,
  type QuizQuestion,
  type SpellingQuestion,
} from '../lib/quiz';
import { createRng, randomSeed } from '../lib/random';
import { SPELLING_MAX_LEVEL } from '../lib/spelling';
import { posLabel, posText } from '../lib/text';
import { entriesById, fetchLevels } from '../lib/vocabData';
import { getMistakeStore } from '../state';
import { SpeakButton, WordLink } from '../ui/common';
import { ExampleAttribution, ExampleSentence } from '../ui/ExampleSentence';
import { bigWordCls, btnLink, btnPrimary, btnSecondary, btnText, fieldBaseCls, labelCls, sectionTitleCls, wordCls } from '../ui/styles';
import { btn } from '../../../components/ui/buttons';
import { Mark } from '../../../components/ui/Mark';
import { ProgressBar } from '../../../components/ui/ProgressBar';

// ---------------------------------------------------------------------------
// 出題
// ---------------------------------------------------------------------------

export interface QuizConfig {
  mode: QuizMode;
  /** 出題範圍（targets 有給時不用）。 */
  levels: readonly VocabLevel[];
  /** 指定要考的字（錯題練習），依序出題。 */
  targets?: readonly string[];
  /** 錯題本練習：答對的字移出錯題本。 */
  practice: boolean;
}

export type LaunchState =
  | { phase: 'idle' }
  | { phase: 'loading'; config: QuizConfig }
  | { phase: 'error'; config: QuizConfig; error: unknown }
  | { phase: 'empty'; config: QuizConfig; reason: string }
  | { phase: 'running'; config: QuizConfig; questions: QuizQuestion[]; runId: number };

function quizLevels(config: QuizConfig): VocabLevel[] {
  if (config.targets) {
    return [...new Set(config.targets.map(levelFromEntryId).filter((l): l is VocabLevel => l !== null))];
  }
  return config.mode === 'spelling' ? config.levels.filter((l) => l <= SPELLING_MAX_LEVEL) : [...config.levels];
}

function emptyReason(config: QuizConfig): string {
  if (config.targets) {
    return config.mode === 'spelling'
      ? '這些字沒有可以出拼字題的（拼字只出 Level 1–4 的一般單字），換個題型試試。'
      : '這些字目前沒辦法出這種題型（例如沒有可挖空的例句），換個題型試試。';
  }
  if (config.mode === 'spelling') return '拼字題只出 Level 1–4，請在出題範圍勾選 L1–L4 其中至少一級。';
  return '請至少選一個級別。';
}

export function useQuizLauncher() {
  const [state, setState] = useState<LaunchState>({ phase: 'idle' });
  // 連按兩次「開始」或在載入中換題型時，只採用最後一次的結果。
  const launchId = useRef(0);

  const launch = async (config: QuizConfig) => {
    const id = ++launchId.current;
    const levels = quizLevels(config);
    if (levels.length === 0) {
      setState({ phase: 'empty', config, reason: emptyReason(config) });
      return;
    }
    setState({ phase: 'loading', config });
    // 每次開始都是使用者按的（開始、再試一次、再來一輪），之前失敗的下載要重新抓，不沿用快取裡的失敗結果。
    forgetFailedLoads();
    try {
      const entries = await fetchLevels(levels);
      if (id !== launchId.current) return;
      const byId = entriesById(entries);
      const targets = config.targets?.flatMap((t) => {
        const e = byId.get(t);
        return e ? [e] : [];
      });
      const questions = buildQuiz({
        mode: config.mode,
        pool: createQuizPool(entries),
        rng: createRng(randomSeed()),
        ...(targets ? { targets } : {}),
      });
      setState(
        questions.length > 0
          ? { phase: 'running', config, questions, runId: id }
          : { phase: 'empty', config, reason: emptyReason(config) },
      );
    } catch (error) {
      if (id === launchId.current) setState({ phase: 'error', config, error });
    }
  };

  const reset = () => {
    launchId.current += 1;
    setState({ phase: 'idle' });
  };

  return { state, launch, reset };
}

// ---------------------------------------------------------------------------
// 作答
// ---------------------------------------------------------------------------

interface AnswerState {
  correct: boolean;
  /** 學生的答案（選項文字或拼字輸入），錯題清單用。 */
  response: string;
  /** 選擇題選了第幾個。 */
  choice: number | null;
  nearMiss: boolean;
}

function posLabels(q: QuizQuestion): string {
  return q.pos.map(posLabel).join('、');
}

/** 快捷鍵說明裡列出的測驗按鍵（只列出，不經全站的登記表處理，lib/hotkeys.ts 的 listOnly）。 */
const QUIZ_HOTKEYS: HotkeyDef[] = [{ keys: ['1', '2', '3', '4'], description: '選擇題作答（第 1–4 個選項）', group: '這一頁', listOnly: true, run: () => {} }];

/** 圓圈裡的數字＝鍵盤快捷鍵。 */
const BUBBLE_CLS = 'inline-flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] font-sans text-meta leading-none font-semibold';

/**
 * 四個選項，一列一個（外觀同 components/ui/OptionRow）。這裡按下去就作答、不能改，所以是按鈕而不是 radio：
 * radio 用方向鍵移動就會選取，鍵盤使用者還沒看完選項就送出了。
 */
function ChoiceList({ q, answer, onChoose }: { q: ChoiceQuestion; answer: AnswerState | undefined; onChoose: (i: number) => void }) {
  return (
    <ol className="space-y-1" aria-label="選項">
      {q.options.map((o, i) => {
        const isAnswer = i === q.answerIndex;
        const isChosen = answer?.choice === i;
        const row = !answer ? 'hover:bg-surface-2 active:bg-primary-soft' : isAnswer ? 'bg-ok-soft' : isChosen ? 'bg-bad-soft' : 'text-muted';
        const bubble = !answer || (!isAnswer && !isChosen) ? 'border-line-strong' : isAnswer ? 'border-ok bg-ok text-bg' : 'border-bad bg-bad text-bg';
        return (
          <li key={`${o.entryId}:${i}`} className="min-w-0">
            <button
              type="button"
              onClick={() => {
                if (!answer) onChoose(i);
              }}
              aria-disabled={answer ? true : undefined}
              aria-keyshortcuts={String(i + 1)}
              className={`-mx-3 flex min-h-13 w-[calc(100%+1.5rem)] items-center gap-3.5 rounded-control px-3 py-2.5 text-left transition-colors duration-150 motion-reduce:transition-none lg:min-h-12 ${row} ${answer ? 'cursor-default' : ''}`}
            >
              <span aria-hidden="true" className={`${BUBBLE_CLS} ${bubble}`}>
                {i + 1}
              </span>
              <span lang={q.mode === 'en2zh' ? undefined : 'en'} className={`min-w-0 flex-1 text-lg leading-normal break-words ${q.mode === 'en2zh' ? '' : 'font-exam'}`}>
                {o.text}
              </span>
              {answer && isAnswer && (
                <span className="inline-flex shrink-0 items-center gap-1 text-meta font-semibold text-ok">
                  <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />
                  {isChosen ? '你選的，答對了' : '答案'}
                </span>
              )}
              {answer && isChosen && !isAnswer && (
                <span className="inline-flex shrink-0 items-center gap-1 text-meta font-semibold text-bad">
                  <X aria-hidden="true" className="size-4" strokeWidth={2.5} />
                  你選的
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** 挖空的句子：作答前螢光筆標空格，作答後標填進去的字。 */
function ClozeSentence({ q, answered }: { q: ClozeQuestion; answered: boolean }) {
  return (
    <p lang="en" className="font-exam text-2xl leading-relaxed break-words">
      {q.parts.map((p, i) =>
        !p.target ? (
          <span key={i}>{p.text}</span>
        ) : answered ? (
          <Mark key={i} className="font-bold">
            {p.text}
          </Mark>
        ) : (
          <span key={i}>
            <Mark run aria-hidden="true" className="mx-1 inline-block w-24">
              {'\u00a0'}
            </Mark>
            <span lang="zh-Hant-TW" className="sr-only">
              （空格）
            </span>
          </span>
        ),
      )}
    </p>
  );
}

function Prompt({ q, answered }: { q: QuizQuestion; answered: boolean }) {
  switch (q.mode) {
    case 'en2zh':
      return (
        <div className="py-3">
          <p className="text-meta text-muted">選出正確的中文意思</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3">
            <p lang="en" className={bigWordCls}>
              {q.word}
            </p>
            <SpeakButton text={q.word} />
          </div>
          <p lang="en" className="mt-1 text-muted">
            {posText(q.pos)}
          </p>
        </div>
      );
    case 'zh2en':
      return (
        <div className="py-3">
          <p className="text-meta text-muted">選出符合這個意思的英文單字</p>
          <p className="mt-1 text-3xl leading-snug font-bold break-words">{q.gloss}</p>
          <p className="mt-1 text-muted">{posLabels(q)}</p>
        </div>
      );
    case 'spelling':
      return (
        <div className="py-3">
          <p className="text-meta text-muted">拼出這個英文單字</p>
          <p className="mt-1 text-3xl leading-snug font-bold break-words">{q.gloss}</p>
          <p className="mt-1 text-muted">{posLabels(q)}</p>
          <p aria-hidden="true" lang="en" className="mt-4 font-mono text-2xl tracking-[0.25em] break-all">
            {q.hint.first}
            {'_'.repeat(Math.max(0, q.hint.length - 1))}
          </p>
          <p className="mt-1 text-meta text-muted">
            提示：開頭是「<span lang="en">{q.hint.first}</span>」，共 {q.hint.length} 個字母
          </p>
        </div>
      );
    case 'cloze':
      return (
        <div className="space-y-2 py-3">
          <p className="text-meta text-muted">選出最適合填入空格的字</p>
          <ClozeSentence q={q} answered={answered} />
          {q.blankIsInflected && !answered && <p className="text-meta text-muted">提示：空格裡的字有詞形變化，選項列的是原形。</p>}
          {answered && <p className="text-muted">{q.example.zh}</p>}
          {answered && <ExampleAttribution example={q.example} />}
        </div>
      );
  }
}

function SpellingInput({ q, answer, onSubmit }: { q: SpellingQuestion; answer: AnswerState | undefined; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('');
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, [q.key]);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!answer && value.trim()) onSubmit(value);
      }}
      className="space-y-2"
    >
      <label htmlFor={inputId} className={labelCls}>
        你的答案
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          id={inputId}
          lang="en"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={Boolean(answer)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          className={`${fieldBaseCls} flex-1 basis-48 scroll-mt-20 scroll-mb-24 text-lg ${answer ? (answer.correct ? 'border-2 border-ok' : 'border-2 border-bad') : 'border-line-strong'}`}
        />
        {!answer && (
          <div className="flex gap-2">
            <button type="submit" disabled={!value.trim()} className={btnPrimary}>
              送出
            </button>
            <button type="button" onClick={() => onSubmit('')} className={btnSecondary}>
              不知道
            </button>
          </div>
        )}
      </div>
    </form>
  );
}

function Feedback({ q, answer }: { q: QuizQuestion; answer: AnswerState }) {
  const forms = useMemo(() => buildFormMap({ word: q.word, pos: q.pos, forms: q.forms }), [q]);
  const chosen = q.mode !== 'spelling' && answer.choice !== null && !answer.correct ? q.options[answer.choice] : undefined;
  return (
    <div className="space-y-2 border-t border-line pt-5">
      <p className={`text-section font-bold ${answer.correct ? 'text-ok' : 'text-bad'}`}>
        {answer.correct ? '答對了！' : answer.nearMiss ? '差一點！只差一個字母。' : '答錯了'}
      </p>
      <p className="break-words">
        正解：
        <strong lang="en" className={`${wordCls} text-xl`}>
          {q.word}
        </strong>
        <span lang="en" className="mx-1 text-muted">
          {posText(q.pos)}
        </span>
        {q.gloss}
      </p>
      {q.mode === 'spelling' && !answer.correct && (
        <p className="break-words">
          你的答案：{answer.response ? <span lang="en">{answer.response}</span> : '（沒有作答）'}
        </p>
      )}
      {chosen && (
        <p className="break-words text-muted">
          {q.mode === 'en2zh' ? (
            <>
              你選的意思屬於 <strong lang="en">{chosen.word}</strong>。
            </>
          ) : (
            <>
              <strong lang="en">{chosen.word}</strong> 的意思是「{chosen.gloss}」。
            </>
          )}
        </p>
      )}
      {q.mode !== 'cloze' && q.example && (
        <ExampleSentence example={q.example} forms={forms} />
      )}
      <WordLink id={q.entryId} className={btnLink}>
        查看單字卡
      </WordLink>
    </div>
  );
}

/** 給螢幕閱讀器的作答結果（aria-live）。帶題號：連續兩題都答對時，文字不同才會再唸一次。 */
function feedbackAnnouncement(n: number, q: QuizQuestion, answer: AnswerState): string {
  return answer.correct ? `第 ${n} 題答對了。` : `第 ${n} 題答錯了，正解是 ${correctAnswerText(q)}。`;
}

// ---------------------------------------------------------------------------
// 成績
// ---------------------------------------------------------------------------

function Results({
  config,
  questions,
  answers,
  onRestart,
  onRetryWrong,
  onExit,
  exitLabel,
}: {
  config: QuizConfig;
  questions: QuizQuestion[];
  answers: (AnswerState | undefined)[];
  onRestart: () => void;
  onRetryWrong: (ids: string[]) => void;
  onExit: () => void;
  exitLabel: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus({ preventScroll: false }), []);
  const score = answers.filter((a) => a?.correct).length;
  const wrong = questions.flatMap((q, i) => {
    const a = answers[i];
    return a && !a.correct ? [{ q, a }] : [];
  });
  const ratio = questions.length > 0 ? score / questions.length : 0;
  const message =
    ratio === 1 ? '全對，太厲害了！' : ratio >= 0.8 ? '很不錯！把錯的字再看一次就更穩了。' : ratio >= 0.5 ? '還可以，錯題再練一次會更熟。' : '這些字還不熟，先到每日學習多看幾次。';
  return (
    <section className="max-w-3xl lg:max-w-none space-y-6" aria-labelledby="quiz-result-title">
      <div>
        <h2 id="quiz-result-title" ref={headingRef} tabIndex={-1} className="scroll-mt-20 text-meta text-muted focus:outline-none">
          測驗結果（{quizModeLabel(config.mode)}）
        </h2>
        <p className="mt-1 text-hero-lg leading-tight tabular-nums">
          {score}
          <span className="text-2xl font-normal text-muted">／{questions.length} 題</span>
        </p>
        <p className="mt-2">{message}</p>
      </div>
      {wrong.length > 0 && (
        <div>
          <h3 className={sectionTitleCls}>
            錯題<span className="ml-2 text-meta font-normal text-muted">{config.practice ? '還留在錯題本' : '已加入錯題本'}</span>
          </h3>
          <ul className="mt-1 divide-y divide-line">
            {wrong.map(({ q, a }) => (
              <li key={q.key} className="flex flex-wrap items-center gap-x-4 py-1.5">
                <WordLink id={q.entryId} className={btn('link', 'md')}>
                  <span lang="en" className="font-exam text-lg">{q.word}</span>
                </WordLink>
                <span className="min-w-0 break-words">{q.gloss}</span>
                <span className="text-meta break-words text-muted">
                  你的答案：
                  {a.response ? <span lang={q.mode === 'en2zh' ? undefined : 'en'}>{a.response}</span> : '（沒有作答）'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {config.practice && score > 0 && <p className="text-meta text-muted">答對的 {score} 個字已移出錯題本。</p>}
      <div className="flex flex-wrap gap-2">
        {wrong.length > 0 && (
          <button type="button" onClick={() => onRetryWrong(wrong.map((w) => w.q.entryId))} className={btnPrimary}>
            <RotateCcw aria-hidden="true" className="size-4" />
            再練一次錯題
          </button>
        )}
        <button type="button" onClick={onRestart} className={wrong.length > 0 ? btnSecondary : btnPrimary}>
          再來一輪
        </button>
        <button type="button" onClick={onExit} className={btnText}>
          {exitLabel}
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 主元件
// ---------------------------------------------------------------------------

export function QuizSession({
  config,
  questions,
  active,
  onRestart,
  onRetryWrong,
  onExit,
  exitLabel = '回到測驗設定',
}: {
  config: QuizConfig;
  questions: QuizQuestion[];
  /** 分頁顯示中才接收鍵盤快捷鍵。 */
  active: boolean;
  onRestart: () => void;
  onRetryWrong: (ids: string[]) => void;
  onExit: () => void;
  exitLabel?: string;
}) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(AnswerState | undefined)[]>([]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const q = questions[index];
  const answer = answers[index];

  // 換題時把焦點移到題號（拼字題由輸入框自己拿焦點）；答完後移到「下一題」，Enter 就能繼續。
  // 手機上回饋與「下一題」常在畫面下方，要捲進畫面。不能只靠 focus() 順便捲動：按鈕只要有一部分在視窗內，
  // 瀏覽器就認為不必捲，結果按鈕被固定的底部導覽蓋住一半（拼字題實測如此）。改成明確 scrollIntoView，
  // 它會把 scroll-mb 算進去，捲到底部導覽之上。
  useEffect(() => {
    if (answer) {
      nextRef.current?.focus({ preventScroll: true });
      nextRef.current?.scrollIntoView?.({ block: 'nearest' });
    } else if (q && q.mode !== 'spelling') {
      // 同樣的理由：題號可能卡在固定的頂端列底下，focus() 不會捲動；scroll-mt 讓它停在頂端列下方。
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [index, answer, q]);

  const submit = (a: AnswerState) => {
    if (!q || answers[index]) return;
    setAnswers((prev) => {
      const next = prev.slice();
      next[index] = a;
      return next;
    });
    getMistakeStore().update((book) =>
      recordAnswer(book, { entryId: q.entryId, word: q.word, mode: q.mode, correct: a.correct }, config.practice, Date.now()),
    );
  };

  const choose = (i: number) => {
    if (!q || q.mode === 'spelling') return;
    submit({ correct: isChoiceCorrect(q, i), response: q.options[i]?.text ?? '', choice: i, nearMiss: false });
  };

  const spell = (value: string) => {
    if (!q || q.mode !== 'spelling') return;
    const result = gradeSpelling(q, value);
    submit({ correct: result.correct, response: value.trim(), choice: null, nearMiss: result.nearMiss });
  };

  // 桌機有對話框開著時不作用（例如鍵盤快捷鍵說明，docs/design/desktop-ui.md §4.4）。
  const isDesktop = useIsDesktop();
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!q || q.mode === 'spelling' || answer || e.altKey || e.ctrlKey || e.metaKey || isFormControlTarget(e.target)) return;
    if (isDesktop && isModalOpen()) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= q.options.length) {
      e.preventDefault();
      choose(n - 1);
    }
  });
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => onKey(e);
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [active]);
  // 桌機的快捷鍵說明（? 鍵）在「這一頁」列出 1–4；按鍵仍由上面的監聽處理，不受單鍵快捷鍵開關影響。
  useHotkeys(QUIZ_HOTKEYS, { enabled: isDesktop && active && q !== undefined });

  if (!q) {
    return (
      <Results
        config={config}
        questions={questions}
        answers={answers}
        onRestart={onRestart}
        onRetryWrong={onRetryWrong}
        onExit={onExit}
        exitLabel={exitLabel}
      />
    );
  }

  const isLast = index === questions.length - 1;
  return (
    <section className="max-w-3xl lg:max-w-none space-y-4" aria-labelledby="quiz-question-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="quiz-question-title" ref={headingRef} tabIndex={-1} className="scroll-mt-20 text-card font-bold tabular-nums focus:outline-none">
          第 {index + 1} 題<span className="font-normal text-muted">／共 {questions.length} 題</span>
        </h2>
        <span className="text-meta text-muted">{quizModeLabel(q.mode)}</span>
      </div>
      <ProgressBar label="測驗進度" value={answers.filter(Boolean).length} max={questions.length} />
      <Prompt q={q} answered={Boolean(answer)} />
      {q.mode === 'spelling' ? (
        <SpellingInput key={q.key} q={q} answer={answer} onSubmit={spell} />
      ) : (
        <ChoiceList q={q} answer={answer} onChoose={choose} />
      )}
      <p aria-live="polite" className="sr-only">
        {answer ? feedbackAnnouncement(index + 1, q, answer) : ''}
      </p>
      {answer && <Feedback q={q} answer={answer} />}
      {answer && (
        <button
          ref={nextRef}
          type="button"
          onClick={() => setIndex((i) => i + 1)}
          className={btn('primary', 'lg', 'w-full scroll-mb-24 sm:w-auto sm:min-w-40 lg:scroll-mb-6')}
        >
          {isLast ? '看成績' : '下一題'}
        </button>
      )}
      {!answer && q.mode !== 'spelling' && <p className="hidden text-meta text-muted lg:block">快捷鍵：按 1–4 作答</p>}
    </section>
  );
}

/** 「開始」之後、題目出來之前的狀態（載入、錯誤、出不了題）。 */
export function LaunchStatus({ state, onRetry }: { state: LaunchState; onRetry: () => void }) {
  if (state.phase === 'loading') {
    return (
      <p role="status" className="text-muted">
        正在出題…（第一次測驗某個級別要先下載該級的單字資料）
      </p>
    );
  }
  if (state.phase === 'error') {
    return (
      <div role="alert" className="space-y-2">
        <p className="text-bad">題目載入失敗：{dataErrorMessage(state.error)}</p>
        <button type="button" onClick={onRetry} className={btnSecondary}>
          <RotateCcw aria-hidden="true" className="size-4" />
          再試一次
        </button>
      </div>
    );
  }
  if (state.phase === 'empty') {
    return (
      <p role="alert" className="text-bad">
        {state.reason}
      </p>
    );
  }
  return null;
}
