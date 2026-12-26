/**
 * 選文挖空的兩種題組：
 *
 *   綜合測驗（ClozeGroup）：選文裡的 [[題號]] 是按鈕，點了在空格正下方展開這一題的四個選項，選完收起；
 *     選文旁邊（手機是下方）另外逐題列出完整選項（radio），習慣一題一題做、或用螢幕閱讀器的人走這條路。
 *
 *   文意選填、篇章結構、句子配合題（BankGroup）：共用選項庫是圓圈字母的清單。點空格（變成「目前空格」）再點選項填入；
 *     也可以把選項拖到空格上（拖放在手機觸控上不可靠，所以只是加分功能，點選一定要能完成全部操作）。
 *     每個選項只用一次（111–115 實卷的答案 A–J 各一次）：已用過的選項變灰並標出用在哪一題，
 *     再點它會「搬」到目前的空格，原本的空格清空，不必先手動清除。
 */
import { Check, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import type { OptionLetter, OptionMap, Question, QuestionGroup } from '../../../data/exams';
import { useAttemptStore, useAttemptSelector, useQuestionState } from '../AttemptContext';
import { bankBlanksInPassage } from '../paper';
import { useGroupHighlights } from '../QuestionExtras';
import { PAGE_LANG, blankNumber, questionTitle, resolveBlankQuestion } from '../richText';
import { acceptedLetters } from '../scoring';
import { PassageView } from './Passage';
import { ChoiceFeedback, sortedLetters } from './QuestionFeedback';
import { ChoiceQuestionBlock, QuestionHeading, RevealButton, cardClass } from './Questions';
import { RichText } from './RichText';
import { btn, iconBtnCls } from '../../../components/ui/buttons';
import { SplitView } from './SplitView';

type ChoiceQ = Extract<Question, { mode: 'single_choice' | 'bank_choice' }>;

const isChoiceQ = (q: Question): q is ChoiceQ => q.mode === 'single_choice' || q.mode === 'bank_choice';

/** 空格：沒填是底線的空位、填了是淡底；目前選的一格畫螢光筆；看過答案後以對錯上色，另有勾或叉（不只靠顏色）。 */
function slotClass({ filled, active, verdict }: { filled: boolean; active: boolean; verdict: 'ok' | 'bad' | null }): string {
  const base =
    'mx-0.5 inline rounded-t-md border-b-2 px-1.5 py-0.5 text-left align-baseline leading-relaxed box-decoration-clone transition-colors duration-150 motion-reduce:transition-none';
  const tone =
    verdict === 'ok'
      ? 'border-ok bg-ok-soft'
      : verdict === 'bad'
        ? 'border-bad bg-bad-soft'
        : active
          ? 'border-primary bg-mark'
          : filled
            ? 'border-primary bg-primary-soft hover:bg-line'
            : 'border-line-strong bg-surface-2 hover:border-primary hover:bg-primary-soft';
  return `${base} ${tone} ${active ? 'forced-colors:outline-2 forced-colors:outline-offset-1' : ''}`;
}

/** 空格裡的對錯記號（文字在 aria-label）。 */
function SlotVerdict({ verdict }: { verdict: 'ok' | 'bad' | null }) {
  if (verdict === null) return null;
  const Icon = verdict === 'ok' ? Check : X;
  return <Icon aria-hidden="true" strokeWidth={3} className={`ml-1 inline size-4 align-[-0.15em] ${verdict === 'ok' ? 'text-ok' : 'text-bad'}`} />;
}

function verdictOf(q: ChoiceQ, letter: string | null, showFeedback: boolean): 'ok' | 'bad' | null {
  if (!showFeedback) return null;
  if (q.scoring_exception?.type === 'all_credit') return 'ok';
  return letter !== null && acceptedLetters(q).includes(letter) ? 'ok' : 'bad';
}

function slotLabel(q: ChoiceQ, letter: string | null, text: string | undefined, showFeedback: boolean): string {
  const filled = letter ? `已填 (${letter}) ${text ?? ''}` : '未作答';
  if (!showFeedback) return `${questionTitle(q.label)}空格，${filled}`;
  const ok = verdictOf(q, letter, true) === 'ok';
  return `${questionTitle(q.label)}空格，${filled}，${ok ? '答對' : `答錯，正確答案 (${q.answer})`}`;
}

// ---------------------------------------------------------------------------
// 綜合測驗
// ---------------------------------------------------------------------------

function ClozeSlot({
  token,
  q,
  open,
  panelId,
  onToggle,
  slotRef,
}: {
  token: string;
  q: ChoiceQ;
  open: boolean;
  panelId: string;
  onToggle: () => void;
  slotRef: (el: HTMLButtonElement | null) => void;
}) {
  const { answer, showFeedback } = useQuestionState(q.label);
  const letter = typeof answer === 'string' ? answer : null;
  const text = letter ? q.options?.[letter as OptionLetter] : undefined;
  return (
    <button
      ref={slotRef}
      type="button"
      // 空格在英文選文裡（lang="en"），名稱是中文：標回 zh-Hant-TW，讀屏才用中文語音念「第 11 題空格」。
      lang={PAGE_LANG}
      aria-label={slotLabel(q, letter, text, showFeedback)}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      data-question={q.label}
      onClick={onToggle}
      className={slotClass({ filled: letter !== null, active: open, verdict: verdictOf(q, letter, showFeedback) })}
    >
      <span className="font-sans text-meta font-bold">{blankNumber(token, q)}</span>{' '}
      {letter ? (
        <span className="font-semibold">
          ({letter}) {text}
        </span>
      ) : (
        <span aria-hidden="true">＿＿＿</span>
      )}
      <SlotVerdict verdict={verdictOf(q, letter, showFeedback)} />
    </button>
  );
}

/** 空格下方展開的選項面板；Esc 或選完就收起，焦點回到空格。整個面板只用 <span>，才能放在 <p> 裡。 */
function ClozePanel({ q, id, onDone }: { q: ChoiceQ; id: string; onDone: () => void }) {
  const store = useAttemptStore();
  const { answer, locked } = useQuestionState(q.label);
  const letters = sortedLetters(q.options);
  const focusRef = useRef<HTMLButtonElement>(null);
  const focusIndex = Math.max(0, letters.findIndex((l) => l === answer));
  useEffect(() => {
    focusRef.current?.focus();
  }, []);
  return (
    <span
      id={id}
      role="group"
      lang={PAGE_LANG}
      aria-label={`${questionTitle(q.label)}的選項`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onDone();
        }
      }}
      className="my-3 block rounded-control bg-surface-2 p-3 font-sans text-body forced-colors:border"
    >
      <PanelHeader title={`${questionTitle(q.label)}：選出最適當的選項`} onClose={onDone} />
      <span className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {letters.map((letter, i) => (
          <button
            key={letter}
            ref={i === focusIndex ? focusRef : undefined}
            type="button"
            aria-pressed={answer === letter}
            disabled={locked}
            onClick={() => {
              store.setAnswer(q.label, letter);
              onDone();
            }}
            className={pickCls}
          >
            <LetterBubble letter={letter} pressed={answer === letter} />
            <RichText text={q.options?.[letter] ?? ''} variant="inline" className="inline min-w-0 text-lg leading-snug" lang="en" />
          </button>
        ))}
      </span>
    </span>
  );
}

/** 面板與選項庫裡的一個選項：圓圈字母＋英文。 */
const pickCls =
  'relative flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-nav px-2 py-1.5 text-left break-words transition-colors duration-150 hover:bg-primary-soft aria-pressed:bg-primary-soft motion-reduce:transition-none disabled:cursor-default disabled:hover:bg-transparent';

/**
 * 單字選項的欄寬：放得下圓圈、間距與最長的一個字，欄數由寬度決定，字才不會從中間斷開。
 * 桌機另外要放得下「（已用於第 11 題）」一行。
 */
const optionGridCls = 'grid gap-x-2 grid-cols-[repeat(auto-fill,minmax(min(100%,var(--option-w)),1fr))] lg:grid-cols-[repeat(auto-fill,minmax(min(100%,max(10.5rem,var(--option-w))),1fr))]';
function optionWidth(options: readonly string[]): CSSProperties {
  const longest = Math.max(0, ...options.flatMap((t) => t.split(/[\s-]+/)).map((w) => [...w].reduce((n, c) => n + letterRem(c), 0)));
  // 圓圈、間距與左右留白 3.4rem。
  return { '--option-w': `${(3.4 + longest).toFixed(2)}rem` } as CSSProperties;
}
/** 18px 的 Georgia（--font-exam 裡最寬的）一個字母的寬度，照字型的字寬取整。 */
const letterRem = (c: string): number =>
  /[mMW]/.test(c) ? 1 : /[A-Zw]/.test(c) ? 0.85 : /[ijl]/.test(c) ? 0.33 : /[ft]/.test(c) ? 0.39 : c === 'r' ? 0.46 : /[aceszvyg]/.test(c) ? 0.56 : 0.66;

/** 圓圈字母；讀屏聽到的是「(A)」。 */
function LetterBubble({ letter, pressed, dimmed = false }: { letter: string; pressed?: boolean; dimmed?: boolean }) {
  const tone = pressed
    ? 'border-primary bg-primary text-on-primary forced-colors:bg-[color:Highlight] forced-colors:text-[color:HighlightText] forced-colors:forced-color-adjust-none'
    : dimmed
      ? 'border-line text-muted'
      : 'border-line-strong bg-bg';
  return (
    <>
      <span aria-hidden="true" className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] font-sans text-meta leading-none font-semibold ${tone}`}>
        {letter}
      </span>
      <span className="sr-only">({letter}) </span>
    </>
  );
}

function PanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <span className="flex items-center justify-between gap-2">
      <span className="pl-2 text-meta font-semibold">{title}</span>
      <button type="button" onClick={onClose} aria-label="收起選項" className={`-my-1.5 ${iconBtnCls}`}>
        <X aria-hidden="true" className="size-4" />
      </button>
    </span>
  );
}

export function ClozeGroup({ group }: { group: QuestionGroup }) {
  const [openToken, setOpenToken] = useState<string | null>(null);
  const highlights = useGroupHighlights(group);
  const slots = useRef(new Map<string, HTMLButtonElement | null>());
  const panelId = useId();
  const questions = group.questions.filter(isChoiceQ);
  const openQ = openToken === null ? null : resolveBlankQuestion(openToken, questions);

  const close = () => {
    const token = openToken;
    setOpenToken(null);
    if (token !== null) slots.current.get(token)?.focus();
  };

  return (
    <SplitView
      passage={
        <PassageView
          group={group}
          highlights={highlights}
          renderBlank={(token) => {
            const q = resolveBlankQuestion(token, questions);
            if (!q) return null;
            return (
              <>
                <ClozeSlot
                  token={token}
                  q={q}
                  open={openToken === token}
                  panelId={panelId}
                  onToggle={() => setOpenToken((cur) => (cur === token ? null : token))}
                  slotRef={(el) => {
                    slots.current.set(token, el);
                  }}
                />
                {openToken === token && <ClozePanel q={q} id={panelId} onDone={close} />}
              </>
            );
          }}
        />
      }
    >
      <p className="pb-4 text-meta text-muted">點文中的空格可以直接選答案，也可以在這裡逐題作答。</p>
      <div>
        {questions.map((q) => (
          <ChoiceQuestionBlock key={q.label} q={q} options={q.options} highlighted={openQ?.label === q.label} />
        ))}
      </div>
      <RevealButton labels={questions.map((q) => q.label)}>核對這一篇全部答案</RevealButton>
    </SplitView>
  );
}

// ---------------------------------------------------------------------------
// 選項庫（文意選填、篇章結構、句子配合題）
// ---------------------------------------------------------------------------

function BankSlot({
  token,
  q,
  bank,
  active,
  open,
  panelId,
  onActivate,
  onDropLetter,
  slotRef,
  showToken,
}: {
  token: string;
  q: ChoiceQ;
  bank: OptionMap;
  /** 空格上要不要印題號：句子配合題的題號已經印在句首，再印一次會重複。 */
  showToken: boolean;
  active: boolean;
  open: boolean;
  panelId: string;
  onActivate: () => void;
  onDropLetter: (letter: string) => void;
  slotRef: (el: HTMLButtonElement | null) => void;
}) {
  const { answer, showFeedback, locked } = useQuestionState(q.label);
  const letter = typeof answer === 'string' ? answer : null;
  const text = letter ? bank[letter as OptionLetter] : undefined;
  return (
    <button
      ref={slotRef}
      type="button"
      lang={PAGE_LANG}
      aria-label={slotLabel(q, letter, text, showFeedback)}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      data-question={q.label}
      onClick={onActivate}
      onDragOver={(e: DragEvent) => {
        if (locked) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        if (!locked) onDropLetter(e.dataTransfer.getData('text/plain'));
      }}
      className={slotClass({ filled: letter !== null, active, verdict: verdictOf(q, letter, showFeedback) })}
    >
      {showToken && (
        <>
          <span className="font-sans text-meta font-bold">{blankNumber(token, q)}</span>{' '}
        </>
      )}
      {letter ? (
        <span className="font-semibold">
          ({letter}) <RichText text={text ?? ''} variant="inline" className="inline" lang="en" />
        </span>
      ) : (
        <span aria-hidden="true">＿＿＿</span>
      )}
      <SlotVerdict verdict={verdictOf(q, letter, showFeedback)} />
    </button>
  );
}

function Chip({
  letter,
  text,
  usedBy,
  pressed,
  disabled,
  long,
  onPick,
  buttonRef,
}: {
  letter: string;
  text: string;
  usedBy: string | undefined;
  pressed?: boolean;
  disabled: boolean;
  long: boolean;
  onPick: () => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
}) {
  const used = usedBy !== undefined;
  return (
    <button
      ref={buttonRef}
      type="button"
      draggable={!disabled}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', letter);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={onPick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`${pickCls} ${long ? 'items-start' : ''}`}
    >
      <LetterBubble letter={letter} pressed={pressed} dimmed={used} />
      <span className={`min-w-0 ${used ? 'text-muted' : ''}`}>
        <RichText text={text} variant="inline" className={`inline leading-snug ${long ? 'text-[1.0625rem]' : 'text-lg'}`} lang="en" />
        {usedBy !== undefined && <span className="block font-sans text-xs lg:whitespace-nowrap">（已用於{questionTitle(usedBy)}）</span>}
      </span>
    </button>
  );
}

/** 空格下方展開的選項面板（手機上不必捲到選項庫才能選）。 */
function BankPanel({
  q,
  id,
  bank,
  letters,
  usedBy,
  long,
  onPick,
  onClose,
}: {
  q: ChoiceQ;
  id: string;
  bank: OptionMap;
  letters: readonly OptionLetter[];
  usedBy: ReadonlyMap<string, string>;
  long: boolean;
  onPick: (letter: string) => void;
  onClose: () => void;
}) {
  const store = useAttemptStore();
  const { answer, locked } = useQuestionState(q.label);
  const firstRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    firstRef.current?.focus();
  }, []);
  return (
    <span
      id={id}
      role="group"
      lang={PAGE_LANG}
      aria-label={`${questionTitle(q.label)}的選項`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      className="my-3 block rounded-control bg-surface-2 p-3 font-sans text-body forced-colors:border"
    >
      <PanelHeader title={`${questionTitle(q.label)}：選一個選項`} onClose={onClose} />
      <span className={`mt-2 ${long ? 'grid grid-cols-1' : optionGridCls}`} style={long ? undefined : optionWidth(Object.values(bank))}>
        {letters.map((letter, i) => {
          const holder = usedBy.get(letter);
          return (
            <Chip
              key={letter}
              letter={letter}
              text={bank[letter] ?? ''}
              usedBy={holder !== q.label ? holder : undefined}
              pressed={answer === letter}
              disabled={locked}
              long={long}
              onPick={() => onPick(letter)}
              buttonRef={
                i === 0
                  ? (el) => {
                      firstRef.current = el;
                    }
                  : undefined
              }
            />
          );
        })}
      </span>
      {answer !== undefined && !locked && (
        <button
          type="button"
          onClick={() => {
            store.setAnswer(q.label, null);
            onClose();
          }}
          className={btn('link', 'sm', 'mt-2')}
        >
          清除這一格
        </button>
      )}
    </span>
  );
}

function BankFeedbackItem({ q, bank }: { q: ChoiceQ; bank: OptionMap }) {
  const { answer, showFeedback } = useQuestionState(q.label);
  if (!showFeedback) return null;
  return (
    <li data-question={q.label} className={cardClass}>
      <QuestionHeading title={questionTitle(q.label)} points={q.points} />
      <ChoiceFeedback q={q} answer={answer} options={bank} compact />
    </li>
  );
}

export function BankGroup({ group }: { group: QuestionGroup }) {
  const store = useAttemptStore();
  const answers = useAttemptSelector((s) => s.answers);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const mode = useAttemptSelector((s) => s.mode);
  const revealed = useAttemptSelector((s) => s.revealed);
  const bank = group.options_bank ?? {};
  const letters = sortedLetters(bank);
  const questions = group.questions.filter(isChoiceQ);
  const inPassage = bankBlanksInPassage(group);
  // 篇章結構、句子配合題的選項是整句，排成一欄；文意選填是單字，排成一列列的晶片。
  const long = letters.some((l) => (bank[l]?.length ?? 0) > 30);
  const highlights = useGroupHighlights(group);
  const slots = useRef(new Map<string, HTMLButtonElement | null>());
  const panelId = useId();
  const [active, setActive] = useState<string | null>(null);
  const [openToken, setOpenToken] = useState<string | null>(null);
  const [hint, setHint] = useState('');

  const isLocked = (label: string) => submitted || (mode === 'practice' && revealed.includes(label));
  const usedBy = new Map<string, string>();
  for (const q of questions) {
    const value = answers[q.label];
    if (typeof value === 'string' && !usedBy.has(value)) usedBy.set(value, q.label);
  }
  const activeQ = questions.find((q) => q.label === active) ?? null;
  const status = hint || (activeQ ? `目前空格：${questionTitle(activeQ.label)}` : '');
  const spare = letters.length - questions.length;

  /** 下一個還沒填、也沒鎖住的空格（從 after 之後找，找到最後再繞回開頭）。 */
  const nextEmpty = (after: string | null, skip: string | null): ChoiceQ | null => {
    const start = after === null ? 0 : questions.findIndex((q) => q.label === after) + 1;
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[(start + i) % questions.length];
      if (q && q.label !== skip && answers[q.label] === undefined && !isLocked(q.label)) return q;
    }
    return null;
  };

  const assign = (q: ChoiceQ, letter: string) => {
    if (isLocked(q.label) || !(letters as readonly string[]).includes(letter)) return;
    const holder = usedBy.get(letter);
    if (holder !== undefined && holder !== q.label && !isLocked(holder)) store.setAnswer(holder, null);
    store.setAnswer(q.label, letter);
  };

  /** 點選項庫的晶片：填進目前空格，再把「目前空格」移到下一個空的，連續點就能一路填完。 */
  const pickFromBank = (letter: string) => {
    const target = activeQ && !isLocked(activeQ.label) ? activeQ : nextEmpty(null, null);
    if (!target) {
      setHint('每一格都填好了；要換答案請先點選那一格。');
      return;
    }
    assign(target, letter);
    setHint('');
    setActive(nextEmpty(target.label, target.label)?.label ?? target.label);
  };

  const closePanel = () => {
    const token = openToken;
    setOpenToken(null);
    if (token !== null) slots.current.get(token)?.focus();
  };

  const renderSlot = (token: string, q: ChoiceQ) => (
    <>
      <BankSlot
        token={token}
        q={q}
        bank={bank}
        showToken={inPassage}
        active={active === q.label}
        open={openToken === token}
        panelId={panelId}
        onActivate={() => {
          setActive(q.label);
          setOpenToken((cur) => (cur === token ? null : token));
        }}
        onDropLetter={(letter) => {
          assign(q, letter);
          setActive(q.label);
        }}
        slotRef={(el) => {
          slots.current.set(token, el);
        }}
      />
      {openToken === token && (
        <BankPanel
          q={q}
          id={panelId}
          bank={bank}
          letters={letters}
          usedBy={usedBy}
          long={long}
          onPick={(letter) => {
            assign(q, letter);
            // 和點右側選項庫一樣，把「目前空格」移到下一個還沒填的格子；不移的話，接著點選項庫會覆蓋剛填好的這一格。
            setActive(nextEmpty(q.label, q.label)?.label ?? q.label);
            closePanel();
          }}
          onClose={closePanel}
        />
      )}
    </>
  );

  const stimulus = inPassage ? (
    <PassageView
      group={group}
      highlights={highlights}
      renderBlank={(token) => {
        const q = resolveBlankQuestion(token, questions);
        return q ? renderSlot(token, q) : null;
      }}
    />
  ) : (
    // 句子配合題：沒有選文，每題是半句話，後面接一個空格。
    <ol className="space-y-3 text-lg">
      {questions.map((q) => (
        <li key={q.label}>
          <p className="break-words">
            <span className="font-bold tabular-nums">{q.label}.</span>{' '}
            {q.stem && <RichText text={q.stem} variant="inline" className="inline" lang="en" />} {renderSlot(q.label, q)}
          </p>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-6 lg:@wide/main:grid-cols-2 lg:@wide/main:gap-8">
        <div className="min-w-0 break-words lg:pr-2">{stimulus}</div>
        <div className="scroll-hint border-t border-line pt-4 lg:sticky lg:top-[calc(var(--session-bar-h,4rem)+1rem)] lg:max-h-[calc(100dvh-var(--session-bar-h,4rem)-2rem)] lg:self-start lg:overflow-y-auto lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 [scrollbar-width:thin]">
          <h4 className="text-card font-bold">選項</h4>
          <p className="mt-1 text-meta text-muted">
            先點空格，再點選項（也可以拖放）。{spare > 0 && `有 ${spare} 個選項用不到。`}
          </p>
          <p aria-live="polite" className={`text-meta font-semibold ${status ? 'mt-2' : ''}`}>
            {status}
          </p>
          <ul className={`mt-2 -ml-2 ${long ? 'grid grid-cols-1 gap-y-1' : optionGridCls}`} style={long ? undefined : optionWidth(Object.values(bank))}>
            {letters.map((letter) => (
              <li key={letter} className="min-w-0">
                <Chip letter={letter} text={bank[letter] ?? ''} usedBy={usedBy.get(letter)} disabled={submitted} long={long} onPick={() => pickFromBank(letter)} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <RevealButton labels={questions.map((q) => q.label)}>核對這一篇答案</RevealButton>
      <ul>
        {questions.map((q) => (
          <BankFeedbackItem key={q.label} q={q} bank={bank} />
        ))}
      </ul>
    </div>
  );
}
