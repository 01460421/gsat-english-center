/**
 * /writing/translation/ai、/writing/essay/ai：本站仿真中譯英與作文的列表（依難度；docs/design/bank-writing.md §2.2）。
 *
 *   1. 先讀 index.json 算出每個難度有幾組；網址沒有 ?tier= 時選第一個有題的難度（都沒有就 basic，顯示「出題中」）。
 *   2. 難度切換用 radio，選擇記在網址的 ?tier=；切換時只下載那個難度的 list/{section}-{tier}.json。
 *   3. 卡片右上角讀這台裝置的草稿：已對照或已送 AI 批改＝「已完成」；有文字＝「草稿」。
 * 題目是 AI 出的：頁首標「AI 出題・已通過自動驗證・人工審核中」，頁尾寫「不是大考中心的試題」。
 *
 * 列表本體（BankPromptList：難度切換、卡片、出題中、頁尾聲明）也內嵌在中譯英、英文作文題型頁（pages/TranslationPage.tsx、
 * pages/CompositionPage.tsx）。在那裡包著 ListOrigin（lib/listOrigin.ts）：卡片帶著題型頁的 state，作答頁的返回連結回到題型頁；
 * 難度的連結一律是「目前這一頁＋?tier=」，不會把人帶離題型頁。題型頁下面還有歷屆試題，所以只先列 limit 張卡片
 * （這台裝置還沒完成的排前面），按「顯示全部」才在原地展開其餘的。
 */
import { TIER_LABELS, TIERS, type Tier } from '@gsat/shared';
import { CircleCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { InSlot, SlotProvider, useInSlot, useSlotTarget } from '../../../components/desktop/Slot';
import { dataErrorMessage } from '../../../data/client';
import { useFeatures } from '../../../lib/api';
import { useIsDesktop } from '../../../lib/media';
import { APP_NAME } from '../../../modules';
import { AiGroupBadge } from '../../practice/components/AiGroupBadge';
import { displayTopic } from '../../practice/labels';
import { PromptRow, StemLines, listHeadingCls } from '../components/PromptRow';
import { SourceTabs } from '../components/SourceTabs';
import { WritingListBar } from '../components/WritingListBar';
import { BackLink, DataError, Loading, secondaryButton } from '../components/ui';
import type { BankProgress } from './drafts';
import { ESSAY_TYPE_LABELS } from '../lib/format';
import { useStaticData } from '../lib/hooks';
import { useListOriginState } from '../lib/listOrigin';
import { BankSourceNote } from './components/BankSourceNote';
import {
  bankAttemptPath,
  loadBankTierList,
  loadWritingBankIndex,
  type BankEssayCard,
  type BankTranslationCard,
  type BankWritingSection,
  type WritingBankIndex,
} from './data';
import { BANK_SECTION_TITLES, WRITING_TIER_HINTS } from './labels';
import { progressOf } from './useBankItem';
import { Rows, calloutCls } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { chipCls, tierTileCls } from '../../../components/ui/Tabs';

function tierFromParam(value: string | null): Tier | null {
  return (TIERS as readonly string[]).includes(value ?? '') ? (value as Tier) : null;
}

function countsOf(index: WritingBankIndex, section: BankWritingSection): Record<Tier, number> {
  return Object.fromEntries(TIERS.map((t) => [t, index.groups.filter((g) => g.section_type === section && g.tier === t).length])) as Record<Tier, number>;
}

/** 每個難度在這台裝置「已完成」幾組（已對照或已送 AI 批改；同卡片右上角的標示）。 */
function doneCountsOf(index: WritingBankIndex, section: BankWritingSection): Record<Tier, number> {
  return Object.fromEntries(
    TIERS.map((t) => [t, index.groups.filter((g) => g.section_type === section && g.tier === t && progressOf(g) === 'done').length]),
  ) as Record<Tier, number>;
}

function ProgressBadge({ progress }: { progress: BankProgress }) {
  // 字用本文色，綠色只在勾勾圖示。
  if (progress === 'done')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-meta">
        <CircleCheck aria-hidden="true" className="size-4 text-ok" />
        已完成
      </span>
    );
  if (progress === 'draft') return <Badge>草稿</Badge>;
  return null;
}

function TranslationRow({ card, linkRef }: { card: BankTranslationCard; linkRef?: Ref<HTMLAnchorElement> }) {
  const progress = progressOf({ uid: card.uid, version: card.version, section_type: 'translation' });
  const origin = useListOriginState();
  return (
    <PromptRow linkRef={linkRef} to={bankAttemptPath(card.uid) ?? '#'} state={origin} title={displayTopic(card.topic) ?? '中譯英'} end={<ProgressBadge progress={progress} />}>
      <StemLines stems={card.stems} />
    </PromptRow>
  );
}

function EssayRow({ card, linkRef }: { card: BankEssayCard; linkRef?: Ref<HTMLAnchorElement> }) {
  const progress = progressOf({ uid: card.uid, version: card.version, section_type: 'composition' });
  const origin = useListOriginState();
  return (
    <PromptRow
      linkRef={linkRef}
      to={bankAttemptPath(card.uid) ?? '#'}
      state={origin}
      title={displayTopic(card.topic) ?? '英文作文'}
      badges={card.essay_type && <Badge>{ESSAY_TYPE_LABELS[card.essay_type] ?? '其他'}</Badge>}
      end={<ProgressBadge progress={progress} />}
    >
      <span className="line-clamp-2 break-words">{card.prompt_excerpt}</span>
      {card.figure_count > 0 && <span className="block text-meta">附圖 {card.figure_count} 張</span>}
    </PromptRow>
  );
}

/**
 * 只先列 limit 張時的順序：這台裝置還沒完成的排前面（同一類維持列表檔的順序），打開題型頁就看得到還沒做過的題目。
 * 沒有 limit（列表頁）照列表檔的順序全部列出。
 */
function shownCards<C extends { uid: string; version: number }>(cards: readonly C[], section: BankWritingSection, limit: number | undefined, expanded: boolean): C[] {
  if (limit === undefined) return [...cards];
  const done = (c: C) => progressOf({ uid: c.uid, version: c.version, section_type: section }) === 'done';
  const ordered = [...cards.filter((c) => !done(c)), ...cards.filter(done)];
  return expanded ? ordered : ordered.slice(0, limit);
}

function TierCards({ section, tier, limit }: { section: BankWritingSection; tier: Tier; limit: number | undefined }) {
  const data = useStaticData(() => loadBankTierList(section, tier));
  const [expanded, setExpanded] = useState(false);
  // 按「顯示全部」後按鈕消失，焦點移到第一張新出現的卡片（鍵盤與螢幕閱讀器接著往下看，不會掉回頁首）。
  const firstNewRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (expanded) firstNewRef.current?.focus();
  }, [expanded]);
  if (data.status === 'loading') return <div className="min-h-dvh"><Loading>題目載入中…</Loading></div>;
  if (data.status === 'error') return <DataError message={dataErrorMessage(data.error)} onRetry={data.retry} />;
  const list = data.value;
  const total = list.groups.length;
  const hidden = limit !== undefined && !expanded && total > limit;
  const refAt = (i: number) => (limit !== undefined && i === limit ? firstNewRef : undefined);
  return (
    <>
      <Rows>
        {list.section_type === 'translation'
          ? shownCards(list.groups, section, limit, expanded).map((c, i) => <TranslationRow key={c.uid} card={c} linkRef={refAt(i)} />)
          : shownCards(list.groups, section, limit, expanded).map((c, i) => <EssayRow key={c.uid} card={c} linkRef={refAt(i)} />)}
      </Rows>
      {hidden && (
        <p className="mt-3">
          <button type="button" onClick={() => setExpanded(true)} className={secondaryButton}>
            顯示全部 {total} {section === 'translation' ? '組' : '題'}
          </button>
        </p>
      )}
    </>
  );
}

/**
 * 難度切換（radio，選擇記在網址 ?tier=）：每個難度顯示有幾組（題）、這台裝置已完成幾組；還沒有題目的難度顯示「出題中」，
 * 仍然可以選，下面說明出題中。外觀和題型頁題庫練習的難度切換（practice/BankPractice.tsx 的 TierSwitcher）一樣：
 * 三格並排，320px 手機上也排得下（數字太長時換成兩行）。
 */
function TierPicker({
  section,
  value,
  counts,
  done,
  onChange,
}: {
  section: BankWritingSection;
  value: Tier;
  counts: Record<Tier, number>;
  done: Record<Tier, number>;
  onChange: (t: Tier) => void;
}) {
  const unit = section === 'translation' ? '組' : '題';
  // 桌機的列表頁把難度切換放進 sticky 篩選列（BankListPage；docs/design/desktop-ui.md §5.6）：一列的精簡版，說明留在原處。
  // 選中的平常是實心主色；高對比模式會拿掉底色，改用系統的 Highlight／HighlightText（R11），並設 forced-color-adjust: none
  // （不設的話字後面會墊一塊 Canvas 色的底，白字壓在白底上看不見；設計文件 §16.7）。
  const slotted = useInSlot('tier-picker');
  if (slotted) {
    return (
      <>
        <InSlot name="tier-picker">
          <fieldset className="min-w-0">
            <legend className="sr-only">難度</legend>
            <div className="flex flex-wrap gap-2">
              {TIERS.map((t) => (
                <label
                  key={t}
                  className={`${chipCls()} ${counts[t] > 0 ? '' : 'border-dashed'}`}
                >
                  <input type="radio" name={`bank-tier-${section}`} value={t} checked={value === t} onChange={() => onChange(t)} className="sr-only" />
                  <span className="font-semibold">{TIER_LABELS[t]}</span>
                  <span className="text-xs tabular-nums">
                    {counts[t] > 0 ? `${counts[t]} ${unit}${done[t] > 0 ? `・已完成 ${done[t]}` : ''}` : '出題中'}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </InSlot>
        <p className="text-meta text-muted">{WRITING_TIER_HINTS[section][value]}</p>
      </>
    );
  }
  return (
    <fieldset className="min-w-0">
      {/* 三格本身就寫著難度名稱，「難度」只給螢幕閱讀器（同題庫練習的難度切換），手機上題目才早一點出現。 */}
      <legend className="sr-only">難度</legend>
      {/* 寬螢幕不撐滿整欄：三格像一組切換鈕，不像三張大卡片。 */}
      <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
        {TIERS.map((t) => {
          return (
            <label
              key={t}
              className={`${tierTileCls(undefined, counts[t] > 0 ? 'ready' : 'pending')} min-h-14`}
            >
              <input type="radio" name={`bank-tier-${section}`} value={t} checked={value === t} onChange={() => onChange(t)} className="sr-only" />
              <span className="text-meta font-semibold">{TIER_LABELS[t]}</span>
              <span className="text-xs tabular-nums">
                {counts[t] > 0 ? (
                  <>
                    <span className="whitespace-nowrap">
                      {counts[t]} {unit}
                    </span>
                    {done[t] > 0 && <span className="whitespace-nowrap">・已完成 {done[t]}</span>}
                  </>
                ) : (
                  '出題中'
                )}
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-meta text-muted">{WRITING_TIER_HINTS[section][value]}</p>
    </fieldset>
  );
}

function BankLists({ section, index, headingLevel, limit }: { section: BankWritingSection; index: WritingBankIndex; headingLevel: 2 | 3; limit: number | undefined }) {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const headingId = useId();
  const counts = countsOf(index, section);
  const done = doneCountsOf(index, section);
  const tier = tierFromParam(params.get('tier')) ?? TIERS.find((t) => counts[t] > 0) ?? 'basic';
  const setTier = (t: Tier) => {
    const p = new URLSearchParams(params);
    p.set('tier', t);
    setParams(p, { replace: true });
  };
  // 「出題中」裡其他難度的連結：留在目前這一頁（列表頁或題型頁），只換 ?tier=，其他參數（題型頁的 ?kind=）照留。
  const tierHref = (t: Tier) => {
    const p = new URLSearchParams(params);
    p.set('tier', t);
    return `${pathname}?${p.toString()}`;
  };
  const others = TIERS.filter((t) => t !== tier && counts[t] > 0);
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <>
      <TierPicker section={section} value={tier} counts={counts} done={done} onChange={setTier} />
      <section aria-labelledby={headingId}>
        <Heading id={headingId} className={`mb-1 ${listHeadingCls}`}>
          {TIER_LABELS[tier]}
          <span className="ml-2 text-meta font-normal text-muted">
            {counts[tier]} {section === 'translation' ? '組' : '題'}
          </span>
        </Heading>
        {counts[tier] > 0 ? (
          <TierCards key={tier} section={section} tier={tier} limit={limit} />
        ) : (
          <div role="status" className={`mt-2 text-meta ${calloutCls}`}>
            <p>這個難度還在出題中：題目要通過自動驗證才會上架。</p>
            {others.length > 0 && (
              <p className="mt-1">
                現在有題目的難度：
                {others.map((t, i) => (
                  <span key={t}>
                    {i > 0 && '、'}
                    <Link to={tierHref(t)} className="font-medium text-primary underline">
                      {TIER_LABELS[t]}（{counts[t]}）
                    </Link>
                  </span>
                ))}
              </p>
            )}
          </div>
        )}
      </section>
    </>
  );
}

/**
 * 列表本體（難度切換、卡片、出題中、頁尾聲明）：/writing/{translation|essay}/ai 與中譯英、英文作文題型頁共用。
 * 難度標題預設是 <h2>；題型頁把列表放在「本站仿真題」<h2> 底下，傳 headingLevel={3}，並用 limit 只先列幾張卡片。
 */
export function BankPromptList({
  section,
  className = '',
  headingLevel = 2,
  limit,
}: {
  section: BankWritingSection;
  className?: string;
  headingLevel?: 2 | 3;
  /** 先列幾張卡片（其餘按「顯示全部」展開）；不給就全部列出。 */
  limit?: number;
}) {
  const index = useStaticData(loadWritingBankIndex);
  return (
    <div className={`space-y-6 ${className}`}>
      {index.status === 'loading' && <div className="min-h-dvh"><Loading>題目載入中…</Loading></div>}
      {index.status === 'error' && <DataError message={dataErrorMessage(index.error)} onRetry={index.retry} />}
      {index.status === 'ready' && <BankLists section={section} index={index.value} headingLevel={headingLevel} limit={limit} />}
      <BankSourceNote />
    </div>
  );
}

function BankListPage({ section }: { section: BankWritingSection }) {
  const title = BANK_SECTION_TITLES[section];
  // 後端沒部署（或登入、AI 沒開）時沒有登入入口，不能叫學生「登入並通過申請」。
  const features = useFeatures();
  const aiOpen = features.auth && features.ai;
  const isDesktop = useIsDesktop();
  const [slot, slotRef] = useSlotTarget();
  const description =
    section === 'translation'
      ? `兩句都寫完，就能對照參考譯文與評分規準${aiOpen ? '；登入並通過申請後，也能送 AI 批改' : ''}。`
      : `寫完可以對照評分重點與兩篇範文${aiOpen ? `；登入並通過申請後，也能送 AI 批改${features.ocr ? '或拍照上傳手寫稿' : ''}` : ''}。`;
  if (isDesktop) {
    // 桌機（docs/design/desktop-ui.md §5.6）：返回連結、標題、來源分頁與難度切換收成一列 sticky 篩選列，
    // AI 標章和說明併成一行；段落限寬。
    return (
      <article className="max-lg:[&_footer]:max-w-3xl max-lg:[&_p]:max-w-3xl">
        <title>{`${title}｜${APP_NAME}`}</title>
        <WritingListBar title={title} kind={section === 'translation' ? 'translation' : 'essay'} current="bank" slotRef={slotRef} />
        <p className="mt-4 text-muted">{description}</p>
        <AiGroupBadge />
        <SlotProvider name="tier-picker" target={slot}>
          <BankPromptList section={section} className="mt-6" />
        </SlotProvider>
      </article>
    );
  }
  return (
    <article>
      <title>{`${title}｜${APP_NAME}`}</title>
      <BackLink to="/writing">寫作練習</BackLink>
      <h1 className="text-title">{title}</h1>
      <SourceTabs kind={section === 'translation' ? 'translation' : 'essay'} current="bank" />
      <p className="mt-4 text-muted">{description}</p>
      <AiGroupBadge />
      <BankPromptList section={section} className="mt-6" />
    </article>
  );
}

/** 路由用（App.tsx 依路徑掛上對應的題型）。 */
export function BankTranslationListPage() {
  return <BankListPage section="translation" />;
}

export function BankEssayListPage() {
  return <BankListPage section="composition" />;
}
