/**
 * /writing/essay：歷屆作文題目列表。負責：前端寫作 W2。
 *
 * 題目來自 /data/writing/essay.json（build-data.mjs 從 /data/exams 整理：composition 大題的說明、提示、圖的文字描述）。
 * 看圖作文的原圖不轉載，作答頁附官方題本 PDF 連結。學測／指考／參考試卷分開，各自新到舊。
 */
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { InSlot, SlotProvider, useSlotTarget } from '../../components/desktop/Slot';
import { dataErrorMessage } from '../../data/client';
import { EXAM_KIND_LABELS } from '../../data/exams';
import { useIsDesktop } from '../../lib/media';
import { APP_NAME } from '../../modules';
import { KindFilter, WRITING_KINDS, useKindFilter, type WritingKindFilter } from './components/KindFilter';
import { SourceTabs } from './components/SourceTabs';
import { WritingListBar } from './components/WritingListBar';
import { BackLink, DataError, Loading } from './components/ui';
import { loadEssayIndex, type EssayPrompt } from './data';
import { ESSAY_TYPE_LABELS, essayRequirement, examRefLabel } from './lib/format';
import { useStaticData } from './lib/hooks';
import { useListOriginState } from './lib/listOrigin';
import { calloutCls, cardLinkCls } from '../../components/ui/Card';

function PromptCard({ prompt }: { prompt: EssayPrompt }) {
  const requirement = essayRequirement(prompt);
  const origin = useListOriginState();
  return (
    <Link to={`/writing/essay/${encodeURIComponent(prompt.exam_id)}`} state={origin} className={`${cardLinkCls} group flex h-full flex-col gap-1 max-lg:p-3 lg:gap-2`}>
      <span className="flex items-start gap-2">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="font-semibold lg:text-lg">{examRefLabel(prompt)}</span>
          {prompt.essay_type && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{ESSAY_TYPE_LABELS[prompt.essay_type] ?? '其他'}</span>}
          {prompt.session === 'makeup' && <span className="rounded-full bg-badge-bg px-2 py-0.5 text-xs font-semibold text-badge-fg">補考</span>}
        </span>
        <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted group-hover:text-primary lg:mt-1.5" />
      </span>
      {prompt.stem && <span className="line-clamp-2 break-words text-[0.95rem] max-lg:text-sm lg:line-clamp-3">{prompt.stem.replace(/^提示[︰:：]\s*/, '')}</span>}
      <span className="text-sm text-muted max-lg:hidden">
        {[requirement, prompt.figures.length > 0 ? `附 ${prompt.figures.length} 張圖（文字描述）` : null].filter(Boolean).join('・')}
      </span>
    </Link>
  );
}

export default function EssayListPage() {
  const isDesktop = useIsDesktop();
  const [slot, slotRef] = useSlotTarget();
  if (isDesktop) {
    // 桌機（docs/design/desktop-ui.md §5.6）：返回連結、標題、來源分頁與篩選收成一列 sticky 篩選列；整頁放寬，段落限寬。
    return (
      <article className="bleed [&_footer]:max-w-3xl [&_p]:max-w-3xl">
        <title>{`英文作文題目｜${APP_NAME}`}</title>
        <WritingListBar title="英文作文題目" kind="essay" current="exam" slotRef={slotRef} />
        <p className="mt-3 text-muted">
          歷屆學測、指考與參考試卷的作文題。可以在網頁上打字，也可以（通過 AI 申請後）拍照上傳手寫稿，由 AI 辨識文字再批改。
        </p>
        <SlotProvider name="kind-filter" target={slot}>
          <EssayPromptList className="mt-6" />
        </SlotProvider>
      </article>
    );
  }
  return (
    <article>
      <title>{`英文作文題目｜${APP_NAME}`}</title>
      <BackLink to="/writing">寫作練習</BackLink>
      <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">英文作文題目</h1>
      <SourceTabs kind="essay" current="exam" />
      <p className="mt-3 text-muted">
        歷屆學測、指考與參考試卷的作文題。可以在網頁上打字，也可以（通過 AI 申請後）拍照上傳手寫稿，由 AI 辨識文字再批改。
      </p>
      <EssayPromptList className="mt-6" />
    </article>
  );
}

/**
 * 題目列表本體（篩選、各考試的題目卡片、題目來源）：這一頁與英文作文題型頁（pages/CompositionPage.tsx）共用。
 * 各考試的標題預設是 <h2>；題型頁把列表放在「歷屆試題」<h2> 底下，傳 headingLevel={3}。
 */
export function EssayPromptList({
  className = '',
  headingLevel = 2,
  filterLegend,
  onKindChange,
}: {
  className?: string;
  headingLevel?: 2 | 3;
  /** 篩選的 legend（題型頁的桌機版傳「歷屆試題的考試」：篩選在整頁共用的篩選列裡）。 */
  filterLegend?: string;
  /** 篩選改變之後（題型頁的桌機版用來把「歷屆試題」區捲進畫面）。 */
  onKindChange?: (k: WritingKindFilter) => void;
}) {
  const data = useStaticData(loadEssayIndex);
  const [kind, setKindParam] = useKindFilter();
  const setKind = (k: WritingKindFilter) => {
    setKindParam(k);
    onKindChange?.(k);
  };
  return (
    <div className={`space-y-6 ${className}`}>
      {data.status === 'loading' && <div className="min-h-dvh"><Loading>題目載入中…</Loading></div>}
      {data.status === 'error' && <DataError message={dataErrorMessage(data.error)} onRetry={data.retry} />}
      {data.status === 'ready' && <EssayLists prompts={data.value.prompts} kind={kind} onKind={setKind} headingLevel={headingLevel} legend={filterLegend} />}
      <footer className={`${calloutCls} text-sm text-muted`}>
        題目來源：大學入學考試中心歷屆試題。圖片改以文字描述（原圖請看作答頁的官方題本 PDF）；本站不轉載官方評分原則原文與範文。
      </footer>
    </div>
  );
}

function EssayLists({
  prompts,
  kind,
  onKind,
  headingLevel,
  legend,
}: {
  prompts: EssayPrompt[];
  kind: WritingKindFilter;
  onKind: (k: WritingKindFilter) => void;
  headingLevel: 2 | 3;
  legend: string | undefined;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const counts = {
    all: prompts.length,
    gsat: prompts.filter((p) => p.exam === 'gsat').length,
    ast: prompts.filter((p) => p.exam === 'ast').length,
    reference: prompts.filter((p) => p.exam === 'reference').length,
  };
  const kinds = kind === 'all' ? WRITING_KINDS : [kind];
  return (
    <>
      <InSlot name="kind-filter">
        <KindFilter value={kind} onChange={onKind} counts={counts} legend={legend} />
      </InSlot>
      {kinds.map((k) => {
        const list = prompts.filter((p) => p.exam === k).sort((a, b) => b.year - a.year || (a.session === b.session ? 0 : a.session === 'regular' ? -1 : 1));
        if (list.length === 0) return null;
        return (
          <section key={k} aria-labelledby={`el-${k}`}>
            <Heading id={`el-${k}`} className="mb-3 text-lg font-semibold">
              {EXAM_KIND_LABELS[k]}
              <span className="ml-2 text-sm font-normal text-muted">{list.length} 題</span>
            </Heading>
            <ul className="grid gap-2 md:grid-cols-2 lg:gap-3 lg:@wide/main:grid-cols-3">
              {list.map((p) => (
                <li key={p.exam_id} className="min-w-0">
                  <PromptCard prompt={p} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
