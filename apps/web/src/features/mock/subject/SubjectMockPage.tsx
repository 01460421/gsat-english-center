/**
 * 各科模擬卷的作答頁（/mock/subject/:paperId）：開考前 → 作答（倒數、一次一個大題、標記、自動存檔）→ 交卷到成績單。
 * 計時、多分頁、工具列與交卷確認都是英文模擬考那一套（../session.ts、../sessionParts.tsx、../components），這裡只有題目與計分不同。
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Suspense, use, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, alertCls } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { forgetFailedLoads } from '../../../data/client';
import { useContentWidth } from '../../../lib/contentWidth';
import { useTimedSession } from '../../../lib/timedSession';
import { APP_NAME } from '../../../modules';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../../exams/AttemptContext';
import { compactHeaderCls, compactTitleCls } from '../../exams/components/AttemptBar';
import { DataErrorBoundary } from '../../exams/components/DataErrorBoundary';
import { formatDuration } from '../../exams/labels';
import { AnswerInput } from '../../review/Quiz';
import { useAllNotes } from '../../review/store';
import { MarkToggle } from '../components/MarkToggle';
import { MockToolbar } from '../components/MockToolbar';
import { SectionNavigator } from '../components/SectionNavigator';
import { SubmitDialog } from '../components/SubmitDialog';
import { MockSessionContext, useMockConflict, useMockMeta } from '../MockSessionContext';
import { MockSession } from '../session';
import { AbandonControl, ConflictBanner, FinishButton, focusQuestion, focusSection, useSessionUpkeep } from '../sessionParts';
import { loadRecord, type MockAttemptRecord, type MockSubmitReason } from '../storage';
import { remainingSec } from '../timer';
import { loadPaperPage, type LoadedPaper, type MockIndex, type MockQuestion } from './data';
import { isMockPaperId, mockPaperName, OWN_NOTE, SUBJECT_REPORT_BASE, subjectReportPath } from './names';
import { PaperSection, Reference } from './Questions';
import { recordToUnits, seenCount, seenLabels } from './record';
import { answerOf, NOT_JUDGED, scorePaper } from './score';
import { activeAttempt, dropActive, loadMeta, loadSubjectHistory, openedPapers, saveMeta, startAttempt, upsertSubjectHistory, type SubjectMeta } from './store';
import { SubjectStart } from './SubjectStart';

type Flow =
  | { kind: 'start' }
  /** 做到一半時卷子的內容改過，接不下去。 */
  | { kind: 'changed'; record: MockAttemptRecord }
  | { kind: 'active' | 'expired'; session: MockSession; meta: SubjectMeta; resumed: boolean };

function resume(paper: LoadedPaper): Flow {
  const found = activeAttempt(paper.file.id);
  if (!found) return { kind: 'start' };
  const { record, meta } = found;
  if (!meta || meta.paper_sha !== paper.file.paper_sha) return { kind: 'changed', record };
  const known = paper.sections.some((s) => s.id === record.activeSectionId);
  const session = new MockSession(known ? record : { ...record, activeSectionId: paper.sections[0]?.id ?? '' });
  return { kind: session.isExpired() ? 'expired' : 'active', session, meta, resumed: true };
}

function Answer({ q, name }: { q: MockQuestion; name: string }) {
  const store = useAttemptStore();
  const raw = useAttemptSelector((s) => s.answers[q.label]);
  return <AnswerInput item={q.item} n={q.n} name={`${name}-${q.n}`} answer={raw === undefined ? [] : answerOf({ [q.label]: raw }, q.label)} done={false} right={false} onAnswer={(a) => store.setAnswer(q.label, a)} />;
}

interface ActiveProps {
  paper: LoadedPaper;
  session: MockSession;
  resumed: boolean;
  onSubmit: (reason: MockSubmitReason) => void;
  onAbandon: () => void;
  onTakeOver: () => void;
}
function Active(props: ActiveProps) {
  return (
    <MockSessionContext value={props.session}>
      <AttemptContext value={props.session.attempt}>
        <ActiveBody {...props} />
      </AttemptContext>
    </MockSessionContext>
  );
}

function ActiveBody({ paper, session, resumed, onSubmit, onAbandon, onTakeOver }: ActiveProps) {
  useContentWidth('reading');
  const { index } = paper;
  const activeId = useMockMeta((m) => m.activeSectionId);
  const readOnly = useMockConflict() !== null;
  const savedAnswer = useAttemptSelector(() => session.persisted);
  const savedMeta = useMockMeta(() => session.persisted);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [pending, setPending] = useState<{ section?: string; question?: string } | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const name = useId();
  const [resumedAt] = useState(() => (resumed ? remainingSec(session.getMeta(), Date.now()) : null));
  useTimedSession(!readOnly, () => remainingSec(session.getMeta(), Date.now()), '離開之後時間照樣倒數，時間到就以最後存檔的作答交卷。');
  useSessionUpkeep(session, { resumed, readOnly });

  const at = Math.max(0, paper.sections.findIndex((s) => s.id === activeId));
  const section = paper.sections[at]!;
  const [prev, next] = [index.sections[at - 1], index.sections[at + 1]];

  useEffect(() => {
    if (!pending) return;
    if (pending.section) focusSection(pending.section);
    else if (pending.question) focusQuestion(bodyRef.current, pending.question, index.sectionOf.get(pending.question));
    setPending(null);
  }, [pending, index]);
  const goSection = (id: string) => {
    session.setActiveSection(id);
    setPending({ section: id });
  };
  const goQuestion = (label: string) => {
    const id = index.sectionOf.get(label);
    if (id) session.setActiveSection(id);
    setPending({ question: label });
  };
  const onTimeout = useCallback(() => onSubmit('timeout'), [onSubmit]);

  return (
    <>
      <title>{`${paper.file.title}（作答中）｜${APP_NAME}`}</title>
      <div className="space-y-4">
        <header className={compactHeaderCls}>
          <h1 className={compactTitleCls}>{paper.file.title}</h1>
          <p className="text-meta text-muted">{OWN_NOTE}</p>
        </header>
        {resumedAt !== null && !readOnly && <p className={alertCls('info')}>已接續上次的作答進度。離開期間時間照常計算，目前剩下 {formatDuration(resumedAt)}。</p>}
        {!(savedAnswer && savedMeta) && !readOnly && (
          <p role="status" className={alertCls('error')}>
            這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理或關掉分頁後答案會遺失。
          </p>
        )}
        <ConflictBanner onTakeOver={onTakeOver} onRestart={onAbandon} reportBase={SUBJECT_REPORT_BASE} />
        <MockToolbar index={index} onGoQuestion={goQuestion} onSubmit={() => setSubmitOpen(true)} onTimeout={onTimeout} readOnly={readOnly} submitRef={submitRef} sheetNote="實心＝已作答、空心＝未作答、旗號＝已標記；寫在紙上的非選擇題會顯示未作答。" />
        <SectionNavigator index={index} onGo={goSection} />
        <Reference reference={paper.file.reference} />
        <div ref={bodyRef}>
          <fieldset disabled={readOnly} className="min-w-0">
            <legend className="sr-only">作答區：{section.title}</legend>
            <PaperSection key={section.id} section={section} accessory={(q) => <MarkToggle labels={[q.label]} />} body={(q) => <Answer q={q} name={name} />} />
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
      </div>
      <SubmitDialog
        open={submitOpen && !readOnly}
        index={index}
        onConfirm={() => {
          setSubmitOpen(false);
          onSubmit('manual');
        }}
        onClose={() => setSubmitOpen(false)}
        onGoQuestion={goQuestion}
        returnFocusRef={submitRef}
      />
    </>
  );
}

function Start({ paper, list, onStart }: { paper: LoadedPaper; list: MockIndex | null; onStart: (seen: string[]) => void }) {
  const notes = useAllNotes();
  const [history] = useState(loadSubjectHistory);
  const { id, subject } = paper.file;
  const attempts = history.filter((h) => h.paper === id).length;
  const [opened] = useState(() => openedPapers().has(id));
  const refs = paper.questions.filter((q) => !q.fresh).map((q) => q.ref);
  const seen = seenCount(refs, notes);
  const entry = list?.papers.find((p) => p.id === id) ?? null;
  // 另一份看過的比較少（沒交過、看過的比例低）就說一聲。
  const load = (p: { id: string; refs: readonly string[]; items: number }) => (history.some((h) => h.paper === p.id) ? 1 : seenCount(p.refs, notes) / p.items);
  const mine = load({ id, refs, items: paper.file.items });
  const less = list?.papers.filter((p) => p.subject === subject && p.id !== id && load(p) < mine).sort((a, b) => load(a) - load(b))[0];
  return <SubjectStart paper={paper} entry={entry} seen={seen} attempts={attempts} opened={opened} other={less ? `「${less.title}」你看過的題比較少，建議先做那一份。` : null} onStart={() => onStart(seenLabels(paper, opened || attempts > 0))} />;
}

function PaperFlow({ paper, list }: { paper: LoadedPaper; list: MockIndex | null }) {
  const navigate = useNavigate();
  const [flow, setFlow] = useState<Flow>(() => resume(paper));
  const { id } = paper.file;

  const submit = useCallback(
    (session: MockSession, meta: SubjectMeta, reason: MockSubmitReason) => {
      const record = session.submit((answers) => {
        const s = scorePaper(paper, answers);
        return { earned: s.auto, autoMax: s.autoMax };
        // 關掉頁面後才過期的：交卷時間記時間到的那一刻，不是再打開的時候。
      }, reason, reason === 'expired' ? Date.parse(session.getMeta().deadlineAt) : Date.now());
      if (!record) return;
      const score = scorePaper(paper, record.attempt.answers, NOT_JUDGED);
      const done: SubjectMeta = { ...meta, recorded: recordToUnits(score.scores) };
      saveMeta(record.id, done);
      upsertSubjectHistory({ id: record.id, paper: id, version: paper.file.edition, submittedAt: record.submittedAt ?? new Date().toISOString(), auto: score.auto, autoMax: score.autoMax, self: 0, selfMax: score.selfMax, selfDone: score.selfCount === 0 });
      void navigate(subjectReportPath(record.id), { replace: true, state: { record, meta: done } });
    },
    [paper, id, navigate],
  );
  useEffect(() => {
    if (flow.kind === 'expired') submit(flow.session, flow.meta, 'expired');
  }, [flow, submit]);
  const onSubmit = useCallback(
    (reason: MockSubmitReason) => {
      if (flow.kind === 'active') submit(flow.session, flow.meta, reason);
    },
    [flow, submit],
  );
  const toStart = () => {
    setFlow({ kind: 'start' });
    window.scrollTo({ top: 0 });
  };

  if (flow.kind === 'start')
    return (
      <Start
        paper={paper}
        list={list}
        onStart={(seen) => {
          const { record, meta, persisted } = startAttempt(paper, seen);
          setFlow({ kind: 'active', session: new MockSession(record, persisted), meta, resumed: false });
          window.scrollTo({ top: 0 });
        }}
      />
    );
  if (flow.kind === 'changed')
    return (
      <section className="space-y-4">
        <h1 className="text-title lg:text-title-lg">{paper.file.title}</h1>
        <Alert tone="warn" title="這份卷子更新過，上次做到一半的不能接著做">
          題目或配分改過，舊的作答對不上。重新開始會刪掉上次做到一半的作答。
        </Alert>
        <button
          type="button"
          onClick={() => {
            dropActive(flow.record);
            toStart();
          }}
          className={btn('primary', 'md')}
        >
          刪掉舊的，重新開始
        </button>
      </section>
    );
  if (flow.kind === 'expired')
    return (
      <p role="status" className="min-h-dvh py-10 text-center text-muted">
        已超過作答時間，正在以最後存檔的作答交卷…
      </p>
    );
  return (
    <Active
      key={flow.session.id + String(flow.resumed)}
      paper={paper}
      session={flow.session}
      resumed={flow.resumed}
      onSubmit={onSubmit}
      onAbandon={toStart}
      onTakeOver={() => {
        const latest = loadRecord(flow.session.id);
        const meta = loadMeta(flow.session.id);
        if (latest?.status === 'submitted') void navigate(subjectReportPath(latest.id), { replace: true });
        else if (latest && meta) {
          const session = new MockSession(latest);
          setFlow({ kind: session.isExpired() ? 'expired' : 'active', session, meta, resumed: true });
        } else setFlow({ kind: 'start' });
      }}
    />
  );
}

/** 卷名打錯，或這一份還沒開放。 */
function Missing({ title, children }: { title: string; children: string }) {
  return (
    <section className="py-6 lg:pt-0">
      <h1 className="text-title lg:text-title-lg">{title}</h1>
      <p className="mt-2 text-muted">{children}</p>
    </section>
  );
}

function Loaded({ page, title }: { page: ReturnType<typeof loadPaperPage>; title: string }) {
  const { paper, list } = use(page);
  return paper ? <PaperFlow key={paper.file.paper_sha} paper={paper} list={list} /> : <Missing title={title}>這一份還沒開放。</Missing>;
}

export default function SubjectMockPage() {
  const { paperId = '' } = useParams();
  const [retry, setRetry] = useState(0);
  const known = isMockPaperId(paperId);
  const title = known ? mockPaperName(paperId) : '找不到這份模擬卷';
  const page = useMemo(() => (known ? loadPaperPage(paperId) : null), [known, paperId, retry]);
  return (
    <article>
      <title>{`${title}｜${APP_NAME}`}</title>
      <Link to="/mock" className={btn('link', 'sm', 'mb-1 gap-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        模擬考列表
      </Link>
      {page ? (
        <DataErrorBoundary
          key={`${paperId}:${retry}`}
          onRetry={() => {
            forgetFailedLoads();
            setRetry((n) => n + 1);
          }}
        >
          <Suspense
            fallback={
              <div className="min-h-dvh py-10 text-center">
                <h1 className="sr-only">{title}</h1>
                <p role="status" className="text-muted">
                  考卷載入中…
                </p>
              </div>
            }
          >
            <Loaded page={page} title={title} />
          </Suspense>
        </DataErrorBoundary>
      ) : (
        <Missing title={title}>網址裡的卷名可能打錯了。</Missing>
      )}
    </article>
  );
}
