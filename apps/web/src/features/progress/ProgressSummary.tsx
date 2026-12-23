/**
 * 學習進度的累計數字（docs/design/highlighter-redesign.md §4）：從首頁移到題庫練習與單字頁，一頁只放自己的那一份。
 *   <ProgressSummary area="practice" />  已完成幾組、答對率、答對幾題
 *   <ProgressSummary area="vocab" />     今日待複習、已學過、連續天數、單字錯題本
 * 只讀這台裝置的紀錄（localStats.ts），不打 API、不下載 /data/。沒有紀錄時是一句話，不是一排 0。
 * 標題由頁面自己放（<Section title="學習進度">），或直接放在頁首下面。
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { formatPercent } from '../exams/scoring';
import { usePracticeHistory } from '../practice/history';
import { vocabSearch } from '../vocab/navigation';
import { useMistakes, useSrs } from '../vocab/state';
import { computeLocalStats, vocabHint, type LocalStats } from './localStats';

export type ProgressArea = 'practice' | 'vocab';

const STUDY_PATH = `/words${vocabSearch('study')}`;
const MISTAKES_PATH = `/words${vocabSearch('mistakes')}`;

/** 一個數字：標籤在上、數字在下；給 to 時整格是連結。 */
function Figure({ label, value, unit, to }: { label: string; value: string; unit?: string; to?: string }) {
  const number = (
    <span className="text-2xl leading-tight font-bold whitespace-nowrap tabular-nums">
      {value}
      {unit && <span className="ml-1 text-meta font-normal text-muted">{unit}</span>}
    </span>
  );
  return (
    <div className="min-w-0" data-testid="progress-stat">
      <dt className="text-meta text-muted">{label}</dt>
      <dd>
        {to ? (
          <Link to={to} aria-label={`${label} ${value}${unit ? ` ${unit}` : ''}`} className="inline-flex min-h-11 items-center underline decoration-1 hover:decoration-2">
            {number}
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center">{number}</span>
        )}
      </dd>
    </div>
  );
}

const count = (n: number) => n.toLocaleString('zh-TW');
const figuresCls = 'grid grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-12';

function PracticeFigures({ practice }: { practice: LocalStats['practice'] }) {
  if (practice.groups === 0) return <p className="max-w-3xl text-muted">還沒有完成的題組，交卷後這裡會記下組數與答對率。</p>;
  return (
    <dl className={figuresCls}>
      <Figure label="已完成的題組" value={count(practice.groups)} unit="組" />
      {practice.total > 0 && (
        <>
          <Figure label="答對率" value={formatPercent(practice.correct / practice.total)} />
          <Figure label="答對" value={count(practice.correct)} unit={`／${count(practice.total)} 題`} />
        </>
      )}
    </dl>
  );
}

function VocabFigures({ vocab, mistakes }: { vocab: LocalStats['vocab']; mistakes: number }) {
  if (vocab.cards === 0 && mistakes === 0) {
    return (
      <p className="max-w-3xl text-muted">
        還沒開始每日學習。
        <Link to={STUDY_PATH} className={btn('link', 'sm', 'ml-2')}>
          開始每日學習
        </Link>
      </p>
    );
  }
  return (
    <>
      <dl className={figuresCls}>
        <Figure label="今日待複習" value={count(vocab.dueToday)} unit="個" to={STUDY_PATH} />
        <Figure label="已學過" value={count(vocab.learned)} unit="個字" />
        <Figure label="連續學習" value={count(vocab.streak)} unit="天" />
        <Figure label="單字錯題本" value={count(mistakes)} unit="個字" to={MISTAKES_PATH} />
      </dl>
      <p className="mt-1 max-w-3xl text-meta text-muted">{vocabHint(vocab)}</p>
    </>
  );
}

export function ProgressSummary({ area, className }: { area: ProgressArea; className?: string }) {
  const srs = useSrs();
  const mistakes = useMistakes();
  const history = usePracticeHistory();
  // 「今天」以進頁面的時間為準；換日時重新進來就會更新。
  const [now] = useState(() => Date.now());
  const stats = computeLocalStats(srs.value, mistakes.value, history.value, now);
  const note: ReactNode =
    srs.mode === 'memory'
      ? '這個瀏覽器無法儲存學習紀錄（可能是無痕模式或封鎖了網站資料），這裡只看得到這次開啟網站後的紀錄，關掉分頁就會消失。'
      : '只統計這台裝置的紀錄';
  return (
    <div className={className} data-testid={`progress-${area}`}>
      {area === 'practice' ? <PracticeFigures practice={stats.practice} /> : <VocabFigures vocab={stats.vocab} mistakes={stats.mistakes} />}
      <p role={srs.mode === 'memory' ? 'status' : undefined} className="mt-1 max-w-3xl text-meta text-muted">
        {note}
      </p>
    </div>
  );
}

export default ProgressSummary;
