/** 對話列表：新到舊、載入更多、刪除（先確認）。桌機在左欄；手機的新對話列在例句下面，對話裡收在「對話列表」按鈕後面。 */
import { CHAT_SUBJECT_LABELS, type ChatThreadSummary } from '@gsat/shared';
import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { btn, iconBtnCls } from '../../../components/ui/buttons';
import { Dialog } from '../../../components/ui/Dialog';
import { ErrorMessage } from '../../writing/components/ui';
import type { ErrorView } from '../../writing/lib/errors';
import { saveAssistDraft } from '../../assistant/lib/drafts';
import { forgetTeachAnswers } from '../teach/useTeachAnswers';
import { deleteChatThread, listChatThreads } from '../lib/chatApi';
import { useChatErrorView } from '../lib/errors';

const DATE = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric' });

export interface Threads {
  threads: ChatThreadSummary[];
  cursor: string | null;
  loading: boolean;
  error: unknown;
}

export function useThreads(enabled: boolean): Threads & { reload: () => void; more: () => void; remove: (id: string) => void } {
  const [state, setState] = useState<Threads>({ threads: [], cursor: null, loading: enabled, error: null });
  const load = useCallback((cursor: string | null, signal?: AbortSignal) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    listChatThreads(cursor, signal).then(
      (page) =>
        setState((s) => {
          const kept = cursor === null ? [] : s.threads;
          const seen = new Set(kept.map((t) => t.id));
          return { threads: [...kept, ...page.threads.filter((t) => !seen.has(t.id))], cursor: page.next_cursor, loading: false, error: null };
        }),
      (error: unknown) => {
        if (!signal?.aborted) setState((s) => ({ ...s, loading: false, error }));
      },
    );
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    load(null, controller.signal);
    return () => controller.abort();
  }, [enabled, load]);
  return {
    ...state,
    reload: useCallback(() => load(null), [load]),
    more: () => load(state.cursor),
    remove: useCallback((id: string) => setState((s) => ({ ...s, threads: s.threads.filter((t) => t.id !== id) })), []),
  };
}

export function ThreadList({ list, currentId, onDeleted }: { list: ReturnType<typeof useThreads>; currentId: string | null; onDeleted: (id: string) => void }) {
  const [target, setTarget] = useState<ChatThreadSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<ErrorView | null>(null);
  const errorView = useChatErrorView();
  const boxRef = useRef<HTMLDivElement>(null);
  /** 刪掉之後焦點要去的對話：原本的按鈕跟著那一列不見了（Dialog 還不回去）。'' ＝列表本身。 */
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (target !== null || focusNext.current === null) return;
    const id = focusNext.current;
    focusNext.current = null;
    const link = [...(boxRef.current?.querySelectorAll<HTMLElement>('a[data-thread]') ?? [])].find((a) => a.dataset['thread'] === id);
    (link ?? boxRef.current)?.focus();
  }, [target]);

  const remove = async () => {
    if (!target || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteChatThread(target.id);
      // 這段對話留在這台裝置上的作答與草稿也刪掉。
      forgetTeachAnswers(target.id);
      saveAssistDraft(`chat:${target.id}`, '');
      const at = list.threads.findIndex((t) => t.id === target.id);
      focusNext.current = (list.threads[at + 1] ?? list.threads[at - 1])?.id ?? '';
      list.remove(target.id);
      setTarget(null);
      onDeleted(target.id);
    } catch (err) {
      setError(await errorView(err, 'delete'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div ref={boxRef} tabIndex={-1} className="space-y-1">
      {list.threads.length === 0 && !list.loading && list.error === null && <p className="text-meta text-muted lg:px-3">還沒有對話。</p>}
      <ul className="-mx-3 space-y-0.5 lg:mx-0">
        {list.threads.map((t) => (
          <li key={t.id} className={`flex items-center rounded-nav transition-colors duration-150 motion-reduce:transition-none ${t.id === currentId ? 'bg-primary-soft' : 'hover:bg-surface-2'}`}>
            <Link data-thread={t.id} to={`/chat/${encodeURIComponent(t.id)}`} aria-current={t.id === currentId ? 'page' : undefined} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-nav px-3 py-2">
              <span className={`truncate text-control ${t.id === currentId ? 'font-bold' : 'font-medium'}`}>{t.title}</span>
              <span className="text-xs text-muted">
                {CHAT_SUBJECT_LABELS[t.subject]}・{DATE.format(new Date(t.updated_at * 1000))}
              </span>
            </Link>
            <button
              type="button"
              aria-label={`刪除「${t.title}」`}
              onClick={() => {
                setError(null);
                setTarget(t);
              }}
              className={iconBtnCls}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {list.loading && <p className="text-meta text-muted">讀取中…</p>}
      {list.error !== null && (
        <div className="text-meta">
          <p className="text-bad">對話列表讀不到。</p>
          <button type="button" onClick={list.reload} className={btn('link', 'sm')}>
            再試一次
          </button>
        </div>
      )}
      {list.cursor !== null && !list.loading && (
        <button type="button" onClick={list.more} className={btn('ghost', 'sm')}>
          載入更多
        </button>
      )}
      {target && (
        <Dialog
          title="刪除這段對話？"
          description={`「${target.title}」和裡面的回答會刪除，無法復原。`}
          onClose={() => setTarget(null)}
          size="sm"
          actions={
            <>
              <button type="button" onClick={() => void remove()} disabled={deleting} className={btn('danger')}>
                {deleting ? '刪除中…' : '刪除對話'}
              </button>
              <button type="button" onClick={() => setTarget(null)} className={btn('secondary')}>
                取消
              </button>
            </>
          }
        >
          {error && <ErrorMessage view={error} />}
        </Dialog>
      )}
    </div>
  );
}
