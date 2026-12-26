/**
 * 題型練習的入口頁（/practice；docs/design/highlighter-redesign.md §3、§4）：
 *   1. 下一步：做到一半的題組，沒有就建議一組（全頁唯一的螢光筆與實心按鈕）；
 *   2. 選題型與難度：題型名稱連到題型頁，三種難度各一顆淡底的按鈕（幾組、做過幾組；沒有題組顯示「出題中」）；
 *   3. 寫作：中譯英、作文、寫作紀錄、國寫範文（清單照 modules.ts 的 practiceHubGroups，不另外寫一份）；
 *   4. 學習進度、三種難度給誰（SPEC §3.1）、AI 題目怎麼來的（SPEC §5）。
 * 題庫索引載入失敗時選單區顯示錯誤與「再試一次」，下面仍列出六種題型的連結，其他照常顯示。
 *
 * 桌機（docs/design/desktop-ui.md §5.2）：
 *   - lg 起選單改成「題型 × 難度」矩陣表格（useMediaQuery 二選一，R3），每格兩行：難度、「25 組」或「已做 3／25・72%」；
 *     連結的可存取名稱一字不改（「詞彙題・穩定基礎：25 組，已做 3 組」，答對率放 aria-describedby），沒有題組的格仍是
 *     role="group"、名稱「…：出題中」（tests/practice.spec.ts、overview.spec.ts 用這些名稱）；
 *   - main ≥ ws（58.5rem）：選單、寫作與進度用整個寬度，最下面左右並排「三種難度給誰」、「AI 題目怎麼來的」，再接
 *     本站仿真中譯英、作文的連結。這一頁沒有輸入框，依 useMainTier 換樹沒有焦點問題（R4）。
 */
import { ChevronRight } from 'lucide-react';
import { Suspense, use, useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { btn } from '../../components/ui/buttons';
import { Row, Rows, Section, rowsCls } from '../../components/ui/Card';
import { Mark } from '../../components/ui/Mark';
import { PRACTICE_SECTION_TYPES, groupKey, loadPracticeIndex, type BankIndex, type PracticeSectionType, type Tier } from '../../data/bank';
import { forgetFailedLoads } from '../../data/client';
import { useIsDesktop, useMainTier } from '../../lib/media';
import { getPage, practiceHubGroups, type PagePath } from '../../modules';
import { foundationOpen, lessonOpen } from '../study/open';
import { usePageFeatureFlags } from '../assistant/lib/useAssistantEnabled';
import { loadAttempt } from '../exams/attempt';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { formatPercent } from '../exams/scoring';
import { ProgressSummary } from '../progress/ProgressSummary';
import { cellKey, usePracticeHistory, type PracticeHistory } from './history';
import { PRACTICE_SECTION_HINTS, PRACTICE_SECTION_LABELS, TIER_AUDIENCE, TIER_LABELS, TIERS, practicePath, sectionSlug } from './labels';
import { attemptActivity } from './attemptActivity';
import { cellAccuracy, cellProgress, defaultTier } from './pick';
import { practiceAttemptIdForKey } from './practiceExam';

type HubItem = ReturnType<typeof practiceHubGroups>[number]['items'][number];

/** 單元與基礎、寫作那兩組每一列的說明。還沒開放的不寫進去。 */
const HUB_NOTES: Partial<Record<PagePath, string>> = {
  '/review/today': `到期的題${foundationOpen() ? '與基礎能力' : ''}，做到你選的分鐘數`,
  '/review': `每一科、每一個單元的重點、${lessonOpen() ? '上課' : '例題'}與練習`,
  '/foundation': '從卡住的地方補起，一次 5 到 15 分鐘',
  '/zh': '推薦選文、課外閱讀、詩詞、成語字詞卡與國寫練習',
  '/translation': '歷屆與本站仿真的翻譯題',
  '/composition': '歷屆與本站仿真的作文題',
  '/writing': '寫過的答案、分數與評語',
  '/zh-writing': '國語文寫作的示範文章',
};

function TierGuide() {
  return (
    <Section title="三種難度給誰">
      <dl className="space-y-3">
        {TIERS.map((tier) => (
          <div key={tier}>
            <dt className="font-semibold">{TIER_LABELS[tier]}</dt>
            <dd>{TIER_AUDIENCE[tier].who}</dd>
            <dd className="text-meta text-muted">題目難度：{TIER_AUDIENCE[tier].level}。</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-3xl text-meta text-muted">
        練習時答對率約七成最有效率：常常全對就往上一級，錯一半以上就往下一級。級分是本站依 111–115 學年度級分人數換算的非官方對照。
      </p>
    </Section>
  );
}

/** 做到一半的題組：作答過、還沒交卷，取最近作答的那一組。 */
function resumable(history: PracticeHistory): { section: PracticeSectionType; tier: Tier; answered: number } | null {
  let best: { section: PracticeSectionType; tier: Tier; answered: number; at: string } | null = null;
  for (const section of PRACTICE_SECTION_TYPES) {
    for (const tier of TIERS) {
      const key = history.current[cellKey(section, tier)];
      const attempt = key ? loadAttempt(practiceAttemptIdForKey(key)) : null;
      const answered = attempt && attempt.submittedAt === null ? Object.values(attempt.answers).filter((a) => a.length > 0).length : 0;
      if (attempt && answered > 0 && (!best || attempt.updatedAt > best.at)) best = { section, tier, answered, at: attempt.updatedAt };
    }
  }
  return best;
}

/** 沒有做到一半的題組時建議哪一格：做過的題型裡答對率最低的；都沒做過就從詞彙題開始。難度照題型頁的預設。 */
export function suggestCell(history: PracticeHistory, index: BankIndex): { section: PracticeSectionType; tier: Tier; why: string } | null {
  const open = PRACTICE_SECTION_TYPES.filter((s) => index.groups.some((g) => g.section_type === s));
  let weakest: { section: PracticeSectionType; rate: number } | null = null;
  for (const section of open) {
    let correct = 0;
    let total = 0;
    for (const tier of TIERS) {
      const a = cellAccuracy(index.groups, history, section, tier);
      correct += a?.correct ?? 0;
      total += a?.total ?? 0;
    }
    if (total > 0 && (!weakest || correct / total < weakest.rate)) weakest = { section, rate: correct / total };
  }
  const section = weakest?.section ?? open[0];
  if (!section) return null;
  const why = weakest ? `你做過的題型裡，這一種答對率最低（${formatPercent(weakest.rate)}）` : '一組做完就有解析，從這裡開始';
  return { section, tier: defaultTier(index.groups, history, section, attemptActivity), why };
}

/** 最上面的下一步（全頁唯一的螢光筆與實心按鈕）：做到一半的題組，沒有就建議一組。 */
function NextStep({ history, index }: { history: PracticeHistory; index: BankIndex }) {
  const step = useMemo(() => {
    const found = resumable(history);
    const key = found && history.current[cellKey(found.section, found.tier)];
    const entry = key ? index.groups.find((g) => groupKey(g) === key) : undefined;
    if (found && entry) return { ...found, lead: '上次做到一半', detail: `已答 ${found.answered}／${entry.question_count} 題`, cta: '接著做' };
    const next = suggestCell(history, index);
    return next && { ...next, lead: '下一組', detail: next.why, cta: '做一組' };
  }, [history, index]);
  if (!step) return null;
  const name = `${PRACTICE_SECTION_LABELS[step.section]}・${TIER_LABELS[step.tier]}`;
  return (
    <section aria-label={step.lead} className="pb-3">
      <p className="max-w-3xl text-meta text-muted">{step.lead}</p>
      <div className="mt-1 flex flex-col gap-x-8 gap-y-3 sm:flex-row sm:items-center">
        <p className="text-hero leading-tight">
          <Mark>{name}</Mark>
        </p>
        <Link to={practicePath(step.section, step.tier)} className={btn('primary', 'lg', 'order-last shrink-0 sm:order-none')}>
          {step.cta}
          <span className="sr-only">：{name}</span>
        </Link>
        <p className="text-meta text-muted tabular-nums sm:hidden">{step.detail}</p>
      </div>
      <p className="mt-2 hidden max-w-3xl text-meta text-muted tabular-nums sm:block">{step.detail}</p>
    </section>
  );
}

/** 題型名稱：連到題型頁（那一頁有學測怎麼考）。 */
function TypeLink({ section, items }: { section: PracticeSectionType; items: readonly HubItem[] }) {
  const path = items.find((i) => i.path === `/${sectionSlug(section)}`)?.path;
  if (!path) return <>{PRACTICE_SECTION_LABELS[section]}</>;
  return (
    <Link to={path} className="group inline-flex min-h-11 items-center gap-0.5 font-bold hover:underline lg:min-h-0">
      {PRACTICE_SECTION_LABELS[section]}
      <ChevronRight aria-hidden="true" className="size-4 text-muted group-hover:text-fg" />
    </Link>
  );
}

/**
 * 桌機的矩陣（lg 起）：真的 <table>，列是題型、欄是難度。題型名稱後面接三格連結（Tab 順序就是列由上到下、格由左到右），
 * 名稱沿用手機的格式；答對率是看得到的文字，另外用 aria-describedby 讀出來。
 */
function PracticeMatrix({ index, history, types }: { index: BankIndex; history: PracticeHistory; types: readonly HubItem[] }) {
  const idBase = useId();
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-pretty">
      <caption className="sr-only">題型 × 難度</caption>
      <colgroup>
        <col className="w-[34%]" />
        <col />
        <col />
        <col />
      </colgroup>
      <thead>
        {/* 每一格自己寫了難度，欄名只給讀屏。 */}
        <tr className="sr-only">
          <th scope="col">
            題型
          </th>
          {TIERS.map((tier) => (
            <th key={tier} scope="col">
              {TIER_LABELS[tier]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {PRACTICE_SECTION_TYPES.map((section, row) => (
          <tr key={section}>
            <th scope="row" className={`py-3.5 pr-3 text-left align-middle font-normal ${row > 0 ? 'border-t border-line' : ''}`}>
              <span className="block text-card">
                <TypeLink section={section} items={types} />
              </span>
              <span className="block text-meta text-muted">{PRACTICE_SECTION_HINTS[section]}</span>
            </th>
            {TIERS.map((tier) => (
              <td key={tier} className={`px-1 py-2 align-middle ${row > 0 ? 'border-t border-line' : ''}`}>
                <MatrixCell index={index} history={history} section={section} tier={tier} describedById={`${idBase}-${section}-${tier}`} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 難度的按鈕（手機與桌機同一種）：淡底、一樣寬，第 1 行難度、第 2 行幾組。 */
const cellCls = 'flex min-h-14 flex-col items-center justify-center rounded-control bg-surface-2 px-1.5 py-1.5 text-center';
const cellLinkCls = 'transition-colors duration-150 hover:bg-primary-soft active:bg-primary-soft motion-reduce:transition-none';

/**
 * 矩陣的一格：第 1 行難度，第 2 行「25 組」；做過之後是「已做 3／25・72%」（text-xs、不換行）。
 * 畫面上省掉「答對」兩個字，讀屏從 aria-describedby 聽到「答對 72%」（sr-only），連結名稱照舊。
 */
function MatrixCell({
  index,
  history,
  section,
  tier,
  describedById,
}: {
  index: BankIndex;
  history: PracticeHistory;
  section: PracticeSectionType;
  tier: Tier;
  describedById: string;
}) {
  const { total, done } = cellProgress(index.groups, history, section, tier);
  const accuracy = cellAccuracy(index.groups, history, section, tier);
  const name = `${PRACTICE_SECTION_LABELS[section]}・${TIER_LABELS[tier]}`;
  if (total === 0) {
    return (
      <div role="group" aria-label={`${name}：出題中`} className={`${cellCls} text-muted`}>
        <span className="font-semibold">{TIER_LABELS[tier]}</span>
        <span className="text-xs">出題中</span>
      </div>
    );
  }
  return (
    <Link
      to={practicePath(section, tier)}
      aria-label={`${name}：${total} 組，已做 ${done} 組`}
      aria-describedby={accuracy ? describedById : undefined}
      className={`${cellCls} ${cellLinkCls}`}
    >
      <span className="font-semibold">{TIER_LABELS[tier]}</span>
      <span className="text-xs whitespace-nowrap text-muted tabular-nums">
        {done > 0 ? `已做 ${done}／${total}` : `${total} 組`}
        {accuracy && '・'}
        {accuracy && (
          <span id={describedById}>
            <span className="sr-only">答對 </span>
            {formatPercent(accuracy.correct / accuracy.total)}
          </span>
        )}
      </span>
    </Link>
  );
}

/** 本站仿真中譯英、作文的連結（題庫練習只有選擇與混合題；寫作題在寫作練習）。 */
function WritingBankLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`text-meta text-muted${className ? ` ${className}` : ''}`}>
      中譯英、英文作文的仿真題在寫作練習：
      <Link to="/writing/translation/ai" className="mx-1 font-medium text-fg underline underline-offset-2">
        本站仿真中譯英
      </Link>
      、
      <Link to="/writing/essay/ai" className="mx-1 font-medium text-fg underline underline-offset-2">
        本站仿真作文
      </Link>
    </p>
  );
}

/** 手機：一個題型一列，下面三種難度各一個連結。 */
function PracticeRows({ index, history, types }: { index: BankIndex; history: PracticeHistory; types: readonly HubItem[] }) {
  return (
    <ul className={rowsCls}>
      {PRACTICE_SECTION_TYPES.map((section) => (
        <li key={section} className="min-w-0 py-3">
          <h3 className="text-card">
            <TypeLink section={section} items={types} />
          </h3>
          <p className="-mt-1.5 text-meta text-muted">{PRACTICE_SECTION_HINTS[section]}</p>
          <ul className="mt-2 grid max-w-xl grid-cols-3 gap-2">
            {TIERS.map((tier) => {
              const { total, done } = cellProgress(index.groups, history, section, tier);
              const name = `${PRACTICE_SECTION_LABELS[section]}・${TIER_LABELS[tier]}`;
              return (
                <li key={tier} className="min-w-0">
                  {total > 0 ? (
                    <Link
                      to={practicePath(section, tier)}
                      aria-label={`${name}：${total} 組，已做 ${done} 組`}
                      className={`${cellCls} ${cellLinkCls}`}
                    >
                      <span className="font-semibold">{TIER_LABELS[tier]}</span>
                      <span className="text-xs text-muted tabular-nums">{done > 0 ? `已做 ${done}／${total} 組` : `${total} 組`}</span>
                    </Link>
                  ) : (
                    <div aria-label={`${name}：出題中`} role="group" className={`${cellCls} text-muted`}>
                      <span className="font-semibold">{TIER_LABELS[tier]}</span>
                      <span className="text-xs">出題中</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function PracticeMenu({ indexPromise, matrix, types }: { indexPromise: Promise<BankIndex>; matrix: boolean; types: readonly HubItem[] }) {
  const index = use(indexPromise);
  const history = usePracticeHistory().value;
  return (
    <>
      <NextStep history={history} index={index} />
      <Section
        title="選題型與難度"
        divided={false}
        note={index.groups.length > 0 ? `共 ${index.groups.length} 組，每次抽一組你還沒做過的。做過的紀錄只存在這台裝置的瀏覽器。` : undefined}
      >
        {index.groups.length === 0 && (
          <p role="status" className="mb-3 rounded-control bg-surface-2 px-4 py-3 text-meta">
            AI 題庫正在出題與驗證中：題組要通過自動驗證才會上架，第一批通過後就會出現在下面。
          </p>
        )}
        {matrix ? <PracticeMatrix index={index} history={history} types={types} /> : <PracticeRows index={index} history={history} types={types} />}
      </Section>
    </>
  );
}

function WritingGroup({ label, items }: { label: string; items: readonly HubItem[] }) {
  return (
    <Section title={label}>
      <Rows className="lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0">
        {items.map((item) => (
          <Row key={item.path} to={item.path} title={item.label} note={HUB_NOTES[item.path]} />
        ))}
      </Rows>
    </Section>
  );
}

function AiOrigin() {
  return (
    <Section title="AI 題目怎麼來的">
      <ol className="max-w-3xl list-decimal space-y-2 pl-5 text-meta">
        <li>依 108 課綱與三種難度的規格（文章長度、單字級別、句長、考點）由 AI 出題，文章是 AI 參考事實資料撰寫的原創文章，不是轉載。</li>
        <li>程式檢查格式、單字級別與文章指標；兩位 AI 在看不到答案的情況下各自作答，都答對、而且每一題只有唯一正解才算通過，另有 AI 逐一檢查每個錯誤選項確實是錯的。</li>
        <li>通過自動驗證的題組才會上架，標示「AI 出題・已通過自動驗證・人工審核中」；人工審核會陸續完成。</li>
      </ol>
      <p className="mt-3 text-meta text-muted">AI 撰寫的文章與解析仍可能有錯；發現問題的回報功能之後會加上。</p>
    </Section>
  );
}

export default function PracticeHome() {
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadPracticeIndex(), [retry]);
  const isDesktop = useIsDesktop();
  const { ws } = useMainTier();
  const flags = usePageFeatureFlags();
  const groups = practiceHubGroups(flags);
  const types = groups.find((g) => g.id === 'types')?.items ?? [];
  const handleRetry = () => {
    forgetFailedLoads();
    setRetry((n) => n + 1);
  };
  const main = (
    <>
      {/* 單元與基礎是各科共用的，放在英文題型的上面。 */}
      <Rows aria-label="單元與基礎">
        {(groups.find((g) => g.id === 'review')?.items ?? []).map((item) => (
          <Row key={item.path} to={item.path} title={item.label} note={HUB_NOTES[item.path]} />
        ))}
      </Rows>
      <DataErrorBoundary
        key={retry}
        onRetry={handleRetry}
        after={
          // 手機到各題型只有這一頁：題庫索引讀不到時，題型頁照樣到得了。
          <Section title="題型" divided={false}>
            <Rows>
              {types.map((item) => (
                <Row key={item.path} to={item.path} title={item.label} />
              ))}
            </Rows>
          </Section>
        }
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-dvh py-6 text-center text-muted">
              題庫載入中…
            </p>
          }
        >
          <PracticeMenu indexPromise={indexPromise} matrix={isDesktop} types={types} />
        </Suspense>
      </DataErrorBoundary>
      {groups
        .filter((g) => g.id === 'writing')
        .map((g) => (
          <WritingGroup key={g.id} label={g.label} items={g.items} />
        ))}
      <Section title="學習進度">
        <ProgressSummary area="practice" />
      </Section>
    </>
  );
  if (ws) {
    // 桌機 ws 寬度：選單、寫作、進度用整個寬度；兩段說明在最下面左右並排，不擠成窄窄一欄。
    return (
      <article>
        <PageHeader page={getPage('/practice')} />
        <div className="space-y-6">
          {main}
          <aside aria-label="難度與題目說明" className="grid grid-cols-2 items-start gap-x-16 gap-y-6">
            <TierGuide />
            <AiOrigin />
            <WritingBankLinks className="col-span-2 border-t border-line pt-4" />
          </aside>
        </div>
      </article>
    );
  }
  return (
    <article>
      <PageHeader page={getPage('/practice')} />
      <div className="grid grid-cols-1 gap-6">
        {main}
        <WritingBankLinks />
        <TierGuide />
        <AiOrigin />
      </div>
    </article>
  );
}
