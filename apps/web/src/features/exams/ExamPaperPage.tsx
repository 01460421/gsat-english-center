/**
 * 作答頁（/exams/:examId）：載入考卷 → 開始畫面（選模式）→ 作答 → 交卷結果與逐題檢討。
 *
 * 作答紀錄在 localStorage（attempt.ts）：進來時有紀錄就直接接續，沒有才顯示開始畫面。
 */
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackToUnit } from '../study/BackToUnit';
import { Link, useLocation, useParams } from 'react-router';
import { DataLoadError, forgetFailedLoads } from '../../data/client';
import { examShortName, loadExam, type Exam } from '../../data/exams';
import { useContentWidth } from '../../lib/contentWidth';
import { useIsDesktop } from '../../lib/media';
import { useTimedSession } from '../../lib/timedSession';
import { APP_NAME } from '../../modules';
import { ExamPdfDownload } from '../pdf/ExamPdfDownload';
import { officialAskExtras, recordOutcomesOnce } from '../assistant/entries';
import { examOutcomes, isAssistableQuestion } from '../assistant/outcomeBuilders';
import { useAssistantEnabled } from '../assistant/lib/useAssistantEnabled';
import { foundationOpen } from '../study/open';
import { PastPaper } from '../study/PastPaper';
import { useChatOpen } from '../chat/lib/access';
import { examTeachRefs, withChatAsk } from '../chat/teach/chatAsk';
import { ItemHint, JumpNote } from '../foundation/hints';
import { AttemptContext, useAttemptSelector } from './AttemptContext';
import { AttemptStore, clearAttempt, examAttemptPersistence, hasProgress, loadAttempt, type AttemptMode } from './attempt';
import { ExamRetry } from './ExamRetry';
import type { Finished } from './redo/history';
import { redoStored } from './redo/redo';
import { LastScore, type Redo } from './redo/RedoParts';
import { useRedo } from './redo/useRedo';
import { switchView } from './startView';
import { ExamContext } from './ExamContext';
import { QuestionExtrasContext, type QuestionExtras } from './QuestionExtras';
import { isNewSystem } from './labels';
import { isMissed, scoreExam } from './scoring';
import { compactTitleCls } from './components/AttemptBar';
import { DataErrorBoundary } from './components/DataErrorBoundary';
import { ExamToolbar } from './components/ExamToolbar';
import { ExamPaper, SectionNav } from './components/Paper';
import { SiteSolution } from './components/SiteSolution';
import { ExamSourceNote, ResultSummary, SectionStructure, SetupPanel } from './components/SessionPanels';
import { btn } from '../../components/ui/buttons';
import { Badge } from '../../components/ui/Badge';
import { Section } from '../../components/ui/Card';

/** 列表頁把篩選條件（?kind=…&year=…）放在 location.state，「回到列表」時帶回去。 */
function listSearchFrom(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('listSearch' in state)) return '';
  const search = (state as { listSearch: unknown }).listSearch;
  return typeof search === 'string' && search.startsWith('?') ? search : '';
}

function documentTitleFor(exam: Pick<Exam, 'exam' | 'year' | 'session' | 'target'>): string {
  return `${examShortName(exam)}｜歷屆試題｜${APP_NAME}`;
}

/** compact：作答中只留考卷名稱一行，第一題才看得到。 */
function ExamHeader({ exam, compact = false }: { exam: Exam; compact?: boolean }) {
  const count = exam.sections.reduce((acc, s) => acc + s.groups.reduce((n, g) => n + g.questions.length, 0), 0);
  const isNew = isNewSystem(exam);
  return (
    <header className={compact ? 'mb-2 lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-3' : 'mb-6'}>
      <title>{documentTitleFor(exam)}</title>
      <h1 className={compact ? compactTitleCls : 'text-title lg:text-title-lg'}>{exam.title}</h1>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-meta text-muted">
        <span>
          <span className={compact ? 'lg:hidden' : ''}>{examShortName(exam)}・</span>
          {exam.time_minutes !== null ? `${exam.time_minutes} 分鐘・` : ''}滿分 {exam.full_score} 分・{count} 題
        </span>
        {isNew && <Badge>新制</Badge>}
        {exam.session === 'makeup' && <Badge>補考</Badge>}
      </p>
    </header>
  );
}

/**
 * 清除作答紀錄：先在原地確認一次，避免手滑把寫了一小時的考卷清掉。
 * 桌機（≥ lg）打開確認時焦點在「取消」、取消後回到原本的按鈕：連按兩次 Enter 不會清掉（docs/design/desktop-polish.md §4.7）。
 * 手機維持原本的行為（焦點在「確定清除」）。
 */
function ClearControl({ onClear, label = '清除作答紀錄' }: { onClear: () => void; label?: string }) {
  const isDesktop = useIsDesktop();
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (confirming) (isDesktop ? cancelRef : confirmRef).current?.focus();
    else if (restoreFocus.current) triggerRef.current?.focus();
    restoreFocus.current = false;
    // 只在打開、關上的那一刻移焦點（isDesktop 改變時不搶焦點）。
  }, [confirming]);
  if (!confirming) {
    return (
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setConfirming(true)}
        className={btn('link', 'sm')}
      >
        {label}
      </button>
    );
  }
  return (
    <span
      role="group"
      aria-label="確認清除"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isDesktop) {
          restoreFocus.current = true;
          setConfirming(false);
        }
      }}
      className="inline-flex flex-wrap items-center gap-2 text-sm"
    >
      <span>確定要清除這份考卷的作答與計時嗎？</span>
      <button ref={confirmRef} type="button" onClick={onClear} className={btn('danger', 'sm')}>
        確定清除
      </button>
      <button
        ref={cancelRef}
        type="button"
        onClick={() => {
          restoreFocus.current = isDesktop;
          setConfirming(false);
        }}
        className={btn('secondary', 'sm')}
      >
        取消
      </button>
    </span>
  );
}

/**
 * 計時中離開確認（docs/design/desktop-polish.md §4.7；Layout 只在 ≥ lg 攔）：考試模式、還沒交卷時登記剩餘時間。
 * 歷屆試題的計時在離開頁面時暫停（SetupPanel 的說明），確認框照實說。
 */
function useExamLeaveGuard(store: AttemptStore) {
  const timed = useAttemptSelector((s) => s.mode === 'exam' && s.submittedAt === null && s.timeLimitSec !== null);
  useTimedSession(
    timed,
    () => {
      const s = store.getState();
      return s.timeLimitSec === null || s.submittedAt !== null ? null : Math.max(0, s.timeLimitSec - s.elapsedSec);
    },
    '離開這一頁計時會暫停，回來可以接著寫。',
  );
}

/**
 * 學習助手（docs/design/learning-assistant.md §1.4、§5.4）：
 *   - 交卷（考試模式）或練習模式每一題都看過答案時，寫一次本機作答紀錄（同一次作答不重複寫）；
 *   - 開關打開時每題回饋下方才有「問學習助手」「這題有疑問？」。同一個地方也放本站詳解（SiteSolution）與基礎能力的提示，三樣都沒有時 context 是 null。
 */
function useAssistOutcomes(exam: Exam, store: AttemptStore) {
  const submittedAt = useAttemptSelector((s) => s.submittedAt);
  const mode = useAttemptSelector((s) => s.mode);
  const revealedCount = useAttemptSelector((s) => s.revealed.length);
  useEffect(() => {
    const state = store.getState();
    if (state.submittedAt !== null) {
      const at = Date.parse(state.submittedAt);
      recordOutcomesOnce('exam', { r: exam.id }, at, () => examOutcomes(exam, state.answers, { s: 'exam', revealed: new Set(state.revealed), at }));
      return;
    }
    if (state.mode !== 'practice') return;
    const labels = exam.sections.flatMap((sec) => sec.groups.flatMap((g) => g.questions.filter(isAssistableQuestion).map((q) => q.label)));
    const revealed = new Set(state.revealed);
    if (labels.length === 0 || !labels.every((l) => revealed.has(l))) return;
    const at = Date.parse(state.startedAt);
    recordOutcomesOnce('exam', { r: exam.id }, at, () => examOutcomes(exam, state.answers, { s: 'exam', revealed, at }));
  }, [exam, store, submittedAt, mode, revealedCount]);
}

function AssistExtras({ exam, children }: { exam: Exam; children: ReactNode }) {
  const enabled = useAssistantEnabled();
  // 「用聊天問這題」（docs/design/chat-teaching.md §3）：和學習助手各看各的開關。
  const chat = useChatOpen();
  const extras = useMemo<QuestionExtras | null>(() => {
    const ask = enabled ? officialAskExtras((label) => ({ src: 'exam', exam: exam.id, labels: [label] })) : null;
    const base = chat ? withChatAsk(ask ?? {}, examTeachRefs(exam)) : ask;
    const hints = foundationOpen();
    if (!base && !hints && !exam.site_solutions) return null;
    return {
      ...base,
      renderAfterFeedback: (q, answer) => (
        <>
          <SiteSolution exam={exam} q={q} answer={answer} />
          {base?.renderAfterFeedback?.(q, answer)}
          {hints && isMissed(q, answer) && <ItemHint paper={exam.id} label={q.label} anchor={`q-${q.label}`} />}
        </>
      ),
    };
  }, [enabled, chat, exam]);
  // 一律包同一個提供者（關著時 value 是 null，和沒有提供者一樣）：開關要等 /api/features、/api/me 回來才確定，
  // 換元素類型會讓整份考卷重新掛載，正在作答的學生會丟掉焦點與輸入中的字。
  return <QuestionExtrasContext value={extras}>{children}</QuestionExtrasContext>;
}

function ActiveSession({ exam, store, resumed, redo, onClear }: { exam: Exam; store: AttemptStore; resumed: boolean; redo: Redo | null; onClear: () => void }) {
  const submittedAt = useAttemptSelector((s) => s.submittedAt);
  const mode = useAttemptSelector((s) => s.mode);
  const answeredCount = useAttemptSelector((s) => Object.keys(s.answers).length);
  // 作答與檢討左右對照（選文｜題目），用寬的版面；開始畫面和列表同寬。
  useContentWidth('wide');
  useAssistOutcomes(exam, store);
  useExamLeaveGuard(store);
  // store.persisted 在每次寫入後更新；放進 selector，寫入失敗時這裡會跟著重繪顯示提示。
  const persisted = useAttemptSelector(() => store.persisted);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const previous = useRef(submittedAt);

  // 剛交卷：捲回頂端看成績，焦點移到「交卷結果」標題，螢幕閱讀器會從這裡開始唸。
  useEffect(() => {
    if (previous.current === null && submittedAt !== null) {
      window.scrollTo({ top: 0 });
      resultHeadingRef.current?.focus({ preventScroll: true });
    }
    previous.current = submittedAt;
  }, [submittedAt]);

  return (
    <div className="space-y-5">
      {resumed && submittedAt === null && (
        <p className="flex flex-wrap items-center gap-x-3 rounded-control bg-surface-2 px-4 py-1 text-meta">
          <span>
            已接續上次的作答進度（{mode === 'exam' ? '考試模式' : '練習模式'}，已答 {answeredCount} 題）。
          </span>
          <ClearControl onClear={onClear} label="清除重來" />
        </p>
      )}
      {!persisted && (
        <p role="status" className="rounded-control bg-bad-soft px-4 py-2 text-meta text-bad">
          這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
        </p>
      )}
      <ExamToolbar exam={exam} />
      {redo && <ResultSummary exam={exam} headingRef={resultHeadingRef} redo={redo} onRestart={onClear} />}
      {submittedAt !== null && <ExamPdfDownload exam={exam} defaultIncludeAnswerKey />}
      <PastPaper paper={exam.id} score={(answers) => scoreExam(exam, answers).outcomes} />
      <SectionNav />
      <AssistExtras exam={exam}>
        <ExamPaper />
      </AssistExtras>
      <div className="flex justify-end lg:justify-start">{submittedAt === null && <ClearControl onClear={onClear} />}</div>
      <ExamSourceNote exam={exam} />
    </div>
  );
}

/** 交卷後打開「只重寫錯的題」時換成那幾題。 */
function SessionBody({ onRedo, ...props }: Omit<Parameters<typeof ActiveSession>[0], 'redo'> & { onRedo: (finished: Finished) => boolean }) {
  const { exam } = props;
  const { redo, retry } = useRedo({ paper: exam.id, source: exam, grade: (answers) => scoreExam(exam, answers), onRedo });
  if (!retry) return <ActiveSession {...props} redo={redo} />;
  return (
    <AssistExtras exam={exam}>
      <ExamRetry exam={exam} {...retry} />
    </AssistExtras>
  );
}

function ExamSession({ exam }: { exam: Exam }) {
  const [session, setSession] = useState<{ store: AttemptStore | null; resumed: boolean; round: number }>(() => {
    const saved = loadAttempt(exam.id);
    return { store: saved ? new AttemptStore(saved) : null, resumed: saved !== null, round: 0 };
  });

  const start = (mode: AttemptMode, timeLimitSec: number | null) => {
    const store = AttemptStore.start(exam.id, mode, timeLimitSec);
    switchView(() => setSession((s) => ({ store, resumed: hasProgress(store.getState()), round: s.round })));
  };
  /** cleared：這裡的已經清掉。別的分頁已經重新開始時，清掉的只有這裡的舊畫面，接到那一次。 */
  const restart = (cleared: boolean) => {
    const other = cleared ? null : loadAttempt(exam.id);
    switchView(() => setSession((s) => ({ store: other && new AttemptStore(other), resumed: other !== null, round: s.round + 1 })));
  };
  const clear = () => restart(clearAttempt(exam.id, session.store?.getState()));
  const redo = (finished: Finished): boolean => {
    const result = session.store ? redoStored(examAttemptPersistence, session.store.getState(), finished) : 'full';
    if (result !== 'full') restart(result === 'cleared');
    return result !== 'full';
  };

  if (!session.store) {
    return (
      <div className="space-y-6">
        <ExamHeader exam={exam} />
        <JumpNote />
        <LastScore paper={exam.id} />
        {/* 桌機：左邊選作答方式，右邊大題結構（和模擬考的開考前相同）。 */}
        <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16 lg:space-y-0">
          <SetupPanel exam={exam} onStart={start} />
          <Section title="大題結構" className="lg:border-t-0 lg:pt-0">
            <SectionStructure exam={exam} />
          </Section>
        </div>
        {/* 考試格式 PDF（docs/design/mock-exam-pdf.md）；PDF_DOWNLOAD_ENABLED 為 false 時不顯示。 */}
        <ExamPdfDownload exam={exam} />
        <ExamSourceNote exam={exam} />
      </div>
    );
  }
  return (
    <AttemptContext value={session.store}>
      <ExamHeader exam={exam} compact />
      <SessionBody key={session.round} exam={exam} store={session.store} resumed={session.resumed} onClear={clear} onRedo={redo} />
    </AttemptContext>
  );
}

function ExamLoader({ examPromise }: { examPromise: Promise<Exam> }) {
  const exam = use(examPromise);
  return (
    <ExamContext value={exam}>
      {/* key：換考卷時整個作答狀態重來，不會把上一份的 store 帶過來。 */}
      <ExamSession key={exam.id} exam={exam} />
    </ExamContext>
  );
}

function ExamNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份考卷｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這份考卷</h1>
      <p className="mt-2 text-muted">網址裡的考卷代號可能打錯了，或是這份考卷已經改名。</p>
      <Link to="/exams" className={btn('primary', 'md', 'mt-4')}>
        回到歷屆試題列表
      </Link>
    </section>
  );
}

function Loading() {
  return (
    <div className="min-h-dvh py-10 text-center">
      <title>{`歷屆試題｜${APP_NAME}`}</title>
      <h1 className="sr-only">歷屆試題</h1>
      <p role="status" className="text-muted">
        考卷載入中…
      </p>
    </div>
  );
}

export default function ExamPaperPage() {
  const { examId = '' } = useParams();
  const location = useLocation();
  const [retry, setRetry] = useState(0);
  // 失敗的請求會留在 data/client.ts 的快取裡，同一份考卷每次繪製都拿到同一個 Promise，Suspense 重來時不會重抓；
  // 「再試一次」先 forgetFailedLoads() 再換 retry，才會真的重新下載（理由見 client.ts 檔頭）。
  const examPromise = useMemo(() => loadExam(examId), [examId, retry]);
  const handleRetry = () => {
    forgetFailedLoads();
    setRetry((n) => n + 1);
  };
  return (
    <article>
      <BackToUnit />
      <Link
        to={`/exams${listSearchFrom(location.state)}`}
        className={btn('link', 'sm', 'mb-1 gap-1')}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        歷屆試題列表
      </Link>
      <DataErrorBoundary
        key={`${examId}:${retry}`}
        onRetry={handleRetry}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <ExamNotFound /> : null)}
      >
        <Suspense fallback={<Loading />}>
          <ExamLoader examPromise={examPromise} />
        </Suspense>
      </DataErrorBoundary>
    </article>
  );
}
