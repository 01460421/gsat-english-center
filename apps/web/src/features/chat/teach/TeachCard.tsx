/**
 * 聊天裡的作答卡（docs/design/chat-teaching.md §3）：AI 只給題目代號，題幹、選項、答案都從站內公開資料讀出，對錯由程式批改。
 *
 * 選項是單選鈕樣式的按鈕：點一下就作答。方向鍵只移動焦點、不作答（原生 radio 的方向鍵會直接改選，等於一按就交卷），
 * 按 Enter 或空白鍵才作答。作答後選項用 aria-disabled 而不是 disabled，焦點留在原來的選項上。
 * 作答不寫進練習紀錄（理由見 useTeachAnswers.ts）。
 */
import { CHAT_LINKS, PUBLISHER_ASSIST_NO_SCOPE_TEXT, type ChatAbout, type TeachRef } from '@gsat/shared';
import { ArrowRight, CircleCheck, CircleX, CloudOff, MessageCircleQuestionMark } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Link } from 'react-router';
import { alertCls } from '../../../components/ui/Alert';
import { btn, buttonRowCls } from '../../../components/ui/buttons';
import { cardFrameCls } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { hasExplanationText } from '../../../data/bank';
import { SECTION_TYPE_LABELS, type OptionLetter } from '../../../data/exams';
import { groupHasStimulus } from '../../exams/components/Passage';
import { OptionText, sortedLetters } from '../../exams/components/QuestionFeedback';
import { RichText } from '../../exams/components/RichText';
import { formatPercent, scoreQuestion } from '../../exams/scoring';
import { ExplanationCard } from '../../practice/components/ExplanationCard';
import { GroupSourceBadge, GroupSourceNote } from '../../practice/components/GroupSource';
import { READING_OPTION_CODE_LABELS, practicePath, publisherExplanationBy } from '../../practice/labels';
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

function Placeholder() {
  return (
    <div aria-busy="true" className="flex min-h-80 flex-col gap-3" data-testid="teach-loading">
      <p className="text-meta text-muted">題目載入中…</p>
      <div aria-hidden="true" className="h-16 rounded-control bg-surface-2" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} aria-hidden="true" className="h-11 rounded-control bg-surface-2" />
      ))}
    </div>
  );
}

function Options({
  item,
  chosen,
  disabled,
  labelledBy,
  onAnswer,
}: {
  item: TeachItem;
  chosen: string | null;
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
  const short = letters.every((l) => (question.options?.[l] ?? '').length <= 24);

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
    <div role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className={`grid grid-cols-1 gap-2 ${short ? 'sm:grid-cols-2' : ''}`}>
      {letters.map((letter, i) => {
        const checked = letter === chosen;
        const right = chosen !== null && letter === question.answer;
        const wrong = checked && !right;
        const tone = right ? 'border-ok bg-ok-soft' : wrong ? 'border-bad bg-bad-soft' : 'border-line-strong bg-surface';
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
            className={`flex min-h-11 w-full min-w-0 items-start gap-2.5 rounded-control border px-3 py-2.5 text-left ${tone} ${
              locked ? `cursor-default ${chosen === null ? 'text-muted' : ''}` : 'cursor-pointer hover:border-primary hover:bg-primary-soft'
            }`}
          >
            {right ? (
              <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ok" />
            ) : wrong ? (
              <CircleX aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-bad" />
            ) : (
              <span aria-hidden="true" className="mt-0.5 size-5 shrink-0 rounded-full border-2 border-line-strong" />
            )}
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-semibold">({letter})</span> <RichText text={question.options?.[letter] ?? ''} variant="inline" className="inline" lang="en" />
              {(right || wrong) && (
                <span className={`ml-2 text-xs font-semibold whitespace-nowrap ${right ? 'text-ok' : 'text-bad'}`}>
                  {right ? (checked ? '你的答案，正確' : '正確答案') : '你的答案'}
                </span>
              )}
            </span>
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
}: Omit<TeachCardProps, 'itemRef' | 'disabled' | 'onState'> & { item: TeachItem; titleId: string; disabled: boolean }) {
  const { question, group, explanation, file, section } = item;
  // 存下來的選項在這個版本的題目裡找不到時，當成還沒作答。
  const chosen = answered !== null && question.options?.[answered as OptionLetter] !== undefined ? answered : null;
  const outcome = chosen === null ? null : scoreQuestion(question, chosen);
  const isRight = outcome?.kind === 'auto' && outcome.status === 'correct';
  const stemId = useId();
  const [passageOpen, setPassageOpen] = useState(false);
  const [locate, setLocate] = useState<{ label: string; n: number } | null>(null);
  // 剛在這裡作答就直接展開解析；重新開啟舊對話時先收起來，不讓對話變得很長。
  const [wasAnswered] = useState(chosen !== null);
  const root = useRef<HTMLDivElement>(null);

  // 「在文中標出證據句」：文章展開後捲過去並移焦點。
  useEffect(() => {
    if (!locate) return;
    const mark = root.current?.querySelector<HTMLElement>('mark[data-evidence-label]');
    mark?.scrollIntoView({ block: 'center' });
    mark?.focus({ preventScroll: true });
  }, [locate]);

  const moreHref = file ? practicePath(section, file.tier) : CHAT_LINKS[section].path;
  const showExplanation = chosen !== null && explanation !== null && hasExplanationText(explanation);

  return (
    <div ref={root} className="space-y-3">
      <h3 id={titleId} className="font-semibold break-words text-primary">
        {item.origin}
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
        <div id={stemId} className="wrap-anywhere">
          {question.stem ? <RichText text={question.stem} variant="inline" lang="en" /> : `文章第 ${question.label} 格要填哪一個？`}
        </div>
        {chosen === null && <p className="mt-1 text-meta text-muted">點選項就會對答案。</p>}
      </div>

      <div>
        <Options item={item} chosen={chosen} disabled={disabled} labelledBy={stemId} onAnswer={onAnswer} />

        {/* 一直留在畫面上，內容改變時螢幕閱讀器才會念。 */}
        <div role="status" className={chosen === null ? 'sr-only' : alertCls(isRight ? 'success' : 'error', 'mt-3 flex items-start gap-2 text-base')} data-testid="teach-result">
          {chosen !== null && (
            <>
              {isRight ? <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ok" /> : <CircleX aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-bad" />}
              <p className="min-w-0 wrap-anywhere">
                <strong className={isRight ? 'text-ok' : 'text-bad'}>{isRight ? '答對了' : '答錯了'}</strong>
                ，正確答案是 <OptionText letter={question.answer} options={question.options} />
                {item.nationalRate !== null && <span className="block text-meta text-muted">全國答對率 {formatPercent(item.nationalRate)}</span>}
              </p>
            </>
          )}
        </div>
      </div>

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

      {chosen !== null && (
        <div className={buttonRowCls}>
          {onExplain && item.aiAllowed && (
            <button
              type="button"
              aria-disabled={disabled || undefined}
              onClick={() => {
                if (!disabled) onExplain({ ref: item.ref, choice: chosen });
              }}
              className={btn('primary', 'sm')}
            >
              <MessageCircleQuestionMark aria-hidden="true" className="size-4 shrink-0" />
              依我的答案講解
            </button>
          )}
          <Link to={moreHref} className={btn('secondary', 'sm')}>
            多練{SECTION_TYPE_LABELS[section]}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
        </div>
      )}
      {chosen !== null && onExplain && !item.aiAllowed && <p className="text-meta text-muted">{PUBLISHER_ASSIST_NO_SCOPE_TEXT}。</p>}

      {file && <GroupSourceNote file={file} items={section === 'vocabulary'} />}
    </div>
  );
}

export function TeachCard({ itemRef, answered, onAnswer, onExplain, disabled = false, onState }: TeachCardProps) {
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
      className={`${cardFrameCls} min-w-0 p-3 sm:p-4`}
      data-testid="teach-card"
      data-teach-ref={itemRef}
    >
      {state.status === 'loading' && <Placeholder />}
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
        />
      )}
    </section>
  );
}
