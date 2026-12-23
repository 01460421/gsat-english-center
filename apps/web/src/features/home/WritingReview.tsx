/**
 * 首頁的「寫作批改」（docs/design/highlighter-redesign.md §4）：最近 3 筆中譯英與作文，分數或目前狀態在右邊。
 * 還不能用 AI 批改時（沒登入、還沒申請、尚未開放）說明一句並連到題目。HomePage 按需載入；只打 /api，不下載 /data/。
 */
import { ESSAY_MAX_SCORE, TRANSLATION_GROUP_MAX, type SubmissionSummary } from '@gsat/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Rows } from '../../components/ui/Card';
import { btn } from '../../components/ui/buttons';
import { useAiAccess, type AiAccess } from '../writing/lib/access';
import { KIND_LABELS, STATUS_LABELS, formatScore, groupLabel } from '../writing/lib/format';
import { listSubmissions } from '../writing/lib/writingApi';

const RECENT_LIMIT = 3;

/** 批改完成過的紀錄還看得到的狀態：暫停或等重新同意時，舊的批改結果照樣能看。 */
const canList = (state: AiAccess['state']) => state === 'ready' || state === 'paused' || state === 'ai_consent';

function useRecentSubmissions(enabled: boolean): SubmissionSummary[] | 'loading' | 'failed' {
  const [items, setItems] = useState<SubmissionSummary[] | 'loading' | 'failed'>('loading');
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    Promise.all([listSubmissions('translation', null, controller.signal), listSubmissions('essay', null, controller.signal)]).then(
      ([t, e]) => setItems([...t.submissions, ...e.submissions].sort((a, b) => b.updated_at - a.updated_at).slice(0, RECENT_LIMIT)),
      () => {
        if (!controller.signal.aborted) setItems('failed');
      },
    );
    return () => controller.abort();
  }, [enabled]);
  return items;
}

/** 還不能送批改時的一句話。 */
function lockedText(access: AiAccess): string {
  switch (access.state) {
    case 'off':
      return 'AI 批改還沒開放。中譯英與作文可以先寫，再用參考答案自我檢核。';
    case 'signed_out':
      return '寫完中譯英或作文，登入並申請後可以送 AI 批改。';
    case 'apply':
      return access.aiStatus === 'pending' || access.aiStatus === 'waitlist'
        ? 'AI 批改的申請還在審核。可以先寫，再用參考答案自我檢核。'
        : '寫完中譯英或作文，申請後可以送 AI 批改。';
    default:
      return '寫完中譯英或作文，可以用參考答案自我檢核。';
  }
}

export default function WritingReview() {
  const access = useAiAccess();
  const listing = canList(access.state);
  const items = useRecentSubmissions(listing);

  if (access.state === 'loading' || (listing && items === 'loading')) {
    return (
      <div aria-hidden="true" className="space-y-4 pt-4">
        {['w-2/3', 'w-1/2', 'w-3/5'].map((w) => (
          <div key={w} className={`h-5 rounded-nav bg-surface-2 ${w}`} />
        ))}
      </div>
    );
  }
  if (!listing || !Array.isArray(items) || items.length === 0) {
    const text = !listing ? lockedText(access) : items === 'failed' ? '暫時讀不到批改紀錄，請稍後再試。' : '還沒有送 AI 批改的作答。';
    return (
      <>
        <p className="mt-2 text-muted">{text}</p>
        <Link to="/writing" className={btn('link', 'md')}>
          {items === 'failed' ? '全部寫作紀錄' : '選一題來寫'}
        </Link>
      </>
    );
  }
  return (
    <>
      <Rows>
        {items.map((s) => (
          <li key={s.id}>
            <Link
              to={`/writing/submissions/${encodeURIComponent(s.id)}`}
              className="-mx-3 flex min-h-12 items-baseline justify-between gap-4 rounded-nav px-3 pt-2.5 pb-2 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none"
            >
              <span className="min-w-0 truncate">
                {groupLabel(s.group_id)} {KIND_LABELS[s.kind]}
              </span>
              <span className="shrink-0 text-meta text-muted tabular-nums">
                {s.final_score === null ? (
                  STATUS_LABELS[s.status]
                ) : (
                  <>
                    <b className="text-lg leading-none font-bold text-fg">{formatScore(s.final_score)}</b>／
                    {s.kind === 'translation' ? TRANSLATION_GROUP_MAX : ESSAY_MAX_SCORE} 分
                  </>
                )}
              </span>
            </Link>
          </li>
        ))}
      </Rows>
      <Link to="/writing" className={btn('link', 'md')}>
        全部寫作紀錄
      </Link>
    </>
  );
}
