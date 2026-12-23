/**
 * /chat 與 /chat/:id：學習聊天（docs/design/chat.md §0、§3）。
 *
 *   - 送出時先看第一層（local/：查單字、找功能，0 點、不用登入）；答不了才由第二層（AI）回答。花點數一定是學生按了寫明點數的按鈕：
 *     字表沒有的字、首頁帶過來的文字都不會自動送給 AI。
 *   - 不能用 AI 時說明是哪一種原因與下一步，文字留在輸入框（草稿存在這台裝置，登出時清掉）。
 *   - 從首頁帶過來的文字放在 navigation state 的 chatText，只跑第一層；用過就清掉，重新整理不會再跑一次。
 *   - 焦點不搶：回答出來只由常駐的 live region 唸一次。
 */
import { CHAT_LIMITS, CHAT_LINKS, CHAT_SUBJECTS, CHAT_SUBJECT_LABELS, type ChatMessage, type ChatMode, type ChatSubject } from '@gsat/shared';
import { Plus } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { ChoiceChip } from '../../components/ui/Tabs';
import { dataErrorMessage, forgetFailedLoads } from '../../data/client';
import { loadVocabIndex } from '../../data/vocab';
import { ApiRequestError, loginHref, useMe } from '../../lib/api';
import { useIsDesktop } from '../../lib/media';
import { APP_NAME } from '../../modules';
import { loadAssistDraft, saveAssistDraft } from '../assistant/lib/drafts';
import { ErrorMessage, Notice } from '../writing/components/ui';
import { useSignedIn } from '../writing/lib/access';
import { isQuotaError, type ErrorView } from '../writing/lib/errors';
import { useQuota } from '../writing/lib/hooks';
import { ChatAccessNotice } from './components/ChatAccessNotice';
import { Composer } from './components/Composer';
import { AiExchange, LocalExchange } from './components/parts';
import { ThreadList, useThreads } from './components/ThreadList';
import { CHAT_POINTS, useChatAccess } from './lib/access';
import { sendChatMessage } from './lib/chatApi';
import { isUncertain, useChatErrorView } from './lib/errors';
import { EMPTY_VIEW, claimSession, dropView, loadPrefs, loadView, newLocalId, savePrefs, saveView, type ChatView, type LocalTurn } from './lib/session';
import { useThreadPoller } from './lib/useThreadPoller';
import { answerLocally, planLocal, type LocalPlan } from './local';

const LOCAL_EXAMPLES = ['affect 是什麼意思', '哪裡可以練閱讀測驗'];
/** 只有 AI 能回答的例子：確定對這位使用者開放才列。 */
const AI_EXAMPLE = '關係代名詞 that 和 which 怎麼選';

/** 第一層的回答唸一句內容：每次都不一樣，連續查幾個字都聽得到結果。 */
function announcementOf(answer: LocalTurn['answer']): string {
  switch (answer.kind) {
    case 'word':
      return `${answer.word}：${answer.hits.map((h) => h.entry.zh).join('；')}`;
    case 'links':
      return `可以到這裡：${answer.links.map((code) => CHAT_LINKS[code].label).join('、')}`;
    case 'missing':
      return `本站的單字表沒有收錄 ${answer.word}。`;
    case 'error':
      return `單字表讀不到：${answer.message}`;
  }
}

function chatTextOf(state: unknown): string | null {
  const text = typeof state === 'object' && state !== null ? (state as { chatText?: unknown }).chatText : undefined;
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : null;
}

function Conversation({ threadId }: { threadId: string | null }) {
  const key = threadId ?? 'new';
  const draftKey = `chat:${key}`;
  const navigate = useNavigate();
  const location = useLocation();
  const { me, loading } = useMe();
  const signedIn = useSignedIn();
  const isDesktop = useIsDesktop();
  const userId = me.user?.id ?? null;

  const [view, setViewState] = useState<ChatView>(() => loadView(key));
  const [text, setTextState] = useState(() => loadAssistDraft(draftKey));
  const [prefs, setPrefsState] = useState(loadPrefs);
  /** 被建議問題或首頁帶來的文字換掉的草稿。 */
  const [replaced, setReplaced] = useState<string | null>(null);
  const [busy, setBusy] = useState<'local' | 'ai' | null>(null);
  const [error, setError] = useState<ErrorView | null>(null);
  /** 第一層答不了：說明怎麼請 AI。 */
  const [needsAi, setNeedsAi] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [announcement, setAnnouncement] = useState({ id: 0, text: '' });
  /** id 當 key：同一句話再唸一次時換掉節點，讀屏才會唸。 */
  const announce = useCallback((message: string) => setAnnouncement((a) => ({ id: a.id + 1, text: message })), []);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const sending = useRef(false);

  const errorView = useChatErrorView();
  const list = useThreads(signedIn);
  const { snapshot, restart } = useThreadPoller(signedIn ? threadId : null);
  const detail = snapshot.detail;
  const [pollError, setPollError] = useState<ErrorView | null>(null);

  const saved = detail?.messages ?? [];
  const sent = view.sent && !saved.some((m) => m.id === view.sent?.id) ? view.sent : null;
  const messages: ChatMessage[] = sent ? [...saved, sent] : saved;
  const pending = sent !== null || (detail !== null && detail.pending !== null);
  const subject = detail?.subject ?? prefs.subject;
  const rounds = detail?.rounds ?? 0;

  const { quota, refresh: refreshQuota } = useQuota(useChatAccess(null, 0).state === 'ready');
  const access = useChatAccess(quota, rounds);
  const ready = access.state === 'ready';
  /** AI 有對這位使用者開放（可能還要登入或申請）；沒開放或還不知道時，畫面不提 AI。 */
  const aiOpen = access.state !== 'closed' && access.state !== 'loading';
  /** 讀不到這段對話時不能接著送。 */
  const canAsk = ready && !pending && busy === null && (threadId === null || detail !== null);

  const plan = planLocal(text, subject, messages.length > 0);

  const setText = (next: string) => {
    saveAssistDraft(draftKey, next);
    setTextState(next);
  };
  const setPrefs = (next: { mode?: ChatMode; subject?: ChatSubject }) => {
    const merged = { ...prefs, ...next };
    savePrefs(merged);
    setPrefsState(merged);
  };
  /** 填進輸入框；原本打到一半的字留著可以還原（連按兩個建議問題時，留的是學生打的字，不是前一個建議）。 */
  const filled = useRef<string | null>(null);
  const fill = (next: string) => {
    if (text.trim() !== '' && text.trim() !== next && text !== filled.current) setReplaced(text);
    filled.current = next;
    setText(next);
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // 換了登入的人：上一位的內容不能留在畫面上。
  useEffect(() => {
    const change = loading ? 'same' : claimSession(userId);
    if (change === 'same') return;
    setViewState(EMPTY_VIEW);
    setPrefsState(loadPrefs());
    if (change === 'left') return;
    setTextState('');
    setReplaced(null);
    saveAssistDraft(draftKey, '');
  }, [loading, userId, draftKey]);

  // 送出（本站或 AI）之後捲到最新一則；回答出來時不捲，學生可能正在看別的地方。
  const shown = view.local.length + (view.sent ? 1 : 0);
  const lastShown = useRef(shown);
  useEffect(() => {
    if (shown > lastShown.current) endRef.current?.scrollIntoView?.({ block: 'end' });
    lastShown.current = shown;
  }, [shown, view.sent]);

  // 打開既有的對話：停在最後一則提問。
  const lastId = saved.at(-1)?.id;
  const opened = useRef(false);
  const localCount = view.local.length;
  useEffect(() => {
    if (opened.current || lastId === undefined) return;
    opened.current = true;
    if (saved.length > 1 || localCount > 0) document.getElementById(`chat-${lastId}`)?.scrollIntoView?.({ block: 'start' });
  }, [lastId, saved.length, localCount]);

  // 一輪結束：唸出結果、更新點數與列表。
  const wasPending = useRef(false);
  const lastStatus = messages.at(-1)?.status;
  const { reload } = list;
  useEffect(() => {
    if (wasPending.current && !pending) {
      announce(lastStatus === 'failed' ? '這一則沒有得到回答，點數已經退還。' : 'AI 回答好了。');
      void refreshQuota();
      reload();
    } else if (pending && !wasPending.current) announce('已送出，AI 回答中。');
    wasPending.current = pending;
  }, [pending, lastStatus, refreshQuota, reload, announce]);

  const stopped = snapshot.phase === 'error';
  const missing = stopped && snapshot.error instanceof ApiRequestError && snapshot.error.status === 404;
  useEffect(() => {
    let current = true;
    if (!stopped) setPollError(null);
    else void errorView(snapshot.error, 'load').then((v) => current && setPollError(v));
    return () => {
      current = false;
    };
  }, [stopped, snapshot.error, errorView]);

  const runLocal = async (question: string, local: LocalPlan) => {
    setBusy('local');
    setError(null);
    setNeedsAi(false);
    let answer: LocalTurn['answer'];
    try {
      answer = (await answerLocally(local, async () => (await loadVocabIndex()).entries)) ?? { kind: 'missing', word: question };
      if (answer.kind === 'missing' && local.kind === 'word') answer = { kind: 'missing', word: local.word };
    } catch (err) {
      forgetFailedLoads();
      answer = { kind: 'error', message: dataErrorMessage(err) };
    }
    const current = loadView(key);
    const next = { ...current, local: [...current.local, { id: newLocalId(), text: question, answer, after: messages.length }] };
    saveView(key, next);
    if (!alive.current) return;
    setViewState(next);
    setBusy(null);
    // 沒有答案時字放回輸入框，並說明能不能請 AI。
    if (answer.kind === 'missing' || answer.kind === 'error') {
      if (loadAssistDraft(draftKey).trim() === '') setText(question);
      setNeedsAi(true);
    }
    announce(announcementOf(answer));
  };

  const askAi = async (question: string, mode: ChatMode) => {
    if (!canAsk || sending.current) return;
    sending.current = true;
    setBusy('ai');
    setError(null);
    setNeedsAi(false);
    const typing = document.activeElement === inputRef.current;
    try {
      const accepted = await sendChatMessage(threadId, { text: question, mode, subject });
      const message: ChatMessage = {
        id: accepted.message_id,
        seq: (messages.at(-1)?.seq ?? 0) + 1,
        text: question,
        mode,
        status: 'queued',
        reply: null,
        failure: null,
        created_at: Math.floor(Date.now() / 1000),
      };
      const next = { ...loadView(key), sent: message };
      // 還沒送出的字（送出期間又改過、被建議問題換掉的）留在輸入框；開新對話時跟到新網址的草稿。
      const draft = loadAssistDraft(draftKey);
      const left = draft.trim() === question ? '' : draft;
      if (threadId === null) {
        saveAssistDraft(`chat:${accepted.thread_id}`, left || (replaced ?? ''));
        saveAssistDraft(draftKey, '');
        saveView(accepted.thread_id, next);
        dropView(key);
        if (alive.current) navigate(`/chat/${encodeURIComponent(accepted.thread_id)}`, { state: { chatSent: true, chatTyping: typing } });
      } else {
        saveView(key, next);
        saveAssistDraft(draftKey, left);
        if (alive.current) {
          setTextState(left);
          setViewState(next);
          restart();
        }
      }
    } catch (err) {
      const shownError = await errorView(err, 'send');
      if (isQuotaError(err)) void refreshQuota();
      if (!alive.current) return;
      // 從「請 AI 講解」或「再問一次」送出的問題不在輸入框裡：空的時候放回去，不會不見。
      if (loadAssistDraft(draftKey).trim() === '') setText(question);
      setError(shownError);
      if (isUncertain(err)) {
        reload();
        restart();
      }
    } finally {
      sending.current = false;
      if (alive.current) setBusy(null);
    }
  };

  const submit = () => {
    const question = text.trim();
    if (question === '' || busy !== null) return;
    if (plan) {
      setText('');
      setReplaced(null);
      void runLocal(question, plan);
    } else if (ready) void askAi(question, prefs.mode);
    else setNeedsAi(true);
  };

  // 首頁帶過來的文字、開新對話後還給輸入框的焦點：用過就把 navigation state 清掉。
  const handedOff = useRef(false);
  useEffect(() => {
    if (handedOff.current) return;
    handedOff.current = true;
    const state: unknown = location.state;
    const handed = chatTextOf(state);
    if (typeof state === 'object' && state !== null && (state as { chatTyping?: unknown }).chatTyping === true) inputRef.current?.focus({ preventScroll: true });
    // 剛開的對話：頁面重新掛載，外框會先捲回頂端（Layout.tsx），下一個畫面再捲到剛送出的提問。
    if (typeof state === 'object' && state !== null && (state as { chatSent?: unknown }).chatSent === true && view.sent) {
      opened.current = true;
      requestAnimationFrame(() => endRef.current?.scrollIntoView?.({ block: 'end' }));
    }
    if (state !== null) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    if (handed === null) return;
    // 首頁沒有科目可選：不合上次選的科目時，照英文再看一次。
    const local = planLocal(handed, subject, false) ?? planLocal(handed, 'english', false);
    if (local) void runLocal(handed, local);
    else {
      fill(handed);
      setNeedsAi(true);
    }
    // 只在掛載時跑一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitLabel =
    busy === 'local' ? '查詢中…' : busy === 'ai' ? '送出中…' : plan?.kind === 'word' ? '查單字（0 點）' : plan ? '送出（0 點）' : ready ? `送出（${CHAT_POINTS} 點）` : '送出';
  const localAfter = (index: number) =>
    view.local
      .filter((t) => (index === messages.length ? t.after >= index : t.after === index))
      .map((t) => (
        <LocalExchange
          key={`local-${t.id}`}
          turn={t}
          disabled={!canAsk}
          onAskAi={ready && !messages.some((m) => m.text === t.text) ? () => void askAi(t.text, prefs.mode) : null}
        />
      ));

  const empty = messages.length === 0 && view.local.length === 0;
  const title = detail?.title ?? '學習聊天';
  const threads = signedIn ? <ThreadList list={list} currentId={threadId} onDeleted={(id) => (dropView(id), id === threadId && navigate('/chat', { replace: true }))} /> : null;
  // 開著對話時先留好左欄，登入狀態回來才不會把對話往右推。
  const hasColumn = isDesktop && (threads !== null || (loading && threadId !== null));

  return (
    <div className={hasColumn ? 'grid grid-cols-[14rem_minmax(0,1fr)] gap-8' : ''}>
      <title>{threadId !== null && detail ? `${detail.title}｜學習聊天｜${APP_NAME}` : `學習聊天｜${APP_NAME}`}</title>
      {hasColumn && (
        <nav aria-label="對話列表" className="space-y-3">
          <Link to="/chat" className={btn('secondary', 'sm', 'w-full')}>
            <Plus aria-hidden="true" className="size-4" />
            開新對話
          </Link>
          {threads}
        </nav>
      )}
      <div className="flex min-h-[calc(100dvh-11rem)] min-w-0 flex-col lg:min-h-[calc(100dvh-9rem)]">
        <header className="space-y-2 pb-4">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              {/* 標題就是第一句提問，下面的泡泡會再出現一次：進入對話後縮成一行小字。 */}
              <h1 className={threadId === null ? 'text-title' : 'truncate text-meta font-semibold lg:text-section'}>{title}</h1>
              {threadId !== null && detail && (
                <p className="text-xs text-muted">
                  {CHAT_SUBJECT_LABELS[detail.subject]}・{rounds}／{CHAT_LIMITS.roundsPerThread} 輪
                </p>
              )}
            </div>
            {threads && !isDesktop && (
              <>
                <button type="button" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)} className={btn('secondary', 'sm', 'shrink-0 px-3')}>
                  對話列表
                </button>
                {threadId !== null && (
                  <Link to="/chat" className={btn('secondary', 'sm', 'shrink-0 px-3')}>
                    開新對話
                  </Link>
                )}
              </>
            )}
          </div>
          {threadId === null && <p className="text-meta text-muted">查單字、找練習不用點數，也不用登入。{aiOpen && '其他問題可以請 AI 講解。'}</p>}
          {threads && !isDesktop && listOpen && (
            <nav aria-label="對話列表" className="rounded-card border border-line bg-surface p-2">
              {threads}
            </nav>
          )}
        </header>

        <div className="flex-1 space-y-6 pb-6">
          <p role="status" aria-live="polite" className="sr-only">
            <span key={announcement.id}>{announcement.text}</span>
          </p>
          {threadId !== null && !loading && !signedIn && (
            <Notice>
              <p>登入後才看得到之前的對話。</p>
              <a href={loginHref(location.pathname)} className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-2">
                用 Google 登入
              </a>
            </Notice>
          )}
          {threadId !== null && signedIn && detail === null && !stopped && messages.length === 0 && <p className="text-muted">讀取中…</p>}
          {threadId === null && (
            <div className="space-y-2">
              <p id="chat-subject-label" className="text-meta font-semibold">
                科目
              </p>
              <div role="radiogroup" aria-labelledby="chat-subject-label" className="flex flex-wrap gap-2">
                {CHAT_SUBJECTS.map((s) => (
                  <ChoiceChip key={s} name="chat-subject" value={s} checked={subject === s} onChange={() => setPrefs({ subject: s })}>
                    {CHAT_SUBJECT_LABELS[s]}
                  </ChoiceChip>
                ))}
              </div>
            </div>
          )}
          {empty && threadId === null && (
            <div className="space-y-2">
              <p aria-hidden="true" className="text-meta font-semibold">
                可以這樣問
              </p>
              <ul aria-label="可以這樣問（按了填進輸入框）" className="flex flex-wrap gap-2">
                {(aiOpen ? [...LOCAL_EXAMPLES, AI_EXAMPLE] : LOCAL_EXAMPLES).map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => {
                        fill(q);
                        inputRef.current?.focus();
                      }}
                      className={btn('secondary', 'sm', 'text-left')}
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ol aria-label="對話內容" className="space-y-8 empty:hidden">
            {messages.map((m, i) => {
              const last = i === messages.length - 1;
              return (
                <Fragment key={m.id}>
                  {localAfter(i)}
                  <AiExchange
                    message={m}
                    poll={{ slow: snapshot.speed === 'slow', trouble: !stopped && snapshot.error !== null, stopped }}
                    onRetry={last && canAsk ? () => void askAi(m.text, m.mode) : null}
                    onChip={
                      last
                        ? (chip) => {
                            fill(chip);
                            inputRef.current?.focus();
                          }
                        : null
                    }
                  />
                </Fragment>
              );
            })}
            {localAfter(messages.length)}
          </ol>
          {pollError && signedIn && (
            <div className="space-y-2">
              <ErrorMessage view={pollError} />
              {!missing && (
                <button type="button" onClick={restart} className={btn('secondary', 'sm')}>
                  再試一次
                </button>
              )}
            </div>
          )}
          {error && <ErrorMessage view={error} />}
          {(needsAi || access.state === 'full') && !ready && <ChatAccessNotice access={access} />}
          {needsAi && ready && plan === null && text.trim() !== '' && (
            <Notice>
              <p>本站資料答不了這個問題。按「送出（{CHAT_POINTS} 點）」請 AI 講解。</p>
            </Notice>
          )}
          {replaced !== null && (
            <button
              type="button"
              onClick={() => {
                setText(replaced);
                setReplaced(null);
              }}
              className={btn('link', 'sm')}
            >
              還原剛才打的字
            </button>
          )}
          <div ref={endRef} className="scroll-mb-52" />
        </div>

        <Composer
          text={text}
          onText={setText}
          mode={prefs.mode}
          onMode={(mode) => setPrefs({ mode })}
          submitLabel={submitLabel}
          submitDisabled={busy !== null || (plan === null && (loading || (ready && !canAsk)))}
          onSubmit={submit}
          inputRef={inputRef}
        />
      </div>
    </div>
  );
}

/** key：換一段對話就重新開始。 */
export default function ChatPage() {
  const { id } = useParams();
  return <Conversation key={id ?? 'new'} threadId={id ?? null} />;
}
