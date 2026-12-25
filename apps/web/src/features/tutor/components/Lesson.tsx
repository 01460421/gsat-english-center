/**
 * 一堂單元課的畫面（docs/design/tutor.md §4）。流程在 lesson.ts；這裡依 lesson.step 畫六步，每個動作立刻存。
 * 一個畫面只有一個主要按鈕。
 */
import {
  scoreAttempt,
  TUTOR_LESSON_STEPS,
  TUTOR_LIMITS,
  TUTOR_MISTAKE_CHOICES,
  TUTOR_MISTAKE_MORE,
  TUTOR_MISTAKES,
  TUTOR_OUTCOME_LABELS,
  TUTOR_STEP_LABELS,
  TUTOR_SUBJECTS,
  tutorItemSeconds,
  type TutorAnswer,
  type TutorItem,
  type TutorLesson,
  type TutorLessonMode,
  type TutorMistakeKind,
  type TutorUnitReview,
} from '@gsat/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { calloutCls, Section } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { Mark } from '../../../components/ui/Mark';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { chipCls } from '../../../components/ui/Tabs';
import type { TutorUnitData } from '../../../data/units';
import { closeLesson, doneTask, labelMistake, recordAnswers, rememberSeen, resultOf, saveLesson, seenRefs } from '../actions';
import { answerText, isSlow, itemLabel, multiMisses } from '../card';
import { itemFigures, prefetchFigures, reviewFigures } from '../figures';
import { advance, afterExample, afterExplain, answeredCurrent, finishLesson, hasMore, isShortUnit, morePractice, pickExample, practiceTier, recallQuestions, recordAttempt, usedOf, weakSkill, type LessonContext } from '../lesson';
import { findItem, pickItem } from '../pick';
import { prefsOf, useRecords } from '../store';
import { Essentials, TutorCard } from './TutorCard';
import { KeyPoint, MistakeList, type UnitLink } from './Notes';
import { REVIEW_PATH, TODAY_PATH } from '../paths';
import { Recall } from './Recall';
import { ExampleStem, Figure, InlineText, OptionText, Passage, Stem, TutorText } from './TutorText';

/** 先試與練習只要題庫；重點檔還沒到時是 null（之後的步驟由 UnitPage 等到有才畫）。 */
export type LessonUnit = Omit<TutorUnitData, 'review'> & { review: TutorUnitReview | null };
export interface LessonProps {
  unit: LessonUnit;
  lesson: TutorLesson;
  askAi: boolean;
  /** 重點頁、寫作頁這些連結。 */
  links: { before: readonly UnitLink[]; notes: string; next: { to: string; name: string } | null; review: boolean; write: { to: string; label: string } | null };
  /** 剛按下「開始」：焦點移到第一題，讀屏才知道開始了。重新整理回來的不搶。 */
  begun?: boolean;
  onRestart: (mode: TutorLessonMode, level?: 'start') => void;
}

export function Lesson(props: LessonProps) {
  const { unit, lesson: l } = props;
  const map = useRecords();
  const ctx: LessonContext = useMemo(() => ({ items: unit.items, seen: seenRefs(map, unit.ref), examples: unit.review?.examples }), [map, unit]);
  const short = isShortUnit(unit.items);
  // 換步驟時捲回上面、焦點移到這一步的標題；第一次打開不搶。
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(props.begun ? null : l.step);
  useEffect(() => {
    if (shown.current === l.step) return;
    shown.current = l.step;
    top.current?.scrollIntoView?.({ block: 'start' });
    top.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [l.step]);
  // 第一題出現之後，在背景先抓重點、例題與接下來那一題的圖：斷線也看得到。
  const answeredNow = answeredCurrent(l) !== null;
  useEffect(() => {
    const following = answeredNow ? advance(l, ctx) : null;
    prefetchFigures([...itemFigures(findItem(unit.items, l.current)), ...itemFigures(findItem(unit.items, following?.current ?? null)), ...itemFigures(findItem(unit.items, l.example ?? null))], true);
    if (unit.review) prefetchFigures(reviewFigures(unit.review));
  }, [l, ctx, unit, answeredNow]);
  const save = (next: TutorLesson) => {
    saveLesson(unit.ref, next);
    // 看完例題就算上過課：計畫裡的「練習」是下一個讀書日的事。
    if (l.step === 'example' && next.step === 'practice') doneTask('learn', unit.ref);
  };
  const steps = TUTOR_LESSON_STEPS.filter((s) => (short ? s !== 'check' && s !== 'practice' : l.mode === 'full' || ['practice', 'recall', 'done'].includes(s)));
  return (
    <div ref={top} className="scroll-mt-20 space-y-5" data-testid="tutor-lesson" data-step={l.step}>
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-meta text-muted">
          第 {steps.indexOf(l.step) + 1} 步，共 {steps.length} 步：{TUTOR_STEP_LABELS[l.step]}
        </span>
        <ProgressBar value={steps.indexOf(l.step) + (l.step === 'done' ? 1 : 0)} max={steps.length} className="max-w-40" />
      </div>
      {(l.step === 'check' || l.step === 'practice') && <ItemStep {...props} ctx={ctx} save={save} />}
      {l.step === 'explain' && isFull(unit) && <ExplainStep {...props} unit={unit} ctx={ctx} save={save} short={short} />}
      {l.step === 'example' && isFull(unit) && <ExampleStep {...props} unit={unit} ctx={ctx} save={save} short={short} />}
      {l.step === 'recall' && isFull(unit) && <RecallStep {...props} unit={unit} ctx={ctx} save={save} />}
      {l.step === 'done' && isFull(unit) && <DoneStep {...props} unit={unit} ctx={ctx} save={save} />}
    </div>
  );
}

const isFull = (u: LessonUnit): u is TutorUnitData => u.review !== null;
type StepProps = Omit<LessonProps, 'unit'> & { unit: TutorUnitData; ctx: LessonContext; save: (l: TutorLesson) => void; short?: boolean };

function ItemStep({ unit, lesson: l, ctx, save, askAi }: Omit<StepProps, 'unit'> & { unit: LessonUnit }) {
  const item = findItem(unit.items, l.current);
  const done = l.attempts.filter((a) => a.step === l.step);
  const answered = answeredCurrent(l);
  const no = done.length + (answered ? 0 : 1);
  const [moved, setMoved] = useState(false);
  // 題目換過版本、那一題不在了：直接換下一題，紀錄照留。
  const gone = item === null;
  useEffect(() => {
    if (gone) save(advance(l, ctx));
  });
  if (!item) return null;
  const go = (next: TutorLesson) => {
    setMoved(true);
    save(next);
  };
  const similar = answered && l.step === 'practice' && scoreAttempt(answered) !== 'fail' ? pickItem(unit.items.filter((i) => i.skills.includes(item.skills[0]!)), { tier: item.tier, used: usedOf(l), seen: ctx.seen }) : null;
  return (
    <TutorCard
      key={item.ref}
      item={item}
      mode={l.step === 'check' ? 'check' : 'practice'}
      step={l.step === 'check' ? 'check' : 'practice'}
      title={`${l.step === 'check' ? '先試' : ''}第 ${no} 題`}
      answered={answered}
      focus={moved}
      review={unit.review}
      askAi={askAi}
      onDone={(a) => {
        saveLesson(unit.ref, recordAttempt(l, a));
        recordAnswers(unit.ref, [resultOf(item, a)]);
      }}
      next={{ label: l.step === 'check' ? '繼續' : '下一題', onClick: () => go(advance(l, ctx)) }}
      onSimilar={similar ? () => go({ ...l, current: similar.ref }) : null}
    />
  );
}

/** 先試沒做對的一題：題目開頭、學生選了什麼、那些選項為什麼不對。按「不會」的沒有選項可講，給答案和第一步。 */
function MissReview({ item, answer }: { item: TutorItem; answer: TutorAnswer | null }) {
  const lines =
    item.mode === 'multi' && Array.isArray(answer) && answer.length > 0
      ? multiMisses(item, answer).map((m) => ({ key: m.key, title: m.text }))
      : item.mode === 'single' && typeof answer === 'string'
        ? [{ key: answer, title: `你選了 (${answer})` }]
        : [];
  return (
    <section className={`${calloutCls} space-y-2`} aria-label="先試時沒做對的題">
      <p className="line-clamp-3 text-meta text-muted">
        <InlineText text={itemLabel(item)} />
      </p>
      {lines.map((x) => {
        const option = item.options.find((o) => o.key === x.key)?.text;
        return (
          <div key={x.key}>
            <p className="font-semibold">
              {x.title}
              {option && (
                <span className="ml-1 font-normal">
                  <OptionText item={item} text={option} />
                </span>
              )}
            </p>
            {item.option_notes[x.key] && <TutorText text={item.option_notes[x.key]!} />}
          </div>
        );
      })}
      {(lines.length === 0 || lines.every((x) => !item.option_notes[x.key])) && item.steps[0] && <TutorText text={`第一步：${item.steps[0]}`} />}
      <p className="font-semibold">
        答案：
        <InlineText text={answerText(item)} />
      </p>
    </section>
  );
}

/** 先講學生剛才選的選項錯在哪，再給那個技能的一個重點。 */
function ExplainStep({ unit, lesson: l, ctx, save, short = false }: StepProps) {
  const { review, items } = unit;
  const skill = weakSkill(l, items);
  const missed = l.attempts.filter((a) => a.step === 'check' && scoreAttempt(a) === 'fail').map((a) => ({ a, item: findItem(items, a.ref) })).filter((x): x is { a: (typeof x)['a']; item: TutorItem } => x.item !== null);
  const main = review.key_points.find((p) => p.skill !== null && p.skill === skill) ?? review.key_points[0];
  const rest = review.key_points.filter((p) => p !== main);
  const strong = l.level === 'strong';
  return (
    <div className="space-y-5">
      <h2 tabIndex={-1} className="text-section font-bold outline-none">
        {strong ? '兩題都對，重點快速看過' : '這個單元的重點'}
      </h2>
      {missed.map(({ a, item }) => (
        <MissReview key={a.ref} item={item} answer={a.answer} />
      ))}
      {main && <KeyPoint point={main} />}
      {short ? (
        rest.map((p, i) => <KeyPoint key={i} point={p} />)
      ) : (
        <div>
          {rest.length > 0 && (
            <Disclosure summary={`看更多重點（${rest.length} 個）`}>
              <div className="divide-y divide-line pb-3">
                {rest.map((p, i) => (
                  <KeyPoint key={i} point={p} />
                ))}
              </div>
            </Disclosure>
          )}
          <Disclosure summary="名詞與公式">
            <Essentials list={review.essentials} />
          </Disclosure>
          <Disclosure summary="常犯的錯">
            <MistakeList list={review.mistakes} />
          </Disclosure>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save(afterExplain(l, ctx))} className={btn('primary', 'lg')}>
          {strong && !short ? '直接練習' : '看一題怎麼解'}
        </button>
        {!short && !strong && (
          <button type="button" onClick={() => save(afterExplain(l, ctx, { skipExample: true }))} className={btn('secondary', 'lg')}>
            跳過例題，直接練習
          </button>
        )}
      </div>
    </div>
  );
}

/** 當例題的題目：不能作答，一步一步看。 */
function WorkedItem({ item }: { item: TutorItem }) {
  return (
    <div className="space-y-3">
      {item.passage !== null && (
        <div className={calloutCls}>
          <Passage item={item} />
        </div>
      )}
      <Stem item={item} />
      {item.options.length > 0 && (
        <ul className="space-y-1">
          {item.options.map((o) => (
            <li key={o.key}>
              ({o.key}) <OptionText item={item} text={o.text} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ExampleStep({ unit, lesson: l, ctx, save, short = false, links }: StepProps) {
  const { review, items } = unit;
  const skill = weakSkill(l, items);
  // 沒有教這個技能的例題（或只有整篇的）時，拿一題同技能的題目示範做法（afterExplain 挑的）。
  const worked = findItem(items, l.example ?? null);
  const written = worked ? null : (pickExample(review.examples, skill) ?? pickExample(review.examples, null));
  const example = worked ? { steps: worked.steps, answer: answerText(worked), takeaway: worked.mistake ? `容易錯的地方：${worked.mistake}` : null } : written;
  const guided = findItem(items, l.current);
  const [shown, setShown] = useState(0);
  const [trying, setTrying] = useState(false);
  const total = example?.steps.length ?? 0;
  const all = shown >= total;
  const go = () => {
    const shownRefs = [l.current, l.example ?? null].filter((r) => r !== null);
    if (shownRefs.length > 0) rememberSeen(unit.ref, shownRefs);
    save(afterExample(l, ctx));
  };
  if (trying && guided) {
    return (
      <>
        <p className="text-muted">換你做一題，前兩層提示已經打開。這題不算分。</p>
        <TutorCard item={guided} mode="guided" title="跟著提示做" focus review={review} next={{ label: '自己練習', onClick: go }} />
      </>
    );
  }
  return (
    <div className="space-y-5">
      <h2 tabIndex={-1} className="text-section font-bold outline-none">
        看一題怎麼解
      </h2>
      {example && (
        <>
          <div className="text-lg leading-relaxed">
            {worked && <WorkedItem item={worked} />}
            {written && <ExampleStem text={written.stem} />}
          </div>
          {written?.figure && <Figure figure={written.figure} />}
          <ol className="space-y-3" aria-label="解題步驟">
            {example.steps.slice(0, shown).map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-meta font-semibold tabular-nums">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <TutorText text={s} />
                </div>
              </li>
            ))}
          </ol>
          {!all && <p className="font-semibold">{shown === 0 ? '第一步你會做什麼？先想一下。' : '下一步你會做什麼？'}</p>}
          {all && (
            <div className={calloutCls} role="status">
              <p className="font-bold">
                答案：
                <InlineText text={example.answer} />
              </p>
              {example.takeaway && <TutorText text={example.takeaway} className="mt-1" />}
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!all ? (
          <>
            <button type="button" onClick={() => setShown(shown + 1)} className={btn('primary', 'lg')}>
              {shown === 0 ? '看第一步' : '看下一步'}
            </button>
            <button type="button" onClick={() => setShown(total)} className={btn('ghost', 'lg')}>
              全部看完
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={guided ? () => setTrying(true) : go} className={btn('primary', 'lg')}>
              {short ? '想一想' : guided ? '換我做一題' : '自己練習'}
            </button>
            {!short && (
              <Link to={REVIEW_PATH} onClick={() => doneTask('learn', unit.ref)} className={btn('ghost', 'lg')}>
                先到這裡，下次接著練
              </Link>
            )}
            {short && links.write && (
              <Link to={links.write.to} className={btn('ghost', 'lg')}>
                {links.write.label}
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** 三題快速自測；最後一題回答完就看結果。 */
function RecallStep({ unit, lesson: l }: StepProps) {
  const { review, items } = unit;
  const [shown] = useState(() => recallQuestions(l, items, review).filter((i) => review.self_check[i]));
  const close = (forgot: number[]) => closeLesson(unit.ref, finishLesson(l, forgot));
  if (shown.length === 0) {
    return (
      <div className="space-y-5">
        <h2 className="text-section font-bold">這一課上完了</h2>
        <button type="button" onClick={() => close([])} className={btn('primary', 'lg')}>
          看結果
        </button>
      </div>
    );
  }
  return <Recall questions={shown.map((i) => review.self_check[i]!)} onDone={(remembered) => close(shown.filter((_, i) => !remembered[i]))} />;
}

/** 結果下面可以不答的：最多問兩題錯在哪一類（最後沒做對的那兩題）。 */
const ASK_MISTAKES = 2;
function MistakeQuestions({ unit, lesson: l }: Pick<StepProps, 'unit' | 'lesson'>) {
  // 進結果時就定下要問哪兩題，選了之後不換題。
  const [asked] = useState(() => l.attempts.filter((a) => scoreAttempt(a) !== 'pass' && a.mistake?.by !== 'student').slice(-ASK_MISTAKES).map((a) => a.ref));
  const rows = asked.flatMap((ref) => {
    const a = l.attempts.find((x) => x.ref === ref);
    const item = findItem(unit.items, ref);
    return a && item ? [{ a, item }] : [];
  });
  if (rows.length === 0) return null;
  const choices = TUTOR_MISTAKE_CHOICES[TUTOR_SUBJECTS[unit.ref.subject].family];
  const label = (target: TutorLesson['attempts'][number], kind: TutorMistakeKind) => {
    saveLesson(unit.ref, { ...l, attempts: l.attempts.map((a) => (a === target ? { ...a, mistake: { kind, by: 'student' } } : a)) });
    labelMistake(target.ref, { kind, by: 'student' });
  };
  return (
    <Section title="錯在哪裡？" note="可以不選。選了，下次複習會提醒你。" level={3}>
      <ul className="divide-y divide-line">
        {rows.map(({ a, item }, i) => (
          <li key={a.ref} className="space-y-2 py-3">
            <div className="line-clamp-3 text-meta">
              <InlineText text={itemLabel(item)} />
            </div>
            <MistakePicker choices={choices} value={a.mistake?.kind ?? null} label={`第 ${i + 1} 題錯在哪裡`} onPick={(k) => label(a, k)} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function MistakePicker({ choices, value, label, onPick }: { choices: readonly TutorMistakeKind[]; value: TutorMistakeKind | null; label: string; onPick: (k: TutorMistakeKind) => void }) {
  const [more, setMore] = useState(false);
  const list = more || (value !== null && !choices.includes(value)) ? [...choices, ...TUTOR_MISTAKE_MORE.filter((k) => !choices.includes(k))] : choices;
  return (
    <div>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {list.map((k) => (
          <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={chipCls(value === k)}>
            {TUTOR_MISTAKES[k].label}
          </button>
        ))}
        {!more && (
          <button type="button" onClick={() => setMore(true)} className={chipCls(false)}>
            其他
          </button>
        )}
      </div>
      <p role="status" className="mt-1 text-meta text-muted">
        {value && `下次：${TUTOR_MISTAKES[value].next}`}
      </p>
    </div>
  );
}

function DoneStep({ unit, lesson: l, ctx, save, links, onRestart }: StepProps) {
  const outcome = l.outcome ?? 'partly';
  const practice = l.attempts.filter((a) => a.step === 'practice');
  const alone = practice.filter((a) => scoreAttempt(a) === 'pass').length;
  const short = isShortUnit(unit.items);
  const again = outcome === 'again';
  const timer = prefsOf(useRecords()).timer;
  const slow = timer ? practice.filter((a) => { const it = findItem(unit.items, a.ref); return it !== null && isSlow(a, tutorItemSeconds(it)); }) : [];
  // 起步的學生把基礎題做完了：不硬塞難的，請他回去看重點。
  const noBasics = !again && l.level === 'start' && practice.length > 0 && practice.length < TUTOR_LIMITS.practiceMax && practiceTier(l, unit.items) === 'basic' && !hasMore(l, ctx);
  // 還不熟：站上有先備單元就先去那裡，不然回到基礎題。
  const [first, ...others] = again ? links.before : [];
  const nextLink = links.next && { to: links.next.to, label: `下一個單元：${links.next.name}` };
  const reviewLink = { to: TODAY_PATH, label: '做今天的複習' };
  const main = again ? null : outcome === 'partly' && links.review ? reviewLink : (nextLink ?? { to: REVIEW_PATH, label: '回到單元清單' });
  const second = again ? null : main === reviewLink ? nextLink : links.review ? reviewLink : null;
  const more = practice.length > 0 && !again && hasMore(l, ctx);
  return (
    <div className="space-y-5">
      <h2 tabIndex={-1} className="text-section font-bold outline-none">
        <Mark run>{short ? '重點看完了，明天再想一次' : TUTOR_OUTCOME_LABELS[outcome]}</Mark>
      </h2>
      {practice.length > 0 && (
        <p>
          練習 {practice.length} 題，自己做對 {alone} 題。{practice.length > alone && '沒做對的明天會再出現。'}
        </p>
      )}
      {noBasics && <p className={calloutCls}>這個單元的基礎題做完了。先回去看重點，再做難一點的會比較順。</p>}
      {slow.length > 0 && <p>有 {slow.length} 題答對了，但花的時間比建議的多一半以上。考試時先跳過這種題，做完會的再回來。</p>}
      {again && (
        <Section title="先補這些" divided={false} level={3}>
          <Prerequisites review={unit.review} />
        </Section>
      )}
      <div className="flex flex-wrap gap-2">
        {first && (
          <Link to={first.to} className={btn('primary', 'lg')}>
            先上{first.name}
          </Link>
        )}
        {again && (
          <button type="button" onClick={() => onRestart('practice', 'start')} className={btn(first ? 'secondary' : 'primary', 'lg')}>
            從基礎題再練
          </button>
        )}
        {main && (
          <Link to={main.to} className={btn('primary', 'lg')}>
            {main.label}
          </Link>
        )}
        {more && (
          <button type="button" onClick={() => save(morePractice(l, ctx))} className={btn('secondary', 'lg')}>
            {l.mode === 'hard' ? '再 5 題' : '再練幾題'}
          </button>
        )}
        {(again || noBasics) && (
          <Link to={links.notes} className={btn('secondary', 'lg')}>
            回去看重點
          </Link>
        )}
        {others.map((u) => (
          <Link key={u.to} to={u.to} className={btn('ghost', 'lg')}>
            先上{u.name}
          </Link>
        ))}
        {second && (
          <Link to={second.to} className={btn('ghost', 'lg')}>
            {second.label}
          </Link>
        )}
        {short && links.write && (
          <Link to={links.write.to} className={btn('secondary', 'lg')}>
            {links.write.label}
          </Link>
        )}
      </div>
      <MistakeQuestions unit={unit} lesson={l} />
    </div>
  );
}

function Prerequisites({ review }: { review: TutorUnitReview }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {review.prerequisites.map((p, i) => (
        <li key={i}>
          <InlineText text={p} />
        </li>
      ))}
    </ul>
  );
}
