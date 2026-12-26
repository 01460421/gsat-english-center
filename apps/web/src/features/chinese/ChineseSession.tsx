/**
 * 作答到檢討的共用畫面：整份卷子（ChinesePaperPage）與主題題組（ChineseUnitPage）都用這一個。
 *   練習模式  逐題看答案與詳解，可以依題型、主題、難度篩選。
 *   考試模式  整份倒數計時，交卷前不能看答案、也不能篩選（題目全部列出）；交卷後可以篩選來檢討。
 */
import { scoreChinesePaper } from '@gsat/shared';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Alert } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { forgetFailedLoads } from '../../data/client';
import { useContentWidth } from '../../lib/contentWidth';
import { useLatestParams } from '../../lib/useLatestParams';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { AttemptStore, createAttempt, hasProgress, type AttemptMode } from '../exams/attempt';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import type { Finished } from '../exams/redo/history';
import { LastScore, useClearWarning, type Redo } from '../exams/redo/RedoParts';
import { useRedo } from '../exams/redo/useRedo';
import { switchView } from '../exams/startView';
import { ClearControl } from '../math/components/ClearControl';
import { PaperToolbar } from '../math/components/PaperToolbar';
import { PastPaper } from '../study/PastPaper';
import { answeredChoices, clearChineseAttempt, loadChineseAttempt, redoChineseAttempt, chineseAttemptPersistence, chineseSelfScores, submitChineseAttempt } from './attempt';
import { FilterBar } from './components/FilterBar';
import { PaperSections, SourceNote, goToChineseItem, useChineseSections } from './components/PaperParts';
import { ResultSummary } from './components/ResultSummary';
import { NO_FILTER, filterParams, filterSections, parseFilter, type ChineseFilter } from './filter';
import { SelfScoreProvider } from '../exams/selfScores';
import { pastPlace, setItems, type ChineseSet } from './sets';
import { ChineseRetry } from './ChineseRetry';
import { SolutionsProvider } from './solutions';

function ActiveSession({
  set,
  resumed,
  peek,
  sourceTitle,
  redo,
  onClear,
  onChooseMode,
}: {
  set: ChineseSet;
  resumed: boolean;
  /** 從搜尋結果進來、還沒有紀錄：作答或看答案才開始計時與存檔。 */
  peek: boolean;
  sourceTitle: string;
  /** 交卷了才有。 */
  redo: Redo | null;
  onClear: () => void;
  onChooseMode: () => void;
}) {
  const store = useAttemptStore();
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const mode = useAttemptSelector((s) => s.mode);
  const answered = useAttemptSelector((s) => answeredChoices(s.answers));
  const allAnswers = useAttemptSelector((s) => s.answers);
  const persisted = useAttemptSelector(() => store.persisted);
  // 作答與檢討左右對照（選文｜題目），用寬的版面；開始畫面和列表同寬。
  useContentWidth('wide');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [params, setParams] = useLatestParams();
  const canFilter = submitted || mode === 'practice';
  const parsed = parseFilter(params);
  // 不能用的條件（作答中還沒有對錯、主題題組不用再選主題）不算，網址上有也不理。
  const filter: ChineseFilter = canFilter ? { ...parsed, ...(set.kind === 'unit' && { unit: null }), miss: submitted && parsed.miss } : NO_FILTER;
  const { type, unit, level, miss } = filter;
  // 沒選「沒拿滿分」時篩選和作答無關：作答一次不必重算整份。
  const answers = miss ? allAnswers : undefined;
  const sections = useMemo(() => filterSections(set.sections, { type, unit, level, miss }, answers), [set, type, unit, level, miss, answers]);
  const items = useMemo(() => setItems(set), [set]);
  const bar = useChineseSections(sections);
  const shown = setItems({ sections }).length;
  // 從搜尋結果進來（?item=23）：捲到那一題。只做一次，之後的篩選、交卷不再跳。
  const wanted = useRef(params.get('item'));
  useEffect(() => {
    const label = wanted.current;
    if (label === null) return;
    const frame = window.requestAnimationFrame(() => {
      wanted.current = null;
      goToChineseItem(label, true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const untouched = useAttemptSelector((s) => !hasProgress(s));
  const setFilter = (patch: Partial<ChineseFilter>) => setParams((p) => filterParams(p, { ...parseFilter(p), ...patch }), { preventScrollReset: true });
  const filterRef = useRef(setFilter);
  useEffect(() => {
    filterRef.current = setFilter;
  });
  // 成績裡的題號：那一題被篩掉時先列出全部，畫好了再跳過去。
  const pending = useRef<string | null>(null);
  const jump = (label: string) => {
    if (goToChineseItem(label)) return;
    pending.current = label;
    setFilter(NO_FILTER);
  };
  useEffect(() => {
    if (pending.current === null) return;
    goToChineseItem(pending.current);
    pending.current = null;
  }, [sections]);

  const onSubmit = useCallback(
    (reason: 'manual' | 'timeout') => {
      // 先讓成績畫出來，再把焦點與畫面移過去。
      flushSync(() => submitChineseAttempt(store, set, reason));
      // 作答前或上一次留下的篩選不帶進成績：先看到整份。
      filterRef.current(NO_FILTER);
      window.scrollTo({ top: 0 });
      headingRef.current?.focus({ preventScroll: true });
    },
    [store, set],
  );
  const what = set.kind === 'unit' ? '這個主題' : '這份卷子';
  const clearWarning = useClearWarning(redo);
  return (
    <SolutionsProvider set={set}>
      <div className="space-y-6">
        {resumed && !submitted && (
          <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
            <span>
              已接續上次的作答進度（{mode === 'exam' ? '考試模式' : '練習模式'}，已答 {answered} 題）。
            </span>
            <ClearControl onClear={onClear} label="清除重來" />
          </p>
        )}
        {peek && untouched && (
          <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
            <span>現在是練習模式，作答後才開始計時與記錄進度。</span>
            <button type="button" onClick={onChooseMode} className={btn('link', 'sm')}>
              改選作答方式
            </button>
          </p>
        )}
        {/* 主題題組沒有開始畫面，上次的成績寫在這裡。 */}
        {!submitted && set.kind === 'unit' && <LastScore paper={set.id} />}
        {!persisted && (
          <Alert tone="error" role="status">
            這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
          </Alert>
        )}
        {/* 交卷後工具列留著：題號標出對錯，用來檢討。 */}
        <PaperToolbar
          answered={answered}
          total={items.filter((i) => i.type !== 'constructed').length}
          itemsLabel="選擇題"
          sections={bar.sections}
          currentId={bar.currentId}
          onJump={goToChineseItem}
          onSubmit={onSubmit}
          waitForFirstAnswer={peek}
        />
        {submitted && redo && (
          <ResultSummary
            set={set}
            headingRef={headingRef}
            redo={redo}
            onJump={jump}
            actions={<ClearControl onClear={onClear} label="清除作答，重新開始" question={`確定要清除${what}的作答、成績與自評嗎？${clearWarning}清除後無法復原。`} />}
          />
        )}
        <PastPaper paper={set.kind === 'paper' ? set.id : undefined} place={pastPlace} score={(answers) => scoreChinesePaper(set, answers).items} />
        <div className="space-y-8">
          {canFilter && <FilterBar items={items} filter={filter} onChange={setFilter} shown={shown} submitted={submitted} byUnit={set.kind === 'paper'} />}
          {shown === 0 ? (
            <div className={calloutCls}>
              <p>{miss ? '沒有符合條件的題目：這個範圍的選擇題都拿滿分了。' : `${what}沒有符合條件的題目。`}</p>
              <button type="button" onClick={() => setFilter(NO_FILTER)} className={btn('link', 'sm')}>
                列出全部題目
              </button>
            </div>
          ) : (
            <PaperSections set={set} sections={sections} />
          )}
          {!submitted && (
            <div className="flex justify-end lg:justify-start">
              <ClearControl onClear={onClear} question={`確定要清除${what}的作答與計時嗎？`} />
            </div>
          )}
        </div>
        <SourceNote title={sourceTitle} />
      </div>
    </SolutionsProvider>
  );
}

/** 交卷後打開「只重寫錯的題」時換成那幾題。 */
function SessionBody({ onRedo, ...props }: Omit<Parameters<typeof ActiveSession>[0], 'redo'> & { onRedo: (finished: Finished) => boolean }) {
  const { set } = props;
  const { redo, retry } = useRedo({ paper: set.id, source: set, grade: (answers) => scoreChinesePaper(set, answers), selfKey: chineseSelfScores.key(set.id), onRedo });
  return retry ? <ChineseRetry set={set} {...retry} /> : <ActiveSession {...props} redo={redo} />;
}

interface Session {
  store: AttemptStore | null;
  resumed: boolean;
  peek: boolean;
  /** 清除後換一個新的：自評的狀態跟著重來。 */
  round: number;
}
const NEW_SESSION: Session = { store: null, resumed: false, peek: false, round: 0 };

/**
 * setup：還沒開始作答時的畫面（選練習或考試模式）；不給就直接開始練習（主題題組）。
 * header：開始作答後頁首縮成一行，題目才看得到。
 */
export function ChineseSession({
  set,
  header,
  setup,
  sourceTitle,
}: {
  set: ChineseSet;
  header: (compact: boolean) => ReactNode;
  setup?: (start: (mode: AttemptMode, limitSec: number | null) => void) => ReactNode;
  sourceTitle: string;
}) {
  // 搜尋結果的連結（?item=）直接開始練習，不用先選模式。
  const [params, setParams] = useLatestParams();
  const direct = setup === undefined;
  const begin = (mode: AttemptMode, limitSec: number | null) => AttemptStore.start(set.id, mode, limitSec, chineseAttemptPersistence);
  const [session, setSession] = useState<Session>(() => {
    const saved = loadChineseAttempt(set.id);
    // 卷子選過模式就算開始了，一題都沒寫也要能在頁首清除重選；主題題組沒有模式可選，寫過才算。
    if (saved) return { ...NEW_SESSION, store: new AttemptStore(saved, true, chineseAttemptPersistence), resumed: !direct || hasProgress(saved) };
    if (direct) return { ...NEW_SESSION, store: begin('practice', null) };
    // 只是來看一題：先不存檔，沒作答就離開的話，下次還是從選模式開始。
    if (params.has('item')) return { ...NEW_SESSION, store: new AttemptStore(createAttempt(set.id, 'practice', null), true, chineseAttemptPersistence), peek: true };
    return NEW_SESSION;
  });
  /** 重新開始：上一次的篩選與搜尋帶來的題號都不留。 */
  const resetParams = () => {
    const clean = (p: URLSearchParams) => {
      const next = filterParams(p, NO_FILTER);
      next.delete('item');
      return next;
    };
    if (clean(params).toString() !== params.toString()) setParams(clean, { preventScrollReset: true });
  };
  const start = (mode: AttemptMode, limitSec: number | null) => {
    if (mode === 'exam') resetParams();
    const store = begin(mode, limitSec);
    // 別的分頁已經寫過這一份時，接續的是那一份。
    switchView(() => setSession((s) => ({ ...NEW_SESSION, store, resumed: hasProgress(store.getState()), round: s.round })));
  };
  const chooseMode = () => {
    resetParams();
    switchView(() => setSession((s) => ({ ...NEW_SESSION, round: s.round + 1 })));
  };
  /** cleared：這裡的已經清掉。別的分頁已經重新開始時，清掉的只有這裡的舊畫面，接到那一次。 */
  const restart = (cleared: boolean) => {
    const other = cleared ? null : loadChineseAttempt(set.id);
    resetParams();
    const store = other ? new AttemptStore(other, true, chineseAttemptPersistence) : direct ? begin('practice', null) : null;
    switchView(() => setSession((s) => ({ ...NEW_SESSION, store, resumed: other !== null && (!direct || hasProgress(other)), round: s.round + 1 })));
  };
  const clear = () => restart(clearChineseAttempt(set.id, session.store?.getState()));
  const redo = (finished: Finished): boolean => {
    const result = session.store ? redoChineseAttempt(session.store.getState(), finished) : 'full';
    if (result !== 'full') restart(result === 'cleared');
    return result !== 'full';
  };
  return (
    <>
      {header(session.store !== null)}
      {session.store ? (
        <AttemptContext value={session.store}>
          <SelfScoreProvider key={session.round} storage={chineseSelfScores} setId={set.id}>
            <SessionBody
              set={set}
              resumed={session.resumed}
              peek={session.peek}
              sourceTitle={sourceTitle}
              onClear={clear}
              onRedo={redo}
              onChooseMode={chooseMode}
            />
          </SelfScoreProvider>
        </AttemptContext>
      ) : (
        <div className="space-y-8">
          <LastScore paper={set.id} />
          {setup?.(start)}
          <SourceNote title={sourceTitle} />
        </div>
      )}
    </>
  );
}

function Loaded<T>({ promise, children }: { promise: Promise<T>; children: (value: T) => ReactNode }) {
  return <>{children(use(promise))}</>;
}

/** 載入資料、失敗時可以重試。load 要穩定（useCallback）。 */
export function ChineseLoader<T>({
  id,
  load,
  renderError,
  title,
  children,
}: {
  id: string;
  load: () => Promise<T>;
  renderError: (error: unknown) => ReactNode | null;
  /** 載入中給報讀的頁面標題。 */
  title: string;
  children: (value: T) => ReactNode;
}) {
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => load(), [load, retry]);
  return (
    <DataErrorBoundary
      key={`${id}:${retry}`}
      onRetry={() => {
        forgetFailedLoads();
        setRetry((n) => n + 1);
      }}
      renderError={renderError}
    >
      <Suspense
        fallback={
          <div className="min-h-dvh py-10 text-center">
            <h1 className="sr-only">{title}</h1>
            <p role="status" className="text-muted">
              題目載入中…
            </p>
          </div>
        }
      >
        <Loaded promise={promise}>{children}</Loaded>
      </Suspense>
    </DataErrorBoundary>
  );
}

