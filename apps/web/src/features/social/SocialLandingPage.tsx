/** 社會歷屆試題入口（/social）：111–115 學年度五份卷子與作答進度。只下載卷子清單（/data/social/index.json）。 */
import { SOCIAL_SUBJECTS, type SocialPaperSummary } from '@gsat/shared';
import { Suspense, use, useMemo, useState } from 'react';
import { PageHeader } from '../../components/ModulePage';
import { Row, Rows, Section, rowsGroupCls } from '../../components/ui/Card';
import { forgetFailedLoads } from '../../data/client';
import { getPage } from '../../modules';
import { UnitReviewLinks } from '../review/UnitReviewLinks';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PaperRow, ResumePaper } from '../math/components/PaperList';
import { RowStatus } from '../exams/redo/RedoParts';
import { loadSocialAttempt, socialProgress } from './attempt';
import { loadSocialIndex, type SocialIndex } from './data';
import { SUBJECT_SHORT_LABELS } from './filter';

function Progress({ paper }: { paper: SocialPaperSummary }) {
  const progress = socialProgress(paper.id);
  if (!progress) return null;
  if (progress.status === 'submitted') {
    return <span>已交卷{progress.earned !== null && progress.autoMax !== null ? `・單選 ${progress.earned}／${progress.autoMax}` : ''}</span>;
  }
  return (
    <span className="font-semibold text-fg">
      作答中・單選 {progress.answered}／{paper.single_count} 題
    </span>
  );
}

/** 作答中的卷子裡最近寫過的那一份。 */
function latestInProgress(papers: readonly SocialPaperSummary[]) {
  let best: { paper: SocialPaperSummary; updatedAt: string; answered: number } | null = null;
  for (const paper of papers) {
    const progress = socialProgress(paper.id);
    if (progress?.status !== 'in_progress') continue;
    const updatedAt = loadSocialAttempt(paper.id)?.updatedAt ?? '';
    if (!best || updatedAt > best.updatedAt) best = { paper, updatedAt, answered: progress.answered };
  }
  return best;
}

function PaperList({ indexPromise }: { indexPromise: Promise<SocialIndex> }) {
  const index = use(indexPromise);
  const solved = index.papers.reduce((n, p) => n + p.solution_count, 0);
  const total = index.papers.reduce((n, p) => n + p.question_count, 0);
  const resume = latestInProgress(index.papers);
  return (
    <div className="space-y-5">
      {resume && <ResumePaper name={`${resume.paper.year} 社會`} to={`/social/${resume.paper.id}`} answered={resume.answered} total={resume.paper.single_count} />}
      <Rows className="lg:-mt-2 lg:border-b lg:border-line">
        <Row to="/social/units" title="依主題挑歷屆題" note="把五年考過同一個主題的題目放在一起寫，寫完看詳解。" />
      </Rows>
      <UnitReviewLinks subjects={[{ code: 'so', name: '社會' }]} />
      <div>
        <p className={rowsGroupCls}>
          共 {index.papers.length} 份卷子・{[...new Set(index.papers.map((p) => p.time_minutes))].join('／')} 分鐘・詳解 {solved}／{total} 題
        </p>
        <Rows>
          {index.papers.map((p) => (
            <PaperRow
              key={p.id}
              to={`/social/${p.id}`}
              year={p.year}
              label="社會"
              note={
                <>
                  <span className="block">
                    單選 {p.single_count} 題<span className="hidden sm:inline">（{p.auto_max} 分）</span>・非選擇題 {p.constructed_count} 題
                    <span className="hidden sm:inline">（{p.manual_max} 分）</span>
                  </span>
                  <span className="hidden sm:block">{SOCIAL_SUBJECTS.map((s) => `${SUBJECT_SHORT_LABELS[s]} ${p.subjects[s]} 題`).join('、')}</span>
                </>
              }
              end={<RowStatus paper={p.id} submitted={socialProgress(p.id)?.status === 'submitted'}><Progress paper={p} /></RowStatus>}
            />
          ))}
        </Rows>
      </div>
    </div>
  );
}

export default function SocialLandingPage() {
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadSocialIndex(), [retry]);
  return (
    <article>
      <PageHeader page={getPage('/social')} />
      <DataErrorBoundary
        key={retry}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-[27rem] py-10 text-center text-muted">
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
            <strong>練習模式</strong>：可以依分科、難度挑題，每題寫完就看答案與詳解。
          </li>
          <li>
            <strong>考試模式</strong>：整份倒數計時，交卷後看成績與每題詳解。
          </li>
          <li>
            <strong>非選擇題</strong>：在紙上作答，再對照本站寫的示範答案與自我檢查；本站不給分，也不提供官方參考答案。
          </li>
          <li>
            <strong>詳解</strong>由 AI 撰寫，再獨立解題核對過；還在確認的題目會照實寫。
          </li>
          <li>進度自動存在這台裝置。</li>
        </ul>
      </Section>
    </article>
  );
}
