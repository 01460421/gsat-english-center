/**
 * 數學卷子的成績頁（/math/:paperId/results）：交卷後的自動批改分數、各大題與逐題對錯、官方答對率（有公布時），
 * 以及每題的本站詳解（docs/design/math.md §5、§6）。
 *
 * 成績單把「自動批改分數（選擇＋選填，滿分 88；111 數B 是 90；分科測驗 78）」和「非選擇題」分開：非選擇題不自動給分，
 * 學生看詳解後可以自評（0～配分，存在這台裝置），合計另外列，不混進自動批改分數。拍照 AI 批改是之後的步驟，這裡只有預告。
 */
import { MATH_ITEM_TYPE_LABELS, choiceAnswerText, iterateMathItems, mathCorrectRate, scoreMathPaper, type MathItem } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { BackToUnit } from '../study/BackToUnit';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { calloutCls, resultCardCls } from '../../components/ui/Card';
import { ScrollRegion, numCls, tableCls, tdCls, thCls } from '../../components/ui/Table';
import { DataLoadError, forgetFailedLoads } from '../../data/client';
import { loadMathPaper, mathExamName, mathShortName, type MathPaper } from '../../data/math';
import { useIsDesktop } from '../../lib/media';
import { PaperHints } from '../foundation/hints';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector } from '../exams/AttemptContext';
import type { AttemptStore } from '../exams/attempt';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { finishedOf } from '../exams/redo/pick';
import { hasOwnWork, openRetry } from '../exams/redo/redo';
import { usePastAttempts } from '../exams/redo/history';
import { EarlierAttempts, LastScore, ResultHeading, useClearWarning, type Redo } from '../exams/redo/RedoParts';
import { RETRY_PARAM } from '../exams/redo/useRedo';
import { PastPaperNote } from '../study/PastPaper';
import { autoWrong } from '../study/pastPaper';
import { clearMathAttempt, loadMathAttempt, loadSelfScores, mathSelfKey, redoMathAttempt, resumeMathAttempt, saveSelfScore, type SelfScores } from './attempt';
import { loadKatex } from './katex';
import { multiRule } from './multiRule';
import { fillAnswerLatex } from './components/FillInput';
import { mathItemAnchorId } from './components/MathItem';
import { Tex } from './components/MathText';
import { formatDuration } from './components/PaperToolbar';
import { ClearControl } from './components/ClearControl';
import { MathToolbar } from './components/MathToolbar';
import { SelfAssess } from './components/SelfAssess';
import { MathSourceNote, PaperHeader, PaperSections, ReferenceFormulas, goToMathItem, sectionAnchorId } from './components/PaperParts';
import { SolutionsProvider } from './solutions';
import { listLinkFor, subjectSearch } from './nav';
import './math.css';

function fmt(x: number): string {
  return Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, '');
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

const STATUS = {
  correct: { text: '答對', tone: 'text-ok' },
  partial: { text: '部分', tone: 'text-fg' },
  wrong: { text: '答錯', tone: 'text-bad' },
  unanswered: { text: '未答', tone: 'text-muted' },
} as const;

function YourAnswer({ item }: { item: MathItem }) {
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  if (item.type === 'constructed') return <span className="text-muted">紙上作答</span>;
  if (answer === undefined) return <span className="text-muted">—</span>;
  if (item.type === 'fill' && item.fill) return <Tex tex={fillAnswerLatex(item.fill, typeof answer === 'string' ? [answer] : answer)} />;
  const list = typeof answer === 'string' ? [answer] : answer;
  return <>{list.map((a) => `(${a})`).join('')}</>;
}

function CorrectAnswer({ item }: { item: MathItem }) {
  if (item.type === 'fill' && item.fill) return <Tex tex={item.fill.answer_latex} />;
  if (item.type === 'constructed') return <span className="text-muted">見詳解</span>;
  return <>{choiceAnswerText(item)}</>;
}

function Summary({ paper, selfScores, redo, headingRef }: { paper: MathPaper; selfScores: SelfScores; redo: Redo; headingRef: RefObject<HTMLHeadingElement | null> }) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const mode = useAttemptSelector((s) => s.mode);
  const score = useMemo(() => scoreMathPaper(paper, answers), [paper, answers]);
  const items = useMemo(() => [...iterateMathItems(paper)].map((r) => r.item), [paper]);
  const constructed = items.filter((i) => i.type === 'constructed');
  const selfDone = constructed.filter((i) => selfScores[i.label] !== undefined);
  const selfTotal = selfDone.reduce((n, i) => n + (selfScores[i.label] ?? 0), 0);
  const hasStats = items.some((i) => mathCorrectRate(i) !== null);
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="border-t border-line pt-6 lg:border-t-0 lg:pt-0">
      <div className={resultCardCls}>
      <ResultHeading id={titleId} headingRef={headingRef} redo={redo} />
      {reason === 'timeout' && <p className="mt-1 font-medium text-bad">時間到，已自動交卷。</p>}
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12">
        <div className="col-span-2">
          <p className="text-meta text-muted">自動批改（選擇＋選填）</p>
          <p className="text-hero-lg tabular-nums">
            {fmt(score.earned)}
            <span className="text-lg font-normal text-muted">／{fmt(score.autoMax)}</span>
          </p>
          {score.autoMax > 0 && <p className="text-meta text-muted">得分率 {pct(score.earned / score.autoMax)}</p>}
        </div>
        {score.manualMax > 0 && (
          <div>
            <p className="text-meta text-muted">非選擇題（自評）</p>
            <p className="text-2xl font-semibold tabular-nums">
              {selfDone.length > 0 ? fmt(selfTotal) : '—'}
              <span className="text-base font-normal text-muted">／{fmt(score.manualMax)}</span>
            </p>
            <p className="text-meta text-muted">{selfDone.length < constructed.length ? `對照詳解自評（已評 ${selfDone.length}／${constructed.length} 題）` : '已全部自評'}</p>
          </div>
        )}
        <div>
          <p className="text-meta text-muted">用時</p>
          <p className="text-2xl font-semibold">{formatDuration(elapsed)}</p>
          <p className="text-meta text-muted">{mode === 'exam' && limit !== null ? `限時 ${Math.round(limit / 60)} 分鐘` : '練習模式'}</p>
        </div>
        <div>
          <p className="text-meta text-muted">已作答（選擇＋選填）</p>
          <p className="text-2xl font-semibold tabular-nums">
            {score.answeredCount}／{score.autoCount}
          </p>
        </div>
      </div>
      </div>
      <EarlierAttempts redo={redo} />
      {selfDone.length > 0 && score.manualMax > 0 && (
        <p className="mt-4">
          合計（含自評）：<strong className="tabular-nums">{fmt(score.earned + selfTotal)}</strong>／{fmt(score.autoMax + score.manualMax)} 分（自評部分僅供參考）
        </p>
      )}

      <ScrollRegion label="各大題得分" className="mt-6">
        <table className={tableCls}>
          <caption className="sr-only">各大題得分</caption>
          <thead>
            <tr>
              <th scope="col" className={thCls}>大題</th>
              <th scope="col" className={`${thCls} ${numCls}`}>答對</th>
              <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
            </tr>
          </thead>
          <tbody>
            {score.sections.map((s) => (
              <tr key={s.sectionId}>
                <th scope="row" className={`${tdCls} font-normal`}>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(sectionAnchorId(s.sectionId));
                      el?.scrollIntoView({ block: 'start' });
                      el?.focus({ preventScroll: true });
                    }}
                    className="inline-flex min-h-11 items-center text-left text-primary underline lg:min-h-0"
                  >
                    {s.title.replace(/（.*?）/, '')}
                  </button>
                </th>
                <td className={`${tdCls} ${numCls}`}>{s.autoCount > 0 ? `${s.correctCount}／${s.autoCount}` : '—'}</td>
                <td className={`${tdCls} ${numCls}`}>
                  <span className="whitespace-nowrap">
                    {fmt(s.earned)}／{fmt(s.autoMax)}
                  </span>
                  {/* 手機上這句另起一行，數字欄才不會被擠成一個字一行。 */}
                  {s.manualMax > 0 && <span className="block text-meta text-muted sm:inline">（另 {fmt(s.manualMax)} 分非選擇題自評）</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>

      <PaperHints
        paper={paper.id}
        wrong={items
          .filter((i) => {
            const o = score.items[i.label];
            return o?.kind === 'auto' && (o.status === 'wrong' || o.status === 'partial');
          })
          .map((i) => i.label)}
      />

      <h3 className="mt-8 text-card font-bold">逐題結果</h3>
      <ScrollRegion label="逐題結果" className="mt-2">
        <table className={`${tableCls} [&_tbody_td]:py-1 [&_tbody_td]:align-middle [&_tbody_th]:align-middle`}>
          <caption className="sr-only">逐題結果</caption>
          <thead>
            <tr>
              <th scope="col" className={thCls}>題號</th>
              <th scope="col" className={thCls}>題型</th>
              <th scope="col" className={thCls}>結果</th>
              <th scope="col" className={thCls}>你的答案</th>
              <th scope="col" className={thCls}>正確答案</th>
              <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
              {hasStats && <th scope="col" className={`${thCls} ${numCls}`}>全國答對率</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const o = score.items[item.label];
              return (
                <tr key={item.label}>
                  <th scope="row" className={`${tdCls} py-0 font-normal`}>
                    <a
                      href={`#${mathItemAnchorId(item.label)}`}
                      onClick={(e) => {
                        e.preventDefault();
                        goToMathItem(item.label);
                      }}
                      className="inline-flex min-h-11 min-w-11 items-center text-primary underline lg:min-h-10"
                    >
                      {item.label}
                    </a>
                  </th>
                  <td className={`${tdCls} whitespace-nowrap`}>{MATH_ITEM_TYPE_LABELS[item.type].replace('題', '')}</td>
                  <td className={`${tdCls} font-semibold whitespace-nowrap ${o?.kind === 'auto' ? STATUS[o.status].tone : 'text-muted'}`}>
                    {o?.kind === 'auto' ? STATUS[o.status].text : selfScores[item.label] !== undefined ? '已自評' : '自評'}
                  </td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <YourAnswer item={item} />
                  </td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <CorrectAnswer item={item} />
                  </td>
                  <td className={`${tdCls} ${numCls}`}>
                    {o?.kind === 'auto' ? `${fmt(o.earned)}／${fmt(o.max)}` : `${selfScores[item.label] !== undefined ? fmt(selfScores[item.label] ?? 0) : '—'}／${fmt(item.points)}`}
                  </td>
                  {hasStats && (
                    <td className={`${tdCls} ${numCls}`}>{mathCorrectRate(item) !== null ? pct(mathCorrectRate(item) ?? 0) : '—'}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollRegion>
      <ul className="mt-4 ml-5 list-disc space-y-1 text-meta text-muted">
        <li>依題本封面的計分方式：單選答對得全分；{multiRule(paper)}；選填每格全對才給分。</li>
        <li>{hasStats ? '全國答對率取自官方統計（多選題是得分率；非選擇題官方沒有公布）。' : '這份卷子的官方答對率尚未整理進來。'}每題的本站詳解在下方，往下捲動即可檢討。</li>
      </ul>
    </section>
  );
}

const NOOP = () => undefined;

function Results({ paper, store }: { paper: MathPaper; store: AttemptStore }) {
  const navigate = useNavigate();
  const [selfScores, setSelfScores] = useState<SelfScores>(() => loadSelfScores(paper.id));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isDesktop = useIsDesktop();
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  const setSelf = (label: string, v: number | undefined) => {
    setSelfScores(saveSelfScore(paper.id, label, v, selfScores));
  };
  const { search } = useLocation();
  const finished = useMemo(() => {
    const score = scoreMathPaper(paper, store.getState().answers);
    return finishedOf(score, score.items, store.getState());
  }, [paper, store]);
  const start = store.getState().startedAt;
  // 取代這一頁：成績已經搬走，按上一頁回到這裡只會看到「還沒有交卷」。
  const startOver = () => navigate(`/math/${paper.id}${search}`, { replace: true, state: { restarted: true } });
  const redo: Redo = {
    paper: paper.id,
    start,
    finished,
    hasOwnWork: () => hasOwnWork(store.getState().answers, scoreMathPaper(paper, store.getState().answers).items, mathSelfKey(paper.id)),
    onRedo: () => {
      // 別的分頁已經重新開始時，卷子頁會接到那一次。
      if (redoMathAttempt(store.getState(), finished) === 'full') return false;
      startOver();
      return true;
    },
    onRetry: () => {
      openRetry(paper.id, start);
      const params = new URLSearchParams(search);
      params.set(RETRY_PARAM, '1');
      navigate(`/math/${paper.id}?${params}`);
    },
  };
  const clearWarning = useClearWarning(redo);
  const restart = () => {
    // 別的分頁已經重新開始時不會刪那一次，卷子頁會接到它。
    clearMathAttempt(paper.id, store.getState());
    startOver();
  };
  return (
    <AttemptContext value={store}>
      <div className="space-y-8">
        {/* 桌機：和社會、自然一樣，工具列與題號留在成績上面，可以直接跳到某一題的檢討。 */}
        {isDesktop && <MathToolbar paper={paper} onSubmitted={NOOP} />}
        <Summary paper={paper} selfScores={selfScores} redo={redo} headingRef={headingRef} />
        <PastPaperNote paper={paper.id} wrong={() => autoWrong(scoreMathPaper(paper, store.getState().answers).items, store.getState())} />
        <div className={`${buttonRowCls} gap-x-4`}>
          <Link to={`/math${subjectSearch(paper)}`} className={btn('secondary', 'sm')}>
            回到卷子列表
          </Link>
          <ClearControl onClear={restart} label="清除作答，重新開始" question={`確定要清除這份卷子的作答與成績嗎？${clearWarning}清除後無法復原。`} />
        </div>
        <ReferenceFormulas paper={paper} />
        <SolutionsProvider paperId={paper.id}>
          <PaperSections
            paper={paper}
            renderSelfAssess={(item) =>
              item.type === 'constructed' ? <SelfAssess item={item} value={selfScores[item.label]} onChange={(v) => setSelf(item.label, v)} /> : null
            }
          />
        </SolutionsProvider>
        <MathSourceNote paper={paper} />
      </div>
    </AttemptContext>
  );
}

const noStore = () => () => undefined;

function ResultsLoader({ promise }: { promise: Promise<MathPaper> }) {
  // 桌機的標題和作答中、和社會、自然的成績一樣短。
  const isDesktop = useIsDesktop();
  const paper = use(promise);
  use(loadKatex());
  const [store] = useState(() => {
    const saved = loadMathAttempt(paper.id);
    return saved && saved.submittedAt !== null ? resumeMathAttempt(saved) : null;
  });
  const past = usePastAttempts(paper.id).length > 0;
  // 別的分頁清除重來後，這裡不能拿還沒交卷的作答來算成績。
  const submitted = useSyncExternalStore(store?.subscribe ?? noStore, () => store !== null && store.getState().submittedAt !== null);
  return (
    <>
      <title>{`${mathShortName(paper)} 成績與詳解｜${mathExamName(paper)}｜${APP_NAME}`}</title>
      <PaperHeader paper={paper} subtitle="成績與詳解" compact={isDesktop} />
      {store && submitted ? (
        <Results paper={paper} store={store} />
      ) : (
        <section className={`${calloutCls} lg:p-6`}>
          <h2 className="text-section font-bold">{past ? '這一次還沒有交卷' : '還沒有交卷'}</h2>
          <LastScore paper={paper.id} />
          <p className="mt-1 text-muted">{past ? '' : '這台裝置沒有這份卷子的交卷紀錄。'}作答並交卷後，成績、逐題對錯與詳解會出現在這裡。</p>
          <Link to={`/math/${paper.id}`} className={btn('primary', 'md', 'mt-4')}>
            開始作答
          </Link>
        </section>
      )}
    </>
  );
}

export default function MathResultsPage() {
  const { paperId = '' } = useParams();
  const { search } = useLocation();
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => loadMathPaper(paperId), [paperId, retry]);
  return (
    <article>
      <BackToUnit />
      <Link to={`/math/${paperId}${search}`} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        回到卷子
      </Link>
      <DataErrorBoundary
        key={`${paperId}:${retry}`}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
        renderError={(error) =>
          error instanceof DataLoadError && error.kind === 'not_found' ? (
            <section className="py-6 lg:pt-0">
              <title>{`找不到這份卷子｜${APP_NAME}`}</title>
              <h1 className="text-title">找不到這份卷子</h1>
              <Link to={`/math${listLinkFor(paperId).search}`} className={btn('primary', 'md', 'mt-5')}>
                回到{listLinkFor(paperId).name}
              </Link>
            </section>
          ) : null
        }
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-dvh py-10 text-center text-muted">
              成績載入中…
            </p>
          }
        >
          <ResultsLoader promise={promise} />
        </Suspense>
      </DataErrorBoundary>
    </article>
  );
}
