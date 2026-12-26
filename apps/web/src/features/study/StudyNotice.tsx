/**
 * 這台的學習紀錄是別人的（docs/design/one-study.md §2.8）：寫明看不到、這次做的不會存，兩個選擇是登入與清掉。
 * 讀不到登入狀態時不鎖，也就不會出現這一塊；按下確定清掉時再查一次，查不到就不清。
 */
import { useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { fetchSession, loginHref, useMe } from '../../lib/api';
import { foundationOpen } from './open';
import { eraseStudyKeys, hasLibraryData, studyLock, studyOwner, useStudyLock } from './owner';

export function StudyNotice({ className = 'mb-5' }: { className?: string }) {
  const lock = useStudyLock();
  const { session, applyMe } = useMe();
  const location = useLocation();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  if (lock === null || lock === 'loading') return null;

  const erase = async () => {
    setBusy(true);
    setError(null);
    const now = await fetchSession();
    setBusy(false);
    if (now.session === 'unknown') {
      setError('現在連不到帳號，不能確定這是誰的紀錄，所以沒有清掉。連上網路後再試一次。');
      return;
    }
    setAsking(false);
    // 本人剛在別的分頁登入了：把紀錄還給他，不清。
    if (now.me.user && now.me.user.id === studyOwner()) return applyMe(now.me);
    if (studyLock() !== null) eraseStudyKeys(true);
  };
  return (
    <Alert tone="info" className={className}>
      <p className="font-semibold">{lock === 'out' ? '這台有上一位使用者的學習紀錄，登入就看得到。' : '這台的學習紀錄屬於另一個帳號，用那個帳號登入才看得到。'}</p>
      <p>你還是可以練習，但這次做的不會存起來。</p>
      {asking && session !== 'unknown' ? (
        <div role="group" aria-label="確認清掉" className="mt-2">
          <p>會刪掉這台裝置上那位使用者的單元進度、錯題{foundationOpen() ? '、基礎能力的進度' : ''}{hasLibraryData() ? '、國文專區的紀錄與草稿' : ''}與做到一半的練習，不能復原。</p>
          <div className={`mt-2 ${buttonRowCls}`}>
            <button ref={cancel} type="button" onClick={() => setAsking(false)} className={btn('secondary', 'md')}>
              不要清
            </button>
            <button type="button" disabled={busy} onClick={() => void erase()} className={btn('danger', 'md')}>
              {busy ? '確認中…' : '確定清掉'}
            </button>
          </div>
        </div>
      ) : (
        <div className={`mt-2 ${buttonRowCls}`}>
          <a href={loginHref(`${location.pathname}${location.search}`)} className={btn('secondary', 'md')}>
            {lock === 'out' ? '登入' : '換帳號登入'}
          </a>
          {session !== 'unknown' && (
            <button
              type="button"
              onClick={() => {
                setAsking(true);
                setTimeout(() => cancel.current?.focus());
              }}
              className={btn('danger-ghost', 'md')}
            >
              清掉，從頭開始
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-bad">
          {error}
        </p>
      )}
    </Alert>
  );
}
