/**
 * 社會卷子頁（/social/:paperId）：開始畫面 → 作答 → 交卷後同一頁顯示成績與每題答案。
 * 流程與本機續作同數學卷子；共用的開始畫面、工具列、清除確認在 features/math/components。
 *   練習模式  逐題看答案，可以依分科、難度篩選。
 *   考試模式  整份倒數計時，交卷前不能看答案、也不能篩選（題目全部列出）；交卷後可以篩選來檢討。
 */
import { SOCIAL_SUBJECTS, socialItems } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useParams, useSearchParams } from 'react-router';
import { DataLoadError, forgetFailedLoads } from '../../data/client';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { AttemptStore, type AttemptMode } from '../exams/attempt';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { ClearControl } from '../math/components/ClearControl';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { SetupPanel } from '../math/components/SetupPanel';
import { clearSocialAttempt, loadSocialAttempt, socialAttemptPersistence, submitSocialAttempt } from './attempt';
import { FilterBar, PaperHeader, PaperSections, QuestionNav, ResultSummary, SocialSourceNote } from './components/PaperParts';
import { loadSocialPaper, type SocialPaper } from './data';
import { SUBJECT_SHORT_LABELS, filterSections, parseFilter, type SocialFilter } from './filter';

function Structure({ paper }: { paper: SocialPaper }) {
  const items = socialItems(paper);
  return (
    <section aria-label="卷子結構" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-semibold">卷子結構</h2>
      <ul className="grid grid-cols-1 gap-1.5 text-sm">
        {paper.sections.map((s) => (
          <li key={s.id} className="flex justify-between gap-3 rounded-lg bg-surface-2 px-3 py-1.5">
            <span>{s.title}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {s.groups.reduce((n, g) => n + g.items.length, 0)} 題・{s.points_total} 分
            </span>
          </li>
        ))}
      </ul>
      <ul className="ml-5 list-disc space-y-1 text-sm">
        <li>分科：{SOCIAL_SUBJECTS.map((s) => `${SUBJECT_SHORT_LABELS[s]} ${items.filter((i) => i.subject === s).length} 題`).join('、')}（本站依題目內容標示）。</li>
        <li>單選題答對得該題分數，答錯或沒有作答是零分。</li>
        <li>非選擇題請在紙上作答，本站不給分，也不提供官方參考答案。</li>
        <li>目前還沒有詳解；看答案時會顯示正確答案與全國答對率。</li>
      </ul>
    </section>
  );
}

function ActiveSession({ paper, resumed, onClear }: { paper: SocialPaper; resumed: boolean; onClear: () => void }) {
  const store = useAttemptStore();
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const mode = useAttemptSelector((s) => s.mode);
  const answered = useAttemptSelector((s) => Object.keys(s.answers).length);
  const persisted = useAttemptSelector(() => store.persisted);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [params, setParams] = useSearchParams();
  const canFilter = submitted || mode === 'practice';
  const filter = parseFilter(params);
  const { subject, level } = filter;
  const sections = useMemo(() => (canFilter ? filterSections(paper.sections, { subject, level }) : paper.sections), [paper, canFilter, subject, level]);
  const items = useMemo(() => socialItems(paper), [paper]);
  const shown = sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);

  const setFilter = (next: SocialFilter) => {
    const p = new URLSearchParams(params);
    for (const key of ['subject', 'level'] as const) {
      const value = next[key];
      if (value === null) p.delete(key);
      else p.set(key, value);
    }
    setParams(p, { replace: true, preventScrollReset: true });
  };

  const onSubmit = useCallback(
    (reason: 'manual' | 'timeout') => {
      // 先讓成績畫出來，再把焦點與畫面移過去。
      flushSync(() => submitSocialAttempt(store, paper, reason));
      window.scrollTo({ top: 0 });
      headingRef.current?.focus({ preventScroll: true });
    },
    [store, paper],
  );

  return (
    <div className="space-y-6">
      {resumed && !submitted && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-primary-soft px-4 py-2 text-sm">
          <span>
            已接續上次的作答進度（{mode === 'exam' ? '考試模式' : '練習模式'}，已答 {answered} 題）。
          </span>
          <ClearControl onClear={onClear} label="清除重來" />
        </p>
      )}
      {!persisted && (
        <p role="status" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-2 text-sm text-bad">
          這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
        </p>
      )}
      {submitted ? (
        <ResultSummary
          paper={paper}
          headingRef={headingRef}
          actions={<ClearControl onClear={onClear} label="清除作答，重新開始" question="確定要清除這份卷子的作答與成績嗎？清除後無法復原。" />}
        />
      ) : (
        <PaperToolbar answered={answered} total={items.filter((i) => i.type === 'single').length} itemsLabel="選擇題" onSubmit={onSubmit} />
      )}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-6">
        <div className="min-w-0 space-y-6">
          {canFilter && <FilterBar filter={filter} onChange={setFilter} shown={shown} total={items.length} />}
          {shown === 0 ? (
            <div className="rounded-2xl border border-dashed border-line p-6 text-center text-muted">
              <p>這份卷子沒有符合條件的題目。</p>
              <button type="button" onClick={() => setFilter({ subject: null, level: null })} className="mt-2 inline-flex min-h-11 items-center text-primary underline underline-offset-2">
                列出全部題目
              </button>
            </div>
          ) : (
            <>
              <details className="rounded-2xl border border-line bg-surface px-4 lg:hidden [&[open]]:pb-4">
                <summary className="cursor-pointer py-2.5 font-semibold">題號一覽</summary>
                <QuestionNav sections={sections} />
              </details>
              <PaperSections paper={paper} sections={sections} />
            </>
          )}
          {!submitted && (
            <div className="flex justify-end">
              <ClearControl onClear={onClear} />
            </div>
          )}
        </div>
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-3">
            <p className="mb-2 text-sm font-semibold">題號一覽</p>
            <QuestionNav sections={sections} />
          </div>
        </aside>
      </div>
      <SocialSourceNote paper={paper} />
    </div>
  );
}

function PaperSession({ paper }: { paper: SocialPaper }) {
  const [session, setSession] = useState<{ store: AttemptStore | null; resumed: boolean }>(() => {
    const saved = loadSocialAttempt(paper.id);
    return { store: saved ? new AttemptStore(saved, true, socialAttemptPersistence) : null, resumed: saved !== null };
  });
  const start = (mode: AttemptMode, limitSec: number | null) => setSession({ store: AttemptStore.start(paper.id, mode, limitSec, socialAttemptPersistence), resumed: false });
  const clear = () => {
    clearSocialAttempt(paper.id);
    setSession({ store: null, resumed: false });
    window.scrollTo({ top: 0 });
  };
  return (
    <>
      <title>{`${paper.year} 社會｜社會歷屆試題｜${APP_NAME}`}</title>
      <PaperHeader paper={paper} />
      {session.store ? (
        <AttemptContext value={session.store}>
          <ActiveSession paper={paper} resumed={session.resumed} onClear={clear} />
        </AttemptContext>
      ) : (
        <div className="space-y-6">
          <SetupPanel
            timeMinutes={paper.time_minutes}
            hints={{
              practice: '不限時間；可以依分科、難度挑題，每題作答後看答案（看了就不能改），也可以整份交卷看成績。',
              exam: `整份倒數計時（預設 ${paper.time_minutes} 分鐘，與當年考試相同），交卷後才顯示答案與分數；時間到自動交卷。`,
            }}
            onStart={start}
          />
          <Structure paper={paper} />
          <SocialSourceNote paper={paper} />
        </div>
      )}
    </>
  );
}

function PaperLoader({ promise }: { promise: Promise<SocialPaper> }) {
  const paper = use(promise);
  return <PaperSession key={paper.id} paper={paper} />;
}

function PaperNotFound() {
  return (
    <section className="py-6">
      <title>{`找不到這份卷子｜${APP_NAME}`}</title>
      <h1 className="text-2xl font-bold">找不到這份卷子</h1>
      <p className="mt-2 text-muted">網址裡的卷子代號可能打錯了。目前有 111–115 學年度的卷子。</p>
    </section>
  );
}

export default function SocialPaperPage() {
  const { paperId = '' } = useParams();
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => loadSocialPaper(paperId), [paperId, retry]);
  return (
    <article>
      <Link to="/social" className="mb-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-primary">
        <ChevronLeft aria-hidden="true" className="size-4" />
        社會歷屆試題列表
      </Link>
      <DataErrorBoundary
        key={`${paperId}:${retry}`}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <PaperNotFound /> : null)}
      >
        <Suspense
          fallback={
            <div className="py-10 text-center">
              <h1 className="sr-only">社會歷屆試題</h1>
              <p role="status" className="text-muted">
                卷子載入中…
              </p>
            </div>
          }
        >
          <PaperLoader promise={promise} />
        </Suspense>
      </DataErrorBoundary>
    </article>
  );
}
