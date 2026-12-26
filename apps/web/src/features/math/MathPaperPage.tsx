/**
 * 數學卷子的作答頁（/math/:paperId）：載入卷子 → 開始畫面（練習模式／考試模式）→ 作答 → 交卷後到成績頁（/math/:paperId/results）。
 *
 * 和英文歷屆試題同樣的流程與本機續作（features/math/attempt.ts）：
 *   練習模式  不限時；每題可以「看答案與詳解」（看了就鎖住這一題），也可以整份交卷看成績。
 *   考試模式  依題本時間倒數（學測 100 分鐘、分科測驗 80 分鐘），交卷後才顯示答案與分數；時間到自動交卷。
 * KaTeX 在進頁面時就開始下載（和卷子 JSON 同時），第一次畫公式時不必再等。
 */
import { scoreMathPaper } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useCallback, useEffect, useMemo, useState } from 'react';
import { BackToUnit } from '../study/BackToUnit';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Alert } from '../../components/ui/Alert';
import { Rows, Section, calloutCls } from '../../components/ui/Card';
import { DataLoadError, forgetFailedLoads } from '../../data/client';
import { loadMathPaper, mathExamName, mathShortName, type MathPaper } from '../../data/math';
import { useContentWidth } from '../../lib/contentWidth';
import { JumpNote } from '../foundation/hints';
import { APP_NAME } from '../../modules';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { AttemptContext, useAttemptSelector } from '../exams/AttemptContext';
import { hasProgress, type AttemptMode, type AttemptStore } from '../exams/attempt';
import type { Finished } from '../exams/redo/history';
import { LastScore, REDO_NOTE, RedoButton, useClearWarning, type Redo } from '../exams/redo/RedoParts';
import { RETRY_PARAM, useRedo } from '../exams/redo/useRedo';
import { switchView } from '../exams/startView';
import { PastPaper } from '../study/PastPaper';
import { MathRetry } from './MathRetry';
import { clearMathAttempt, loadMathAttempt, mathSelfKey, redoMathAttempt, resumeMathAttempt, startMathAttempt } from './attempt';
import { loadKatex } from './katex';
import { MathToolbar } from './components/MathToolbar';
import { ClearControl } from './components/ClearControl';
import { MathSourceNote, PaperHeader, PaperSections, ReferenceFormulas } from './components/PaperParts';
import { SetupPanel } from './components/SetupPanel';
import { multiRule } from './multiRule';
import { listLinkFor, listSearchFrom } from './nav';
import { SolutionsProvider } from './solutions';
import './math.css';

/** 卷子結構與計分方式（開始畫面）。 */
function Structure({ paper }: { paper: MathPaper }) {
  const old = paper.era === '舊課綱';
  const multi = paper.sections.find((s) => s.type === 'multi')?.groups[0]?.items[0];
  const multiPoints = multi?.points ?? 5;
  const hasConstructed = paper.sections.some((s) => s.groups.some((g) => g.items.some((i) => i.type === 'constructed')));
  return (
    <Section title="卷子結構">
      <Rows className="max-w-xl lg:max-w-none">
        {paper.sections.map((s) => {
          const n = s.groups.reduce((acc, g) => acc + g.items.length, 0);
          return (
            <li key={s.id} className="flex justify-between gap-3 py-2">
              <span>{s.title.replace(/（.*?）/, '')}</span>
              <span className="shrink-0 text-muted tabular-nums">
                {n} 題・{s.points_total} 分
              </span>
            </li>
          );
        })}
      </Rows>
      <h3 className="mt-6 text-card font-bold">計分方式（依題本封面）</h3>
      <ul className="mt-2 ml-5 list-disc space-y-1.5">
        <li>單選題：答對得該題分數；答錯、未作答或劃記多於一個選項以零分計。</li>
        {old ? (
          <li>多選題：每個選項獨立判定；{multiRule(paper).replace('多選', '')}。</li>
        ) : (
          <li>多選題：每個選項獨立判定；全對得全部分數，答錯 k 個選項得 (n − 2k)/n 的分數（5 個選項時錯 1 個得 3/5、錯 2 個得 1/5{multiPoints !== 5 && `；每題 ${multiPoints} 分就是 ${(multiPoints * 3) / 5} 分、${multiPoints / 5} 分`}），低於零分或全未作答以零分計。</li>
        )}
        <li>
          選填題：每一格都答對才給分，答錯不倒扣。作答方式仿答題卷：每一格點選 0–9、−、±。
          {old && '格子照題本標示答案卡的列號（圈號）。'}
        </li>
        {hasConstructed && <li>非選擇題：請在紙上作答，交卷後對照本站詳解自評（不列入自動批改分數）。拍照 AI 批改即將推出。</li>}
      </ul>
    </Section>
  );
}

function PaperNotFound({ paperId }: { paperId: string }) {
  const list = listLinkFor(paperId);
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份卷子｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這份卷子</h1>
      <p className="mt-2 text-muted">網址裡的卷子代號可能打錯了，或是這份卷子已經改名。</p>
      <Link to={`/math${list.search}`} className={btn('primary', 'md', 'mt-5')}>
        回到{list.name}
      </Link>
    </section>
  );
}

function Loading({ paperId }: { paperId: string }) {
  const { name } = listLinkFor(paperId);
  return (
    <div className="min-h-dvh py-10 text-center">
      <title>{`${name}｜${APP_NAME}`}</title>
      <h1 className="sr-only">{name}</h1>
      <p role="status" className="text-muted">
        卷子載入中…
      </p>
    </div>
  );
}

function ActiveSession({ paper, store, resumed, redo, onClear }: { paper: MathPaper; store: AttemptStore; resumed: boolean; redo: Redo | null; onClear: () => void }) {
  const navigate = useNavigate();
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const mode = useAttemptSelector((s) => s.mode);
  const answeredCount = useAttemptSelector((s) => Object.keys(s.answers).length);
  const persisted = useAttemptSelector(() => store.persisted);
  // 作答中一題接一題（reading）；開始畫面與成績和列表同寬。
  useContentWidth(submitted ? 'standard' : 'reading');
  // ?u= 是從哪個單元來的，到成績頁還要用。
  const { search } = useLocation();
  const goResults = useCallback(() => navigate(`/math/${paper.id}/results${search}`), [navigate, paper.id, search]);
  const clearWarning = useClearWarning(redo);
  return (
    <div className="space-y-6">
      {resumed && !submitted && (
        <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span>
            已接續上次的作答進度（{mode === 'exam' ? '考試模式' : '練習模式'}，已答 {answeredCount} 題）。
          </span>
          <ClearControl onClear={onClear} label="清除重來" />
        </p>
      )}
      {!persisted && (
        <Alert tone="error" role="status">
          這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
        </Alert>
      )}
      <MathToolbar paper={paper} onSubmitted={goResults} />
      {submitted && redo && (
        <div className={calloutCls}>
          <p className="font-semibold">這份卷子已經交卷。</p>
          <p className="text-meta text-muted">{REDO_NOTE}</p>
          <RedoButton redo={redo} variant="secondary">
            {(button, below) => (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link to={`/math/${paper.id}/results${search}`} className={btn('primary', 'sm')}>
                    看成績與詳解
                  </Link>
                  {button}
                </div>
                {below}
              </>
            )}
          </RedoButton>
          <ClearControl onClear={onClear} label="清除作答，重新開始" question={`確定要清除這份卷子的作答與成績嗎？${clearWarning}`} />
        </div>
      )}
      <PastPaper paper={paper.id} score={(answers) => scoreMathPaper(paper, answers).items} />
      <div className="space-y-8">
        <ReferenceFormulas paper={paper} />
        <SolutionsProvider paperId={paper.id}>
          <PaperSections paper={paper} />
        </SolutionsProvider>
        {!submitted && (
          <div className="flex justify-end lg:justify-start">
            <ClearControl onClear={onClear} />
          </div>
        )}
      </div>
      <MathSourceNote paper={paper} />
    </div>
  );
}

/** 成績頁按「只重寫錯的題」時換成那幾題，做完回到成績頁。 */
function SessionBody({ onRedo, ...props }: Omit<Parameters<typeof ActiveSession>[0], 'redo'> & { onRedo: (finished: Finished) => boolean }) {
  const { paper } = props;
  const navigate = useNavigate();
  const { search } = useLocation();
  const { redo, retry } = useRedo({ paper: paper.id, source: paper, grade: (answers) => scoreMathPaper(paper, answers), selfKey: mathSelfKey(paper.id), onRedo });
  if (!retry) return <ActiveSession {...props} redo={redo} />;
  const back = new URLSearchParams(search);
  back.delete(RETRY_PARAM);
  const rest = back.toString();
  return <MathRetry paper={paper} labels={retry.labels} onExit={() => navigate(`/math/${paper.id}/results${rest && `?${rest}`}`, { replace: true })} />;
}

function PaperSession({ paper }: { paper: MathPaper }) {
  // 從成績頁按「再寫一次」或「清除作答」過來：從標題開始（其他科在同一頁，由 switchView 做）。
  const { state } = useLocation();
  const restarted = (state as { restarted?: boolean } | null)?.restarted === true;
  useEffect(() => {
    if (restarted) switchView(() => undefined);
  }, [restarted]);
  const [session, setSession] = useState<{ store: AttemptStore | null; resumed: boolean; round: number }>(() => {
    const saved = loadMathAttempt(paper.id);
    return { store: saved ? resumeMathAttempt(saved) : null, resumed: saved !== null, round: 0 };
  });
  const start = (mode: AttemptMode, limit: number | null) => {
    const store = startMathAttempt(paper.id, mode, limit);
    switchView(() => setSession((s) => ({ store, resumed: hasProgress(store.getState()), round: s.round })));
  };
  /** cleared：這裡的已經清掉。別的分頁已經重新開始時，清掉的只有這裡的舊畫面，接到那一次。 */
  const restart = (cleared: boolean) => {
    const other = cleared ? null : loadMathAttempt(paper.id);
    switchView(() => setSession((s) => ({ store: other && resumeMathAttempt(other), resumed: other !== null, round: s.round + 1 })));
  };
  const clear = () => restart(clearMathAttempt(paper.id, session.store?.getState()));
  const redo = (finished: Finished): boolean => {
    const result = session.store ? redoMathAttempt(session.store.getState(), finished) : 'full';
    if (result !== 'full') restart(result === 'cleared');
    return result !== 'full';
  };
  const title = <title>{`${mathShortName(paper)}｜${mathExamName(paper)}｜${APP_NAME}`}</title>;
  if (!session.store) {
    return (
      <div className="space-y-8">
        {title}
        <PaperHeader paper={paper} />
        <JumpNote />
        <LastScore paper={paper.id} />
        <SetupPanel
          timeMinutes={paper.time_minutes}
          hints={{
            practice: '不限時間；每題作答後可以看答案與本站詳解（看了就不能改），也可以整份交卷看成績。',
            exam: `倒數計時（預設 ${paper.time_minutes} 分鐘，與當年考試相同），交卷後才顯示答案、分數與詳解；時間到自動交卷。`,
          }}
          onStart={start}
        />
        <Structure paper={paper} />
        <MathSourceNote paper={paper} />
      </div>
    );
  }
  return (
    <AttemptContext value={session.store}>
      {title}
      <PaperHeader paper={paper} compact />
      <SessionBody key={session.round} paper={paper} store={session.store} resumed={session.resumed} onClear={clear} onRedo={redo} />
    </AttemptContext>
  );
}

function PaperLoader({ promise }: { promise: Promise<MathPaper> }) {
  const paper = use(promise);
  // 公式要等 KaTeX 下載完才畫（MathText 也會等，這裡先等，整份卷子一次出現）。
  use(loadKatex());
  return <PaperSession key={paper.id} paper={paper} />;
}

export default function MathPaperPage() {
  const { paperId = '' } = useParams();
  const location = useLocation();
  const list = listLinkFor(paperId);
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => loadMathPaper(paperId), [paperId, retry]);
  useEffect(() => {
    // 和卷子 JSON 同時開始下載 KaTeX（失敗時由 PaperLoader 的 use() 交給錯誤邊界）。
    loadKatex().catch(() => undefined);
  }, [retry]);
  const handleRetry = () => {
    forgetFailedLoads();
    setRetry((n) => n + 1);
  };
  return (
    <article>
      <BackToUnit />
      <Link to={`/math${listSearchFrom(location.state) || list.search}`} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {list.name}列表
      </Link>
      <DataErrorBoundary
        key={`${paperId}:${retry}`}
        onRetry={handleRetry}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <PaperNotFound paperId={paperId} /> : null)}
      >
        <Suspense fallback={<Loading paperId={paperId} />}>
          <PaperLoader promise={promise} />
        </Suspense>
      </DataErrorBoundary>
    </article>
  );
}
