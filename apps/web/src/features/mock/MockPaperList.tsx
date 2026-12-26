/**
 * 模擬考列表（/mock，設計文件 §6.1）：每份卷子的狀態（未作答／作答中，剩 mm:ss／已完成 N 次，最近一次 X 分、Y 級分）、
 * 「開始」或「繼續作答」、最近成績單連結、ref-115 的沿用題提醒、下載考試格式 PDF，以及這台裝置的作答紀錄。
 *
 * 狀態都讀 localStorage（gsat-mock:v1:*），不必下載考卷；只有展開「下載 PDF（考試格式）」時才載入那一份考卷。
 * 別的分頁交卷、開考時（storage 事件）重新讀取，列表跟著更新。
 * 同一份卷子在歷屆試題（/exams）開始寫過的，照實寫出來，也不建議先寫：題目看過了，模擬考的分數可能偏高。
 *
 * 最上面是作答中的那一份（整頁唯一的螢光筆與實心按鈕）；沒有作答中的時候，照建議順序的下一份用實心按鈕。
 * 一份卷子一列（region「卷別」裡的 6 個 article，tests/mock.spec.ts 依賴 article 與 h3）。桌機主欄夠寬時（li 是 lg:@container，≥ 48rem）
 * 每列排成同樣欄寬的 grid：卷別｜狀態｜開始｜成績單｜下載 PDF；不夠寬時和手機一樣折行。用同一棵樹，展開中的 PDF 區塊不會重新掛載（R4）。
 */
import { Suspense, use, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { forgetFailedLoads } from '../../data/client';
import { loadExam, type Exam } from '../../data/exams';
import { attemptProgress, attemptStorageKey, loadAttempt, type AttemptProgress } from '../exams/attempt';
import { formatClock, formatDuration } from '../exams/labels';
import { formatPoints, isAnswered } from '../exams/scoring';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { ExamPdfDownload } from '../pdf/ExamPdfDownload';
import { ResumePaper } from '../math/components/PaperList';
import { pdfDownloadVisible } from '../pdf/index';
import { bankMockVisible } from './bank/flags';
import { formatDateTime, signedPoints } from './format';
import { MOCK_DURATION_MIN, MOCK_PAPERS, mockPaperLabel, mockPdfMeta, type MockPaper } from './papers';
import {
  HISTORY_LIMIT,
  MOCK_CHANGED_EVENT,
  MOCK_STORAGE_PREFIX,
  isPracticePaperId,
  loadActiveRecord,
  loadHistory,
  type MockAttemptRecord,
  type MockHistoryEntry,
} from './storage';
import { isExpired, remainingSec } from './timer';
import { useNow } from './useNow';
import { btn } from '../../components/ui/buttons';
import { Rows, Section, rowsGroupCls } from '../../components/ui/Card';
import { Mark } from '../../components/ui/Mark';

/** 在歷屆試題的進度，加上最後作答的時間。 */
type Seen = AttemptProgress & { at: string };

interface Snapshot {
  active: ReadonlyMap<string, MockAttemptRecord>;
  history: readonly MockHistoryEntry[];
  /** 在歷屆試題開始寫過的卷子（考卷 id → 進度與最後作答的時間）。 */
  seen: ReadonlyMap<string, Seen>;
}

const EXAM_ATTEMPT_PREFIX = attemptStorageKey('');

function readSnapshot(): Snapshot {
  const active = new Map<string, MockAttemptRecord>();
  const seen = new Map<string, Seen>();
  for (const paper of MOCK_PAPERS) {
    const record = loadActiveRecord(paper.examId);
    if (record) active.set(paper.examId, record);
    const progress = attemptProgress(paper.examId);
    if (progress) seen.set(paper.examId, { ...progress, at: loadAttempt(paper.examId)?.updatedAt ?? '' });
  }
  return { active, history: loadHistory(), seen };
}

/**
 * 這台裝置的模擬考狀態；別的分頁寫入 gsat-mock:v1:* 或歷屆試題的作答時重新讀取。同一頁的自組卷區塊把逾期的作答交卷時
 * （MOCK_CHANGED_EVENT，docs/design/bank-mock.md §2.1）也重新讀取，作答紀錄才和「我組過的卷子」一致。
 */
function useMockSnapshot(): Snapshot {
  const [snapshot, setSnapshot] = useState(readSnapshot);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith(MOCK_STORAGE_PREFIX) || e.key.startsWith(EXAM_ATTEMPT_PREFIX)) setSnapshot(readSnapshot());
    };
    const onChanged = () => setSnapshot(readSnapshot());
    window.addEventListener('storage', onStorage);
    window.addEventListener(MOCK_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(MOCK_CHANGED_EVENT, onChanged);
    };
  }, []);
  return snapshot;
}

function levelText(entry: Pick<MockHistoryEntry, 'level' | 'scaleYear'>): string {
  return entry.level === null ? '' : `、${entry.level} 級分`;
}

/** 作答中的剩餘時間（每秒更新；只有這一小段重繪）。 */
function Remaining({ record }: { record: MockAttemptRecord }) {
  const now = useNow();
  if (isExpired(record, now)) return <>已超過作答時間，打開後會以最後存檔的作答交卷</>;
  const left = remainingSec(record, now);
  return (
    <>
      作答中，剩 <span className="tabular-nums">{formatClock(left)}</span>
      <span className="sr-only">（{formatDuration(left)}）</span>
    </>
  );
}

/** 歷次最高的原始總分（同分取最近的一次）。 */
export function bestEntry(done: readonly MockHistoryEntry[]): MockHistoryEntry | undefined {
  return done.reduce<MockHistoryEntry | undefined>((best, e) => (best === undefined || e.raw > best.raw ? e : best), undefined);
}

/** ISO 時間 → 「10/18」（台灣時間）。 */
function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric' });
}

/** 「在歷屆試題做過（12/27，選擇題 8／66 分）」；還沒交卷的寫已答幾題。 */
function seenText(seen: Seen): string {
  const facts = [shortDate(seen.at)];
  if (seen.status === 'in_progress') facts.push(`已答 ${seen.answered} 題`);
  else if (seen.result) facts.push(`選擇題 ${formatPoints(seen.result.earned)}／${formatPoints(seen.result.autoMax)} 分`);
  const inside = facts.filter(Boolean).join('，');
  return `在歷屆試題${seen.status === 'submitted' ? '做過' : '打開過'}${inside && `（${inside}）`}`;
}

function StatusLine({ active, done, seen, suggested }: { active: MockAttemptRecord | undefined; done: readonly MockHistoryEntry[]; seen: Seen | undefined; suggested: boolean }) {
  const latest = done[0];
  const best = bestEntry(done);
  return (
    <p className="text-meta">
      {active ? (
        <span className="font-semibold">
          <Remaining record={active} />
        </span>
      ) : latest ? (
        <span>
          已完成 {done.length} 次，最近一次 <strong className="tabular-nums">{formatPoints(latest.raw)}</strong> 分{levelText(latest)}
          {latest.pendingMax > 0 && <span className="text-muted">（非選擇題還沒自評）</span>}
        </span>
      ) : (
        <>
          <span className="text-muted">{seen ? `${seenText(seen)}，題目看過了，分數可能偏高` : '未作答'}</span>
          {suggested && <span className="font-semibold">・建議先寫這份</span>}
        </>
      )}
      {/* 桌機：最佳成績與最近一次（每個值自帶短標籤）。 */}
      {best && latest && (
        <span className="hidden text-muted lg:@3xl:block">
          最佳 <span className="tabular-nums">{formatPoints(best.raw)}</span> 分{levelText(best)}・最近 {shortDate(latest.submittedAt)}
        </span>
      )}
    </p>
  );
}

/** 展開後才下載考卷，交給 PDF 模組的「下載考試格式 PDF」區塊（pdfDownloadVisible() 為 false 時整段不顯示）。 */
function PaperPdf({ paper }: { paper: MockPaper }) {
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const [visible] = useState(pdfDownloadVisible);
  const id = useId();
  const examPromise = useMemo(() => (open ? loadExam(paper.examId) : null), [open, paper.examId, retry]);
  if (!visible) return null;
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((v) => !v)} className={btn('link', 'sm')}>
        下載 PDF（考試格式）
        <span className="sr-only">：{paper.label}</span>
      </button>
      {open && examPromise && (
        <div id={`${id}-panel`} className="basis-full pb-2 lg:@3xl:col-span-full">
          <DataErrorBoundary
            key={retry}
            onRetry={() => {
              forgetFailedLoads();
              setRetry((n) => n + 1);
            }}
          >
            <Suspense
              fallback={
                <p role="status" className="text-meta text-muted">
                  考卷載入中…
                </p>
              }
            >
              <PaperPdfLoaded paper={paper} examPromise={examPromise} />
            </Suspense>
          </DataErrorBoundary>
        </div>
      )}
    </>
  );
}

function PaperPdfLoaded({ paper, examPromise }: { paper: MockPaper; examPromise: Promise<Exam> }) {
  const exam = use(examPromise);
  const meta = useMemo(() => mockPdfMeta(paper, false), [paper]);
  return <ExamPdfDownload exam={exam} mockMeta={meta} />;
}

/** 「115 學測」→ 年度是大數字，其餘照一般字重（和數學、社會的清單相同）。 */
function PaperName({ label, mark }: { label: string; mark: boolean }) {
  const [year = '', ...rest] = label.split(' ');
  const text = (
    <>
      <span className="text-2xl leading-snug font-extrabold tabular-nums">{year}</span> <span className="text-card font-bold">{rest.join(' ')}</span>
    </>
  );
  return mark ? <Mark>{text}</Mark> : text;
}

function PaperRow({ paper, active, done, seen, suggested }: { paper: MockPaper; active: MockAttemptRecord | undefined; done: readonly MockHistoryEntry[]; seen: Seen | undefined; suggested: boolean }) {
  const id = useId();
  const latest = done[0];
  return (
    <li className="lg:@container">
      <article
        aria-labelledby={`${id}-title`}
        className="flex flex-wrap items-center gap-x-5 py-3 lg:@3xl:grid lg:@3xl:grid-cols-[13rem_minmax(0,1fr)_7rem_5.5rem_auto]"
      >
        <header className="-order-2 min-w-0 flex-1 basis-[calc(100%-8rem)] lg:@3xl:order-none">
          <h3 id={`${id}-title`}>
            <PaperName label={paper.label} mark={suggested} />
          </h3>
          <p className="text-meta text-muted">
            級分對照 {paper.scaleYear} 學年度
          </p>
        </header>
        {/* 手機：名稱與「開始」同一行、狀態與 PDF 在下一行；桌機照 DOM 順序（狀態在中間）。 */}
        <StatusLine active={active} done={done} seen={seen} suggested={suggested} />
        <Link to={`/mock/${paper.examId}`} className={btn(suggested ? 'primary' : 'secondary', 'md', '-order-1 lg:@3xl:order-none')}>
          {active ? '繼續作答' : latest ? '再做一次' : '開始'}
          <span className="sr-only">：{paper.label}模擬考</span>
        </Link>
        {latest ? (
          <Link to={`/mock/report/${latest.id}`} className={btn('link', 'sm')}>
            最近成績單
            <span className="sr-only">：{paper.label}</span>
          </Link>
        ) : (
          <span aria-hidden="true" className="hidden lg:@3xl:block" />
        )}
        <PaperPdf paper={paper} />
        {paper.reuseNotice && (
          <p className="basis-full text-meta text-muted lg:@3xl:col-span-full lg:@3xl:mt-1">
            <span title={paper.reuseNotice}>
              <strong className="text-fg">沿用題提醒：</strong>
              {paper.reuseNotice}
            </span>
          </p>
        )}
      </article>
    </li>
  );
}

function HistoryList({ history }: { history: readonly MockHistoryEntry[] }) {
  // 本站自組模擬考看得到時（docs/design/bank-mock.md §2.1）：自組卷只記原始分數，說明改寫。
  const [bankVisible] = useState(bankMockVisible);
  return (
    <Section
      title="作答紀錄"
      note={
        <>
          只存在這台裝置的瀏覽器（最多 {HISTORY_LIMIT} 筆）；換裝置或清除網站資料就沒有了。
          {bankVisible ? '歷屆卷的級分是非官方換算；本站自組卷只記原始分數。' : '級分是非官方換算。'}
        </>
      }
    >
      <Rows as="ol">
        {history.map((entry) => {
          // 自組卷直接解代號得到「本站自組（穩定基礎）B-7Q2MK」，讀屏不會念出 72 個字元的代號。
          const label = mockPaperLabel(entry.paperId);
          return (
            <li key={entry.id} className="flex items-center justify-between gap-4 py-2.5">
              <span className="min-w-0">
                <span className="font-semibold">{label}</span>
                <span className="ml-2 text-meta text-muted">{formatDateTime(entry.submittedAt)}</span>
                <span className="block text-meta">
                  <strong className="text-base tabular-nums">{formatPoints(entry.raw)}</strong> 分{levelText(entry)}
                  {entry.level !== null && <span className="text-muted">（對照 {entry.scaleYear} 學年度）</span>}
                  {entry.predictedScore !== null && (
                    <span className="text-muted">
                      ・預估 {entry.predictedScore} 分（{signedPoints(entry.raw - entry.predictedScore)}）
                    </span>
                  )}
                  {entry.pendingMax > 0 && <span className="text-muted">・非選擇題 {formatPoints(entry.pendingMax)} 分未自評</span>}
                </span>
              </span>
              <Link to={`/mock/report/${entry.id}`} className={btn('link', 'sm', 'shrink-0')}>
                成績單
                <span className="sr-only">
                  ：{label}，{formatDateTime(entry.submittedAt)}
                </span>
              </Link>
            </li>
          );
        })}
      </Rows>
    </Section>
  );
}

/** 作答中的那一份（好幾份時取最晚開始的）。 */
function latestActive(active: ReadonlyMap<string, MockAttemptRecord>): MockAttemptRecord | undefined {
  return [...active.values()].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
}

/** note：卷別標題下面的說明（有本站自組模擬考時的一句話與連結）。 */
export function MockPaperList({ note }: { note?: ReactNode }) {
  const { active, history: all, seen } = useMockSnapshot();
  const listId = useId();
  // 加強卷的練習性卷子（弱點加強卷、模考格式卷、隨機抽題卷）列在組卷頁的「我的加強卷」，這裡不列（docs/design/weak-paper.md §7.7）。
  const history = all.filter((h) => !isPracticePaperId(h.paperId));
  const doneOf = (paper: MockPaper) => history.filter((h) => h.paperId === paper.examId);
  const resume = latestActive(active);
  // 沒有作答中的卷子時，建議順序裡第一份還沒看過的；都看過了，就是第一份還沒當模擬考寫過的。
  const fresh = MOCK_PAPERS.filter((p) => doneOf(p).length === 0);
  const suggested = resume ? undefined : (fresh.find((p) => !seen.has(p.examId)) ?? fresh[0]);
  return (
    <>
      {resume && (
        <ResumePaper
          name={mockPaperLabel(resume.paperId)}
          to={`/mock/${resume.paperId}`}
          answered={Object.values(resume.attempt.answers).filter(isAnswered).length}
          extra={<Remaining record={resume} />}
        />
      )}
      <section aria-labelledby={listId}>
        {note}
        <h2 className={`${rowsGroupCls} mt-2`}>
          <span id={listId}>卷別</span>・{MOCK_DURATION_MIN} 分鐘
        </h2>
        <Rows as="ol">
          {MOCK_PAPERS.map((paper) => (
            <PaperRow key={paper.examId} paper={paper} active={active.get(paper.examId)} done={doneOf(paper)} seen={seen.get(paper.examId)} suggested={paper === suggested} />
          ))}
        </Rows>
      </section>
      {history.length > 0 && <HistoryList history={history} />}
    </>
  );
}
