/**
 * 自然科歷屆試題入口（/science）：各年度的卷子、依主題挑歷屆題。只下載摘要（/data/science/index.json），不下載公式排版。
 * 分科測驗物理、化學、生物用同一頁（?subject=physics）；沒有卷子的考科不列，只有一個考科時不顯示切換。
 */
import { SCIENCE_FIELDS, SCIENCE_FIELD_LABELS, SCIENCE_SUBJECTS, type ScienceSubject } from '@gsat/shared';
import { ArrowDown } from 'lucide-react';
import { Suspense, use, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { Rows, Section, rowLinkCls, rowsGroupCls } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { SubNav } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { useLatestParams } from '../../lib/useLatestParams';
import { getPage } from '../../modules';
import { UnitReviewLinks } from '../review/UnitReviewLinks';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PaperRow, ResumePaper } from '../math/components/PaperList';
import { RowStatus } from '../exams/redo/RedoParts';
import { loadScienceAttempt, scienceProgress } from './attempt';
import { fieldGroupLabel } from './components/FilterBar';
import { loadScienceIndex, type ScienceIndex, type SciencePaperSummary } from './data';
import { groupUnits } from './filter';
import { unitSetId } from './sets';
import { SUBJECT_CONFIG, YEAR_RANGES, isOldPaper, paperName, parseSubject, subjectListPath, unitPath } from './subjects';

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

/** 分段練習時各段各有紀錄，顯示有寫過的第一段（新的在前）。 */
function unitStatus(subject: ScienceSubject, unit: string): string | null {
  const progress = YEAR_RANGES.map((r) => scienceProgress(unitSetId(subject, unit, r))).find((p) => p && (p.status === 'submitted' || p.answered > 0));
  if (progress?.status === 'submitted') return progress.earned === null || progress.autoMax === null ? '已交卷' : `得 ${progress.earned}／${progress.autoMax} 分`;
  return progress && progress.answered > 0 ? `已答 ${progress.answered} 題` : null;
}

/** 「12 題＋舊 5 題」；沒有現行題目的主題只寫「舊 3 題」。 */
function unitCounts(total: number, old: number): string {
  return [total > old || old === 0 ? `${total - old} 題` : '', old > 0 ? `舊 ${old} 題` : ''].filter(Boolean).join('＋');
}

/** 舊課程那一區寫了幾份；0 份不寫。 */
function oldStatus(papers: readonly SciencePaperSummary[]): string {
  const states = papers.map((p) => scienceProgress(p.id)?.status);
  const count = (s: string) => states.filter((x) => x === s).length;
  return [count('submitted') > 0 && `已交卷 ${count('submitted')} 份`, count('in_progress') > 0 && `作答中 ${count('in_progress')} 份`].filter(Boolean).join('・');
}

function Units({ subject, papers }: { subject: SciencePaperSummary['subject']; papers: readonly SciencePaperSummary[] }) {
  const count = (list: readonly SciencePaperSummary[]) => {
    const counts: Record<string, number> = {};
    for (const p of list) for (const [unit, n] of Object.entries(p.units)) counts[unit] = (counts[unit] ?? 0) + n;
    return counts;
  };
  const counts = count(papers);
  const oldPapers = papers.filter(isOldPaper);
  const old = count(oldPapers);
  const groups = groupUnits(counts);
  return (
    <Section id={UNITS_ID} title="依主題挑歷屆題" note={`把歷年同一個主題的題目排在一起，每題都有詳解。一題可能屬於兩個主題，會在兩邊都出現。${oldPapers.length > 0 ? '「舊」是 101–110 學年度的題目，超出現行課程的不列。' : ''}`} className="mt-8">
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.field} aria-label={fieldGroupLabel(g.field)}>
            <h3 className={rowsGroupCls}>{fieldGroupLabel(g.field)}</h3>
            <ul className="grid gap-x-8 sm:grid-cols-2">
              {g.units.map((u) => {
                const status = unitStatus(subject, u.unit);
                return (
                  <li key={u.unit} className="border-b border-line">
                    <Link
                      to={unitPath(subject, u.unit)}
                      className="-mx-3 flex min-h-12 items-center justify-between gap-3 rounded-nav px-3 py-2 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
                    >
                      <span className="min-w-0 font-semibold">{u.name}</span>
                      <span className="shrink-0 text-meta text-muted tabular-nums">
                        {status && <span className="text-fg">{status}・</span>}
                        {unitCounts(u.count, old[u.unit] ?? 0)}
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

/** 四個考科在 320px 放不下全名：很窄的畫面只顯示「物理」，報讀仍是「分科物理」。 */
function SubjectTab({ subject }: { subject: ScienceSubject }) {
  const { name, short } = SUBJECT_CONFIG[subject];
  return (
    <span>
      <span className="max-[22.4rem]:sr-only">{name.slice(0, -short.length)}</span>
      {short}
    </span>
  );
}

function HowTo({ subject }: { subject: ScienceSubject }) {
  const { rates } = SUBJECT_CONFIG[subject];
  return (
    <Section title="怎麼作答" className="mt-8">
      <ul className="ml-5 list-disc space-y-1.5">
        <li>
          <strong>練習模式</strong>：可以依{rates && '領域、'}主題、難度挑題，每題寫完就看答案{rates && '、全國答對率'}與詳解。
        </li>
        <li>
          <strong>考試模式</strong>：整份倒數計時，交卷後看成績與可以加強的主題。
        </li>
        <li>選擇題自動批改，多選題有部分給分；非選擇題寫在紙上，對照示範作答自評。</li>
        {!rates && <li>沒有全國答對率可以對照；難度是本站估計的。</li>}
        <li>進度自動存在這台裝置。</li>
      </ul>
    </Section>
  );
}

/** 一份卷子一列，新的年度在前。 */
function Papers({ papers }: { papers: readonly SciencePaperSummary[] }) {
  return (
    <Rows>
      {papers.map((p) => {
        const fields = SCIENCE_FIELDS.filter((f) => p.fields[f]);
        return (
          <PaperRow
            key={p.id}
            to={`/science/${p.id}`}
            year={p.year}
            label={paperName(p).slice(String(p.year).length + 1)}
            note={
              <>
                <span className="block">
                  選擇題 {choiceCount(p)} 題<span className="hidden sm:inline">（{p.auto_max} 分，其中多選 {p.multi_count} 題）</span>・非選擇題 {p.constructed_count} 題
                  <span className="hidden sm:inline">（{p.manual_max} 分）</span>
                </span>
                {fields.length > 1 && <span className="hidden sm:block">{fields.map((f) => `${SCIENCE_FIELD_LABELS[f]} ${p.fields[f]} 題`).join('、')}</span>}
              </>
            }
            end={<RowStatus paper={p.id} submitted={scienceProgress(p.id)?.status === 'submitted'}><Progress paper={p} /></RowStatus>}
          />
        );
      })}
    </Rows>
  );
}

function PaperList({ indexPromise }: { indexPromise: Promise<ScienceIndex> }) {
  const index = use(indexPromise);
  const [params, setParams] = useLatestParams();
  const subjects = SCIENCE_SUBJECTS.filter((s) => index.papers.some((p) => p.subject === s));
  const wanted = parseSubject(params.get('subject'));
  const subject = wanted !== null && subjects.includes(wanted) ? wanted : (subjects[0] ?? 'science');
  const papers = index.papers.filter((p) => p.subject === subject);
  const recent = papers.filter((p) => !isOldPaper(p));
  const old = papers.filter(isOldPaper);
  const resume = latestInProgress(papers);
  // 開合記在網址：打開一份舊卷再按上一頁，這一區還開著，位置也對得上。
  const oldOpen = params.has('old');
  const toggleOld = (open: boolean) => {
    if (open === oldOpen) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (open) next.set('old', '1');
        else next.delete('old');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  return (
    <>
      <div className="space-y-5">
        {subjects.length > 1 && (
          <SubNav label="自然科的考科" items={subjects.map((s) => ({ to: subjectListPath(s), label: <SubjectTab subject={s} />, current: s === subject, replace: true }))} />
        )}
        {resume && <ResumePaper name={paperName(resume.paper)} to={`/science/${resume.paper.id}`} answered={resume.answered} total={choiceCount(resume.paper)} />}
        {/* 桌機：和數學、社會一樣，「依主題挑歷屆題」在卷子上面；主題清單就在這一頁下面。 */}
        <Rows className="max-lg:hidden lg:-mt-2 lg:border-b lg:border-line">
          <li>
            <a href={`#${UNITS_ID}`} className={rowLinkCls}>
              <span className="min-w-0 flex-1">
                <span className="block text-card font-bold">依主題挑歷屆題</span>
                <span className="block text-meta text-muted">把歷年同一個主題的題目放在一起寫；主題清單在卷子下面。</span>
              </span>
              <ArrowDown aria-hidden="true" className="size-5 shrink-0 text-muted transition-colors group-hover:text-fg" />
            </a>
          </li>
        </Rows>
        <div>
          <p className={rowsGroupCls}>
            共 {recent.length} 份卷子・{[...new Set(recent.map((p) => p.time_minutes))].join('／')} 分鐘
          </p>
          <Papers papers={recent} />
        </div>
        {old.length > 0 && (
          <Disclosure
            key={subject}
            open={oldOpen}
            onToggle={(e) => toggleOld(e.currentTarget.open)}
            summary={
              <span>
                101–110 學年度指定科目考試（{old.length} 份，舊課程）
                {oldStatus(old) && <span className="block text-meta font-normal text-muted tabular-nums">{oldStatus(old)}</span>}
              </span>
            }
            className="border-y border-line"
          >
            <p className="text-meta text-muted">110 學年度以前叫指定科目考試，題型和現在的分科測驗不同；超出現行課程的題目會註明。</p>
            <Papers papers={old} />
          </Disclosure>
        )}
      </div>
      <Units subject={subject} papers={papers} />
      <HowTo subject={subject} />
    </>
  );
}

export default function ScienceLandingPage() {
  const [retry, setRetry] = useState(0);
  const [params] = useSearchParams();
  const { title } = SUBJECT_CONFIG[parseSubject(params.get('subject')) ?? 'science'];
  const indexPromise = useMemo(() => loadScienceIndex(), [retry]);
  return (
    <article>
      <PageHeader page={{ ...getPage('/science'), title }} />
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
      <div className="mt-8">
        <UnitReviewLinks subjects={[{ code: 'ns', name: '自然' }, { code: 'ph', name: '分科物理' }, { code: 'ch', name: '分科化學' }, { code: 'bi', name: '分科生物' }]} />
      </div>
    </article>
  );
}
