/** 基礎能力與單元複習每一頁共用的外框：載入中、載入失敗、別人的進度、存不了時的說明。 */
import type { SkillStatus } from '@gsat/shared/foundation';
import { SKILL_STATUS_LABELS } from '@gsat/shared/foundation';
import { ChevronLeft } from 'lucide-react';
import { Suspense, useState, type ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { Alert } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { badgeCls } from '../../../components/ui/Badge';
import { forgetFailedLoads } from '../../../data/client';
import { APP_NAME } from '../../../modules';
import { useStudyEpoch, useStudyLock } from '../../study/owner';
import { StudyNotice } from '../../study/StudyNotice';
import { DataErrorBoundary } from '../../exams/components/DataErrorBoundary';
import { clearFoundation, foundationOwner, GUEST, useCanSave, useFoundation } from '../store';
import { useFoundationSync } from '../sync';
import '../../math/math.css';

export const Loading = ({ text = '載入中' }: { text?: string }) => (
  <p role="status" className="py-10 text-muted">
    {text}…
  </p>
);

/** 資料區：載入中與失敗都在這裡，頁首照常顯示。 */
export function DataArea({ children, fallback }: { children: ReactNode; fallback?: string }) {
  const [attempt, setAttempt] = useState(0);
  return (
    <DataErrorBoundary
      key={attempt}
      onRetry={() => {
        forgetFailedLoads();
        setAttempt((n) => n + 1);
      }}
    >
      <Suspense fallback={<Loading {...(fallback !== undefined && { text: fallback })} />}>{children}</Suspense>
    </DataErrorBoundary>
  );
}

export function FoundationShell({ children, fallback }: { children: ReactNode; fallback?: string }) {
  useFoundationSync();
  const { foreign, newer, waiting } = useFoundation();
  const lock = useStudyLock();
  const epoch = useStudyEpoch();
  const canSave = useCanSave();
  return (
    <div className="space-y-6">
      {!canSave && (
        <Alert tone="warn" title="這個瀏覽器現在不能儲存">
          可以照常練習，但關掉頁面後進度不會留下。無痕模式或空間不足時會這樣。
        </Alert>
      )}
      {newer && <NewerNote />}
      {lock === 'other' || lock === 'out' ? <StudyNotice className="" /> : foreign && <Foreign />}
      {/* 還不知道這台的進度是不是現在這個人的：先不畫，也就沒有東西可以按。換人或清掉之後整塊重來。 */}
      {waiting ? <Loading /> : <DataArea key={epoch} {...(fallback !== undefined && { fallback })}>{children}</DataArea>}
    </div>
  );
}

/** 存的格式比這個程式新：只讀不寫。 */
export const NewerNote = () => (
  <Alert tone="warn" title="這台裝置的進度是較新的版本存的">
    請重新整理頁面。在那之前可以練習，但不會寫進去，免得把進度弄壞。
  </Alert>
);

/** 共用電腦：這台裝置上的進度是另一個人的。 */
function Foreign() {
  const guest = foundationOwner() === GUEST;
  return (
    <Alert tone="warn" title={guest ? '這台裝置上有一份登入後的進度' : '這台裝置上有另一個人的進度'}>
      <p>{guest ? '登入原本的帳號就看得到。在那之前，現在的練習不會存下來。' : '這裡不會顯示內容。清除之前，你現在的練習不會存下來。'}</p>
      <button type="button" onClick={clearFoundation} className={btn('secondary', 'sm', 'mt-2')}>
        這不是我的進度，清除
      </button>
    </Alert>
  );
}

/** 子頁的頁首：回上一層、標題、一行說明。 */
export function SubHeader({ back, title, docTitle, children }: { back: { to: To; label: string }; title: ReactNode; docTitle: string; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <title>{`${docTitle}｜${APP_NAME}`}</title>
      <Link to={back.to} className={btn('link', 'sm', 'no-underline hover:underline lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>
      <h1 className="text-title text-balance lg:text-title-lg">{title}</h1>
      {children}
    </header>
  );
}

/** later：同一科還有更該先補的，這一個寫「之後再補」，不要一次掛好幾個「從這裡補」。 */
export function StatusBadge({ status, later = false }: { status: SkillStatus; later?: boolean }) {
  if (status === 'gap' && later) return <span className={badgeCls('neutral')}>之後再補</span>;
  const tone = status === 'gap' ? 'warn' : status === 'solid' || status === 'kept' || status === 'precram' ? 'ok' : 'neutral';
  return <span className={badgeCls(tone)}>{SKILL_STATUS_LABELS[status]}</span>;
}
