/**
 * 模擬考作答頁（/mock/:paperId）：開考前（預估分數、實考模式）→ 作答（100 分鐘倒數、一次一個大題、
 * 工具列的題號與標記、自動存檔）→ 交卷（完成後 replace 到成績單）。設計見 docs/design/mock-exam-pdf.md §6。
 *
 * 進來時這份卷子有作答中的紀錄就直接接續；已經超過期限就以最後存檔的作答交卷（submitReason: 'expired'）。
 * 題目畫面重用歷屆試題的元件（ExamPaper 的 sectionIds、QuestionExtras 的 renderHeadingAccessory 放「標記」），AttemptState 的
 * mode 是 'exam'，題目元件就不顯示「看答案」與全國統計（練習輔助全關）。
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Suspense, lazy, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { forgetFailedLoads } from '../../data/client';
import { loadExam, type Exam } from '../../data/exams';
import { loadScoreScales, scaleForYear, type ScoreScales } from '../../data/scoreScales';
import { useTimedSession } from '../../lib/timedSession';
import { useContentWidth } from '../../lib/contentWidth';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector } from '../exams/AttemptContext';
import { ExamContext } from '../exams/ExamContext';
import { QuestionExtrasContext, type QuestionExtras } from '../exams/QuestionExtras';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { ExamPaper } from '../exams/components/Paper';
import { ExamSourceNote } from '../exams/components/SessionPanels';
import { formatDuration } from '../exams/labels';
import { MockToolbar } from './components/MockToolbar';
import { MarkToggle } from './components/MarkToggle';
import { SectionNavigator } from './components/SectionNavigator';
import { StartScreen, type StartOptions } from './components/StartScreen';
import { SubmitDialog } from './components/SubmitDialog';
import { isBankPaperId } from './bank/paperId';
import { MockSessionContext, useMockConflict, useMockMeta } from './MockSessionContext';
import { AbandonControl, ConflictBanner, FinishButton, focusQuestion, focusSection, useSessionUpkeep } from './sessionParts';
import { paperIndex } from './paperIndex';
import { findMockPaper, type MockPaper } from './papers';
import { computeReport, historyEntryFor } from './report';
import { MockSession } from './session';
import { createRecord, loadActiveRecord, loadRecord, saveRecord, setActiveId, upsertHistory, type MockAttemptRecord, type MockSubmitReason } from './storage';
import { remainingSec } from './timer';
import { alertCls } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';

/** 本站自組卷的卷子頁（代號解析、嚴格載入、換題轉址；docs/design/bank-mock.md §2.2）：只有打開 /mock/bk1-… 時才載入。 */
const BankPaperRoute = lazy(() => import('./bank/BankPaperRoute'));

type Flow =
  | { kind: 'start' }
  | { kind: 'active'; session: MockSession; resumed: boolean }
  /** 打開時已經超過期限：以最後存檔的作答交卷，然後轉到成績單。 */
  | { kind: 'expired'; session: MockSession };

/** 紀錄裡的目前大題不在考卷裡（資料改版）時改回第一個大題。 */
function sanitize(record: MockAttemptRecord, exam: Exam): MockAttemptRecord {
  if (exam.sections.some((s) => s.id === record.activeSectionId)) return record;
  return { ...record, activeSectionId: exam.sections[0]?.id ?? record.activeSectionId };
}

function flowFromStorage(paper: MockPaper, exam: Exam): Flow {
  const record = loadActiveRecord(paper.examId);
  if (!record) return { kind: 'start' };
  const session = new MockSession(sanitize(record, exam));
  return session.isExpired() ? { kind: 'expired', session } : { kind: 'active', session, resumed: true };
}

interface ActiveExamProps {
  exam: Exam;
  paper: MockPaper;
  session: MockSession;
  resumed: boolean;
  onSubmitted: (record: MockAttemptRecord) => void;
  onAbandon: () => void;
  onTakeOver: () => void;
}

/** 先放 context，作答畫面（ActiveExamBody）裡的 useMockMeta／useAttemptSelector 才讀得到這次的 session。 */
function ActiveExam(props: ActiveExamProps) {
  return (
    <MockSessionContext value={props.session}>
      <AttemptContext value={props.session.attempt}>
        <ActiveExamBody {...props} />
      </AttemptContext>
    </MockSessionContext>
  );
}

function ActiveExamBody({ exam, paper, session, resumed, onSubmitted, onAbandon, onTakeOver }: ActiveExamProps) {
  // 作答中左右對照（選文｜題目），用寬的版面；開考前和列表同寬。
  useContentWidth('wide');
  const index = paperIndex(exam);
  const strict = useMockMeta((m) => m.strict);
  const activeSectionId = useMockMeta((m) => m.activeSectionId);
  const conflict = useMockConflict();
  const readOnly = conflict !== null;
  // persisted 在每次寫入後更新；作答與其他欄位的寫入都可能改變它，兩邊都訂閱。
  const persistedByAnswer = useAttemptSelector(() => session.persisted);
  const persistedByMeta = useMockMeta(() => session.persisted);
  const persisted = persistedByAnswer && persistedByMeta;
  const [submitOpen, setSubmitOpen] = useState(false);
  const [pendingFocus, setPendingFocus] = useState<{ kind: 'section' | 'question'; target: string } | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const [resumedAt] = useState(() => (resumed ? remainingSec(session.getMeta(), Date.now()) : null));
  // 計時中離開確認（桌機的側邊欄、頁尾、帳號選單；docs/design/desktop-polish.md §4.7）：模擬考離開之後時間照樣倒數。
  useTimedSession(!readOnly, () => remainingSec(session.getMeta(), Date.now()), '離開之後時間照樣倒數，時間到就以最後存檔的作答交卷。');

  const sectionPos = index.sections.findIndex((s) => s.id === activeSectionId);
  const current = index.sections[sectionPos] ?? index.sections[0];
  const prev = sectionPos > 0 ? index.sections[sectionPos - 1] : undefined;
  const next = sectionPos >= 0 ? index.sections[sectionPos + 1] : undefined;
  const sectionIds = useMemo(() => (current ? [current.id] : []), [current]);

  useSessionUpkeep(session, { resumed, readOnly });

  useEffect(() => {
    if (!pendingFocus) return;
    if (pendingFocus.kind === 'section') focusSection(pendingFocus.target);
    else focusQuestion(paperRef.current, pendingFocus.target, index.sectionOf.get(pendingFocus.target));
    setPendingFocus(null);
  }, [pendingFocus, index]);

  const goSection = (sectionId: string) => {
    session.setActiveSection(sectionId);
    setPendingFocus({ kind: 'section', target: sectionId });
  };
  const goQuestion = (label: string) => {
    const sectionId = index.sectionOf.get(label);
    if (sectionId) session.setActiveSection(sectionId);
    setPendingFocus({ kind: 'question', target: label });
  };

  const submit = useCallback(
    (reason: MockSubmitReason) => {
      const record = session.submit(exam, reason);
      if (record) onSubmitted(record);
    },
    [session, exam, onSubmitted],
  );
  const onTimeout = useCallback(() => submit('timeout'), [submit]);
  // 自組卷另外提供圖表、填充每格限一個單詞等擴充點（MockPaper.bank.extras）。
  const extras = useMemo<QuestionExtras>(() => ({ ...paper.bank?.extras, renderHeadingAccessory: (labels) => <MarkToggle labels={labels} /> }), [paper]);

  return (
    <>
      <title>{`${paper.bank?.heading ?? `${paper.label}模擬考`}（作答中）｜${APP_NAME}`}</title>
      <div className="space-y-4">
        <header className={compactHeaderCls}>
          {/* 加強卷的標題與後面的小字（MockPaperBank.heading、kicker，docs/design/weak-paper.md §3.5）。 */}
          <h1 className={compactTitleCls}>{paper.bank?.heading ?? `${paper.label}模擬考`}</h1>
          <p className="text-meta text-muted">
            <span className="lg:hidden">{strict ? '實考模式' : '考試模式'}・</span>
            {paper.bank?.kicker ?? exam.title}
          </p>
        </header>
        {resumedAt !== null && !readOnly && (
          <p className={alertCls('info')}>已接續上次的作答進度。離開期間時間照常計算，目前剩下 {formatDuration(resumedAt)}。</p>
        )}
        {!persisted && !readOnly && (
          <p role="status" className={alertCls('error')}>
            這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理或關掉分頁後答案會遺失。
          </p>
        )}
        <ConflictBanner onTakeOver={onTakeOver} onRestart={onAbandon} />
        <MockToolbar index={index} onGoQuestion={goQuestion} onSubmit={() => setSubmitOpen(true)} onTimeout={onTimeout} readOnly={readOnly} submitRef={submitRef} />
        <SectionNavigator index={index} onGo={goSection} />
        <div ref={paperRef}>
          {/* 唯讀時用 disabled 的 fieldset 一次停用所有作答元件（min-w-0：fieldset 預設的最小寬度會撐開手機版面）。 */}
          <fieldset disabled={readOnly} className="min-w-0">
            <legend className="sr-only">作答區{current ? `：${current.label}` : ''}</legend>
            <QuestionExtrasContext value={extras}>
              <ExamPaper sectionIds={sectionIds} />
            </QuestionExtrasContext>
          </fieldset>
        </div>
        <nav aria-label="上一個與下一個大題" className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          {prev ? (
            <button type="button" onClick={() => goSection(prev.id)} className={btn('ghost', 'md', '-ml-3 px-3! no-underline!')}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              上一大題：{prev.label}
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button type="button" onClick={() => goSection(next.id)} className={btn('secondary', 'md')}>
              下一大題：{next.label}
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          ) : (
            !readOnly && <FinishButton onClick={() => setSubmitOpen(true)} />
          )}
        </nav>
        {!readOnly && (
          <div className="flex justify-end lg:justify-start">
            <AbandonControl
              onAbandon={() => {
                session.discard();
                onAbandon();
              }}
            />
          </div>
        )}
        {paper.bank ? paper.bank.sourceNote : <ExamSourceNote exam={exam} />}
      </div>
      <SubmitDialog
        open={submitOpen && !readOnly}
        index={index}
        onConfirm={() => {
          setSubmitOpen(false);
          // 實考模式的交卷鎖由 session.submit 把關（還在鎖定期間就回傳 null、什麼都不做）。
          submit('manual');
        }}
        onClose={() => setSubmitOpen(false)}
        onGoQuestion={goQuestion}
        returnFocusRef={submitRef}
      />
    </>
  );
}

function MockFlow({ paper, exam }: { paper: MockPaper; exam: Exam }) {
  const navigate = useNavigate();
  const [flow, setFlow] = useState<Flow>(() => flowFromStorage(paper, exam));
  const scales = useRef<ScoreScales | null>(null);

  // 級分對照（約 3 KB）先在背景載好，交卷時寫進歷史的級分才不必等成績單計算。失敗也沒關係：成績單會再算一次。
  useEffect(() => {
    let alive = true;
    loadScoreScales()
      .then((s) => {
        if (alive) scales.current = s;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const finish = useCallback(
    (record: MockAttemptRecord) => {
      const scale = scales.current ? scaleForYear(scales.current, record.scaleYear) : null;
      // 自組卷：混合題的填充、簡答自動判分，不換算級分（level 一律 null）。
      upsertHistory(paper.bank ? paper.bank.historyEntry(record, exam) : historyEntryFor(record, computeReport(exam, record), scale));
      // 紀錄也放進路由的 state：瀏覽器存不進 localStorage（無痕模式、空間滿）時，成績單還是看得到這次的結果。
      navigate(`/mock/report/${record.id}`, { replace: true, state: { record } });
    },
    [exam, navigate, paper],
  );

  useEffect(() => {
    if (flow.kind !== 'expired') return;
    const record = flow.session.submit(exam, 'expired') ?? flow.session.toRecord();
    finish(record);
  }, [flow, exam, finish]);

  const start = (options: StartOptions) => {
    // 自組卷：作答中的已經有 3 份時不開考（本卷資訊列出那幾份，§2.8）。
    if (paper.bank && !paper.bank.canStart()) return;
    const first = exam.sections[0]?.id ?? '';
    const record = createRecord(paper, first, options);
    const persisted = saveRecord(record);
    if (persisted) setActiveId(paper.examId, record.id);
    paper.bank?.onStarted();
    setFlow({ kind: 'active', session: new MockSession(record, persisted), resumed: false });
    window.scrollTo({ top: 0 });
  };

  const takeOver = () => {
    if (flow.kind !== 'active') return;
    const latest = loadRecord(flow.session.id);
    if (latest && latest.status === 'in_progress') {
      const session = new MockSession(sanitize(latest, exam));
      setFlow(session.isExpired() ? { kind: 'expired', session } : { kind: 'active', session, resumed: true });
    } else if (latest && latest.status === 'submitted') {
      navigate(`/mock/report/${latest.id}`, { replace: true });
    } else {
      setFlow({ kind: 'start' });
    }
  };

  if (flow.kind === 'start') return <StartScreen paper={paper} exam={exam} onStart={start} />;
  if (flow.kind === 'expired') {
    return (
      <p role="status" className="min-h-dvh py-10 text-center text-muted">
        已超過作答時間，正在以最後存檔的作答交卷…
      </p>
    );
  }
  return (
    <ActiveExam
      key={flow.session.id + String(flow.resumed)}
      exam={exam}
      paper={paper}
      session={flow.session}
      resumed={flow.resumed}
      onSubmitted={finish}
      onAbandon={() => {
        setFlow({ kind: 'start' });
        window.scrollTo({ top: 0 });
      }}
      onTakeOver={takeOver}
    />
  );
}

function SessionLoader({ paper, examPromise }: { paper: MockPaper; examPromise: Promise<Exam> }) {
  const exam = use(examPromise);
  return (
    <ExamContext value={exam}>
      <MockFlow key={exam.id} paper={paper} exam={exam} />
    </ExamContext>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="min-h-dvh py-10 text-center">
      <title>{`${label}模擬考｜${APP_NAME}`}</title>
      <h1 className="sr-only">{label}模擬考</h1>
      <p role="status" className="text-muted">
        考卷載入中…
      </p>
    </div>
  );
}

function PaperNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份模擬考｜${APP_NAME}`}</title>
      <h1 className="text-title lg:text-title-lg">找不到這份模擬考</h1>
      <p className="mt-2 text-muted">網址裡的卷別代號可能打錯了。目前的模擬考是 111–115 學測與 115 參考試卷。</p>
      <Link to="/mock" className={btn('primary', 'md', 'mt-4')}>
        回到模擬考列表
      </Link>
    </section>
  );
}

function PaperSession({ paper }: { paper: MockPaper }) {
  const [retry, setRetry] = useState(0);
  const examPromise = useMemo(() => (paper.bank ? paper.bank.load() : loadExam(paper.examId)), [paper, retry]);
  return (
    <DataErrorBoundary
      key={`${paper.examId}:${retry}`}
      onRetry={() => {
        forgetFailedLoads();
        setRetry((n) => n + 1);
      }}
    >
      <Suspense fallback={<Loading label={paper.label} />}>
        <SessionLoader paper={paper} examPromise={examPromise} />
      </Suspense>
    </DataErrorBoundary>
  );
}

export default function MockSessionPage() {
  const { paperId = '' } = useParams();
  const paper = findMockPaper(paperId);
  return (
    <article>
      <Link to="/mock" className={btn('link', 'sm', 'mb-1 gap-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        模擬考列表
      </Link>
      {paper ? (
        <PaperSession key={paper.examId} paper={paper} />
      ) : isBankPaperId(paperId) ? (
        <Suspense fallback={<Loading label="本站自組" />}>
          <BankPaperRoute id={paperId} renderSession={(p) => <PaperSession key={p.examId} paper={p} />} />
        </Suspense>
      ) : (
        <PaperNotFound />
      )}
    </article>
  );
}
