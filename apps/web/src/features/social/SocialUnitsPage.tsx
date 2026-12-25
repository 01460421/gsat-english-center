/**
 * 社會「依主題挑歷屆題」（/social/units）：
 *   沒有 ?unit  主題清單，依分科（?subject=）與大類排列，附題數與進度；沒考過的主題也列出來。
 *   ?unit=his.Da  111–115 年這個主題的題目，依年度分段；可以再依年度、難度篩選。每題都是練習模式：作答、看答案與詳解。
 * 作答記在這台裝置，所有主題共用一筆，和整份卷子的作答分開（attempt.ts）。主題代碼在查詢字串裡：代碼有小數點，放在路徑會被當成檔名。
 */
import { SOCIAL_SUBJECTS, gradeSocialItem, gradeSocialSingle, isSocialSubject, socialItems, type SocialUnit } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { Suspense, use, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Row, Rows, calloutCls, rowsGroupCls } from '../../components/ui/Card';
import { ChoiceChip } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { useLatestParams } from '../../lib/useLatestParams';
import { useContentWidth } from '../../lib/contentWidth';
import { APP_NAME } from '../../modules';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { switchView } from '../exams/startView';
import { PastPaper } from '../study/PastPaper';
import { TopicUnits } from '../study/TopicUnits';
import { ClearControl } from '../math/components/ClearControl';
import { UNIT_ATTEMPT_ID, loadSocialAttempt, openUnitAttempt, resetUnitItems } from './attempt';
import { Pills } from './components/PaperParts';
import { SocialGroupView } from './components/SocialItem';
import { loadSocialUnitList, loadSocialUnitPractice, type SocialPaper, type SocialUnitList, type SocialUnitPractice } from './data';
import { LEVELS, LEVEL_LABELS, SUBJECT_SHORT_LABELS, itemLevel, parseFilter } from './filter';
import { SocialScopeContext, mixedItemKey, pastPlace } from './scope';

const stageNote = (u: SocialUnit) => (u.stage === 'junior' ? '國中範圍' : null);

/** 依大類分段，順序照主題清單。 */
function byTheme(units: readonly SocialUnit[]): { theme: string; units: SocialUnit[] }[] {
  const out: { theme: string; units: SocialUnit[] }[] = [];
  for (const u of units) {
    const last = out.at(-1);
    if (last && last.theme === u.theme) last.units.push(u);
    else out.push({ theme: u.theme, units: [u] });
  }
  return out;
}

function UnitList({ promise }: { promise: Promise<SocialUnitList> }) {
  const { units, items } = use(promise);
  const [params, setParams] = useSearchParams();
  const wanted = params.get('subject');
  const subject = isSocialSubject(wanted) ? wanted : 'history';
  const [done] = useState(() => new Set(loadSocialAttempt(UNIT_ATTEMPT_ID)?.revealed ?? []));
  return (
    <>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-meta font-semibold">分科</legend>
        <div className="flex flex-wrap gap-2">
          {SOCIAL_SUBJECTS.map((s) => (
            <ChoiceChip key={s} name="subject" checked={s === subject} onChange={() => setParams({ subject: s }, { replace: true, preventScrollReset: true })}>
              {SUBJECT_SHORT_LABELS[s]}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <div className="mt-5 space-y-4">
        {byTheme(units.filter((u) => u.subject === subject)).map(({ theme, units: list }) => (
          <section key={`${theme}-${list[0]?.id}`} aria-label={theme}>
            {/* 桌機：主題底下只有一個同名的單元時，那一列就是標題，不再重複一次。 */}
            <h2 className={`${rowsGroupCls}${list.length === 1 && list[0]?.name === theme ? ' lg:sr-only' : ''}`}>{theme}</h2>
            <Rows>
              {list.map((u) => {
                const mine = items.filter((i) => i.units.includes(u.id));
                const seen = mine.filter((i) => done.has(mixedItemKey(i.year, i.label))).length;
                return mine.length === 0 ? (
                  <Row key={u.id} title={u.name} note={stageNote(u)} end="這五年沒有考" />
                ) : (
                  <Row key={u.id} to={`/social/units?unit=${u.id}`} title={u.name} note={stageNote(u)} end={seen > 0 ? `歷屆題看過 ${seen}／${mine.length} 題` : `${mine.length} 題`} />
                );
              })}
            </Rows>
          </section>
        ))}
      </div>
      <p className="mt-6 text-meta text-muted">主題依 108 課綱的學習內容，由本站依題目內容標示，不是官方分類。一題可能同時屬於兩三個主題。</p>
    </>
  );
}

/** 只留這幾題；題組的共用題文保留。 */
function pickGroups(paper: SocialPaper, labels: ReadonlySet<string>) {
  return paper.sections.flatMap((s) =>
    s.groups.flatMap((g) => {
      const items = g.items.filter((i) => labels.has(i.label));
      return items.length > 0 ? [{ group: { ...g, items }, total: g.items.length, key: `${s.id}${g.id}` }] : [];
    }),
  );
}

function PracticeStatus({ practice }: { practice: SocialUnitPractice }) {
  const answers = useAttemptSelector((s) => s.answers);
  const revealed = useAttemptSelector((s) => s.revealed);
  const mine = practice.papers.flatMap((p) => {
    const labels = new Set(practice.items.filter((i) => i.paper === p.id).map((i) => i.label));
    return socialItems(p)
      .filter((i) => labels.has(i.label))
      .map((item) => ({ item, key: mixedItemKey(p.year, item.label) }));
  });
  const seen = mine.filter((m) => revealed.includes(m.key));
  const singles = seen.filter((m) => m.item.type === 'single');
  const correct = singles.filter((m) => gradeSocialSingle(m.item, answers[m.key]).status === 'correct').length;
  return (
    <p className="text-meta text-muted tabular-nums">
      這個主題的歷屆題看過 {seen.length}／{mine.length} 題{singles.length > 0 && `・單選答對 ${correct}／${singles.length} 題`}
    </p>
  );
}

function PracticeBody({ practice, onReset }: { practice: SocialUnitPractice; onReset: () => void }) {
  const store = useAttemptStore();
  const persisted = useAttemptSelector(() => store.persisted);
  const [params, setParams] = useLatestParams();
  const { level } = parseFilter(params);
  const years = practice.papers.map((p) => p.year);
  const year = years.find((y) => String(y) === params.get('year')) ?? null;
  const set = (key: 'year' | 'level', value: string | null) => {
    setParams(
      (p) => {
        if (value === null) p.delete(key);
        else p.set(key, value);
        return p;
      },
      { preventScrollReset: true },
    );
  };
  const shown = practice.papers
    .filter((p) => year === null || p.year === year)
    .map((paper) => {
      const mine = new Set(practice.items.filter((i) => i.paper === paper.id).map((i) => i.label));
      const labels = new Set(
        socialItems(paper)
          .filter((i) => mine.has(i.label) && (level === null || itemLevel(i) === level))
          .map((i) => i.label),
      );
      return { paper, count: labels.size, groups: pickGroups(paper, labels) };
    })
    .filter((p) => p.count > 0);
  const count = shown.reduce((n, p) => n + p.count, 0);
  const total = practice.items.length;
  return (
    <>
      <section aria-label="篩選題目" className="space-y-3 border-b border-line pb-5">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {years.length > 1 && <Pills legend="學年度" value={year === null ? null : String(year)} options={years.map((y) => ({ value: String(y), label: String(y) }))} onChange={(v) => set('year', v)} />}
          <Pills legend="難度" value={level} options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABELS[l] }))} onChange={(v) => set('level', v)} />
        </div>
        <div className="space-y-1">
          <p role="status" className="text-meta text-muted tabular-nums">
            {count === total ? `列出全部 ${total} 題` : `列出 ${total} 題中的 ${count} 題`}
            {level !== null && '；非選擇題沒有公布答對率，選了難度就不會列出'}
          </p>
          <PracticeStatus practice={practice} />
        </div>
        {!persisted && <p className="text-meta text-bad">這個瀏覽器無法儲存作答進度，重新整理後答案會遺失。</p>}
      </section>
      <PastPaper
        place={pastPlace}
        score={(answers) => Object.fromEntries(practice.papers.flatMap((p) => socialItems(p).map((i) => [mixedItemKey(p.year, i.label), gradeSocialItem(i, answers[mixedItemKey(p.year, i.label)])] as const)))}
      />
      {count === 0 ? (
        <div className={calloutCls}>
          <p>沒有符合條件的題目。</p>
          <button type="button" onClick={() => setParams(() => new URLSearchParams({ unit: practice.unit.id }), { preventScrollReset: true })} className={btn('link', 'sm')}>
            列出全部題目
          </button>
        </div>
      ) : (
        shown.map(({ paper, count: n, groups }) => (
          <section key={paper.id} aria-labelledby={`unit-${paper.id}`}>
            <h2 id={`unit-${paper.id}`} className="pb-5 text-section font-bold">
              {paper.year} 學年度<span className="ml-2 text-meta font-normal text-muted">{n} 題</span>
            </h2>
            <SocialScopeContext value={{ paperId: paper.id, year: paper.year, mixed: true }}>
              {groups.map((g) => (
                <SocialGroupView key={g.key} group={g.group} total={g.total} />
              ))}
            </SocialScopeContext>
          </section>
        ))
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        {practice.next ? (
          <Link to={`/social/units?unit=${practice.next.id}`} className={btn('secondary', 'md', 'whitespace-normal!')}>
            下一個主題：{practice.next.name}
          </Link>
        ) : (
          <span />
        )}
        <ClearControl onClear={onReset} label="重做這個主題" question="要清除這個主題的作答與自我檢查嗎？其他主題不受影響。" />
      </div>
      <p className="text-meta text-muted">試題來源：官方 {years.join('、')} 學年度社會考科試題。內容如有出入，以官方檔案為準。</p>
    </>
  );
}

function UnitPractice({ promise }: { promise: Promise<SocialUnitPractice | null> }) {
  const practice = use(promise);
  const [store] = useState(openUnitAttempt);
  const [round, setRound] = useState(0);
  if (!practice) {
    return (
      <section className="py-6 lg:pt-0">
        <title>{`找不到這個主題｜${APP_NAME}`}</title>
        <h1 className="text-title">找不到這個主題</h1>
        <p className="mt-2 text-muted">網址裡的主題代碼可能打錯了。</p>
        <Link to="/social/units" className={btn('primary', 'md', 'mt-5')}>
          看全部主題
        </Link>
      </section>
    );
  }
  const { unit } = practice;
  const reset = () => {
    resetUnitItems(store, practice.items.map((i) => mixedItemKey(i.year, i.label)));
    switchView(() => setRound((n) => n + 1));
  };
  return (
    <>
      <title>{`${unit.name}｜社會依主題挑歷屆題｜${APP_NAME}`}</title>
      <header className="mb-5">
        <h1 className="text-title lg:text-title-lg">{unit.name}</h1>
        <p className="mt-1 text-meta text-muted">
          {[SUBJECT_SHORT_LABELS[unit.subject], unit.theme !== unit.name && unit.theme, stageNote(unit)].filter(Boolean).join('・')}
        </p>
        <TopicUnits subjects={['so']} topic={unit.id} />
      </header>
      {practice.items.length === 0 ? (
        <p className={calloutCls}>111–115 學年度的學測沒有考這個主題。</p>
      ) : (
        <AttemptContext value={store}>
          <div key={round} className="space-y-8">
            <PracticeBody practice={practice} onReset={reset} />
          </div>
        </AttemptContext>
      )}
    </>
  );
}

function ListHeader() {
  return (
    <header className="mb-5">
      <title>{`依主題挑歷屆題｜社會歷屆試題｜${APP_NAME}`}</title>
      <h1 className="text-title lg:text-title-lg">社會：依主題挑歷屆題</h1>
      <p className="mt-1 text-muted">選一個主題，把 111–115 學年度考過的題目放在一起寫。每題寫完就看答案與詳解。</p>
    </header>
  );
}

export default function SocialUnitsPage() {
  const [params] = useSearchParams();
  const unit = params.get('unit');
  const [retry, setRetry] = useState(0);
  const listPromise = useMemo(() => (unit === null ? loadSocialUnitList() : null), [unit, retry]);
  const practicePromise = useMemo(() => (unit === null ? null : loadSocialUnitPractice(unit)), [unit, retry]);
  // 回到清單時停在這個主題的分科：代碼的前綴就是分科。
  useContentWidth(unit === null ? 'standard' : 'reading');
  const back = SOCIAL_SUBJECTS.find((s) => unit?.startsWith(`${s.slice(0, 3)}.`));
  return (
    <article>
      <Link to={unit === null ? '/social' : `/social/units${back ? `?subject=${back}` : ''}`} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {unit === null ? '社會歷屆試題列表' : '全部主題'}
      </Link>
      {listPromise && <ListHeader />}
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
              {practicePromise && <h1 className="sr-only">社會：依主題挑歷屆題</h1>}
              <p role="status" className="text-muted">
                題目載入中…
              </p>
            </div>
          }
        >
          {listPromise && <UnitList promise={listPromise} />}
          {practicePromise && <UnitPractice key={unit} promise={practicePromise} />}
        </Suspense>
      </DataErrorBoundary>
    </article>
  );
}
