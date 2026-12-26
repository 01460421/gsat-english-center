/**
 * 模擬考作答頁共用的部分（英文的 MockSessionPage 與各科的 subject/SubjectMockPage）：
 * 捲到某一題或某一大題、放棄作答的確認、多分頁的提示，以及計時、自動存檔與接手。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';
import { sectionAnchorId } from '../exams/components/Paper';
import { questionAnchorId } from '../exams/components/Questions';
import { questionTitle } from '../exams/richText';
import { StrictLockText, useStrictLockLeft } from './components/MockToolbar';
import { useMockConflict, useMockMeta } from './MockSessionContext';
import type { MockSession } from './session';

/**
 * 捲到某一題並把焦點移過去：題目卡片（#q-題號）→ 選文裡的空格或行內輸入框（aria-label 以「第 n 題」開頭）→ 大題標題。
 * 卡片裡優先找作答元件（選項、輸入框），其次是「標記」以外的按鈕：題號旁的「標記」是卡片裡第一個按鈕，
 * 焦點放在它上面的話，鍵盤使用者按空白鍵作答會變成切換標記。
 */
export function focusQuestion(container: HTMLElement | null, label: string, sectionId: string | undefined): void {
  const card = document.getElementById(questionAnchorId(label));
  let target: HTMLElement | null = card && container?.contains(card) ? card : null;
  if (!target && container) {
    const title = questionTitle(label);
    target = Array.from(container.querySelectorAll<HTMLElement>('[aria-label]')).find((el) => el.getAttribute('aria-label')?.startsWith(title)) ?? null;
  }
  if (!target && sectionId) target = document.getElementById(sectionAnchorId(sectionId));
  if (!target) return;
  target.scrollIntoView({ block: 'center' });
  const focusable = target.matches('input, button, textarea, select, [tabindex]')
    ? target
    : (target.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), select:not([disabled])') ??
      target.querySelector<HTMLElement>('button:not([disabled]):not([data-mock-mark])') ??
      target.querySelector<HTMLElement>('button:not([disabled])'));
  focusable?.focus({ preventScroll: true });
}

/**
 * 工具列固定在畫面上方時的下緣（px）：sticky 的 top＋工具列高度。不能直接用目前的位置——
 * 捲到頂端時工具列還沒黏住，位置比黏住時低得多。
 */
function stickyToolbarBottom(): number | null {
  const bar = document.querySelector<HTMLElement>('[data-mock-toolbar]');
  if (!bar) return null;
  const top = Number.parseFloat(window.getComputedStyle(bar).top);
  return (Number.isFinite(top) ? top : 0) + bar.getBoundingClientRect().height;
}

/**
 * 切換大題後捲到大題標題並把焦點移過去。捲動位置扣掉固定在上方的網站標頭與模擬考工具列（手機上工具列會換成兩行，
 * 比大題標題的 scroll-margin 高，標題會被工具列蓋住），所以量工具列的實際高度，不用 scrollIntoView。
 */
export function focusSection(sectionId: string): void {
  const el = document.getElementById(sectionAnchorId(sectionId));
  if (!el) return;
  const bar = stickyToolbarBottom();
  if (bar === null) {
    el.scrollIntoView({ block: 'start' });
  } else {
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - bar - 8) });
  }
  el.focus({ preventScroll: true });
}

/** 放棄這次作答：在原地確認一次。 */
export function AbandonControl({ onAbandon }: { onAbandon: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={btn('link', 'sm', 'text-muted!')}>
        放棄這次作答
      </button>
    );
  }
  return (
    <span role="group" aria-label="確認放棄" className="inline-flex flex-wrap items-center gap-2 text-meta">
      <span>確定要放棄嗎？這次的作答會刪除，不會留下成績。</span>
      <button ref={confirmRef} type="button" onClick={onAbandon} className={btn('danger', 'sm')}>
        確定放棄
      </button>
      <button type="button" onClick={() => setConfirming(false)} className={btn('secondary', 'sm')}>
        取消
      </button>
    </span>
  );
}

/** reportBase：成績單的網址（後面接作答代號）。 */
export function ConflictBanner({ onTakeOver, onRestart, reportBase = '/mock/report' }: { onTakeOver: () => void; onRestart: () => void; reportBase?: string }) {
  const conflict = useMockConflict();
  const id = useMockMeta((m) => m.id);
  if (!conflict) return null;
  return (
    <Alert tone="error" role="alert" icon={false}>
      {conflict === 'other_tab' && (
        <>
          <p className="font-semibold text-bad">這份模擬考正在另一個分頁作答。</p>
          <p>為了避免兩邊的答案互相覆蓋，這個分頁暫停為唯讀。時間照常倒數。</p>
          <button type="button" onClick={onTakeOver} className={btn('primary', 'md', 'mt-2')}>
            改在這個分頁作答
          </button>
        </>
      )}
      {conflict === 'submitted' && (
        <>
          <p className="font-semibold text-bad">這份模擬考已在另一個分頁交卷。</p>
          <Link to={`${reportBase}/${id}`} replace className={btn('primary', 'md', 'mt-2')}>
            看成績單
          </Link>
        </>
      )}
      {conflict === 'removed' && (
        <>
          <p className="font-semibold text-bad">這次作答已在另一個分頁放棄。</p>
          <button type="button" onClick={onRestart} className={btn('secondary', 'md', 'mt-2')}>
            回到開考前
          </button>
        </>
      )}
    </Alert>
  );
}

/**
 * 最後一個大題的「寫完了，準備交卷」：實考模式開考 60 分鐘內和工具列的「交卷」一樣停用，旁邊寫出還要等多久。
 */
export function FinishButton({ onClick }: { onClick: () => void }) {
  const lockLeft = useStrictLockLeft();
  const hintId = useId();
  const locked = lockLeft > 0;
  return (
    <span className="ml-auto inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
      {locked && <StrictLockText id={hintId} lockLeft={lockLeft} />}
      <button
        type="button"
        onClick={onClick}
        disabled={locked}
        aria-describedby={locked ? hintId : undefined}
        className={btn('secondary', 'md')}
      >
        寫完了，準備交卷
      </button>
    </span>
  );
}

/** 作答中要一直做的事：記各大題用時、每 30 秒與離開頁面時存檔、接續時接手、別的分頁改動時變成唯讀。 */
export function useSessionUpkeep(session: MockSession, { resumed, readOnly }: { resumed: boolean; readOnly: boolean }): void {
  // 各大題用時（頁面可見時每秒記一次）、每 30 秒存檔、切換分頁與關閉頁面時存檔。
  useEffect(() => {
    if (readOnly) return;
    const visible = () => document.visibilityState !== 'hidden';
    session.resetClock(Date.now());
    const tick = window.setInterval(() => session.tick(Date.now(), visible()), 1000);
    const autosave = window.setInterval(() => session.flush(), 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        session.tick(Date.now(), true);
        session.flush();
      } else {
        session.resetClock(Date.now());
      }
    };
    const onPageHide = () => {
      session.tick(Date.now(), visible());
      session.flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(autosave);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      session.tick(Date.now(), visible());
      session.flush();
    };
  }, [session, readOnly]);

  // 接續作答時先接手：別的分頁若開著同一份，會收到 storage 事件而改成唯讀（最後打開的分頁優先）。
  useEffect(() => {
    if (resumed) session.claim();
  }, [session, resumed]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      session.handleStorageEvent(e.key, e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [session]);
}
