/**
 * 聊天裡的作答卡（docs/design/chat-teaching.md §3）：AI 只給題目代號，題幹、選項、答案都從站內公開資料讀出，對錯由程式批改。
 *
 * 先選，再按「對答案」（和考卷、題庫、單元家教一樣；手機誤觸不會直接交卷）。選項是單選鈕樣式的按鈕：方向鍵只移動焦點，
 * 按 Enter 或空白鍵才選。作答後選項用 aria-disabled 而不是 disabled，焦點回到選的那一個選項。
 * 作答不寫進練習紀錄（理由見 useTeachAnswers.ts）。
 */
import { prefersReducedMotion } from '../../../components/desktop/scroll';
import { CHAT_LINKS, PUBLISHER_ASSIST_NO_SCOPE_TEXT, type ChatAbout, type TeachRef } from '@gsat/shared';
import { Check, CloudOff, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Link } from 'react-router';
import { alertCls } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { CardChevron } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { Mark } from '../../../components/ui/Mark';
import { hasExplanationText } from '../../../data/bank';
import { SECTION_TYPE_LABELS, type OptionLetter } from '../../../data/exams';
import { groupHasStimulus } from '../../exams/components/Passage';
import { OptionText, sortedLetters } from '../../exams/components/QuestionFeedback';
import { RichText } from '../../exams/components/RichText';
import { formatPercent, scoreQuestion } from '../../exams/scoring';
import { ExplanationCard } from '../../practice/components/ExplanationCard';
import { GroupSourceBadge, GroupSourceNote } from '../../practice/components/GroupSource';
import { READING_OPTION_CODE_LABELS, practicePath, publisherExplanationBy } from '../../practice/labels';
import { moreRowCls } from '../components/parts';
import { TeachPassage } from './TeachPassage';
import { figuresFor } from './teachRefs';
import { useTeachItem, type TeachItem, type TeachItemState } from './useTeachItem';

export interface TeachCardProps {
  itemRef: TeachRef;
  /** 已經選的選項；還沒作答是 null。 */
  answered: string | null;
  onAnswer: (choice: string) => void;
  /** 「依我的答案講解」：不給就不顯示按鈕。 */
  onExplain?: (about: ChatAbout) => void;
  /** 暫時不能作答、不能請 AI 講解（例如上一則還在回覆）。 */
  disabled?: boolean;
  /** 對話裡最新的一張：正解畫螢光筆、講解是實心按鈕；往上捲的舊卡片不搶眼（一個畫面最多一處）。 */
  current?: boolean;
  /** 題目載入的結果（要穩定的函式）：聊天頁用它決定這一題能不能送出。 */
  onState?: (state: TeachItemState) => void;
}

/** 捲到附近才開始載入（一段對話可能有很多張卡）；沒有 IntersectionObserver 時直接載入。 */
function useNearViewport(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

/** 先佔住和載入後差不多的高度；作答過的卡片多一段結果與按鈕。 */
function Placeholder({ answered }: { answered: boolean }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3" data-testid="teach-loading">
      <p className="text-meta text-muted">題目載入中…</p>
      <div aria-hidden="true" className="h-26 rounded-control bg-surface-2 lg:h-22" />
      <div aria-hidden="true" className="grid gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-13 rounded-control bg-surface-2 lg:h-12" />
        ))}
      </div>
      {answered && <div aria-hidden="true" className="h-37" />}
    </div>
  );
}

function Options({
  item,
  chosen,
  picked,
  disabled,
  labelledBy,
  onAnswer,
}: {
  item: TeachItem;
  /** 對過答案的。 */
  chosen: string | null;
  /** 選了、還沒對答案的。 */
  picked: string | null;
  disabled: boolean;
  labelledBy: string;
  onAnswer: (choice: string) => void;
}) {
  const { question } = item;
  const letters = sortedLetters(question.options);
  const locked = chosen !== null || disabled;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // Tab 只停一個選項（radiogroup 的慣例），預設是選過的或第一個。
  const [focused, setFocused] = useState(() => Math.max(0, letters.indexOf(chosen as OptionLetter)));

  const onKeyDown = (e: KeyboardEvent) => {
    const n = letters.length;
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? (focused + 1) % n
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? (focused - 1 + n) % n
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    buttons.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className="-mx-3 grid gap-1">
      {letters.map((letter, i) => {
        const checked = letter === (chosen ?? picked);
        const right = chosen !== null && letter === question.answer;
        const wrong = chosen !== null && checked && !right;
        const tone = right ? 'bg-ok-soft text-ok' : wrong ? 'bg-bad-soft text-bad' : '';
        const bubble = right
          ? 'border-ok bg-ok text-bg'
          : wrong
            ? 'border-bad bg-bad text-bg'
            : checked
              ? 'border-primary bg-primary text-on-primary'
              : 'border-line-strong';
        return (
          <button
            key={letter}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={locked || undefined}
            tabIndex={i === focused ? 0 : -1}
            onFocus={() => setFocused(i)}
            onClick={() => {
              if (!locked) onAnswer(letter);
            }}
            className={`flex min-h-13 w-full min-w-0 items-center gap-3.5 rounded-control px-3 py-2 text-left transition-colors duration-150 motion-reduce:transition-none lg:min-h-12 ${tone} ${
              locked ? `cursor-default ${chosen === null ? 'text-muted' : ''}` : 'cursor-pointer hover:bg-surface-2'
            }`}
          >
            <span aria-hidden="true" className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] text-meta leading-none font-semibold ${bubble}`}>
              {letter}
            </span>
            <span className="sr-only">({letter}) </span>
            <RichText text={question.options?.[letter] ?? ''} variant="inline" className={`min-w-0 flex-1 font-exam text-lg leading-normal wrap-anywhere ${right ? 'font-bold' : ''}`} lang="en" />
            {(right || wrong) && (
              <span className="inline-flex shrink-0 items-center gap-1 text-meta font-semibold">
                {right ? <Check aria-hidden="true" className="size-4" strokeWidth={2.5} /> : <X aria-hidden="true" className="size-4" strokeWidth={2.5} />}
                {right ? (checked ? '你選的，答對了' : '答案') : '你選的'}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ReadyCard({
  item,
  titleId,
  answered,
  onAnswer,
  onExplain,
  disabled,
  current,
}: Omit<TeachCardProps, 'itemRef' | 'disabled' | 'onState' | 'current'> & { item: TeachItem; titleId: string; disabled: boolean; current: boolean }) {
  const { question, group, explanation, file, section } = item;
  // 存下來的選項在這個版本的題目裡找不到時，當成還沒作答。
  const chosen = answered !== null && question.options?.[answered as OptionLetter] !== undefined ? answered : null;
  const outcome = chosen === null ? null : scoreQuestion(question, chosen);
  const isRight = outcome?.kind === 'auto' && outcome.status === 'correct';
  const stemId = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [passageOpen, setPassageOpen] = useState(false);
  const [locate, setLocate] = useState<{ label: string; n: number } | null>(null);
  // 剛在這裡作答就直接展開解析；重新開啟舊對話時先收起來，不讓對話變得很長。
  const [wasAnswered] = useState(chosen !== null);
  const root = useRef<HTMLDivElement>(null);
  const explainRef = useRef<HTMLButtonElement>(null);

  // 剛作答：結果與「依我的答案講解」要在輸入框上面看得到（輸入框的高度由 index.css 的 scroll-padding-bottom 讓出）。
  const justAnswered = chosen !== null && !wasAnswered;
  useEffect(() => {
    if (justAnswered) explainRef.current?.scrollIntoView?.({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [justAnswered]);

  // 「在文中標出證據句」：文章展開後捲過去並移焦點。
  useEffect(() => {
    if (!locate) return;
    const mark = root.current?.querySelector<HTMLElement>('mark[data-evidence-label]');
    mark?.scrollIntoView({ block: 'center' });
    mark?.focus({ preventScroll: true });
  }, [locate]);

  const moreHref = file ? practicePath(section, file.tier) : CHAT_LINKS[section].path;
  // 「115 學測・詞彙題」在左、「第 1 題」在右；讀屏唸的還是完整的一句。
  const cut = item.origin.lastIndexOf('・');
  const answerText = `(${question.answer}) ${question.options?.[question.answer] ?? ''}`;
  const showExplanation = chosen !== null && explanation !== null && hasExplanationText(explanation);

  return (
    <div ref={root} className="space-y-3">
      <h3 id={titleId} aria-label={item.origin} className="flex items-baseline justify-between gap-4 text-meta font-bold">
        <span className="min-w-0 break-words">{item.origin.slice(0, cut)}</span>
        <span className="shrink-0 font-normal text-muted">{item.origin.slice(cut + 1)}</span>
      </h3>
      {file && <GroupSourceBadge file={file} />}

      {groupHasStimulus({ ...group, figures: figuresFor(group, question) }) && (
        <TeachPassage
          group={group}
          question={question}
          explanation={explanation}
          answered={chosen !== null}
          locate={locate}
          open={passageOpen}
          onOpenChange={setPassageOpen}
        />
      )}

      {item.errata.map((text) => (
        <p key={text} className={alertCls('warn')}>
          <strong>原卷勘誤：</strong>
          {text}
        </p>
      ))}

      <div>
        <div id={stemId} className={question.stem ? 'font-exam text-xl leading-relaxed wrap-anywhere lg:text-[1.375rem]' : 'font-semibold'}>
          {question.stem ? <RichText text={question.stem} variant="inline" lang="en" /> : `文章第 ${question.label} 格要填哪一個？`}
        </div>
      </div>

      <div>
        <Options
          item={item}
          chosen={chosen}
          picked={picked}
          disabled={disabled}
          labelledBy={stemId}
          onAnswer={(letter) => {
            setPicked(letter);
            setHint('');
          }}
        />
        {chosen === null && (
          <div className="mt-3">
            <button
              type="button"
              aria-disabled={disabled || undefined}
              onClick={() => {
                if (disabled) return;
                if (picked === null) return setHint('還沒有選答案。');
                // 按鈕馬上會消失：焦點回到選的那一個選項。
                root.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
                onAnswer(picked);
              }}
              className={btn(current ? 'primary' : 'secondary', 'lg')}
            >
              對答案
            </button>
            <p role="status" className="mt-2 text-meta font-semibold text-bad empty:mt-0">
              {hint}
            </p>
          </div>
        )}

        {/* 一直留在畫面上，內容改變時螢幕閱讀器才會念。 */}
        <div role="status" className={chosen === null ? 'sr-only' : 'mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'} data-testid="teach-result">
          {chosen !== null && (
            <>
              <p className="min-w-0 wrap-anywhere">
                <strong className={isRight ? 'text-ok' : 'text-bad'}>{isRight ? '答對了' : '答錯了'}</strong>，正確答案是{' '}
                {current ? (
                  <Mark run={answerText.length > 24} className="ml-1 font-exam text-lg font-bold">
                    <OptionText letter={question.answer} options={question.options} />
                  </Mark>
                ) : (
                  <OptionText letter={question.answer} options={question.options} />
                )}
              </p>
              {item.nationalRate !== null && <span className="shrink-0 text-meta text-muted tabular-nums">全國答對率 {formatPercent(item.nationalRate)}</span>}
            </>
          )}
        </div>
      </div>

      {chosen !== null && onExplain && item.aiAllowed && (
        <button
          ref={explainRef}
          type="button"
          aria-disabled={disabled || undefined}
          onClick={() => {
            if (!disabled) onExplain({ ref: item.ref, choice: chosen });
          }}
          className={current ? btn('primary', 'lg', 'scroll-mb-2 min-h-13 w-full text-[1.0625rem] font-bold sm:w-auto sm:px-8') : btn('secondary', 'md')}
        >
          依我的答案講解
        </button>
      )}

      {showExplanation && (
        <Disclosure summary="本站解析" open={!wasAnswered}>
          <ExplanationCard
            label={question.label}
            item={explanation}
            group={group}
            options={question.options}
            answer={question.answer}
            chosen={chosen}
            hintsUsed={0}
            onLocateEvidence={(label) => {
              setPassageOpen(true);
              setLocate((cur) => ({ label, n: (cur?.n ?? 0) + 1 }));
            }}
            codeLabels={section === 'reading' ? READING_OPTION_CODE_LABELS : undefined}
            showBlankPos={section !== 'reading'}
            byline={file?.source ? publisherExplanationBy(file.source.label_zh) : null}
          />
        </Disclosure>
      )}

      {chosen !== null && onExplain && !item.aiAllowed && <p className="text-meta text-muted">{PUBLISHER_ASSIST_NO_SCOPE_TEXT}。</p>}

      {file && <GroupSourceNote file={file} items={section === 'vocabulary'} />}
      {chosen !== null && (
        <div className="border-t border-line pt-1">
          <Link to={moreHref} className={moreRowCls}>
            多練{SECTION_TYPE_LABELS[section]}
            <CardChevron />
          </Link>
        </div>
      )}
    </div>
  );
}

export function TeachCard({ itemRef, answered, onAnswer, onExplain, disabled = false, current = true, onState }: TeachCardProps) {
  const root = useRef<HTMLElement>(null);
  const titleId = useId();
  const near = useNearViewport(root);
  const { state, retry } = useTeachItem(itemRef, near);
  useEffect(() => onState?.(state), [onState, state]);
  return (
    <section
      ref={root}
      tabIndex={-1}
      aria-label={state.status === 'ready' ? undefined : '站內題目'}
      aria-labelledby={state.status === 'ready' ? titleId : undefined}
      className="min-w-0 border-t-3 border-fg pt-2.5"
      data-testid="teach-card"
      data-teach-ref={itemRef}
    >
      {state.status === 'loading' && <Placeholder answered={answered !== null} />}
      {state.status === 'unavailable' && <p className="text-muted">{state.message}</p>}
      {state.status === 'error' && (
        <div role="alert" className="space-y-2">
          <p className="flex items-start gap-2">
            <CloudOff aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted" />
            <span>題目沒有載入。{state.message}</span>
          </p>
          <button
            type="button"
            onClick={() => {
              // 按鈕馬上會消失，先把焦點移到卡片上。
              root.current?.focus();
              retry();
            }}
            className={btn('secondary', 'sm')}
          >
            再試一次
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <ReadyCard
          key={itemRef}
          item={state.item}
          titleId={titleId}
          answered={answered}
          onAnswer={onAnswer}
          onExplain={onExplain}
          disabled={disabled}
          current={current}
        />
      )}
    </section>
  );
}
