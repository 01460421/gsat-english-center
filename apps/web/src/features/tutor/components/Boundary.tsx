/**
 * 家教頁的載入與錯誤：讀不到題目時照實說，並寫明進度還在（docs/design/tutor.md §7.1：任何讀取失敗都不動紀錄）。
 */
import { Component, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { dataErrorMessage, forgetFailedLoads } from '../../../data/client';
import { useStudyEpoch, useStudyLock } from '../../study/owner';

interface State {
  error: unknown;
}
class Catch extends Component<{ children: ReactNode; render: (error: unknown) => ReactNode }, State> {
  override state: State = { error: null };
  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }
  override render() {
    return this.state.error === null ? this.props.children : this.props.render(this.state.error);
  }
}
export function ErrorBoundaryLite({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <Catch render={() => fallback}>
      <Suspense fallback={<p className="mt-3 text-muted">載入中…</p>}>{children}</Suspense>
    </Catch>
  );
}

/** 要下載單元檔的一塊。back：讀不到時還能去的地方。 */
export function LoadBoundary({ children, loading = '題目載入中…', back, skip }: { children: ReactNode; loading?: string; back?: { to: string; label: string }; skip?: { label: string; onClick: () => void } }) {
  const [round, setRound] = useState(0);
  // 登出、清掉之後整塊重來：畫面上還留著的作答不可以存成下一個人的。
  const epoch = useStudyEpoch();
  const wait = (
    <p role="status" className="text-muted">
      {loading}
    </p>
  );
  // 還不知道這台的紀錄是不是現在這個人的：先不畫，也就沒有東西可以按。
  if (useStudyLock() === 'loading') return wait;
  return (
    <Catch
      key={`${round} ${epoch}`}
      render={(error) => (
        <div role="alert" className="space-y-2" data-testid="tutor-load-error">
          <p className="font-semibold">現在讀不到題目。</p>
          <p className="text-muted">{dataErrorMessage(error)}你的進度都還在。</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                forgetFailedLoads();
                setRound((n) => n + 1);
              }}
              className={btn('secondary', 'md')}
            >
              再試一次
            </button>
            {skip && (
              <button type="button" onClick={skip.onClick} className={btn('ghost', 'md')}>
                {skip.label}
              </button>
            )}
            {back && (
              <Link to={back.to} className={btn('ghost', 'md')}>
                {back.label}
              </Link>
            )}
          </div>
        </div>
      )}
    >
      <Suspense fallback={wait}>{children}</Suspense>
    </Catch>
  );
}
