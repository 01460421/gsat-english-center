/** 社會歷屆試題入口（/social）：111–115 學年度五份卷子與作答進度。只下載卷子清單（/data/social/index.json）。 */
import { SOCIAL_SUBJECTS, type SocialPaperSummary } from '@gsat/shared';
import { ChevronRight } from 'lucide-react';
import { Suspense, use, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { forgetFailedLoads } from '../../data/client';
import { getPage } from '../../modules';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { socialProgress } from './attempt';
import { loadSocialIndex, type SocialIndex } from './data';
import { SUBJECT_SHORT_LABELS } from './filter';

function Progress({ paper }: { paper: SocialPaperSummary }) {
  const progress = socialProgress(paper.id);
  if (!progress) return <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted">還沒開始</span>;
  if (progress.status === 'submitted') {
    return (
      <span className="rounded-full bg-ok/10 px-2 py-0.5 text-xs font-semibold text-ok">
        已交卷{progress.earned !== null && progress.autoMax !== null ? `・單選 ${progress.earned}／${progress.autoMax}` : ''}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
      作答中・單選 {progress.answered}／{paper.single_count} 題
    </span>
  );
}

function PaperList({ indexPromise }: { indexPromise: Promise<SocialIndex> }) {
  const index = use(indexPromise);
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {index.papers.map((p) => (
        <li key={p.id} className="min-w-0">
          <Link to={`/social/${p.id}`} className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-primary">
            <span className="flex items-start gap-2">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{p.year} 學年度</span>
                <Progress paper={p} />
              </span>
              <ChevronRight aria-hidden="true" className="mt-1.5 size-4 shrink-0 text-muted group-hover:text-primary" />
            </span>
            <span className="text-sm">
              {p.time_minutes} 分鐘・單選 {p.single_count} 題（{p.auto_max} 分）・非選擇題 {p.constructed_count} 題（{p.manual_max} 分）
            </span>
            <span className="flex flex-wrap gap-1.5 text-xs">
              {SOCIAL_SUBJECTS.map((s) => (
                <span key={s} className="rounded-md bg-surface-2 px-2 py-0.5">
                  {SUBJECT_SHORT_LABELS[s]} <span className="tabular-nums">{p.subjects[s]}</span> 題
                </span>
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function SocialLandingPage() {
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadSocialIndex(), [retry]);
  return (
    <article className="lg:bleed lg:[&>*]:max-w-[72rem] lg:[&_p]:max-w-3xl">
      <PageHeader page={getPage('/social')} />
      <div className="grid grid-cols-1 gap-4">
        <p className="max-w-3xl text-[0.95rem]">
          <strong>練習模式</strong>可以依分科、難度挑題，每題寫完就看答案與全國答對率；<strong>考試模式</strong>整份倒數計時，交卷後看成績。非選擇題請在紙上作答，本站不給分，也不提供官方參考答案。
          <strong>目前還沒有詳解。</strong>進度自動存在這台裝置。
        </p>
        <DataErrorBoundary
          key={retry}
          onRetry={() => {
            forgetFailedLoads();
            setRetry((n) => n + 1);
          }}
        >
          <Suspense
            fallback={
              <p role="status" className="py-10 text-center text-muted">
                卷子清單載入中…
              </p>
            }
          >
            <PaperList indexPromise={indexPromise} />
          </Suspense>
        </DataErrorBoundary>
      </div>
    </article>
  );
}
