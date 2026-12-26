/**
 * 題目卡（docs/design/tutor.md §5）：家教、複習、聊天共用。
 *
 *   選答案 → 按「對答案」→ 第一次錯只說「還不對」，可以再試一次 → 第二次錯（或按「看答案」）才有答案與講解。
 *   practice   提示一層一層開，看完一層先動手（劃掉選項或再選一次）；兩次機會
 *   check      先試：不給提示、只作答一次，可以按「不會」
 *   guided     例題後的那一題：前兩層提示已經打開，不算分
 *   self       非選擇題：先自己寫在紙上，再對照參考做法與檢核表，不批改
 * 批改、計分、提示與選項說明都是站內資料，不連網。作答結果由 onDone 交給呼叫端存。
 */
import { gradeTutorItem, TUTOR_HINT_LABELS, TUTOR_LIMITS, TUTOR_MISTAKES, TUTOR_SUBJECTS, tutorAskable, type ChatAbout, type TutorAnswer, type TutorAttempt, type TutorItem, type TutorResult, type TutorUnitReview } from '@gsat/shared';
import { BookOpen, Lightbulb, MessageCircle } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { badgeCls } from '../../../components/ui/Badge';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { Check } from '../../../components/ui/Check';
import { Disclosure } from '../../../components/ui/Disclosure';
import { fieldCls } from '../../../components/ui/fields';
import { Mark } from '../../../components/ui/Mark';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { chipCls } from '../../../components/ui/Tabs';
import { FillInput } from '../../math/components/FillInput';
import { answerText, multiMisses, relatedEssentials, safeNote, siteMistake, storedAnswer, TIER_BADGES } from '../card';
import { Formula, InlineText, OptionText, Passage, Stem, TutorText } from './TutorText';
import { ErrorBoundaryLite } from './Boundary';
import { hasWordLookup } from '../words';

/** 按「查單字」才下載。 */
const WordLookup = lazy(() => import('./WordLookup'));

export type CardMode = 'practice' | 'check' | 'guided';
export interface TutorCardProps {
  item: TutorItem;
  mode: CardMode;
  /** 「第 2 題」。 */
  title: string;
  /** 標題右邊的一行（單元名稱）；混合練習作答前不給。 */
  note?: string | null;
  /** 重新整理回來時，這一題已經作答過。 */
  answered?: TutorAttempt | null;
  /** 記進紀錄的步驟。 */
  step?: TutorAttempt['step'];
  onDone?: (a: TutorAttempt) => void;
  /** 看完結果的主要按鈕。 */
  next?: { label: string; onClick: () => void } | null;
  onSimilar?: (() => void) | null;
  /** 開放時才有「問 AI」：true 帶著題目去聊天頁；已經在聊天頁時給函式。 */
  askAi?: boolean | ((about: ChatAbout) => void);
  /** 名詞與公式的適用條件。 */
  review?: Pick<TutorUnitReview, 'essentials' | 'skills'> | null;
  /** 換題時把焦點移到題目標題（第一次打開頁面不搶）。 */
  focus?: boolean;
  /** 標題的階層。 */
  level?: 2 | 3;
  /** 作答後要接在結果下面的東西。 */
  after?: ReactNode;
}

type Phase = 'answer' | 'missed' | 'done';
const isEmpty = (a: TutorAnswer | null): boolean => a === null || (typeof a === 'string' ? a.trim() === '' : a.every((x) => x === ''));
const same = (a: TutorAnswer | null, b: TutorAnswer | null): boolean => JSON.stringify([a].flat()) === JSON.stringify([b].flat());

function resultOf(item: TutorItem, key: string, answer: TutorAnswer | null): OptionResult {
  const right = [item.answer].flat().includes(key);
  const picked = [answer].flat().includes(key);
  return right ? (picked ? 'correct' : 'missed') : picked ? 'wrong' : 'neutral';
}

const RESULT_TEXT: Record<TutorResult, string> = { correct: '答對了', partial: '部分對', wrong: '答錯了', unanswered: '先看答案，明天再做一次' };

export function TutorCard(props: TutorCardProps) {
  return props.item.mode === 'self' ? <SelfCard {...props} /> : <AutoCard {...props} />;
}

function Header({ id, item, title, note, level = 2, headingRef }: Pick<TutorCardProps, 'item' | 'title' | 'note' | 'level'> & { id: string; headingRef: RefObject<HTMLHeadingElement | null> }) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Heading id={id} ref={headingRef} tabIndex={-1} className="text-section font-bold outline-none">
        {title}
      </Heading>
      <span className={badgeCls('neutral', 'sm')}>{TIER_BADGES[item.tier]}</span>
      {item.mode === 'multi' && <span className={badgeCls('primary', 'sm')}>多選</span>}
      {note && <span className="min-w-0 text-meta text-muted">{note}</span>}
    </div>
  );
}

function AutoCard({ item, mode, title, note, answered = null, step = 'practice', onDone, next = null, onSimilar = null, askAi = false, review = null, focus = false, level = 2, after }: TutorCardProps) {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [started] = useState(() => Date.now());
  const [phase, setPhase] = useState<Phase>(answered ? 'done' : 'answer');
  // 題目改過（rev 不同）就不顯示舊的作答。
  const [value, setValue] = useState<TutorAnswer | null>(answered && answered.rev === item.rev ? answered.answer : null);
  const [first, setFirst] = useState<{ answer: TutorAnswer; result: TutorResult } | null>(null);
  const [attempt, setAttempt] = useState<TutorAttempt | null>(answered);
  const [guess, setGuess] = useState(answered?.guess ?? false);
  const preopened = mode === 'guided' ? Math.min(2, item.hints.length) : 0;
  const [hints, setHints] = useState(preopened);
  /** 看完最新一層提示之後動過手了沒（劃掉選項、改答案）。 */
  const [acted, setActed] = useState(true);
  const [struck, setStruck] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState('');
  /** 查單字：面板開著沒有、作答前查過沒有。 */
  const [looking, setLooking] = useState(false);
  const [looked, setLooked] = useState(false);
  const tries = mode === 'check' ? 1 : TUTOR_LIMITS.tries;

  useEffect(() => {
    if (focus) headingRef.current?.focus();
  }, [focus]);
  // 結果出來時焦點移過去：讀屏唸得到，畫面也會捲到看得見的地方。重新整理回來的舊結果不搶（作答後 answered 會跟著變，要記開始時的）。
  const [restored] = useState(answered !== null);
  const settled = phase !== 'answer' && !restored;
  useEffect(() => {
    if (settled) resultRef.current?.focus();
  }, [settled, phase]);

  const change = (v: TutorAnswer) => {
    setValue(v);
    setActed(true);
    setMessage('');
  };

  const finish = (result: TutorResult, triesUsed: number) => {
    const kept = first?.answer ?? (isEmpty(value) ? null : value);
    const a: TutorAttempt = {
      ref: item.ref,
      rev: item.rev,
      step,
      answer: storedAnswer(item, kept),
      result,
      tries: triesUsed,
      // 作答前查過字，和看過一層提示一樣：不算自己做對，之後再確認一次。
      hints: Math.max(hints - preopened, looked ? 1 : 0),
      guess,
      secs: Math.min(3600, Math.max(0, Math.round((Date.now() - started) / 1000))),
      mistake: siteMistake(item, kept, result),
    };
    setAttempt(a);
    setPhase('done');
    onDone?.(a);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (phase !== 'answer') return;
    const result = isEmpty(value) ? 'unanswered' : gradeTutorItem(item, value);
    if (result === 'unanswered' || value === null) {
      setMessage(item.mode === 'cells' ? '還沒有填答案。' : item.mode === 'short' ? '還沒有寫答案。' : '還沒有選答案。');
      return;
    }
    // 選填有空格沒填：不批改，也不用掉一次機會。
    const blanks = item.mode === 'cells' ? [item.answer].flat().flatMap((_, i) => ((value[i] ?? '') === '' ? [i + 1] : [])) : [];
    if (blanks.length > 0) {
      setMessage(`還有第 ${blanks.join('、')} 格沒填。`);
      return;
    }
    if (first && same(first.answer, value)) {
      setMessage('和剛才的答案一樣。改一個地方再對答案，或按「看答案」。');
      return;
    }
    const used = first ? 2 : 1;
    if (result === 'correct' || used >= tries) finish(result, used);
    else {
      setFirst({ answer: value, result });
      // 多選只知道錯幾個，不知道從哪裡改起：先打開第一層提示。
      if (item.mode === 'multi' && hints === 0) setHints(Math.min(1, item.hints.length));
      setPhase('missed');
    }
  };
  const reveal = () => finish(first?.result ?? 'unanswered', first ? 1 : 0);
  const retry = () => {
    if (item.mode === 'single' && typeof value === 'string') setStruck((s) => new Set([...s, value]));
    if (item.mode === 'single' || item.mode === 'short') setValue(null);
    setActed(true);
    setPhase('answer');
    // 等畫面換成可以作答再移焦點。
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('input:not(:disabled)')?.focus());
  };
  const openHint = () => {
    setHints((n) => n + 1);
    setActed(false);
    setMessage('');
  };

  const done = phase === 'done';
  const locked = phase !== 'answer';
  const showHints = mode !== 'check' && item.hints.length > 0;
  const choices = item.mode === 'single' || item.mode === 'multi';
  // 先試的時候不給任何幫忙，作答後才可以查。
  const canLook = hasWordLookup(item) && (done || mode !== 'check');
  const onLook = useCallback(() => {
    if (!done) setLooked(true);
  }, [done]);
  const moreHints = showHints && !done && hints < item.hints.length;

  return (
    <article aria-labelledby={`${id}-t`} className="min-w-0" data-testid="tutor-card" data-ref={item.ref}>
      <Header id={`${id}-t`} item={item} title={title} note={note} level={level} headingRef={headingRef} />
      {item.passage !== null && (
        <section aria-label="題目資料" className={`${calloutCls} mt-3`}>
          <Passage item={item} />
        </section>
      )}
      <form ref={formRef} onSubmit={submit} noValidate className="mt-4">
        <div id={`${id}-s`} className="text-lg leading-relaxed">
          <Stem item={item} />
        </div>
        {item.mode === 'multi' && <p className="mt-1 text-meta text-muted">可能不只一個，選好再按「對答案」。</p>}

        {choices && (
          <OptionList type={item.mode === 'multi' ? 'checkbox' : 'radio'} labelledBy={`${id}-s`} className="mt-3">
            {item.options.map((o) => {
              const picked = [value].flat().includes(o.key);
              return (
                <OptionRow
                  key={o.key}
                  type={item.mode === 'multi' ? 'checkbox' : 'radio'}
                  name={id}
                  value={o.key}
                  letter={o.key}
                  checked={picked}
                  disabled={locked}
                  exam={false}
                  result={done ? resultOf(item, o.key, value) : undefined}
                  onChange={(on) => change(item.mode === 'multi' ? item.options.map((x) => x.key).filter((k) => (k === o.key ? on : [value].flat().includes(k))) : o.key)}
                >
                  <span className={!done && struck.has(o.key) ? 'line-through decoration-2 opacity-70' : undefined}>
                    <OptionText item={item} text={o.text} />
                    {!done && struck.has(o.key) && <span className="sr-only">（已劃掉）</span>}
                  </span>
                </OptionRow>
              );
            })}
          </OptionList>
        )}
        {item.mode === 'cells' && <Cells item={item} title={title} value={value} onChange={change} disabled={locked} done={done} />}
        {item.mode === 'short' && (
          <div className="mt-3">
            <label htmlFor={`${id}-i`} className="text-meta font-semibold">
              你的答案
            </label>
            <input
              id={`${id}-i`}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => change(e.target.value)}
              disabled={locked}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              lang={item.unit.subject === 'en' ? 'en' : undefined}
              className={`${fieldCls} mt-1 max-w-sm`}
            />
          </div>
        )}

        {canLook && (
          <button type="button" onClick={() => setLooking(true)} className={btn('ghost', 'md', 'mt-3')}>
            <BookOpen aria-hidden="true" className="size-4" />
            查單字
          </button>
        )}
        {!done && hints > 0 && (
          <section aria-label="提示" className={`${calloutCls} mt-4 space-y-3`}>
            {item.hints.slice(0, hints).map((h, i) => (
              <div key={i}>
                <p className="flex items-center gap-1.5 text-meta font-semibold text-muted">
                  <Lightbulb aria-hidden="true" className="size-4" />
                  {TUTOR_HINT_LABELS[i]}
                </p>
                <TutorText text={h} />
              </div>
            ))}
            {choices && item.options.length > 2 && phase === 'answer' && (
              <div role="group" aria-label="劃掉確定不對的選項" className="flex flex-wrap items-center gap-2">
                <span className="text-meta">劃掉確定不對的：</span>
                {item.options.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    aria-pressed={struck.has(o.key)}
                    aria-label={`劃掉 ${o.key}`}
                    onClick={() => {
                      setStruck((s) => {
                        const n = new Set(s);
                        if (!n.delete(o.key)) n.add(o.key);
                        return n;
                      });
                      setActed(true);
                    }}
                    className={chipCls(struck.has(o.key))}
                  >
                    {o.key}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {phase === 'answer' && (
          <>
            <div className="mt-2">
              <Check label="我是用猜的" checked={guess} onChange={(e) => setGuess(e.target.checked)} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="submit" className={btn('primary', 'lg')}>
                對答案
              </button>
              {mode === 'check' && (
                <button type="button" onClick={reveal} className={btn('secondary', 'lg')}>
                  不會
                </button>
              )}
              {moreHints && acted && (
                <button type="button" onClick={openHint} className={btn('secondary', 'lg')}>
                  {hints === 0 ? '看提示' : '下一個提示'}
                </button>
              )}
              {moreHints && !acted && (
                <button type="button" onClick={openHint} className={btn('link', 'md')}>
                  我還是不會，看下一個提示
                </button>
              )}
              {mode !== 'check' && !moreHints && (
                <button type="button" onClick={reveal} className={btn('secondary', 'lg')}>
                  看答案
                </button>
              )}
            </div>
            {moreHints && !acted && <p className="mt-1 text-meta text-muted">先照這個提示試一次：{choices ? '劃掉一個選項，或選一個答案。' : '填一次答案看看。'}</p>}
          </>
        )}
        {/* 一直在畫面上，內容換了讀屏才會唸。 */}
        <p role="status" className="mt-2 text-meta font-semibold text-bad empty:mt-0">
          {message}
        </p>
      </form>

      {looking && (
        <ErrorBoundaryLite
          fallback={
            <p role="alert" className="mt-2 text-meta">
              查單字沒有載入。題目可以照常做；要查字請重新整理，上課進度還在。
            </p>
          }
        >
          <Suspense fallback={null}>
            <WordLookup item={item} done={done} onLook={onLook} onClose={() => setLooking(false)} />
          </Suspense>
        </ErrorBoundaryLite>
      )}

      {phase === 'missed' && first && (
        <section aria-labelledby={`${id}-m`} className={`${calloutCls} mt-2`}>
          <h3 id={`${id}-m`} ref={resultRef} tabIndex={-1} className="text-card font-bold outline-none">
            還不對{item.mode === 'multi' && `，有 ${multiMisses(item, first.answer as string[]).length} 個選項判斷錯`}
          </h3>
          {safeNote(item, first.answer) && (
            <div className="mt-1">
              <TutorText text={safeNote(item, first.answer)!} />
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={retry} className={btn('primary', 'lg')}>
              再試一次
            </button>
            <button type="button" onClick={reveal} className={btn('secondary', 'lg')}>
              看答案
            </button>
          </div>
        </section>
      )}

      {done && attempt && (
        <Result item={item} attempt={attempt} value={value} id={id} headingRef={resultRef} review={review}>
          {after}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {next && (
              <button type="button" onClick={next.onClick} className={btn('primary', 'lg')}>
                {next.label}
              </button>
            )}
            {onSimilar && (
              <button type="button" onClick={onSimilar} className={btn(next ? 'secondary' : 'primary', 'lg')}>
                給我類似的
              </button>
            )}
            {askAi === true && tutorAskable(item) && (
              <Link to="/chat" state={{ chatAbout: aboutOfTutor(item, attempt) }} className={btn('ghost', 'lg')}>
                <MessageCircle aria-hidden="true" className="size-4" />問 AI
              </Link>
            )}
            {typeof askAi === 'function' && tutorAskable(item) && (
              <button type="button" onClick={() => askAi(aboutOfTutor(item, attempt))} className={btn('ghost', 'lg')}>
                <MessageCircle aria-hidden="true" className="size-4" />問 AI
              </button>
            )}
          </div>
        </Result>
      )}
    </article>
  );
}

/** 帶去聊天的：單選是代號、多選是代號陣列；選填與簡答不帶作答。 */
export function aboutOfTutor(item: TutorItem, a: Pick<TutorAttempt, 'answer'>): ChatAbout {
  // 只有單元題收 rev：英文題庫的代號本來就帶版本。
  const seen = item.ref.startsWith('unit:') ? { rev: item.rev } : {};
  const answer = item.mode === 'multi' && Array.isArray(a.answer) && a.answer.length > 0 ? { answer: a.answer } : {};
  return { ref: item.ref, choice: item.mode === 'single' && typeof a.answer === 'string' ? a.answer : null, ...answer, ...seen };
}

function Cells({ item, title, value, onChange, disabled, done }: { item: TutorItem; title: string; value: TutorAnswer | null; onChange: (v: string[]) => void; disabled: boolean; done: boolean }) {
  const cells = (item.answer as string[]).map((_, i) => `1-${i + 1}`);
  let i = 0;
  const template = (item.template ?? '').replace(/\\square/g, () => `[[${cells[i++]}]]`);
  const fill = { cells, official_cells: cells.map((_, k) => String(k + 1)), template, answer_cells: Object.fromEntries(cells.map((c, k) => [c, (item.answer as string[])[k] ?? ''])), answer_latex: '' };
  return (
    <ErrorBoundaryLite fallback={<p className="mt-3 text-muted">作答格沒有載入，請重新整理頁面。進度還在。</p>}>
      <FillInput label={title.replace(/\D/g, '') || '1'} fill={fill} values={Array.isArray(value) ? value : cells.map(() => '')} onChange={onChange} disabled={disabled} showFeedback={done && Array.isArray(value)} />
    </ErrorBoundaryLite>
  );
}

function Result({ item, attempt, value, id, headingRef, review, children }: { item: TutorItem; attempt: TutorAttempt; value: TutorAnswer | null; id: string; headingRef: RefObject<HTMLHeadingElement | null>; review: TutorCardProps['review']; children: ReactNode }) {
  const good = attempt.result === 'correct';
  const text = answerText(item);
  const misses = item.mode === 'multi' && Array.isArray(value) && value.length > 0 ? multiMisses(item, value) : [];
  const picked = item.mode === 'single' && typeof value === 'string' && value !== item.answer ? value : null;
  // 閱讀題沒有「能不能用」的規則。
  const essentials = review && !(item.unit.subject === 'en' && item.passage !== null) ? relatedEssentials(item, review.essentials, review.skills.filter((s) => item.skills.includes(s.id)).map((s) => s.name)) : [];
  const notes = item.options.filter((o) => item.option_notes[o.key]);
  return (
    <section aria-labelledby={`${id}-r`} className="mt-5 border-t border-line pt-5">
      <h3 id={`${id}-r`} ref={headingRef} tabIndex={-1} className="text-section font-bold outline-none">
        <span className={good ? 'text-ok' : attempt.result === 'unanswered' ? '' : 'text-bad'}>{RESULT_TEXT[attempt.result]}</span>
        {good && attempt.tries > 1 && <span className="ml-2 text-meta font-normal text-muted">第二次才對，明天再做一次</span>}
        {good && attempt.tries === 1 && (attempt.hints > 0 || attempt.guess) && <span className="ml-2 text-meta font-normal text-muted">{attempt.guess ? '用猜的' : hasWordLookup(item) ? '看過提示或查過字' : '看過提示'}，明天再做一次</span>}
      </h3>
      <div className="mt-2 text-lg">
        答案：
        {item.mode === 'single' ? (
          // 螢光筆只畫代號：選項可能是一整句。
          <>
            <Mark className="font-bold">({String(item.answer)})</Mark> <OptionText item={item} text={item.options.find((o) => o.key === item.answer)?.text ?? ''} inline />
          </>
        ) : (
          <Mark run={text.length > 16} className="font-bold">
            <InlineText text={text} />
          </Mark>
        )}
        {item.mode === 'short' && Array.isArray(item.answer) && item.answer.length > 1 && <span className="ml-2 text-meta text-muted">也可以寫：{item.answer.slice(1).join('、')}</span>}
      </div>

      {picked && item.option_notes[picked] && (
        <div className="mt-3">
          <p className="text-meta font-semibold text-muted">你選的 ({picked})</p>
          <TutorText text={item.option_notes[picked]} />
        </div>
      )}
      {misses.length > 0 && (
        <ul className="mt-3 max-w-3xl space-y-2">
          {misses.map((m) => (
            <li key={m.key}>
              <p className="font-semibold text-bad">{m.text}</p>
              {item.option_notes[m.key] && <TutorText text={item.option_notes[m.key]!} />}
            </li>
          ))}
        </ul>
      )}

      {item.steps.length > 0 && (
        <div className="mt-4">
          <h4 className="font-bold">怎麼做</h4>
          <ol className="mt-1 max-w-3xl list-decimal space-y-2 pl-6">
            {item.steps.map((s, i) => (
              <li key={i}>
                <TutorText text={s} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {!good && attempt.mistake ? (
        <p className="mt-4">
          <strong>這次是{TUTOR_MISTAKES[attempt.mistake.kind].label}。</strong>
          下次：{TUTOR_MISTAKES[attempt.mistake.kind].next}
        </p>
      ) : (
        item.mistake && (
          <div className="mt-4">
            <p className="text-meta font-semibold text-muted">常見的錯</p>
            <TutorText text={item.mistake} />
          </div>
        )
      )}

      <div className="mt-3">
        {notes.length > 0 && (
          <Disclosure summary={item.mode === 'multi' ? '每個選項為什麼對、為什麼錯' : '為什麼不能選其他的'}>
            <dl className="space-y-2 pb-3">
              {notes.map((o) => (
                <div key={o.key} className="flex gap-2">
                  <dt className="shrink-0 font-semibold">({o.key})</dt>
                  <dd className="min-w-0 flex-1">
                    <TutorText text={item.option_notes[o.key]!} />
                  </dd>
                </div>
              ))}
            </dl>
          </Disclosure>
        )}
        {essentials.length > 0 && (
          <Disclosure summary={['math', 'science'].includes(TUTOR_SUBJECTS[item.unit.subject].family) ? '公式什麼時候能用' : '規則什麼時候能用'}>
            <Essentials list={essentials} />
          </Disclosure>
        )}
      </div>
      {children}
    </section>
  );
}

/** 名詞與公式：意思、寫法、適用條件。 */
export function Essentials({ list }: { list: TutorUnitReview['essentials'] }) {
  return (
    <dl className="divide-y divide-line">
      {list.map((e) => (
        <div key={e.term} className="py-3">
          <dt className="font-bold">
            <InlineText text={e.term} />
          </dt>
          <dd className="mt-1 space-y-1">
            {e.formula && <FormulaLine text={e.formula} />}
            <TutorText text={e.meaning} />
            {e.condition && (
              <div className="text-meta text-muted">
                <span className="font-semibold">什麼時候能用：</span>
                <InlineText text={e.condition} />
              </div>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
/** 有的科目把公式寫成 $…$，有的直接寫 LaTeX。 */
function FormulaLine({ text }: { text: string }) {
  const bare = !text.includes('$') && /[\\^_=]/.test(text);
  // 真的超出寬度時才可以用鍵盤捲動；平常不多一個 Tab 停留點。公式排版是晚一點才載入的，所以看裡面那一層的大小變化。
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el?.firstElementChild || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWide(el.scrollWidth > el.clientWidth));
    observer.observe(el);
    observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className="overflow-x-auto overflow-y-hidden py-2 text-lg" {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': '公式，可以左右捲動' } : {})}>
      <span className="inline-block max-w-full">{bare ? <Formula tex={text} /> : <InlineText text={text} />}</span>
    </div>
  );
}

function SelfCard({ item, title, note, next = null, focus = false, level = 2 }: TutorCardProps) {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLHeadingElement>(null);
  const [hints, setHints] = useState(0);
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [model = '', ...checks] = Array.isArray(item.answer) ? item.answer : [item.answer];
  useEffect(() => {
    if (focus) headingRef.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (open) answerRef.current?.focus();
  }, [open]);
  return (
    <article aria-labelledby={`${id}-t`} className="min-w-0" data-testid="tutor-card" data-ref={item.ref}>
      <Header id={`${id}-t`} item={item} title={title} note={note} level={level} headingRef={headingRef} />
      {item.passage !== null && (
        <section aria-label="題目資料" className={`${calloutCls} mt-3`}>
          <Passage item={item} />
        </section>
      )}
      <div className="mt-4 text-lg leading-relaxed">
        <Stem item={item} />
      </div>
      <p className="mt-2 text-meta text-muted">這題不批改：先寫在紙上，再對照本站的參考做法。</p>
      {hints > 0 && (
        <section aria-label="提示" className={`${calloutCls} mt-4 space-y-3`}>
          {item.hints.slice(0, hints).map((h, i) => (
            <div key={i}>
              <p className="text-meta font-semibold text-muted">{TUTOR_HINT_LABELS[i]}</p>
              <TutorText text={h} />
            </div>
          ))}
        </section>
      )}
      {!open && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen(true)} className={btn('primary', 'lg')}>
            寫好了，對照做法
          </button>
          {hints < item.hints.length && (
            <button type="button" onClick={() => setHints((n) => n + 1)} className={btn('secondary', 'lg')}>
              {hints === 0 ? '看提示' : '下一個提示'}
            </button>
          )}
        </div>
      )}
      {open && (
        <section aria-labelledby={`${id}-a`} className="mt-5 border-t border-line pt-5">
          <h3 id={`${id}-a`} ref={answerRef} tabIndex={-1} className="text-section font-bold outline-none">
            參考做法
          </h3>
          <TutorText text={model} className="mt-2" />
          {item.steps.length > 0 && (
            <Disclosure summary="一步一步看" className="mt-3">
              <ol className="max-w-3xl list-decimal space-y-2 pb-3 pl-6">
                {item.steps.map((s, i) => (
                  <li key={i}>
                    <TutorText text={s} />
                  </li>
                ))}
              </ol>
            </Disclosure>
          )}
          {checks.length > 0 && (
            <fieldset className="mt-4">
              <legend className="font-bold">我寫到了嗎</legend>
              {checks.map((c, i) => (
                <Check
                  key={i}
                  checked={checked.has(i)}
                  onChange={(e) => {
                    const n = new Set(checked);
                    if (e.target.checked) n.add(i);
                    else n.delete(i);
                    setChecked(n);
                  }}
                  label={<InlineText text={c} />}
                />
              ))}
              <p className="mt-1 text-meta text-muted">
                寫到 {checked.size}／{checks.length} 項
              </p>
            </fieldset>
          )}
          {next && (
            <button type="button" onClick={next.onClick} className={btn('primary', 'lg', 'mt-5')}>
              {next.label}
            </button>
          )}
        </section>
      )}
    </article>
  );
}
