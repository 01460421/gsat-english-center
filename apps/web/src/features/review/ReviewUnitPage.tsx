/**
 * 單元的家（/review/:subject/:unit；docs/design/one-study.md §1.4）：
 *   狀態與一排按鈕 → 10 分鐘版（考前重點、一題例題、4 題基礎題）→ 下次複習 → 完整版（重點、必背、例題、常見錯誤、快速自測、分級小測、
 *   錯的題、歷屆題、先會這些單元、先備觀念）。
 * 複習內容進頁面就載，題庫按下開始（或有錯題）才載。列印時收合的內容全部展開、按鈕不印。
 */
import { CalendarCheck, Printer } from 'lucide-react';
import { use, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { fromUnit } from '../study/BackToUnit';
import { Link, useLocation, useParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, calloutCls, rowsGroupCls } from '../../components/ui/Card';
import { DisclosureChevron, disclosureSummaryCls } from '../../components/ui/Disclosure';
import { Mark } from '../../components/ui/Mark';
import { APP_NAME } from '../../modules';
import { parseTutorUnitKey, SCIENCE_UNIT_LABELS, TIER_LABELS, type TutorUnitRef } from '@gsat/shared';
import { BANK_NOTE, CONTENT_NOTE, DataTable, Figure, InlineText, Reveal, Steps, UnitText } from './components';
import { autoCount, checkLabel, TEST_SIZE, TIERS, testSize, findUnit, loadUnitBank, loadUnitIndex, loadUnitMore, loadUnitReview, refOf, unitOfRef, type UnitEntry, type UnitIndex, type UnitMore, type UnitReview, type UnitSubject } from '../../data/units';
import { withBack } from '../foundation/back';
import { foundationOpen, lessonOpen } from '../study/open';
import { UnitRows } from '../library/UnitRows';
import { missCounts } from '../study/lastMinute';
import { StudyNotice } from '../study/StudyNotice';
import { statusLabel, testPassed } from '../tutor/catalog';
import { checkPath, lessonPath, practicePath, REVIEW_PATH, subjectPath, unitPath } from '../tutor/paths';
import { getOf } from '../tutor/store';
import { Loader } from './Loader';
import { byRefs, pickItems, type Picked } from './pick';
import { Quiz, newSession, resumable } from './Quiz';
import { MISTAKES_RULE } from './rules';
import { cancelReview, dayLabel, halfDone, loadSession, markQuickDone, missReady, notesOf, planReview, saveSession, today, unitMisses, unitPlan, useRecords, useUnitNotes, type SessionState } from './store';
import { formulaIsText, plainText } from './text';
import { UnitMisses, useMissCount } from './UnitMisses';

/** 10 分鐘版最多幾條考前重點，其餘收在「看全部」。 */
const QUICK_POINTS = 5;
export const QUICK_ITEMS = 4;
/** 英文的 4 題可能要讀四篇短文，10 分鐘做不完：最多讀這麼多字，題數跟著變少。 */
const QUICK_WORDS = 450;
/** 10 分鐘版的題數怎麼寫；英文看短文長度，載入題庫前還不知道是幾題。 */
function quickCount(subject: string, unit: UnitEntry): { n: number; text: string } {
  const n = testSize(unit, 'basic');
  return { n, text: subject === 'en' && n > 1 ? `1–${n} 題` : `${n} 題` };
}

const unitRefOf = (ref: string): TutorUnitRef => parseTutorUnitKey(ref)!;

// ───────────────────────── 狀態與一排按鈕 ─────────────────────────

function useStatus(unitRef: string): { status: string; passed: boolean } {
  const map = useRecords();
  const ref = unitRefOf(unitRef);
  return { status: statusLabel(map, ref, useMissCount(unitRef)), passed: testPassed(map, ref) };
}

function StatusLine({ unitRef, subject, unit }: { unitRef: string; subject: UnitSubject; unit: UnitEntry }) {
  const { status, passed } = useStatus(unitRef);
  return (
    <p className="mt-1 text-meta text-muted">
      {subject.name}・<strong className="font-semibold text-fg">{status}</strong>
      {passed && '・小測通過'}
      {unit.exam_count > 0 && `・近五年約考 ${unit.exam_count} 題`}
    </p>
  );
}

/** 主要按鈕：做到一半的練習先接著做；再來是上課（還沒開放時是練習）；進階或超越頂標小測全對的單元改成難題。 */
function Actions({ unitRef, subject, unit, writing, onExamples }: { unitRef: string; subject: string; unit: UnitEntry; writing: string | null; onExamples: () => void }) {
  const { passed } = useStatus(unitRef);
  // 做到一半的練習（10 分鐘版的 4 題就在這一頁，不算）。
  const half = halfDone(unitRef).find((h) => h.to !== unitPath(subject, unit.code)) ?? null;
  const lesson = getOf(useRecords(), 'lesson', unitRef);
  const open = lessonOpen();
  const at = [subject, unit.code] as const;
  // 基礎題不到 3 題的單元上的是短版課，沒有只做難題。
  const hard = unit.bank[0] >= 3 && unit.bank[2] > 0 ? { to: open ? lessonPath(...at, 'hard') : practicePath(...at, 'tier=top&test=1'), label: open ? '只做難題' : `${TIER_LABELS.top}小測` } : null;
  const study = open ? { to: lessonPath(...at), label: lesson && lesson.step !== 'done' ? '接著上' : '上課' } : null;
  const practice = unit.items > 0 ? { to: practicePath(...at), label: '練習' } : writing ? { to: writing, label: '去寫一題' } : null;
  const usual = (passed ? [hard, study, practice] : [study ?? practice, hard, study && practice]).filter((x) => x !== null);
  const order = half ? [{ to: half.to, label: '接著做' }, ...usual] : usual;
  return (
    <div className={`${buttonRowCls} report-screen-only mt-4`}>
      {order.map((x, i) => (
        <Link key={x.label} to={x.to} state={{ focus: true }} className={btn(i === 0 ? 'primary' : 'secondary', 'lg')}>
          {x.label}
        </Link>
      ))}
      {half && <p className="w-full text-meta text-muted">上次的{half.detail}。</p>}
      {order.length === 0 && (
        <button type="button" onClick={onExamples} className={btn('primary', 'lg')}>
          照例題寫一題
        </button>
      )}
    </div>
  );
}

// ───────────────────────── 下次複習 ─────────────────────────

/** 間隔的說明：按下去之前就知道會發生什麼事。 */
function planText(o: { plan: ReturnType<typeof unitPlan>; due: boolean; self: boolean; day: string }): string {
  const { plan, due, self, day } = o;
  const own = self ? '這個單元要自己寫，沒有自動批改；' : '';
  const back = self ? '回想 3 題' : '用沒做過的題';
  if (!plan) return `${own}排進複習，隔天${back}確認還記不記得`;
  if (due) return `${own}今天該確認這個單元`;
  if (plan.due) return `${own}下次複習：${dayLabel(plan.due, day)}`;
  if (plan.done) return `${own}這個單元已經排完四次複習`;
  return '快考試了，不再排下次複習。考前把上面的考前重點再看一次';
}

function ReviewPlan({ unitRef, unit, writing }: { unitRef: string; unit: UnitEntry; writing: string | null }) {
  const day = today();
  const plan = unitPlan(useRecords(), unitRef, day);
  const [failed, setFailed] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  // 按下去的按鈕會換掉：焦點放到新的狀態，讀屏會唸出下次的日期。
  const run = (ok: boolean) => {
    setFailed(!ok);
    status.current?.focus({ preventScroll: true });
  };
  const self = autoCount(unit) === 0;
  const due = plan !== null && plan.due !== null && plan.due <= day;
  return (
    <section aria-label="下次複習" className={`${calloutCls} report-screen-only space-y-2`}>
      <p ref={status} tabIndex={-1} className="flex items-start gap-2 font-semibold outline-none" role="status">
        <CalendarCheck aria-hidden="true" className="mt-1 size-4 shrink-0" />
        <span>{planText({ plan, due, self, day })}</span>
      </p>
      <div className={buttonRowCls}>
        {!plan && (
          <button type="button" onClick={() => run(planReview(unitRef))} className={btn('secondary', 'sm')}>
            排進複習
          </button>
        )}
        {due && (
          <Link to={checkPath(unitRef)} className={btn('secondary', 'sm')}>
            {checkLabel(unit)}{!self && '確認'}
          </Link>
        )}
        {self && writing && (
          <Link to={writing} className={btn('ghost', 'sm')}>
            去寫一題
          </Link>
        )}
        {plan && (
          <button type="button" onClick={() => run(cancelReview(unitRef))} className={btn('ghost', 'sm')}>
            取消提醒
          </button>
        )}
      </div>
      <p className="text-meta text-muted">{failed ? '沒有存起來，關掉頁面後日期會不見。' : '間隔依序是 1、3、7、14 天，都忘了就從 1 天重新開始。'}</p>
    </section>
  );
}

// ───────────────────────── 10 分鐘版 ─────────────────────────

const quickKey = (ref: string) => `${ref}:quick`;

interface BeforeLink {
  to: string;
  name: string;
  subject: string;
  ref: string;
}
/** 基礎短課；網址裡帶著回到這一段的 ?back=。 */
interface BasicLink {
  to: string;
  name: string;
}
const basicLinks = (more: UnitMore, back: string): BasicLink[] => (foundationOpen() ? more.foundation.map((f) => ({ name: f.name, to: withBack(f.to, back) })) : []);

/** 錯了一半以上：先補前面的單元或基礎短課，再看完整重點。 */
function Weak({ before, basics, onPoints }: { before: readonly BeforeLink[]; basics: readonly BasicLink[]; onPoints: () => void }) {
  return (
    <>
      <p>錯了一半以上。{before.length > 0 ? '先看看是不是這些單元還不熟，再回來看重點。' : '先看下面的重點，再回來做。'}</p>
      <div className={buttonRowCls}>
        {before.slice(0, 2).map((b) => (
          <Link key={b.to} to={b.to} className={btn('secondary', 'sm')}>
            先看{b.name}
          </Link>
        ))}
        <button type="button" onClick={onPoints} className={btn(before.length > 0 ? 'ghost' : 'secondary', 'sm')}>
          看完整重點
        </button>
      </div>
      {basics.length > 0 && (
        <div className="max-w-xl lg:max-w-none">
          <p className={rowsGroupCls}>或先補這幾個基礎，一課大約 5 分鐘</p>
          <Rows>
            {basics.map((b) => (
              <Row key={b.to} to={b.to} title={b.name} />
            ))}
          </Rows>
        </div>
      )}
    </>
  );
}

function QuickQuiz({ unitRef, name, base, before, basics, advanced, focusFirst, fallback, onPoints }: { unitRef: string; name: string; base: string; before: readonly BeforeLink[]; basics: readonly BasicLink[]; advanced: boolean; focusFirst: boolean; fallback: ReactNode; onPoints: () => void }) {
  const bank = use(loadUnitBank(unitRef));
  const limited = bank.subject === 'en';
  const [again, setAgain] = useState(false);
  const [{ picked, state }, setRun] = useState<{ picked: Picked[]; state: SessionState }>(() => {
    const saved = loadSession(quickKey(unitRef));
    const old = saved ? byRefs(bank, saved.refs) : [];
    if (resumable(saved, old) && old.length > 0) return { picked: old, state: saved };
    return fresh();
  });
  function fresh() {
    const picked = pickItems(bank, { tier: 'basic', count: QUICK_ITEMS, autoOnly: true, seen: notesOf(unitRef).seen, ...(limited ? { maxWords: QUICK_WORDS } : {}) });
    return { picked, state: newSession(picked, 'each', '基礎題', name) };
  }
  if (picked.length === 0) return fallback;
  return (
    <Quiz
      key={state.refs.join()}
      unitRef={unitRef}
      sessionKey={quickKey(unitRef)}
      picked={picked}
      initial={state}
      focusFirst={focusFirst || again}
      onFinish={() => markQuickDone(unitRef)}
      after={(score) => (
        <>
          {score.right * 2 <= score.total ? (
            <Weak before={before} basics={basics} onPoints={onPoints} />
          ) : (
            <p>{score.right === score.total ? `基礎題都對，可以往下看完整版${advanced ? `，或直接做${TIER_LABELS.advanced}小測` : ''}。` : '把錯的那題解析看懂，再往下看。'}</p>
          )}
          <div className={buttonRowCls}>
            <button
              type="button"
              onClick={() => {
                saveSession(quickKey(unitRef), null);
                setAgain(true);
                setRun(fresh());
              }}
              className={btn('secondary', 'sm')}
            >
              換一組基礎題
            </button>
            {advanced && (
              <Link to={`${base}/practice?tier=advanced&test=1`} state={{ focus: true }} className={btn('ghost', 'sm')}>
                做{TIER_LABELS.advanced}小測
              </Link>
            )}
          </div>
        </>
      )}
    />
  );
}

function QuickSelfCheck({ review }: { review: UnitReview }) {
  return <SelfCheck items={review.self_check.slice(0, QUICK_ITEMS)} />;
}

function QuickVersion({ review, unit, unitRef, base, before, basics, onPoints }: { review: UnitReview; unit: UnitEntry; unitRef: string; base: string; before: readonly BeforeLink[]; basics: readonly BasicLink[]; onPoints: () => void }) {
  const notes = useUnitNotes(unitRef);
  // 做到一半的 4 題：回來時直接打開。
  const [started, setStarted] = useState(() => loadSession(quickKey(unitRef)) !== null);
  const [pressed, setPressed] = useState(false);
  const first = review.last_minute.slice(0, QUICK_POINTS);
  const rest = review.last_minute.slice(QUICK_POINTS);
  const example = review.examples[0];
  const count = quickCount(unitRef.split('/')[0]!, unit);
  const hasQuiz = unit.items > 0 && count.n > 0;
  const quiz = useRef<HTMLDivElement>(null);
  const begin = () => {
    setStarted(true);
    setPressed(true);
    quiz.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <section aria-labelledby="quick-h" className="space-y-7">
      <div>
        <h2 id="quick-h" className="text-section font-bold">
          <Mark>10 分鐘版</Mark>
        </h2>
        <p className="mt-1 text-meta text-muted">
          考前重點 {first.length} 條、例題 1 題、{hasQuiz ? `基礎題 ${count.text}` : '自測 4 題'}
          {notes.quick && `・${dayLabel(notes.quick).replace(/（.*/, '')}做過`}
        </p>
        {hasQuiz && !started && (
          <button type="button" onClick={begin} className={btn('link', 'sm', 'report-screen-only lg:mb-1')}>
            不看重點，直接做題
          </button>
        )}
      </div>
      {first.length > 0 && (
        <div>
          <h3 className="text-card font-bold">考前重點</h3>
          <PointList items={first} />
          {rest.length > 0 && (
            <Reveal label={`看另外 ${rest.length} 條`} name="考前重點">
              <PointList items={rest} start={first.length + 1} />
            </Reveal>
          )}
        </div>
      )}
      {example && (
        <div>
          <h3 className="text-card font-bold">先看一題例題</h3>
          <Example example={example} name="第 1 題例題" />
        </div>
      )}
      <div ref={quiz} id="quick" className="report-screen-only scroll-mt-16">
        <h3 className="text-card font-bold">{hasQuiz ? '基礎題' : '4 題自測'}</h3>
        {!hasQuiz ? (
          <QuickSelfCheck review={review} />
        ) : started ? (
          <div className="mt-4">
            <Loader label="題目載入中…">
              <QuickQuiz unitRef={unitRef} name={unit.name} base={base} before={before} basics={basics} onPoints={onPoints} advanced={testSize(unit, 'advanced') > 0} focusFirst={pressed} fallback={<QuickSelfCheck review={review} />} />
            </Loader>
          </div>
        ) : (
          <>
            <p className="mt-1 text-meta text-muted">
              {count.text}，做一題看一題解析，不會可以看提示。
              {count.text.includes('–') && '要讀短文，題數看短文長度。'}
            </p>
            <button type="button" onClick={begin} className={btn('secondary', 'lg', 'mt-3')}>
              {count.text.includes('–') ? '開始做基礎題' : `開始做 ${count.n} 題`}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function PointList({ items, start = 1 }: { items: readonly string[]; start?: number }) {
  return (
    <ol start={start} className="mt-2 max-w-3xl space-y-2">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3">
          <span aria-hidden="true" className="w-5 shrink-0 text-right font-semibold text-muted tabular-nums">
            {start + i}
          </span>
          <span className="min-w-0 flex-1">
            <InlineText text={t} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** 題目有提到圖（或是接著上一題）才先給看；沒提到的圖是解法的對照圖，常常直接畫出答案。 */
const ASKS_FIGURE = /圖|接上一|同一題|\b(?:chart|picture|map|table|graph|photo)s?\b/i;

function Example({ example, name }: { example: UnitReview['examples'][number]; name: string }) {
  const first = ASKS_FIGURE.test(example.stem);
  const figure = example.figure && <Figure figure={example.figure} />;
  return (
    <div className="mt-3 max-w-3xl lg:max-w-none space-y-4">
      <div className="space-y-3 rounded-control bg-surface-2 p-4">
        <UnitText text={example.stem} />
        {first && figure}
      </div>
      <Steps steps={example.steps} name={name} figure={first ? null : figure}>
        <div className="space-y-2">
          <div className="flex gap-2">
            <span className="shrink-0 font-semibold">答案</span>
            <UnitText text={example.answer} className="min-w-0 flex-1" />
          </div>
          {example.takeaway && (
            <div className="flex gap-2">
              <span className="shrink-0 font-semibold">帶走</span>
              <UnitText text={example.takeaway} className="min-w-0 flex-1" />
            </div>
          )}
        </div>
      </Steps>
    </div>
  );
}

// ───────────────────────── 完整版 ─────────────────────────

/** 一段內容：標題就是開關，列印時一律展開（screen 的不印）。count 寫在標題右邊。 */
function Block({ id, title, count, open = false, screen = false, children }: { id: string; title: string; count: string; open?: boolean; screen?: boolean; children: ReactNode }) {
  return (
    <details id={id} open={open} className={`report-expand group scroll-mt-16 border-t border-line ${screen ? 'report-screen-only' : ''}`}>
      <summary className={`${disclosureSummaryCls} min-h-14`}>
        <h3 className="min-w-0 flex-1 text-card font-bold">
          {title}
          <span className="ml-2 text-meta font-normal text-muted tabular-nums">{count}</span>
        </h3>
        <DisclosureChevron />
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}

function KeyPoints({ review }: { review: UnitReview }) {
  return (
    <div className="space-y-8">
      {review.key_points.map((k, i) => (
        <section key={i} aria-labelledby={`kp-${i}`} className="max-w-3xl lg:max-w-none">
          <h4 id={`kp-${i}`} className="text-body font-bold">
            {i + 1}. <InlineText text={k.title} />
          </h4>
          <div className="mt-1.5 space-y-3">
            <UnitText text={k.body} />
            {k.points.length > 0 && (
              <ul className="max-w-3xl space-y-1.5">
                {k.points.map((p, j) => (
                  <li key={j} className="flex gap-2">
                    <span aria-hidden="true">•</span>
                    <span className="min-w-0">
                      <InlineText text={p} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {k.figure && <Figure figure={k.figure} />}
            {k.table && <DataTable table={k.table} label={plainText(k.title)} />}
          </div>
        </section>
      ))}
    </div>
  );
}

function Essentials({ review }: { review: UnitReview }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const all = open.size === review.essentials.length;
  return (
    <div className="max-w-3xl lg:max-w-none">
      <p className="report-screen-only flex flex-wrap items-center gap-x-4 text-meta text-muted">
        先自己說一次，再按開對照。
        <button type="button" onClick={() => setOpen(all ? new Set() : new Set(review.essentials.map((_, i) => i)))} className={btn('link', 'sm')}>
          {all ? '全部遮起來' : '全部顯示'}
        </button>
      </p>
      <ul className="divide-y divide-line">
        {review.essentials.map((e, i) => (
          <li key={i} className="py-2.5">
            <p className="font-semibold">
              <InlineText text={e.term} />
            </p>
            <Reveal
              label="對照內容"
              name={plainText(e.term)}
              open={open.has(i)}
              onToggle={() => {
                const next = new Set(open);
                if (!next.delete(i)) next.add(i);
                setOpen(next);
              }}
            >
              <div className="space-y-1">
                {e.formula && <UnitText text={formulaIsText(e.formula) ? e.formula : `$${e.formula}$`} />}
                <UnitText text={e.meaning} />
                {e.condition && (
                  <p className="text-meta text-muted">
                    使用時機：
                    <InlineText text={e.condition} />
                  </p>
                )}
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SelfCheck({ items }: { items: UnitReview['self_check'] }) {
  const [marks, setMarks] = useState<Readonly<Record<number, boolean>>>({});
  const done = Object.keys(marks).length;
  const good = Object.values(marks).filter(Boolean).length;
  return (
    <div className="max-w-3xl lg:max-w-none">
      <ol className="divide-y divide-line">
        {items.map((q, i) => (
          <li key={i} className="py-3">
            <div className="flex gap-2">
              <span className="shrink-0 font-semibold tabular-nums">{i + 1}.</span>
              <UnitText text={q.q} className="min-w-0 flex-1" />
            </div>
            <Reveal label="看答案" name={`第 ${i + 1} 題`}>
              <div className="space-y-2 rounded-control bg-surface-2 p-3">
                <div className="flex gap-2">
                  <span className="shrink-0 font-semibold">答案</span>
                  <UnitText text={q.a} className="min-w-0 flex-1" />
                </div>
                <UnitText text={q.why} className="text-muted" />
                <div role="group" aria-label={`第 ${i + 1} 題答對了嗎`} className="report-screen-only flex gap-2">
                  {([[true, '我答對了'], [false, '答錯或想不出來']] as const).map(([v, label]) => (
                    <button key={label} type="button" aria-pressed={marks[i] === v} onClick={() => setMarks({ ...marks, [i]: v })} className={btn('link', 'sm', 'aria-pressed:font-bold aria-pressed:decoration-3')}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </Reveal>
          </li>
        ))}
      </ol>
      <p role="status" className="report-screen-only text-meta text-muted tabular-nums">
        {done > 0 && `答對 ${good}／${done} 題${done < items.length ? `，還有 ${items.length - done} 題` : ''}`}
      </p>
    </div>
  );
}

function Mistakes({ review }: { review: UnitReview }) {
  return (
    <ul className="max-w-3xl lg:max-w-none divide-y divide-line">
      {review.mistakes.map((m, i) => (
        <li key={i} className="report-avoid-break space-y-1.5 py-3">
          {([['錯的想法', m.wrong], ['為什麼錯', m.why], ['正確作法', m.right]] as const).map(([label, text]) => (
            <div key={label} className="sm:flex sm:gap-3">
              <span className="block w-18 shrink-0 text-meta leading-7 font-semibold text-muted">{label}</span>
              <UnitText text={text} className={`min-w-0 flex-1 ${label === '正確作法' ? 'font-medium' : ''}`} />
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

function Tests({ unitRef, unit, base, writing }: { unitRef: string; unit: UnitEntry; base: string; writing: string | null }) {
  const notes = useUnitNotes(unitRef);
  const misses = unitMisses(useRecords(), unitRef);
  const ready = misses.filter((m) => missReady(m)).length;
  const own = unit.items - autoCount(unit);
  const short = TIERS.some((t) => testSize(unit, t) < TEST_SIZE);
  if (unit.items === 0)
    return (
      <div className="max-w-3xl lg:max-w-none space-y-3">
        <p>{writing ? '這個單元要寫一段文字，沒有自動批改的題庫。寫一題，再用檢核清單對照。' : unit.missing?.includes('分級題庫') ? '這個單元的題庫還沒寫好，先用上面的快速自測。' : '這個單元要寫一整篇，沒有自動批改的題庫。用上面的例題和快速自測練習。'}</p>
        {writing && (
          <Link to={writing} className={btn('secondary', 'md')}>
            去寫一題
          </Link>
        )}
      </div>
    );
  return (
    <div className="max-w-3xl lg:max-w-none">
      <Rows>
        {TIERS.map((t) => {
          const last = notes.tests[t];
          const n = testSize(unit, t);
          return (
            <Row
              key={t}
              {...(n > 0 ? { to: `${base}/practice?tier=${t}&test=1` } : {})}
              title={`${TIER_LABELS[t]}小測`}
              note={t === 'basic' ? '定義與直接套用，先從這裡開始' : t === 'advanced' ? '兩三個觀念一起用' : '情境長、步驟多，考高分用'}
              end={n === 0 ? '還沒有題目' : last ? `上次 ${last.right}／${last.total}` : `${n} 題`}
            />
          );
        })}
        <Row to={`${base}/practice`} title="自由練習" note="自己選難度與題數" end={`${unit.items} 題`} />
        {own > 0 && <Row to={`${base}/practice?write=1`} title="寫一寫" note="要自己寫的題，寫完對照示範作答，不批改" end={`${own} 題`} />}
        {misses.length > 0 && <Row to={`${base}/practice?mistakes=1`} state={{ fresh: true }} title="重做答錯的題" note={MISTAKES_RULE} end={ready > 0 ? `${ready} 題` : '過幾天再考'} />}
      </Rows>
      <p className="mt-3 text-meta text-muted">
        {short ? '這個單元的題庫還沒寫滿，有的小測不到 4 題，先照現有的題數出。' : `${TIER_LABELS.basic}小測答對 3 題以上，再往下一級會比較順；想直接試${TIER_LABELS.top}也可以。`}
      </p>
    </div>
  );
}

/** 英文的解題單元：做整篇的練習在題型練習。 */
const WHOLE_SETS: Partial<Record<string, string>> = { 'en/cloze': '/cloze', 'en/word_bank': '/word-bank', 'en/structure': '/structure', 'en/reading_main': '/reading', 'en/reading_detail': '/reading', 'en/mixed': '/mixed' };
const EXAMS_SHOWN = 8;
function PastExams({ unitRef, page, more }: { unitRef: string; /** 現在這一頁：mb/trig。內容和數A共用時 unitRef 是 ma/trig。 */ page: string; more: UnitMore }) {
  const sets = WHOLE_SETS[unitRef];
  const whole = sets && (
    <Rows>
      <Row to={sets} title="做整篇的題型練習" note="一次做完一整篇，和考試一樣" />
    </Rows>
  );
  if (more.exams.length === 0) return whole || <p className="text-muted">{more.papers ? '目前找不到直接對應的歷屆題。' : '本站還沒收錄這一科的歷屆試題，所以這裡還沒有題目。'}</p>;
  const row = (e: UnitMore['exams'][number]) => <Row key={e.to + e.label} to={fromUnit(e.to, page)} title={e.label} end={e.rate === null ? undefined : `全國答對率 ${e.rate}%`} />;
  return (
    <div className="max-w-3xl lg:max-w-none space-y-4">
      {whole}
      {more.topics.length > 0 && (
        <div>
          <p className={rowsGroupCls}>依主題挑歷屆題</p>
          <Rows>
            {more.topics.map((t) => (
              <Row key={t.to} to={t.to} title={t.name ?? SCIENCE_UNIT_LABELS[t.unit as keyof typeof SCIENCE_UNIT_LABELS] ?? '這個主題'} end={`${t.n} 題`} />
            ))}
          </Rows>
        </div>
      )}
      <div>
        <p className={rowsGroupCls}>單題</p>
        <Rows>{more.exams.slice(0, EXAMS_SHOWN).map(row)}</Rows>
        {more.exams.length > EXAMS_SHOWN && (
          <Reveal label={`看另外 ${more.exams.length - EXAMS_SHOWN} 題`} name="歷屆題">
            <Rows>{more.exams.slice(EXAMS_SHOWN).map(row)}</Rows>
          </Reveal>
        )}
      </div>
      <p className="text-meta text-muted">101 學年度起，現行課程不考的題不列。點進去先選「練習模式」，就會到那一題。單元是本站依題目內容標的，不是官方分類。</p>
    </div>
  );
}

/** 先會這些單元：名稱、學到哪裡、直接過去。 */
function Before({ list }: { list: readonly BeforeLink[] }) {
  const map = useRecords();
  const misses = missCounts(map);
  return (
    <div className="max-w-3xl lg:max-w-none">
      <Rows>
        {list.map((b) => (
          <Row key={b.to} to={b.to} title={b.name} note={b.subject} end={statusLabel(map, unitRefOf(b.ref), misses.get(b.ref) ?? 0)} />
        ))}
      </Rows>
    </div>
  );
}

/** 先備觀念裡用「」寫出的單元名稱改成連結。 */
function WithUnitLinks({ text, links }: { text: string; links: ReadonlyMap<string, string> }) {
  const parts = text.split(/(「[^「」]+」)/);
  if (!parts.some((p) => links.has(p.slice(1, -1)))) return <InlineText text={text} />;
  return parts.map((p, i) => {
    const to = p.startsWith('「') ? links.get(p.slice(1, -1)) : undefined;
    return to ? (
      <Link key={i} to={to} className={`${btn('link', 'sm')} mr-3`}>
        {p.slice(1, -1)}
      </Link>
    ) : (
      <InlineText key={i} text={p} />
    );
  });
}

function Basics({ review, skills, links }: { review: UnitReview | null; skills: readonly BasicLink[]; links: ReadonlyMap<string, string> }) {
  return (
    <div className="max-w-3xl lg:max-w-none space-y-4">
      {review && review.prerequisites.length > 0 && (
        <ul className="max-w-3xl space-y-1.5">
          {review.prerequisites.map((p, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden="true">•</span>
              <span className="min-w-0">
                <WithUnitLinks text={p} links={links} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {skills.length > 0 && (
        <div>
          <p className={rowsGroupCls}>相關基礎能力</p>
          <Rows>
            {skills.map((f) => (
              <Row key={f.to} to={f.to} title={f.name} />
            ))}
          </Rows>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── 頁面 ─────────────────────────

/** 列印前把還沒捲到的圖先下載好，不然會印出空白。 */
async function printPage(root: HTMLElement | null) {
  const images = [...(root?.querySelectorAll('img') ?? [])].filter((img) => img.closest('.report-screen-only') === null);
  for (const img of images) img.loading = 'eager';
  await Promise.race([Promise.allSettled(images.map((img) => img.decode())), new Promise((r) => setTimeout(r, 8000))]);
  window.print();
}

function UnitNav({ subject, at }: { subject: UnitSubject; at: number }) {
  const prev = subject.units[at - 1];
  const next = subject.units[at + 1];
  return (
    <nav aria-label="其他單元" className="report-screen-only mt-8 flex flex-wrap justify-between gap-x-6 border-t border-line pt-4">
      {prev ? <Link to={unitPath(subject.code, prev.code)} className={btn('link', 'md')}>上一個：{prev.name}</Link> : <span />}
      {next && <Link to={unitPath(subject.code, next.code)} className={btn('link', 'md')}>下一個：{next.name}</Link>}
    </nav>
  );
}

/** 概說。手機上先收成兩行，第一個畫面才看得到 10 分鐘版。 */
function Overview({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 max-w-3xl lg:max-w-none">
      <div className={open ? '' : 'max-sm:line-clamp-2 print:line-clamp-none'}>
        <UnitText text={text} />
      </div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={btn('link', 'sm', 'report-screen-only sm:hidden')}>
        {open ? '收起說明' : '看完整說明'}
      </button>
    </div>
  );
}

/** 可以從先備觀念連過去的單元：清單列的先備單元；分科數學的「高一高二綜合」另外寫了整串數學A 的單元名稱。 */
function linkableUnits(index: UnitIndex, subject: string, before: readonly BeforeLink[]): ReadonlyMap<string, string> {
  const first = subject === 'mj' || subject === 'my' ? (index.subjects.find((s) => s.code === 'ma')?.units ?? []) : [];
  return new Map([...first.map((u) => [u.name, unitPath('ma', u.code)] as const), ...before.map((b) => [b.name, b.to] as const)]);
}

function UnitContent({ index, subject, unit, at }: { index: UnitIndex; subject: UnitSubject; unit: UnitEntry; at: number }) {
  const unitRef = refOf(subject.code, unit);
  const base = unitPath(subject.code, unit.code);
  // 兩份一起開始下載，不要一份等一份。
  const reviewPromise = unit.state === 'none' ? null : loadUnitReview(unitRef);
  const morePromise = loadUnitMore(subject.code, unit.code);
  const review = reviewPromise ? use(reviewPromise) : null;
  const more = use(morePromise);
  const root = useRef<HTMLElement>(null);
  // 完整版一個單元會印 16 到 32 頁（抽查 32 個單元）；只要 10 分鐘版的另外給一顆。
  const [quickOnly, setQuickOnly] = useState(false);
  const print = (quick: boolean) => {
    flushSync(() => setQuickOnly(quick));
    window.addEventListener('afterprint', () => setQuickOnly(false), { once: true });
    void printPage(root.current);
  };
  const missed = useMissCount(unitRef);
  const basics = basicLinks(more, `${base}#basics`);
  const before = unit.before.slice(0, 3).flatMap((ref): BeforeLink[] => {
    const hit = unitOfRef(index, ref, subject.code);
    return hit ? [{ to: unitPath(hit.subject.code, hit.unit.code), name: hit.unit.name, subject: hit.subject.name, ref }] : [];
  });
  /** 目錄：打開那一段再捲過去。 */
  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (el instanceof HTMLDetailsElement) el.open = true;
    el?.scrollIntoView({ block: 'start' });
    el?.querySelector('summary')?.focus({ preventScroll: true });
  };
  // 補完基礎短課回來：回到按連結的那一段。
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== '#quick' && hash !== '#basics') return;
    const el = document.getElementById(hash.slice(1));
    if (el instanceof HTMLDetailsElement) el.open = true;
    // 換頁時全站會先捲回頂端（Layout.tsx），等它捲完再捲到這一段。
    const frame = requestAnimationFrame(() => el?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);
  const blocks: { id: string; title: string; count: string; open?: boolean; screen?: boolean; body: ReactNode }[] = [
    ...(review
      ? [
          { id: 'points', title: '重點', count: `${review.key_points.length} 個`, open: true, body: <KeyPoints review={review} /> },
          ...(review.essentials.length > 0 ? [{ id: 'essentials', title: '必背', count: `${review.essentials.length} 條`, body: <Essentials review={review} /> }] : []),
          ...(review.examples.length > 1
            ? [{
                id: 'examples', title: '例題', count: `${review.examples.length - 1} 題`,
                body: (
                  <div className="space-y-8">
                    {review.examples.slice(1).map((e, i) => (
                      <section key={i} aria-label={`第 ${i + 2} 題例題`}>
                        <h4 className="font-bold">例題 {i + 2}</h4>
                        <Example example={e} name={`第 ${i + 2} 題例題`} />
                      </section>
                    ))}
                  </div>
                ),
              }]
            : []),
          ...(review.mistakes.length > 0 ? [{ id: 'mistakes', title: '常見錯誤', count: `${review.mistakes.length} 個`, body: <Mistakes review={review} /> }] : []),
          ...(review.self_check.length > 0 ? [{ id: 'self-check', title: '快速自測', count: `${review.self_check.length} 題`, body: <SelfCheck items={review.self_check} /> }] : []),
        ]
      : []),
    { id: 'tests', title: '分級小測', count: unit.items > 0 && !TIERS.some((t) => testSize(unit, t) < TEST_SIZE) ? '每級 4 題' : '', open: true, body: <Tests unitRef={unitRef} unit={unit} base={base} writing={more.writing} /> },
    ...(missed > 0 ? [{ id: 'missed', title: '你在這個單元錯的題', count: `${missed} 題`, open: true, screen: true, body: <UnitMisses unitRef={unitRef} subject={subject.code} code={unit.code} more={more} /> }] : []),
    ...(Object.keys(more.library ?? {}).length > 0 ? [{ id: 'library', title: '國文專區裡的文章與字詞', count: `${Object.keys(more.library!).length} 類`, body: <div className="max-w-3xl"><Rows><UnitRows unit={unit.code} kinds={more.library!} /></Rows></div> }] : []),
    { id: 'exams', title: '這個單元的歷屆題', count: more.exams.length > 0 ? `${more.exams.length} 題` : '還沒有對應的題', body: <PastExams unitRef={unitRef} page={`${subject.code}/${unit.code}`} more={more} /> },
    ...(before.length > 0 ? [{ id: 'before', title: '先會這些單元', count: `${before.length} 個`, open: true, body: <Before list={before} /> }] : []),
    ...((review?.prerequisites.length ?? 0) + basics.length > 0 ? [{ id: 'basics', title: '先備觀念', count: '', body: <Basics review={review} skills={basics} links={linkableUnits(index, subject.code, before)} /> }] : []),
  ];
  return (
    <article ref={root} data-report-print="">
      <title>{`${unit.name}｜${subject.name}｜${APP_NAME}`}</title>
      <header className="mb-6">
        <Link to={subjectPath(subject.code)} className={btn('link', 'sm', 'report-screen-only lg:mb-1')}>
          {subject.name}的單元
        </Link>
        <h1 className="text-title lg:text-title-lg">{unit.name}</h1>
        <StatusLine unitRef={unitRef} subject={subject} unit={unit} />
        {review?.overview && <Overview text={review.overview} />}
        {review?.exam_focus && (
          <details className="report-expand group mt-1">
            <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-meta font-medium underline [&::-webkit-details-marker]:hidden">
              <DisclosureChevron inline />
              {subject.exam === 'gsat' ? '學測' : '分科測驗'}怎麼考這個單元
            </summary>
            <UnitText text={review.exam_focus} className="max-w-3xl lg:max-w-none pb-2" />
          </details>
        )}
        {review && <Actions unitRef={unitRef} subject={subject.code} unit={unit} writing={more.writing} onExamples={() => jump('examples')} />}
      </header>
      {review ? (
        <>
          <QuickVersion review={review} unit={unit} unitRef={unitRef} base={base} before={before} basics={basicLinks(more, `${base}#quick`).slice(0, 2)} onPoints={() => jump('points')} />
          <div className="mt-8">
            <ReviewPlan unitRef={unitRef} unit={unit} writing={more.writing} />
          </div>
          <section aria-labelledby="full-h" className={`mt-10 ${quickOnly ? 'report-screen-only' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <h2 id="full-h" className="text-section font-bold">
                完整版
              </h2>
              <div className="report-screen-only flex flex-wrap gap-x-5 lg:mb-1">
                <button type="button" onClick={() => print(true)} className={btn('link', 'sm')}>
                  <Printer aria-hidden="true" className="size-4" />
                  只印 10 分鐘版（2 頁）
                </button>
                <button type="button" onClick={() => print(false)} className={btn('link', 'sm')}>
                  <Printer aria-hidden="true" className="size-4" />
                  印完整版（超過 15 頁）
                </button>
              </div>
            </div>
            <nav aria-label="完整版的段落" className="report-screen-only mt-1 mb-4 flex flex-wrap gap-x-4">
              {blocks.map((b) => (
                <button key={b.id} type="button" onClick={() => jump(b.id)} className={btn('link', 'sm')}>
                  {b.title}
                </button>
              ))}
            </nav>
            {blocks.map((b) => (
              <Block key={b.id} id={b.id} title={b.title} count={b.count} {...(b.open ? { open: true } : {})} {...(b.screen ? { screen: true } : {})}>
                {b.body}
              </Block>
            ))}
          </section>
        </>
      ) : (
        <>
          <p className={calloutCls}>
            <strong className="font-bold">這個單元的重點還沒寫好。</strong>
            {more.exams.length > 0 ? '你可以先做下面的歷屆題。' : '寫好之後會直接出現在這一頁。'}
          </p>
          <div className="mt-6">
            {blocks.filter((b) => b.id !== 'tests' || unit.items > 0).map((b) => (
              <Block key={b.id} id={b.id} title={b.title} count={b.count} open>
                {b.body}
              </Block>
            ))}
          </div>
          <div className="mt-6">
            <ReviewPlan unitRef={unitRef} unit={unit} writing={more.writing} />
          </div>
        </>
      )}
      <UnitNav subject={subject} at={at} />
      <p className="mt-4 text-meta text-muted">
        {review && CONTENT_NOTE}
        {unit.items > 0 && BANK_NOTE}
      </p>
    </article>
  );
}

export function UnitNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這個單元｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這個單元</h1>
      <p className="mt-2 text-muted">網址可能打錯了，或是單元改了名稱。</p>
      <Link to={REVIEW_PATH} className={btn('primary', 'md', 'mt-5')}>
        看全部單元
      </Link>
    </section>
  );
}

function Resolve() {
  const { subject = '', unit = '' } = useParams();
  const index = use(loadUnitIndex());
  const found = findUnit(index, subject, unit);
  return found ? <UnitContent key={`${subject}/${unit}`} index={index} {...found} /> : <UnitNotFound />;
}

export default function ReviewUnitPage() {
  return (
    <>
      <StudyNotice />
      <Loader label="單元載入中…" tall>
        <Resolve />
      </Loader>
    </>
  );
}
