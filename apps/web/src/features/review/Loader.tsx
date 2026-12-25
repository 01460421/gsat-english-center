/** 單元頁共用：載入中、失敗可以再試一次（沿用歷屆試題的錯誤邊界）。 */
import { Suspense, useState, type ReactNode } from 'react';
import { forgetFailedLoads } from '../../data/client';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { useStudyEpoch, useStudyLock } from '../study/owner';

export function Loader({ label, tall = false, after, children }: { label: string; tall?: boolean; after?: ReactNode; children: ReactNode }) {
  const [retry, setRetry] = useState(0);
  // 登出、清掉之後整塊重來：畫面上還留著的作答不可以存成下一個人的。
  const epoch = useStudyEpoch();
  // 還不知道這台的紀錄是不是現在這個人的：先不畫，也就沒有東西可以按。
  const wait = useStudyLock() === 'loading';
  const loading = (
    <p role="status" className={`py-10 text-center text-muted ${tall ? 'min-h-dvh' : ''}`}>
      {label}
    </p>
  );
  if (wait) return loading;
  return (
    <DataErrorBoundary
      key={`${retry} ${epoch}`}
      after={after}
      onRetry={() => {
        forgetFailedLoads();
        setRetry((n) => n + 1);
      }}
    >
      <Suspense fallback={loading}>{children}</Suspense>
    </DataErrorBoundary>
  );
}
