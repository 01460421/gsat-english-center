/**
 * /writing/translation：歷屆中譯英題目列表。負責：前端寫作 W2。
 *
 * 題目來自 /data/writing/translation.json（build-data.mjs 從 /data/exams 同一份資料整理，只有中文題目，
 * 沒有也不能有官方譯文，D8）。學測／指考／參考試卷分開，各自依學年度新到舊。
 */
import { InSlot, SlotProvider, useSlotTarget } from '../../components/desktop/Slot';
import { dataErrorMessage } from '../../data/client';
import { EXAM_KIND_LABELS } from '../../data/exams';
import { useIsDesktop } from '../../lib/media';
import { APP_NAME } from '../../modules';
import { KindFilter, WRITING_KINDS, useKindFilter, type WritingKindFilter } from './components/KindFilter';
import { PromptRow, StemLines, listHeadingCls } from './components/PromptRow';
import { SourceTabs } from './components/SourceTabs';
import { WritingListBar } from './components/WritingListBar';
import { BackLink, DataError, Loading } from './components/ui';
import { isAiGradableTranslation, loadTranslationIndex, type TranslationSet } from './data';
import { examRefLabel } from './lib/format';
import { useStaticData } from './lib/hooks';
import { useListOriginState } from './lib/listOrigin';
import { Badge } from '../../components/ui/Badge';
import { Rows } from '../../components/ui/Card';

function SetRow({ set }: { set: TranslationSet }) {
  const aiReady = isAiGradableTranslation(set);
  const origin = useListOriginState();
  return (
    <PromptRow
      to={`/writing/translation/${encodeURIComponent(set.exam_id)}`}
      state={origin}
      title={examRefLabel(set)}
      badges={
        <>
          {set.session === 'makeup' && <Badge>補考</Badge>}
          {!aiReady && <Badge>{set.items.length !== 2 ? `${set.items.length} 句` : '舊制計分'}・自我檢核</Badge>}
        </>
      }
    >
      <StemLines stems={set.items.map((item) => item.stem)} />
    </PromptRow>
  );
}

/** 列表上方一行說明。 */
const INTRO = '寫完可以自我檢核；登入並通過申請後，也能請 AI 批改。';

export default function TranslationListPage() {
  const isDesktop = useIsDesktop();
  const [slot, slotRef] = useSlotTarget();
  if (isDesktop) {
    // 桌機（docs/design/desktop-ui.md §5.6）：返回連結、標題、來源分頁與篩選收成一列 sticky 篩選列；段落限寬。
    return (
      <article className="max-lg:[&_footer]:max-w-3xl max-lg:[&_p]:max-w-3xl">
        <title>{`中譯英題目｜${APP_NAME}`}</title>
        <WritingListBar title="中譯英題目" kind="translation" current="exam" slotRef={slotRef} />
        <p className="mt-4 text-muted">{INTRO}</p>
        <SlotProvider name="kind-filter" target={slot}>
          <TranslationPromptList className="mt-6" />
        </SlotProvider>
      </article>
    );
  }
  return (
    <article>
      <title>{`中譯英題目｜${APP_NAME}`}</title>
      <BackLink to="/writing">寫作練習</BackLink>
      <h1 className="text-title">中譯英題目</h1>
      <SourceTabs kind="translation" current="exam" />
      <p className="mt-4 text-muted">{INTRO}</p>
      <TranslationPromptList className="mt-6" />
    </article>
  );
}

/**
 * 題目列表本體（篩選、各考試的題組（一列一組）、題目來源）：這一頁與中譯英題型頁（pages/TranslationPage.tsx）共用。
 * 各考試的標題預設是 <h2>；題型頁把列表放在「歷屆試題」<h2> 底下，傳 headingLevel={3}。
 */
export function TranslationPromptList({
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
  const data = useStaticData(loadTranslationIndex);
  const [kind, setKindParam] = useKindFilter();
  const setKind = (k: WritingKindFilter) => {
    setKindParam(k);
    onKindChange?.(k);
  };
  return (
    <div className={`space-y-8 ${className}`}>
      {data.status === 'loading' && <div className="min-h-dvh"><Loading>題目載入中…</Loading></div>}
      {data.status === 'error' && <DataError message={dataErrorMessage(data.error)} onRetry={data.retry} />}
      {data.status === 'ready' && <TranslationLists sets={data.value.sets} kind={kind} onKind={setKind} headingLevel={headingLevel} legend={filterLegend} />}
      <footer className="border-t border-line pt-4 text-meta text-muted">
        題目來源：大學入學考試中心歷屆試題。本站只整理中文題目，不轉載官方參考譯文；各題作答頁附有官方題本與評分原則的連結。
      </footer>
    </div>
  );
}

function TranslationLists({
  sets,
  kind,
  onKind,
  headingLevel,
  legend,
}: {
  sets: TranslationSet[];
  kind: WritingKindFilter;
  onKind: (k: WritingKindFilter) => void;
  headingLevel: 2 | 3;
  legend: string | undefined;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const counts = {
    all: sets.length,
    gsat: sets.filter((s) => s.exam === 'gsat').length,
    ast: sets.filter((s) => s.exam === 'ast').length,
    reference: sets.filter((s) => s.exam === 'reference').length,
  };
  const kinds = kind === 'all' ? WRITING_KINDS : [kind];
  return (
    <>
      <InSlot name="kind-filter">
        <KindFilter value={kind} onChange={onKind} counts={counts} legend={legend} />
      </InSlot>
      {kinds.map((k) => {
        const list = sets.filter((s) => s.exam === k).sort((a, b) => b.year - a.year || (a.session === b.session ? 0 : a.session === 'regular' ? -1 : 1));
        if (list.length === 0) return null;
        return (
          <section key={k} aria-labelledby={`tl-${k}`}>
            <Heading id={`tl-${k}`} className={`mb-1 ${listHeadingCls}`}>
              {EXAM_KIND_LABELS[k]}
              <span className="ml-2 text-meta font-normal text-muted">{list.length} 組</span>
            </Heading>
            <Rows>
              {list.map((s) => (
                <SetRow key={s.exam_id} set={s} />
              ))}
            </Rows>
          </section>
        );
      })}
    </>
  );
}
