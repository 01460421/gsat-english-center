/**
 * 考卷列表：依考試（學測／指考／補考／參考試卷）與學年度篩選。最上面是最近作答中的一份，下面一份一列、
 * 依年代分段（ExamTable.tsx 的 examGroups）。手機一行只列名稱、題數與進度（大題結構在考卷頁）；桌機選了卡片時另列全名、時間與大題結構。
 *
 * 篩選條件放在網址（?kind=gsat&year=112）：重新整理、分享連結、從作答頁回來時都還在。
 * 「補考」獨立成一類（不混在學測、指考裡），因為補考多半沒有公布答對率，練習時要知道自己在寫哪一種。
 *
 * 桌機（view="table"，docs/design/desktop-ui.md §5.7）：篩選放進 sticky 篩選列、列表改成資料表（ExamTable.tsx），
 * 另有「只看作答中」（?progress=active；只有桌機有這個切換，手機的卡片不看這個參數，免得沒有地方取消）。
 */
import { Check } from 'lucide-react';
import { use, useId, useMemo } from 'react';
import { useLocation } from 'react-router';
import { SECTION_TYPE_LABELS, examShortName, type ExamIndex, type ExamSummary } from '../../data/exams';
import { useIsDesktop } from '../../lib/media';
import { useLatestParams } from '../../lib/useLatestParams';
import { attemptProgress, loadAttempt } from './attempt';
import { ExamTable, examGroups } from './ExamTable';
import { isNewSystem } from './labels';
import { RowStatus } from './redo/RedoParts';
import { formatPoints } from './scoring';
import { Select } from '../../components/ui/Field';
import { Rows, rowsGroupCls } from '../../components/ui/Card';
import { chipCls, chipRowCls } from '../../components/ui/Tabs';
import { PaperRow, ResumePaper } from '../math/components/PaperList';

export const KIND_FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'gsat', label: '學測' },
  { value: 'ast', label: '指考' },
  { value: 'makeup', label: '補考' },
  { value: 'reference', label: '參考試卷' },
] as const;
export type KindFilter = (typeof KIND_FILTERS)[number]['value'];

export function parseKindFilter(value: string | null): KindFilter {
  return KIND_FILTERS.some((k) => k.value === value) ? (value as KindFilter) : 'all';
}

export function matchesKind(e: Pick<ExamSummary, 'exam' | 'session'>, kind: KindFilter): boolean {
  switch (kind) {
    case 'all':
      return true;
    case 'makeup':
      return e.session === 'makeup';
    case 'reference':
      return e.exam === 'reference';
    case 'gsat':
    case 'ast':
      return e.exam === kind && e.session === 'regular';
  }
}

/** 進度的文字；沒做過是 null。 */
function ProgressText({ exam }: { exam: ExamSummary }) {
  const progress = attemptProgress(exam.id);
  if (!progress) return null;
  if (progress.status === 'submitted') {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-semibold text-ok tabular-nums">
        <Check aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
        已交卷{progress.result ? `・${formatPoints(progress.result.earned)}／${formatPoints(progress.result.autoMax)}` : ''}
      </span>
    );
  }
  return (
    <span className="text-meta font-semibold text-fg tabular-nums">
      作答中・{progress.answered}／{exam.question_count}
    </span>
  );
}

/** 一份考卷一列（和數學、社會同一種）。手機一行：年度、名稱、題數、進度；桌機選了卡片時另列全名與大題結構。 */
function ExamRow({ exam, listSearch, detailed }: { exam: ExamSummary; listSearch: string; detailed: boolean }) {
  return (
    <PaperRow
      to={`/exams/${exam.id}`}
      state={{ listSearch }}
      year={exam.year}
      label={examShortName(exam).replace(/^\d+ /, '')}
      inline={`${isNewSystem(exam) ? '新制・' : ''}${exam.question_count} 題`}
      note={
        detailed && (
          <>
            <span className="block">
              {exam.title}
              {exam.time_minutes !== null ? `・${exam.time_minutes} 分鐘` : ''}・滿分 {exam.full_score}
              {exam.has_stats ? '・附全國答對率' : ''}
            </span>
            <span className="block tabular-nums">
              <span className="sr-only">大題結構：</span>
              {exam.sections.map((s) => `${SECTION_TYPE_LABELS[s.type]} ${s.question_count}`).join('、')}
            </span>
          </>
        )
      }
      end={<RowStatus paper={exam.id} submitted={attemptProgress(exam.id)?.status === 'submitted'}><ProgressText exam={exam} /></RowStatus>}
    />
  );
}

/** 最近作答、還沒交卷的一份。 */
function latestInProgress(exams: readonly ExamSummary[]): { exam: ExamSummary; answered: number } | null {
  let best: { exam: ExamSummary; answered: number; at: string } | null = null;
  for (const exam of exams) {
    const progress = attemptProgress(exam.id);
    if (progress?.status !== 'in_progress' || progress.answered === 0) continue;
    const at = loadAttempt(exam.id)?.updatedAt ?? '';
    if (!best || at > best.at) best = { exam, answered: progress.answered, at };
  }
  return best;
}

/** 「上次寫到這裡」：只在沒有篩選時顯示。 */
function ResumeExam({ exams, listSearch }: { exams: readonly ExamSummary[]; listSearch: string }) {
  const found = latestInProgress(exams);
  if (!found) return null;
  const { exam, answered } = found;
  return <ResumePaper name={examShortName(exam)} to={`/exams/${exam.id}`} state={{ listSearch }} answered={answered} total={exam.question_count} />;
}

/** 只看作答中（?progress=active，桌機的資料表才有）。 */
export function onlyInProgress(exams: readonly ExamSummary[]): ExamSummary[] {
  return exams.filter((e) => attemptProgress(e.id)?.status === 'in_progress');
}

/** 考試篩選（radio 藏在 label 裡）：共用的 chipCls（components/ui/Tabs.tsx）；高對比模式與焦點框都在那裡處理。 */
const pillCls = chipCls();

/** 手機的篩選列可以左右滑：打開時選中的那一個要看得到（參考試卷在最右邊）。 */
function showChecked(row: HTMLElement | null) {
  const chip = row?.querySelector<HTMLElement>('input:checked')?.parentElement;
  if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
}

/** indexPromise 由頁面在 Suspense 外建立並保持同一個物件（理由見 ExamPaperPage 的 examPromise）。 */
export function ExamList({ indexPromise, view = 'cards' }: { indexPromise: Promise<ExamIndex>; view?: 'cards' | 'table' }) {
  const index = use(indexPromise);
  const [params, setParams] = useLatestParams();
  const location = useLocation();
  const yearId = useId();
  const detailed = useIsDesktop();
  const kind = parseKindFilter(params.get('kind'));
  const byKind = useMemo(() => index.exams.filter((e) => matchesKind(e, kind)), [index, kind]);
  const years = useMemo(() => [...new Set(byKind.map((e) => e.year))].sort((a, b) => b - a), [byKind]);
  const yearParam = Number(params.get('year'));
  const year = years.includes(yearParam) ? yearParam : null;
  const byYear = year === null ? byKind : byKind.filter((e) => e.year === year);
  const activeOnly = view === 'table' && params.get('progress') === 'active';
  const shown = activeOnly ? onlyInProgress(byYear) : byYear;

  const update = (next: { kind?: KindFilter; year?: number | null; activeOnly?: boolean }) => {
    // replace：篩選不必各佔一筆瀏覽紀錄，按「上一頁」應該回到進列表之前的頁面。
    setParams((p) => {
      const k = next.kind ?? kind;
      if (k === 'all') p.delete('kind');
      else p.set('kind', k);
      const y = next.year === undefined ? year : next.year;
      if (y === null) p.delete('year');
      else p.set('year', String(y));
      if (next.activeOnly !== undefined) {
        if (next.activeOnly) p.set('progress', 'active');
        else p.delete('progress');
      }
      return p;
    });
  };

  const resume = kind === 'all' && year === null && !activeOnly ? <ResumeExam exams={index.exams} listSearch={location.search} /> : null;

  if (view === 'table') {
    const table = (
      <ExamTable
        exams={shown}
        all={index.exams}
        listSearch={location.search}
        filters={
          <>
            <fieldset className="flex flex-wrap items-center gap-1.5">
              <legend className="sr-only">考試</legend>
              {KIND_FILTERS.map((k) => {
                const count = index.exams.filter((e) => matchesKind(e, k.value)).length;
                return (
                  <label
                    key={k.value}
                    className={`${pillCls} [&:not(:has(:checked))]:hover:border-primary [&:not(:has(:checked))]:hover:bg-surface-2 @max-ws/main:px-2.5 @max-ws/main:py-1 @max-ws/main:text-xs`}
                  >
                    <input
                      type="radio"
                      name="exam-kind"
                      value={k.value}
                      checked={kind === k.value}
                      onChange={() => update({ kind: k.value, year: null })}
                      className="sr-only"
                    />
                    {k.label}
                    <span className="ml-1 font-normal tabular-nums">{count}</span>
                  </label>
                );
              })}
            </fieldset>
            <span className="flex items-center gap-2">
              <label htmlFor={yearId} className="text-meta font-semibold">
                學年度
              </label>
              <Select
                id={yearId}
                value={year === null ? '' : String(year)}
                onChange={(e) => update({ year: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })}
                compact
                className="@max-ws/main:pr-7 @max-ws/main:pl-2 @max-ws/main:text-xs"
              >
                <option value="">全部學年度</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y} 學年度
                  </option>
                ))}
              </Select>
            </span>
            <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-meta font-semibold">
              <input type="checkbox" checked={activeOnly} onChange={(e) => update({ activeOnly: e.currentTarget.checked })} className="size-5 shrink-0 accent-primary" />
              只看作答中
            </label>
          </>
        }
        count={
          // main 不到 ws（1024 寬）時篩選列要維持一行：筆數只給讀屏（仍是 live region），畫面上不顯示。
          <span role="status" className="text-meta text-muted @max-ws/main:sr-only">
            共 {shown.length} 份考卷・{shown.reduce((acc, e) => acc + e.question_count, 0).toLocaleString('zh-TW')} 題
          </span>
        }
      />
    );
    return (
      <div className="space-y-6">
        {resume}
        {table}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {resume}
      <div className="space-y-3">
        <fieldset className="min-w-0">
          <legend className="sr-only">考試</legend>
          <div ref={showChecked} className={chipRowCls}>
            {KIND_FILTERS.map((k) => {
              const count = index.exams.filter((e) => matchesKind(e, k.value)).length;
              return (
                <label key={k.value} className={pillCls}>
                  <input
                    type="radio"
                    name="exam-kind"
                    value={k.value}
                    checked={kind === k.value}
                    onChange={() => update({ kind: k.value, year: null })}
                    className="sr-only"
                  />
                  {k.label}
                  <span className="ml-1 font-normal tabular-nums">{count}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label htmlFor={yearId} className="sr-only">
            學年度
          </label>
          <Select
            id={yearId}
            value={year === null ? '' : String(year)}
            onChange={(e) => update({ year: e.currentTarget.value === '' ? null : Number(e.currentTarget.value) })}
            compact
          >
            <option value="">全部學年度</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y} 學年度
              </option>
            ))}
          </Select>
          <p role="status" className="ml-auto text-meta text-muted tabular-nums">
            共 {shown.length} 份考卷・{shown.reduce((acc, e) => acc + e.question_count, 0).toLocaleString('zh-TW')} 題
          </p>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-card bg-surface-2 p-6 text-center text-muted">沒有符合條件的考卷。</p>
      ) : (
        examGroups(shown, index.exams).map((group) => (
          <section key={group.key} aria-label={group.label}>
            <h2 className={rowsGroupCls}>{group.label}</h2>
            <Rows>
              {group.exams.map((exam) => (
                <ExamRow key={exam.id} exam={exam} listSearch={location.search} detailed={detailed} />
              ))}
            </Rows>
          </section>
        ))
      )}
    </div>
  );
}
