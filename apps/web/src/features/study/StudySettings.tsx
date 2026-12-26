/** 設定頁的「學習紀錄」（docs/design/one-study.md §1.6、§2.8）：準備哪一個考試、數學考哪一份、記時間、存到帳號、刪除。全部是選的。 */
import { TUTOR_RETENTION_DAYS } from '@gsat/shared';
import { useId, useState } from 'react';
import { useLocation } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';
import { Check } from '../../components/ui/Check';
import { labelCls } from '../../components/ui/fields';
import { ChoiceChip } from '../../components/ui/Tabs';
import { loginHref, useMe } from '../../lib/api';
import { eraseAttemptHistory, useHasAttemptHistory } from '../exams/redo/history';
import { eraseSubjectMocks, hasSubjectMocks } from '../mock/subject/erase';
import { hasProgress } from '../tutor/actions';
import { useTutorSyncOpen } from '../tutor/ai';
import { ExamFields } from './ExamChoice';
import { foundationOpen, lessonOpen, planOpen } from './open';
import { eraseStudyKeys, hasLibraryData, hasStudyData, useStudyLock } from './owner';
import { StudyNotice } from './StudyNotice';
import { dropKept, keptTexts, prefsOf, useRecords, writePrefs } from '../tutor/store';
import { deleteAccountRecords, lookAtAccount, startSync, stopSync, syncingFor, useSyncStatus, useTutorSync, type AccountView } from '../tutor/sync';

export function StudySettings() {
  const id = useId();
  const prefs = prefsOf(useRecords());
  const syncOpen = useTutorSyncOpen();
  const hasScores = useHasAttemptHistory();
  const lock = useStudyLock();
  const [clearing, setClearing] = useState(false);
  const [cleared, setCleared] = useState(false);
  useTutorSync();
  if (lock === 'loading') return <p role="status">讀取設定中…</p>;
  if (lock) return <StudyNotice className="" />;
  return (
    <div className="space-y-6">
      <ExamFields />
      <fieldset>
        <legend className={labelCls}>學測數學考哪一份</legend>
        <div className="flex flex-wrap gap-2">
          {(['ma', 'mb'] as const).map((t) => (
            <ChoiceChip key={t} name={`${id}-m`} checked={prefs.math_track === t} onChange={() => writePrefs({ math_track: t })}>
              {t === 'ma' ? '數學A' : '數學B'}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      {lessonOpen() && <Check checked={prefs.timer} onChange={(e) => writePrefs({ timer: e.target.checked })} label="記每題的時間" description="上完課時列出答對但花太久的題。沒有倒數計時。" />}
      {syncOpen ? <SyncSettings /> : <p className="text-meta text-muted">這些設定和學習紀錄都只存在這台裝置。</p>}
      <KeptNotice />
      <section aria-label="刪除學習紀錄" className="border-t border-line pt-4">
        {cleared ? (
          <p role="status">已經刪除這台裝置的學習紀錄。</p>
        ) : clearing ? (
          <div className="space-y-2">
            <p>會刪除這台裝置上所有單元的進度、錯題、做到一半的練習{foundationOpen() ? '、基礎能力的進度' : ''}{hasLibraryData() ? '、國文專區的紀錄與草稿' : ''}{planOpen() ? '、讀書計畫' : ''}、歷屆試題較早的成績{hasSubjectMocks() ? '、各科模擬卷的作答與成績' : ''}，和上面的設定，不能復原。</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setClearing(false)} className={btn('secondary', 'md')}>
                不要刪
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSync();
                  // 基礎能力的進度與它的同步設定也一起：寫的是「這台裝置的學習紀錄」，不可以留一半。
                  eraseStudyKeys(true);
                  eraseAttemptHistory();
                  eraseSubjectMocks();
                  setCleared(true);
                }}
                className={btn('danger', 'md')}
              >
                確定刪除
              </button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={!hasStudyData() && !hasScores && !hasSubjectMocks()} onClick={() => setClearing(true)} className={btn('danger-ghost', 'md', '-ml-5')}>
            刪除這台裝置的學習紀錄
          </button>
        )}
      </section>
    </div>
  );
}

/** 讀不懂的舊紀錄：另外留著，學生可以拿走或刪掉；不自動刪。 */
function KeptNotice() {
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);
  useRecords();
  const kept = keptTexts();
  if (gone) return <p role="status">已經刪除那份舊紀錄。</p>;
  if (kept.length === 0) return null;
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(kept, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '讀不出來的舊紀錄.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section aria-label="讀不出來的舊紀錄" className="space-y-2 border-t border-line pt-4">
      <p>{asking ? '刪除之後不能復原。確定不要這份舊紀錄了嗎？' : '有一份舊紀錄讀不出來，已經另外留著。'}</p>
      <div className="flex flex-wrap gap-2">
        {asking ? (
          <>
            <button type="button" onClick={() => setAsking(false)} className={btn('secondary', 'md')}>
              不要刪
            </button>
            <button
              type="button"
              onClick={() => {
                dropKept();
                setGone(true);
              }}
              className={btn('danger', 'md')}
            >
              刪除舊紀錄
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={download} className={btn('secondary', 'md')}>
              下載
            </button>
            <button type="button" onClick={() => setAsking(true)} className={btn('danger-ghost', 'md')}>
              刪除
            </button>
          </>
        )}
      </div>
    </section>
  );
}

const FAILED = '現在連不到帳號。進度都還在這台裝置，等一下再試一次。';

function SyncSettings() {
  const { me } = useMe();
  const location = useLocation();
  const status = useSyncStatus();
  const [ask, setAsk] = useState<AccountView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const user = me.user ? String(me.user.id) : null;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await f();
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="存到帳號" className="space-y-3 border-t border-line pt-4">
      <h3 className="font-bold">存到帳號</h3>
      {user === null ? (
        <>
          <p className="text-meta text-muted">登入後可以把進度存到帳號，換手機或電腦也能接著學。不登入也能用全部的單元。</p>
          <a href={loginHref(`${location.pathname}${location.search}`)} className={btn('secondary', 'md')}>
            登入
          </a>
        </>
      ) : syncingFor(user) ? (
        <>
          <p role="status">{status === 'busy' ? '正在存…' : status === 'failed' ? '還沒存到帳號，連上網路後會自動再試。' : status === 'full' ? '帳號裡的題目到上限了，有些沒有存進帳號；這台裝置上的都還在。' : '進度會自動存到你的帳號。'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={stopSync} className={btn('secondary', 'md')}>
              停止同步
            </button>
            <button type="button" onClick={() => setRemoving(true)} className={btn('danger-ghost', 'md')}>
              刪除帳號裡的學習紀錄
            </button>
          </div>
        </>
      ) : ask ? (
        <div className="space-y-2">
          <p>{ask.hasProgress ? '你的帳號裡已經有學習紀錄。這台裝置上的進度也是你的嗎？' : '這台裝置上已經有學習紀錄。是你自己做的嗎？'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void run(async () => { await startSync(user, ask, true); setAsk(null); })} className={btn('primary', 'md')}>
              {ask.hasProgress ? '是我的，合併' : '是我的，存到帳號'}
            </button>
            <button type="button" disabled={busy} onClick={() => void run(async () => { await startSync(user, ask, false); setAsk(null); })} className={btn('secondary', 'md')}>
              {ask.hasProgress ? '不要合併' : '不是我的，從頭開始'}
            </button>
            <button type="button" onClick={() => setAsk(null)} className={btn('ghost', 'md')}>
              先不要
            </button>
          </div>
          <p className="text-meta text-muted">{ask.hasProgress ? '選「不要合併」時，這台裝置現在的學習紀錄會換成帳號裡的。' : '選「不是我的」時，這台裝置現在的學習紀錄會清掉，不會存進你的帳號。'}</p>
        </div>
      ) : (
        <>
          {status === 'stopped' && <Alert tone="info">帳號裡的學習紀錄被刪除過，所以這台裝置停止同步。這台的進度還在。</Alert>}
          <p className="text-meta text-muted">
            會存：每一題的作答代號與對錯、複習的題目與日期{planOpen() ? '、讀書計畫' : ''}，以及你在這裡選的設定。不會存你打的字，也不會傳給 AI。課與計畫在最後一次更新後 {TUTOR_RETENTION_DAYS.lesson} 天刪除，複習 {TUTOR_RETENTION_DAYS.item} 天。你可以隨時停止或刪除。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const account = await lookAtAccount();
                // 帳號是空的也要問：可能是別人在這台電腦上做的。
                if (hasProgress()) setAsk(account);
                else await startSync(user, account, true);
              })
            }
            className={btn('secondary', 'md')}
          >
            把進度存到帳號
          </button>
        </>
      )}
      {removing && (
        <div className="space-y-2">
          <p>會刪除帳號裡的學習紀錄，並停止同步。這台裝置上的進度會留著。</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRemoving(false)} className={btn('secondary', 'md')}>
              不要刪
            </button>
            <button type="button" disabled={busy} onClick={() => void run(async () => { await deleteAccountRecords(); setRemoving(false); setDone('已經刪除帳號裡的學習紀錄。'); })} className={btn('danger', 'md')}>
              確定刪除
            </button>
          </div>
        </div>
      )}
      <p role={error ? 'alert' : 'status'} className={error ? 'text-bad' : ''}>
        {error ?? done}
      </p>
    </section>
  );
}
