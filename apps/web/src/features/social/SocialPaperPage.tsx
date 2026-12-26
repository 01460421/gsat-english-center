/**
 * 社會卷子頁（/social/:paperId）：開始畫面 → 作答 → 交卷後同一頁顯示成績與每題答案。
 * 流程與本機續作同數學卷子；共用的開始畫面、工具列、清除確認在 features/math/components。
 *   練習模式  逐題看答案與本站詳解，可以依分科、難度篩選。
 *   考試模式  整份倒數計時，交卷前不能看答案、也不能篩選（題目全部列出）；交卷後可以篩選來檢討。
 */
import { SOCIAL_SUBJECTS, scoreSocialPaper, socialItems } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BackToUnit } from '../study/BackToUnit';
import { Link, useParams } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';
import { Rows, Section, calloutCls } from '../../components/ui/Card';
import { DataLoadError, forgetFailedLoads } from '../../data/client';
import { useContentWidth } from '../../lib/contentWidth';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { AttemptStore, hasProgress, type AttemptMode } from '../exams/attempt';
import type { Finished } from '../exams/redo/history';
import { LastScore, useClearWarning, type Redo } from '../exams/redo/RedoParts';
import { useRedo } from '../exams/redo/useRedo';
import { switchView } from '../exams/startView';
import { useLatestParams } from '../../lib/useLatestParams';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PastPaper } from '../study/PastPaper';
import { ClearControl } from '../math/components/ClearControl';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { SetupPanel } from '../math/components/SetupPanel';
import { clearSocialAttempt, loadSocialAttempt, redoSocialAttempt, selfCheckKey, socialAttemptPersistence, submitSocialAttempt } from './attempt';
import { JumpNote } from '../foundation/hints';
import { FilterBar, PaperHeader, PaperSections, ResultSummary, SocialSourceNote, goToSocialItem, useSocialSections } from './components/PaperParts';
import { loadSocialPaper, type SocialPaper } from './data';
import { SocialRetry } from './SocialRetry';
import { SocialScopeContext } from './scope';
import { SUBJECT_SHORT_LABELS, filterSections, parseFilter, type SocialFilter } from './filter';

function Structure({ paper }: { paper: SocialPaper }) {
  const items = socialItems(paper);
  return (
    <Section title="卷子結構">
      <Rows className="max-w-xl lg:max-w-none">
        {paper.sections.map((s) => (
          <li key={s.id} className="flex justify-between gap-3 py-2">
            <span>{s.title}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {s.groups.reduce((n, g) => n + g.items.length, 0)} 題・{s.points_total} 分
            </span>
          </li>
        ))}
      </Rows>
      <ul className="mt-4 ml-5 list-disc space-y-1.5">
        <li>分科：{SOCIAL_SUBJECTS.map((s) => `${SUBJECT_SHORT_LABELS[s]} ${items.filter((i) => i.subject === s).length} 題`).join('、')}（本站依題目內容標示）。</li>
        <li>單選題答對得該題分數，答錯或沒有作答是零分。</li>
        <li>非選擇題請在紙上作答，本站不給分，也不提供官方參考答案。</li>
        <li>看答案或交卷後，每題會顯示正確答案、全國答對率與本站詳解；非選擇題有示範答案與自我檢查。</li>
      </ul>
    </Section>
  );
}

function ActiveSession({ paper, resumed, redo, onClear }: { paper: SocialPaper; resumed: boolean; redo: Redo | null; onClear: () => void }) {
  const store = useAttemptStore();
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const mode = useAttemptSelector((s) => s.mode);
  const answered = useAttemptSelector((s) => Object.keys(s.answers).length);
  const persisted = useAttemptSelector(() => store.persisted);
  // 作答中一題接一題（reading）；成績和列表同寬。
  useContentWidth(submitted ? 'standard' : 'reading');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [params, setParams] = useLatestParams();
  const canFilter = submitted || mode === 'practice';
  const filter = parseFilter(params);
  const { subject, level } = filter;
  const sections = useMemo(() => (canFilter ? filterSections(paper.sections, { subject, level }) : paper.sections), [paper, canFilter, subject, level]);
  const items = useMemo(() => socialItems(paper), [paper]);
  const bar = useSocialSections(sections);
  const shown = sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0);

  const setFilter = (next: SocialFilter) => {
    setParams(
      (p) => {
        for (const key of ['subject', 'level'] as const) {
          const value = next[key];
          if (value === null) p.delete(key);
          else p.set(key, value);
        }
        return p;
      },
      { preventScrollReset: true },
    );
  };

  const clearWarning = useClearWarning(redo);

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
        <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span>
            已接續上次的作答進度（{mode === 'exam' ? '考試模式' : '練習模式'}，已答 {answered} 題）。
          </span>
          <ClearControl onClear={onClear} label="清除重來" />
        </p>
      )}
      {!persisted && (
        <Alert tone="error" role="status">
          這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
        </Alert>
      )}
      {/* 交卷後工具列留著：題號標出對錯，用來檢討。 */}
      <PaperToolbar
        answered={answered}
        total={items.filter((i) => i.type === 'single').length}
        itemsLabel="選擇題"
        sections={bar.sections}
        currentId={bar.currentId}
        onJump={goToSocialItem}
        onSubmit={onSubmit}
      />
      {submitted && redo && (
        <ResultSummary
          paper={paper}
          headingRef={headingRef}
          redo={redo}
          actions={<ClearControl onClear={onClear} label="清除作答，重新開始" question={`確定要清除這份卷子的作答與成績嗎？${clearWarning}清除後無法復原。`} />}
        />
      )}
      <PastPaper paper={paper.id} score={(answers) => scoreSocialPaper(paper, answers).items} />
      <div className="space-y-8">
        {canFilter && <FilterBar filter={filter} onChange={setFilter} shown={shown} total={items.length} />}
        {shown === 0 ? (
          <div className={calloutCls}>
            <p>這份卷子沒有符合條件的題目。</p>
            <button type="button" onClick={() => setFilter({ subject: null, level: null })} className={btn('link', 'sm')}>
              列出全部題目
            </button>
          </div>
        ) : (
          <PaperSections paper={paper} sections={sections} />
        )}
        {!submitted && (
          <div className="flex justify-end lg:justify-start">
            <ClearControl onClear={onClear} />
          </div>
        )}
      </div>
      <SocialSourceNote paper={paper} />
    </div>
  );
}

/** 交卷後打開「只重寫錯的題」時換成那幾題。 */
function SessionBody({ onRedo, ...props }: Omit<Parameters<typeof ActiveSession>[0], 'redo'> & { onRedo: (finished: Finished) => boolean }) {
  const { paper } = props;
  const { redo, retry } = useRedo({ paper: paper.id, source: paper, grade: (answers) => scoreSocialPaper(paper, answers), selfKey: selfCheckKey(paper.id), onRedo });
  return retry ? <SocialRetry paper={paper} {...retry} /> : <ActiveSession {...props} redo={redo} />;
}

function PaperSession({ paper }: { paper: SocialPaper }) {
  const [session, setSession] = useState<{ store: AttemptStore | null; resumed: boolean; round: number }>(() => {
    const saved = loadSocialAttempt(paper.id);
    return { store: saved ? new AttemptStore(saved, true, socialAttemptPersistence) : null, resumed: saved !== null, round: 0 };
  });
  const scope = useMemo(() => ({ paperId: paper.id, year: paper.year, mixed: false }), [paper]);
  const start = (mode: AttemptMode, limitSec: number | null) => {
    const store = AttemptStore.start(paper.id, mode, limitSec, socialAttemptPersistence);
    switchView(() => setSession((s) => ({ store, resumed: hasProgress(store.getState()), round: s.round })));
  };
  /** cleared：這裡的已經清掉。別的分頁已經重新開始時，清掉的只有這裡的舊畫面，接到那一次。 */
  const restart = (cleared: boolean) => {
    const other = cleared ? null : loadSocialAttempt(paper.id);
    switchView(() => setSession((s) => ({ store: other && new AttemptStore(other, true, socialAttemptPersistence), resumed: other !== null, round: s.round + 1 })));
  };
  const clear = () => restart(clearSocialAttempt(paper.id, session.store?.getState()));
  const redo = (finished: Finished): boolean => {
    const result = session.store ? redoSocialAttempt(session.store.getState(), finished) : 'full';
    if (result !== 'full') restart(result === 'cleared');
    return result !== 'full';
  };
  return (
    <>
      <title>{`${paper.year} 社會｜社會歷屆試題｜${APP_NAME}`}</title>
      <PaperHeader paper={paper} compact={session.store !== null} />
      {session.store ? (
        <AttemptContext value={session.store}>
          <SocialScopeContext value={scope}>
            <SessionBody key={session.round} paper={paper} resumed={session.resumed} onClear={clear} onRedo={redo} />
          </SocialScopeContext>
        </AttemptContext>
      ) : (
        <div className="space-y-8">
          <JumpNote />
          <LastScore paper={paper.id} />
          <SetupPanel
            timeMinutes={paper.time_minutes}
            hints={{
              practice: '不限時間；可以依分科、難度挑題，每題作答後看答案與詳解（看了就不能改），也可以整份交卷看成績。',
              exam: `整份倒數計時（預設 ${paper.time_minutes} 分鐘，與當年考試相同），交卷後才顯示答案、詳解與分數；時間到自動交卷。`,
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
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份卷子｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這份卷子</h1>
      <p className="mt-2 text-muted">網址裡的卷子代號可能打錯了。目前有 111–115 學年度的卷子。</p>
      <Link to="/social" className={btn('primary', 'md', 'mt-5')}>
        看全部卷子
      </Link>
    </section>
  );
}

export default function SocialPaperPage() {
  const { paperId = '' } = useParams();
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => loadSocialPaper(paperId), [paperId, retry]);
  return (
    <article>
      <BackToUnit />
      <Link to="/social" className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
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
            <div className="min-h-dvh py-10 text-center">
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
