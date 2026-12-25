/**
 * 數學「依主題挑歷屆題」（/math/units）：
 *   沒有 ?unit           主題清單，依大類分組，附題數、平均全國答對率與進度；可以只看一個考科（?subject=）。
 *   ?unit=trigonometry   這個主題在各考科、各年度的題目，新的在前面；可以再依考科、學年度、難度篩選。
 * 每題都是練習模式：作答、看答案與詳解。作答記在這台裝置，所有主題共用一筆，和整份卷子的作答分開（attempt.ts）。
 * 清單只下載題目索引（math/units.json）；練習頁只下載列出來的那幾卷，題目多的主題分頁列出。
 */
import { MATH_LEVELS, MATH_LEVEL_RANGES, gradeMathItem, iterateMathItems, mathUnitItemKey, mathUnitLabel, type MathGroup, type MathUnit, type MathUnitItem } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Alert } from '../../components/ui/Alert';
import { Row, Rows, calloutCls, rowsGroupCls } from '../../components/ui/Card';
import { Select } from '../../components/ui/Field';
import { ChoiceChip } from '../../components/ui/Tabs';
import { labelCls } from '../../components/ui/fields';
import { forgetFailedLoads } from '../../data/client';
import { loadMathPaper, loadMathUnits, mathShortName, type MathUnitIndex } from '../../data/math';
import { useLatestParams } from '../../lib/useLatestParams';
import { useContentWidth } from '../../lib/contentWidth';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { switchView } from '../exams/startView';
import { PastPaper, type PastPlace } from '../study/PastPaper';
import { TopicUnits } from '../study/TopicUnits';
import type { AnswerValue } from '../exams/scoring';
import { UNIT_ATTEMPT_ID, loadSelfScores, openUnitAttempt, resetUnitItems, saveSelfScore, seenUnitItems, type SelfScores } from './attempt';
import { ClearControl } from './components/ClearControl';
import { MathGroupView } from './components/MathItem';
import { SelfAssess } from './components/SelfAssess';
import { MathItemScopeContext } from './itemScope';
import { loadKatex } from './katex';
import { SolutionsProvider } from './solutions';
import { SUBJECT_TABS, subjectOfPaperId, yearOfPaperId, type SubjectTab } from './subjects';
import { LEVEL_CODES, averageRate, itemKeyOf, itemsOfUnit, matchesUnitFilter, pagesOf, parseUnit, parseUnitFilter, unitThemes, type PaperSlice, type UnitFilter } from './units';
import './math.css';

const unitsPath = (params: Record<string, string | null>) => {
  const kept = Object.entries(params).filter((e): e is [string, string] => e[1] !== null);
  return `/math/units${kept.length > 0 ? `?${new URLSearchParams(kept).toString()}` : ''}`;
};

/** 考科分頁 → 單元複習的科目。舊課綱數學沒有分 A、B。 */
const UNIT_SUBJECTS: Record<SubjectTab, readonly string[]> = { a: ['ma'], b: ['mb'], old: ['ma', 'mb'], 'ast-a': ['mj'], 'ast-b': ['my'] };

// ───────────── 主題清單 ─────────────

function UnitList({ promise }: { promise: Promise<MathUnitIndex> }) {
  const { items } = use(promise);
  const [params, setParams] = useSearchParams();
  const { subject } = parseUnitFilter(params);
  const [seen] = useState(seenUnitItems);
  const choices = SUBJECT_TABS.filter((t) => items.some((i) => subjectOfPaperId(i.paper) === t.value));
  const select = (value: SubjectTab | null) => setParams(value === null ? {} : { subject: value }, { replace: true, preventScrollReset: true });
  return (
    <>
      <fieldset className="min-w-0">
        <legend className={labelCls}>考科</legend>
        <div className="flex flex-wrap gap-2">
          <ChoiceChip name="unit-subject" checked={subject === null} onChange={() => select(null)}>
            全部
          </ChoiceChip>
          {choices.map((t) => (
            <ChoiceChip key={t.value} name="unit-subject" checked={subject === t.value} onChange={() => select(t.value)}>
              {t.label}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <div className="mt-5 space-y-4">
        {unitThemes(items, subject).map((theme) => (
          <section key={theme.label} aria-label={theme.label}>
            <h2 className={rowsGroupCls}>{theme.label}</h2>
            <Rows>
              {theme.rows.map(({ unit, items: mine }) => {
                if (mine.length === 0) return <Row key={unit} title={mathUnitLabel(unit)} end="還沒有考過" />;
                const done = mine.filter((i) => seen.has(itemKeyOf(i))).length;
                const rate = averageRate(mine);
                return (
                  <Row
                    key={unit}
                    to={unitsPath({ unit, subject })}
                    title={mathUnitLabel(unit)}
                    note={rate !== null && `平均全國答對率 ${rate}%`}
                    end={done > 0 ? `歷屆題看過 ${done}／${mine.length} 題` : `${mine.length} 題`}
                  />
                );
              })}
            </Rows>
          </section>
        ))}
      </div>
      <p className="mt-6 text-meta text-muted">
        主題由本站依題目內容標示，不是官方分類；一題可能同時屬於兩三個主題。平均答對率由官方公布的各題答對率（多選題是得分率）計算，不含非選擇題。
      </p>
    </>
  );
}

// ───────────── 一個主題的題目 ─────────────

/** 舊課綱題目的範圍：學測卷對現行學測，指定科目考試（101–110 的數學甲、數學乙）對現行分科測驗。 */
function scopeNote(item: MathUnitItem): string | null {
  if (item.scope === null) return null;
  const exam = item.paper.startsWith('ast-') ? '分科測驗' : '學測';
  return item.scope === 'out' ? `現行${exam}不考` : `部分超出現行${exam}範圍`;
}

/** 題號旁邊的一行：答對率、難度、是否超出現行範圍。 */
function noteOf(item: MathUnitItem): string {
  return [
    item.rate !== null && `${item.type === 'multi' ? '全國得分率' : '全國答對率'} ${Math.round(item.rate * 100)}%`,
    item.level && (item.rate === null ? `${item.level}（本站估計）` : item.level),
    scopeNote(item),
  ]
    .filter(Boolean)
    .join('・');
}

/** 一卷裡標了這個主題的題目；題組保留共用題文，只列出部分小題時說明清楚。 */
function PaperQuestions({ slice, unit, selfScores, onSelfScore }: { slice: PaperSlice; unit: MathUnit; selfScores: SelfScores; onSelfScore: (key: string, v: number | undefined) => void }) {
  const paper = use(loadMathPaper(slice.paper));
  const byLabel = new Map(slice.items.map((i) => [i.label, i]));
  const groups = paper.sections.flatMap((s) =>
    s.groups.flatMap((g): { group: MathGroup; total: number }[] => {
      const items = g.items.filter((i) => byLabel.has(i.label));
      return items.length > 0 ? [{ group: { ...g, items }, total: g.items.length }] : [];
    }),
  );
  const scope = {
    paperId: paper.id,
    paperName: mathShortName(paper),
    note: (label: string) => {
      const item = byLabel.get(label);
      return item ? noteOf(item) : null;
    },
  };
  return (
    <MathItemScopeContext value={scope}>
      <SolutionsProvider paperId={paper.id}>
        {groups.map(({ group, total }) => (
          <MathGroupView
            key={group.id}
            group={group}
            note={
              group.items.length < total && (
                <>
                  這個題組有 {total} 題，這裡只列出標了「{mathUnitLabel(unit)}」、符合篩選的 {group.items.length} 題。
                  <Link to={`/math/${paper.id}`} className="text-primary underline">
                    看整份 {scope.paperName}
                  </Link>
                </>
              )
            }
            renderSelfAssess={(item) => {
              if (item.type !== 'constructed') return null;
              const row = byLabel.get(item.label);
              const key = row ? itemKeyOf(row) : item.label;
              return <SelfAssess item={item} value={selfScores[key]} onChange={(v) => onSelfScore(key, v)} />;
            }}
          />
        ))}
      </SolutionsProvider>
    </MathItemScopeContext>
  );
}

/** 看過的選擇（填）題答對幾題：只有看過答案的那幾卷要下載（通常已經在畫面上）。 */
function CorrectCount({ items }: { items: readonly MathUnitItem[] }) {
  const answers = useAttemptSelector((s) => s.answers);
  let correct = 0;
  for (const paperId of new Set(items.map((i) => i.paper))) {
    const paper = use(loadMathPaper(paperId));
    const wanted = new Map(items.filter((i) => i.paper === paperId).map((i) => [i.label, itemKeyOf(i)]));
    for (const { item } of iterateMathItems(paper)) {
      const key = wanted.get(item.label);
      if (key === undefined) continue;
      const outcome = gradeMathItem(item, answers[key]);
      if (outcome.kind === 'auto' && outcome.status === 'correct') correct += 1;
    }
  }
  return <>答對 {correct} 題</>;
}

function Progress({ items }: { items: readonly MathUnitItem[] }) {
  const revealed = useAttemptSelector((s) => s.revealed);
  const seen = items.filter((i) => revealed.includes(itemKeyOf(i)));
  const graded = seen.filter((i) => i.type !== 'constructed');
  if (seen.length === 0) return null;
  return (
    <p className="text-meta text-muted tabular-nums">
      這個主題的歷屆題看過 {seen.length}／{items.length} 題
      {graded.length > 0 && (
        <Suspense fallback={null}>
          ；選擇（填）題 {graded.length} 題中<CorrectCount items={graded} />
        </Suspense>
      )}
    </p>
  );
}

function FilterSelect({ label, value, all, options, onChange }: { label: string; value: string | null; all: string; options: readonly { value: string; label: string; count: number }[]; onChange: (v: string | null) => void }) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 sm:flex-none">
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <Select compact id={id} wrapperClassName="flex sm:w-44" className="w-full" value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value === '' ? null : e.currentTarget.value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}（{o.count} 題）
          </option>
        ))}
      </Select>
    </div>
  );
}

type FilterKey = 'subject' | 'year' | 'level' | 'scope';

/** 選項的題數照其他條件算：選了數學A，學年度就只數數學A 的題目。 */
function Filters({ items, filter, onChange }: { items: readonly MathUnitItem[]; filter: UnitFilter; onChange: (key: FilterKey, value: string | null) => void }) {
  const count = (patch: Partial<UnitFilter>) => items.filter((i) => matchesUnitFilter(i, { ...filter, ...patch })).length;
  const years = [...new Set(items.map((i) => yearOfPaperId(i.paper)))];
  const showScope = filter.inScope || items.some((i) => i.scope === 'out');
  return (
    <>
      <div className="flex gap-3">
        <FilterSelect
          label="考科"
          all="全部考科"
          value={filter.subject}
          options={SUBJECT_TABS.map((t) => ({ value: t.value, label: t.label, count: count({ subject: t.value }) })).filter((o) => o.count > 0 || o.value === filter.subject)}
          onChange={(v) => onChange('subject', v)}
        />
        <FilterSelect
          label="學年度"
          all="全部年度"
          value={filter.year === null ? null : String(filter.year)}
          options={years.map((y) => ({ value: String(y), label: String(y), count: count({ year: y }) })).filter((o) => o.count > 0 || o.value === String(filter.year))}
          onChange={(v) => onChange('year', v)}
        />
      </div>
      <fieldset className="min-w-0">
        <legend className={labelCls}>難度</legend>
        <div className="flex flex-wrap gap-2">
          <ChoiceChip name="unit-level" checked={filter.level === null} onChange={() => onChange('level', null)}>
            全部
          </ChoiceChip>
          {MATH_LEVELS.map((l) => (
            <ChoiceChip key={l} name="unit-level" checked={filter.level === l} onChange={() => onChange('level', LEVEL_CODES[l])}>
              {l}
              <span className="font-normal tabular-nums">{count({ level: l })}</span>
            </ChoiceChip>
          ))}
        </div>
        <p className="mt-2 text-meta text-muted">
          難度依全國答對率（多選題是得分率）：{MATH_LEVELS.map((l) => `${l} ${MATH_LEVEL_RANGES[l]}`).join('、')}。非選擇題沒有公布答對率，難度是本站估計。
        </p>
      </fieldset>
      {showScope && (
        <fieldset className="min-w-0">
          <legend className={labelCls}>範圍</legend>
          <div className="flex flex-wrap gap-2">
            <ChoiceChip name="unit-scope" checked={!filter.inScope} onChange={() => onChange('scope', null)}>
              全部
            </ChoiceChip>
            <ChoiceChip name="unit-scope" checked={filter.inScope} onChange={() => onChange('scope', 'in')}>
              只列現行範圍
              <span className="font-normal tabular-nums">{count({ inScope: true })}</span>
            </ChoiceChip>
          </div>
          <p className="mt-2 text-meta text-muted">舊課綱（110 學年度以前）有些題目的主題現行考試已經不考；只有部分選項超出的題目照列，並註明在題號旁邊。</p>
        </fieldset>
      )}
    </>
  );
}

/** 列出來的題目，一次一頁。新的一頁接在下面，焦點移到那一頁的開頭。 */
function Questions({ items, unit }: { items: readonly MathUnitItem[]; unit: MathUnit }) {
  const [selfScores, setSelfScores] = useState<SelfScores>(() => loadSelfScores(UNIT_ATTEMPT_ID));
  const pages = useMemo(() => pagesOf(items), [items]);
  const [shown, setShown] = useState(1);
  const lastPageRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (moveFocus.current) lastPageRef.current?.focus({ preventScroll: true });
    moveFocus.current = false;
  }, [shown]);
  const setSelf = (key: string, v: number | undefined) => {
    setSelfScores(saveSelfScore(UNIT_ATTEMPT_ID, key, v, selfScores));
  };
  const size = (page: readonly PaperSlice[]) => page.reduce((n, s) => n + s.items.length, 0);
  const visible = pages.slice(0, shown);
  const next = pages[shown];
  const listed = visible.reduce((n, p) => n + size(p), 0);
  return (
    <>
      {visible.map((page, i) => (
        <div key={i} ref={i === visible.length - 1 ? lastPageRef : undefined} tabIndex={-1} role="group" aria-label={`第 ${i + 1} 頁題目`} className="outline-none">
          {page.map((slice) => (
            <Suspense
              key={slice.paper}
              fallback={
                <p role="status" className="min-h-96 border-t border-line pt-5 text-muted">
                  題目載入中…
                </p>
              }
            >
              <PaperQuestions slice={slice} unit={unit} selfScores={selfScores} onSelfScore={setSelf} />
            </Suspense>
          ))}
        </div>
      ))}
      {next && (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={() => {
              moveFocus.current = true;
              setShown((n) => n + 1);
            }}
            className={btn('secondary', 'md')}
          >
            再列出 {size(next)} 題
          </button>
          <span className="text-meta text-muted tabular-nums">
            已列出 {listed}／{items.length} 題
          </span>
        </p>
      )}
    </>
  );
}

/** 「gsat-matha-115:3」→ 那一份卷子的第 3 題。 */
const pastPlace: PastPlace = (key) => [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
/** 看了答案的那幾題對不對：題目已經在畫面上，那幾份卷子都下載好了。 */
async function scoreSeen(answers: Readonly<Record<string, AnswerValue>>, keys: readonly string[]) {
  const papers = await Promise.all([...new Set(keys.map((k) => pastPlace(k)![0]))].map(loadMathPaper));
  return Object.fromEntries(papers.flatMap((p) => [...iterateMathItems(p)].map(({ item }) => [mathUnitItemKey(p.id, item.label), gradeMathItem(item, answers[mathUnitItemKey(p.id, item.label)])] as const)));
}

function PracticeBody({ unit, all, nextUnit, onReset }: { unit: MathUnit; all: readonly MathUnitItem[]; nextUnit: MathUnit | null; onReset: () => void }) {
  const store = useAttemptStore();
  const persisted = useAttemptSelector(() => store.persisted);
  const [params, setParams] = useLatestParams();
  const filter = parseUnitFilter(params);
  const { subject, year, level, inScope } = filter;
  const items = useMemo(() => all.filter((i) => matchesUnitFilter(i, { subject, year, level, inScope })), [all, subject, year, level, inScope]);
  const set = (key: FilterKey, value: string | null) => {
    setParams(
      (p) => {
        if (value === null) p.delete(key);
        else p.set(key, value);
        return p;
      },
      { preventScrollReset: true },
    );
  };
  return (
    <>
      <section aria-label="篩選題目" className="space-y-4">
        <Filters items={all} filter={filter} onChange={set} />
        <div>
          <p role="status" className="text-meta text-muted tabular-nums">
            {items.length === all.length ? `全部 ${all.length} 題` : `${all.length} 題中符合條件的 ${items.length} 題`}
          </p>
          <Progress items={all} />
        </div>
        {!persisted && (
          <Alert tone="error" role="status">
            這個瀏覽器無法儲存作答進度（可能是無痕模式或停用了網站資料），重新整理後答案會遺失。
          </Alert>
        )}
      </section>
      <PastPaper place={pastPlace} score={scoreSeen} />
      {items.length === 0 ? (
        <div className={calloutCls}>
          <p>沒有符合條件的題目。</p>
          <button type="button" onClick={() => setParams(() => new URLSearchParams({ unit }), { preventScrollReset: true })} className={btn('link', 'sm')}>
            列出這個主題的全部題目
          </button>
        </div>
      ) : (
        <Questions key={`${subject}-${year}-${level}-${inScope}`} items={items} unit={unit} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        {nextUnit ? (
          <Link to={unitsPath({ unit: nextUnit, subject })} className={btn('secondary', 'md', 'whitespace-normal!')}>
            下一個主題：{mathUnitLabel(nextUnit)}
          </Link>
        ) : (
          <span />
        )}
        <ClearControl onClear={onReset} label="重做這個主題" question="要清除這個主題的作答與自評嗎？其他主題與整份卷子的作答不受影響。" />
      </div>
      <p className="text-meta text-muted">
        試題來源：官方 {Math.min(...all.map((i) => yearOfPaperId(i.paper)))}–{Math.max(...all.map((i) => yearOfPaperId(i.paper)))} 學年度的數學試題，各題出處寫在題號前面。詳解為本站撰寫，不是官方解答。內容如有出入，以官方檔案為準。
      </p>
    </>
  );
}

function UnitPractice({ promise, unit }: { promise: Promise<MathUnitIndex>; unit: MathUnit }) {
  const index = use(promise);
  use(loadKatex());
  const [params] = useSearchParams();
  const { subject } = parseUnitFilter(params);
  const all = useMemo(() => itemsOfUnit(index.items, unit), [index, unit]);
  const order = unitThemes(index.items, subject).flatMap((t) => t.rows.filter((r) => r.items.length > 0).map((r) => r.unit));
  const nextUnit = order[order.indexOf(unit) + 1] ?? null;
  const [store] = useState(openUnitAttempt);
  const [round, setRound] = useState(0);
  const reset = () => {
    resetUnitItems(store, all.map(itemKeyOf));
    switchView(() => setRound((n) => n + 1));
  };
  const rate = averageRate(all);
  const tab = SUBJECT_TABS.find((t) => t.value === subject);
  return (
    <>
      <title>{`${mathUnitLabel(unit)}｜數學依主題挑歷屆題｜${APP_NAME}`}</title>
      <header className="mb-5">
        <h1 className="text-title lg:text-title-lg">{mathUnitLabel(unit)}</h1>
        {all.length > 0 && (
          <p className="mt-1 text-meta text-muted tabular-nums">
            {new Set(all.map((i) => i.paper)).size} 份卷子考過，共 {all.length} 題{tab && `，其中${tab.label} ${all.filter((i) => subjectOfPaperId(i.paper) === tab.value).length} 題`}{rate !== null && `・平均全國答對率 ${rate}%`}
          </p>
        )}
        <TopicUnits subjects={subject === null ? ['ma', 'mb', 'mj', 'my'] : UNIT_SUBJECTS[subject]} topic={unit} />
      </header>
      {all.length === 0 ? (
        <p className={calloutCls}>本站收錄的卷子還沒有考過這個主題。</p>
      ) : (
        <AttemptContext value={store}>
          <div key={round} className="space-y-8">
            <PracticeBody unit={unit} all={all} nextUnit={nextUnit} onReset={reset} />
          </div>
        </AttemptContext>
      )}
    </>
  );
}

function UnitNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這個主題｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這個主題</h1>
      <p className="mt-2 text-muted">網址裡的主題代碼可能打錯了。</p>
      <Link to="/math/units" className={btn('primary', 'md', 'mt-5')}>
        看全部主題
      </Link>
    </section>
  );
}

function ListHeader() {
  return (
    <header className="mb-5">
      <title>{`依主題挑歷屆題｜數學歷屆試題｜${APP_NAME}`}</title>
      <h1 className="text-title lg:text-title-lg">數學：依主題挑歷屆題</h1>
      <p className="mt-1 max-w-3xl text-muted">選一個主題，把學測與分科測驗歷年考過的題目放在一起寫。每題寫完就看答案、全國答對率與詳解。</p>
    </header>
  );
}

export default function MathUnitsPage() {
  const [params] = useSearchParams();
  const requested = params.get('unit');
  const unit = parseUnit(requested);
  const { subject } = parseUnitFilter(params);
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => loadMathUnits(), [retry]);
  const practicing = requested !== null;
  // 單元清單和列表同寬；進到一個單元就是一題接一題的作答。
  useContentWidth(practicing && unit !== null ? 'reading' : 'standard');
  useEffect(() => {
    // 練習頁才需要 KaTeX：和題目同時開始下載（失敗時由 UnitPractice 的 use() 交給錯誤邊界）。
    if (practicing) loadKatex().catch(() => undefined);
  }, [practicing, retry]);
  return (
    <article>
      <Link to={practicing ? unitsPath({ subject }) : `/math${subject !== null && subject !== 'a' ? `?subject=${subject}` : ''}`} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {practicing ? '全部主題' : '數學歷屆試題列表'}
      </Link>
      {!practicing && <ListHeader />}
      {practicing && unit === null ? (
        <UnitNotFound />
      ) : (
        <DataErrorBoundary
          key={`${unit}:${retry}`}
          onRetry={() => {
            forgetFailedLoads();
            setRetry((n) => n + 1);
          }}
        >
          <Suspense
            fallback={
              <div className="min-h-dvh py-10 text-center">
                {practicing && <h1 className="sr-only">數學：依主題挑歷屆題</h1>}
                <p role="status" className="text-muted">
                  題目載入中…
                </p>
              </div>
            }
          >
            {unit === null ? <UnitList promise={promise} /> : <UnitPractice key={unit} promise={promise} unit={unit} />}
          </Suspense>
        </DataErrorBoundary>
      )}
    </article>
  );
}
