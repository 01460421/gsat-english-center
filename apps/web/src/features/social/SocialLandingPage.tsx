/** 社會歷屆試題入口（/social）：111–115 學年度五份卷子與作答進度。只下載卷子清單（/data/social/index.json）。 */
import { SOCIAL_SUBJECTS, type SocialPaperSummary } from '@gsat/shared';
import { Suspense, use, useMemo, useState } from 'react';
import { PageHeader } from '../../components/ModulePage';
import { Rows, Section, rowsGroupCls } from '../../components/ui/Card';
import { forgetFailedLoads } from '../../data/client';
import { getPage } from '../../modules';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PaperRow, ResumePaper } from '../math/components/PaperList';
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
  const resume = latestInProgress(index.papers);
  return (
    <div className="space-y-5">
      {resume && <ResumePaper name={`${resume.paper.year} 社會`} to={`/social/${resume.paper.id}`} answered={resume.answered} total={resume.paper.single_count} />}
      <div>
        <p className={rowsGroupCls}>共 {index.papers.length} 份卷子・{[...new Set(index.papers.map((p) => p.time_minutes))].join('／')} 分鐘</p>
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
              end={<Progress paper={p} />}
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
            <strong>練習模式</strong>：可以依分科、難度挑題，每題寫完就看答案與全國答對率。
          </li>
          <li>
            <strong>考試模式</strong>：整份倒數計時，交卷後看成績。
          </li>
          <li>非選擇題請在紙上作答，本站不給分，也不提供官方參考答案。</li>
          <li>
            <strong>目前還沒有詳解。</strong>
          </li>
          <li>進度自動存在這台裝置。</li>
        </ul>
      </Section>
    </article>
  );
}
