/**
 * 自然科歷屆試題入口（/science）：各年度的卷子、依單元練習。只下載摘要（/data/science/index.json），不下載公式排版。
 * 分科測驗物理、化學、生物用同一頁（?subject=physics）；沒有卷子的考科不列，只有一個考科時不顯示切換。
 */
import { SCIENCE_FIELDS, SCIENCE_FIELD_LABELS, SCIENCE_SUBJECTS } from '@gsat/shared';
import { ArrowDown } from 'lucide-react';
import { Suspense, use, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { Rows, Section, rowLinkCls, rowsGroupCls } from '../../components/ui/Card';
import { SubNav } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { getPage } from '../../modules';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PaperRow, ResumePaper } from '../math/components/PaperList';
import { loadScienceAttempt, scienceProgress } from './attempt';
import { fieldGroupLabel } from './components/FilterBar';
import { loadScienceIndex, type ScienceIndex, type SciencePaperSummary } from './data';
import { groupUnits } from './filter';
import { unitSetId } from './sets';
import { SUBJECT_CONFIG, parseSubject, subjectListPath, unitPath } from './subjects';

/** 單元清單的錨點（桌機上面那一列跳過來）。 */
const UNITS_ID = 'units';

const choiceCount = (p: SciencePaperSummary) => p.single_count + p.multi_count;

function Progress({ paper }: { paper: SciencePaperSummary }) {
  const progress = scienceProgress(paper.id);
  if (!progress) return null;
  if (progress.status === 'submitted') {
    return <span>已交卷{progress.earned !== null && progress.autoMax !== null ? `・選擇題 ${progress.earned}／${progress.autoMax}` : ''}</span>;
  }
  return (
    <span className="font-semibold text-fg">
      作答中・{progress.answered}／{choiceCount(paper)} 題
    </span>
  );
}

/** 作答中的卷子裡最近寫過的那一份。 */
function latestInProgress(papers: readonly SciencePaperSummary[]) {
  let best: { paper: SciencePaperSummary; updatedAt: string; answered: number } | null = null;
  for (const paper of papers) {
    const progress = scienceProgress(paper.id);
    if (progress?.status !== 'in_progress') continue;
    const updatedAt = loadScienceAttempt(paper.id)?.updatedAt ?? '';
    if (!best || updatedAt > best.updatedAt) best = { paper, updatedAt, answered: progress.answered };
  }
  return best;
}

function unitStatus(id: string): string | null {
  const progress = scienceProgress(id);
  if (progress?.status === 'submitted') return progress.earned === null || progress.autoMax === null ? '已交卷' : `得 ${progress.earned}／${progress.autoMax} 分`;
  return progress && progress.answered > 0 ? `已答 ${progress.answered} 題` : null;
}

function Units({ subject, papers }: { subject: SciencePaperSummary['subject']; papers: readonly SciencePaperSummary[] }) {
  const counts: Record<string, number> = {};
  for (const p of papers) for (const [unit, n] of Object.entries(p.units)) counts[unit] = (counts[unit] ?? 0) + n;
  const groups = groupUnits(counts);
  return (
    <Section id={UNITS_ID} title="依單元練習" note="把歷年同一個單元的題目排在一起，每題都有詳解。一題可能屬於兩個單元，會在兩邊都出現。" className="mt-8">
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.field} aria-label={fieldGroupLabel(g.field)}>
            <h3 className={rowsGroupCls}>{fieldGroupLabel(g.field)}</h3>
            <ul className="grid gap-x-8 sm:grid-cols-2">
              {g.units.map((u) => {
                const status = unitStatus(unitSetId(subject, u.unit));
                return (
                  <li key={u.unit} className="border-b border-line">
                    <Link
                      to={unitPath(subject, u.unit)}
                      className="-mx-3 flex min-h-12 items-center justify-between gap-3 rounded-nav px-3 py-2 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
                    >
                      <span className="min-w-0 font-semibold">{u.name}</span>
                      <span className="shrink-0 text-meta text-muted tabular-nums">
                        {status && <span className="text-fg">{status}・</span>}
                        {u.count} 題
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Section>
  );
}

function PaperList({ indexPromise }: { indexPromise: Promise<ScienceIndex> }) {
  const index = use(indexPromise);
  const [params] = useSearchParams();
  const subjects = SCIENCE_SUBJECTS.filter((s) => index.papers.some((p) => p.subject === s));
  const wanted = parseSubject(params.get('subject'));
  const subject = wanted !== null && subjects.includes(wanted) ? wanted : (subjects[0] ?? 'science');
  const papers = index.papers.filter((p) => p.subject === subject);
  const { short } = SUBJECT_CONFIG[subject];
  const resume = latestInProgress(papers);
  return (
    <>
      <div className="space-y-5">
        {subjects.length > 1 && (
          <SubNav label="自然科的考科" items={subjects.map((s) => ({ to: subjectListPath(s), label: SUBJECT_CONFIG[s].name, current: s === subject, replace: true }))} />
        )}
        {resume && <ResumePaper name={`${resume.paper.year} ${short}`} to={`/science/${resume.paper.id}`} answered={resume.answered} total={choiceCount(resume.paper)} />}
        {/* 桌機：和數學、社會一樣，「依單元練習」在卷子上面；單元清單就在這一頁下面。 */}
        <Rows className="max-lg:hidden lg:-mt-2 lg:border-b lg:border-line">
          <li>
            <a href={`#${UNITS_ID}`} className={rowLinkCls}>
              <span className="min-w-0 flex-1">
                <span className="block text-card font-bold">依單元練習</span>
                <span className="block text-meta text-muted">把歷年同一個單元的題目放在一起寫；單元清單在卷子下面。</span>
              </span>
              <ArrowDown aria-hidden="true" className="size-5 shrink-0 text-muted transition-colors group-hover:text-fg" />
            </a>
          </li>
        </Rows>
        <div>
          <p className={rowsGroupCls}>
            共 {papers.length} 份卷子・{[...new Set(papers.map((p) => p.time_minutes))].join('／')} 分鐘
          </p>
          <Rows>
            {papers.map((p) => {
              const fields = SCIENCE_FIELDS.filter((f) => p.fields[f]);
              return (
                <PaperRow
                  key={p.id}
                  to={`/science/${p.id}`}
                  year={p.year}
                  label={short}
                  note={
                    <>
                      <span className="block">
                        選擇題 {choiceCount(p)} 題<span className="hidden sm:inline">（{p.auto_max} 分，其中多選 {p.multi_count} 題）</span>・非選擇題 {p.constructed_count} 題
                        <span className="hidden sm:inline">（{p.manual_max} 分）</span>
                      </span>
                      {fields.length > 1 && <span className="hidden sm:block">{fields.map((f) => `${SCIENCE_FIELD_LABELS[f]} ${p.fields[f]} 題`).join('、')}</span>}
                    </>
                  }
                  end={<Progress paper={p} />}
                />
              );
            })}
          </Rows>
        </div>
      </div>
      <Units subject={subject} papers={papers} />
    </>
  );
}

export default function ScienceLandingPage() {
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadScienceIndex(), [retry]);
  return (
    <article>
      <PageHeader page={getPage('/science')} />
      <DataErrorBoundary
        key={retry}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-dvh py-10 text-center text-muted">
              卷子清單載入中…
            </p>
          }
        >
          <PaperList indexPromise={indexPromise} />
        </Suspense>
      </DataErrorBoundary>
      <Section title="怎麼作答" className="mt-8">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>練習模式</strong>：可以依領域、單元、難度挑題，每題寫完就看答案、全國答對率與詳解。
          </li>
          <li>
            <strong>考試模式</strong>：整份倒數計時，交卷後看成績與可以加強的單元。
          </li>
          <li>選擇題自動批改，多選題有部分給分；非選擇題寫在紙上，對照示範作答自評。</li>
          <li>進度自動存在這台裝置。</li>
        </ul>
      </Section>
    </article>
  );
}
