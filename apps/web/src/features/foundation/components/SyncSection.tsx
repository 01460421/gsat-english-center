/** 「把進度存到帳號」（docs/design/foundation.md §13.3）。沒開放、沒登入、也沒有存過時不佔位置。 */
import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { btn, buttonRowCls } from '../../../components/ui/buttons';
import { Dialog } from '../../../components/ui/Dialog';
import { errorMessage } from '../../../lib/apiErrors';
import type { FoundationSnapshot } from '@gsat/shared/foundation/engine';
import { useFoundation } from '../store';
import { accountHasProgress, deleteAccountProgress, flush, lookAtAccount, startSync, stopSync, syncingFor, useSyncAccess, useSyncStatus, type SyncStatus } from '../sync';

const SAYS: Record<SyncStatus, string> = {
  idle: '做完題會自動存到帳號。',
  busy: '正在存到帳號…',
  saved: '已經存到帳號。',
  failed: '還沒存到帳號，進度先留在這台裝置，下次會再試。',
  erased: '',
};

export function SyncSection() {
  const { open, user } = useSyncAccess();
  const status = useSyncStatus();
  const { rows } = useFoundation();
  const [asking, setAsking] = useState<'start' | 'delete' | null>(null);
  const [account, setAccount] = useState<FoundationSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const on = syncingFor(user);
  if (user === null || (!open && !on)) return null;

  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const ask = (): Promise<void> =>
    run(async () => {
      setAccount(await lookAtAccount());
      setSaid('');
      setAsking('start');
    });
  const start = (merge: boolean): Promise<void> =>
    run(async () => {
      if (!account) return;
      await startSync(user, account, merge);
      setAsking(null);
    });
  const both = account !== null && accountHasProgress(account) && rows.size > 0;

  return (
    <div className="space-y-3 pb-4">
      {status === 'erased' && (
        <Alert tone="info" title="這台裝置的進度已經清除">
          你在別的裝置刪除了帳號裡的基礎能力進度，所以這台也一起清除，並停止存到帳號。
        </Alert>
      )}
      {on ? (
        <>
          <p role="status">{open ? SAYS[status] : '現在暫停存到帳號，進度先留在這台裝置。'}</p>
          <div className={buttonRowCls}>
            {open && status === 'failed' && (
              <button type="button" onClick={() => void flush(user)} className={btn('secondary', 'sm')}>
                再存一次
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopSync();
                setSaid('已經停止。帳號裡的和這台裝置的都還在，之後的不再存到帳號。');
              }}
              className={btn('secondary', 'sm')}
            >
              停止存到帳號
            </button>
            <button type="button" onClick={() => setAsking('delete')} className={btn('danger-ghost', 'sm')}>
              刪除帳號裡的進度
            </button>
          </div>
        </>
      ) : (
        <>
          <p>存到帳號後，換手機或電腦可以接著練。</p>
          <div className={buttonRowCls}>
            <button type="button" disabled={busy} onClick={() => void ask()} className={btn('secondary', 'sm')}>
              {busy ? '讀取帳號…' : '把進度存到帳號'}
            </button>
          </div>
        </>
      )}
      {!on && (
        <p role="status" className="text-meta text-muted empty:hidden">
          {said}
        </p>
      )}
      {error && asking === null && <Alert tone="error">{error}</Alert>}

      <Dialog
        open={asking === 'start'}
        title="把進度存到帳號"
        onClose={() => setAsking(null)}
        actions={
          <>
            <button type="button" disabled={busy} onClick={() => void start(true)} className={btn('primary', 'md')}>
              {both ? '合併，存到帳號' : '開始存到帳號'}
            </button>
            {both && (
              <button type="button" disabled={busy} onClick={() => void start(false)} className={btn('secondary', 'md')}>
                只用帳號裡的
              </button>
            )}
            <button type="button" onClick={() => setAsking(null)} className={btn('ghost', 'md')}>
              取消
            </button>
          </>
        }
      >
        {both && (
          <p>
            帳號裡已經有 {account?.rows.length} 個能力的進度，這台裝置有 {rows.size} 個。這台裝置的進度也是你的，就選合併；是別人用過的，選「只用帳號裡的」，這台原本的會清除。
          </p>
        )}
        <p>會存在本站伺服器的：每個能力的狀態、最近作答的題目代號與對錯、下次複習日期，以及你選的科目與每天分鐘數。不會傳給 AI。</p>
        <p>最後一次更新後 400 天刪除。你可以隨時停止或刪除，也可以在「我的帳號」匯出。</p>
        {error && asking === 'start' && <Alert tone="error">{error}</Alert>}
      </Dialog>
      <Dialog
        open={asking === 'delete'}
        size="sm"
        title="刪除帳號裡的進度？"
        onClose={() => setAsking(null)}
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deleteAccountProgress();
                  setAsking(null);
                  setSaid('帳號裡的已經刪除。這台裝置的還在。');
                })
              }
              className={btn('danger', 'md')}
            >
              刪除
            </button>
            <button type="button" onClick={() => setAsking(null)} className={btn('secondary', 'md')}>
              取消
            </button>
          </>
        }
      >
        <p>帳號裡的基礎能力進度會全部刪除，不能復原。這台裝置的留著；其他裝置下次打開時也會清除。</p>
        {error && asking === 'delete' && <Alert tone="error">{error}</Alert>}
      </Dialog>
    </div>
  );
}
