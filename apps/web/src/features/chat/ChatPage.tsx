/**
 * /chat 與 /chat/:id：學習聊天（docs/design/chat.md §0、§3）。
 *
 *   - 送出時先看第一層（local/：查單字、找功能，不用登入）；答不了才由第二層（AI）回答。請 AI 一定是學生自己按的：
 *     字表沒有的字、首頁帶過來的文字、檢討畫面帶過來的題目都不會自動送給 AI。
 *   - 不能用 AI 時說明是哪一種原因與下一步，文字留在輸入框（草稿存在這台裝置，登出時清掉）。
 *   - 從首頁帶過來的文字放在 navigation state 的 chatText，只跑第一層；用過就清掉，重新整理不會再跑一次。
 *   - 回覆附了站內題目（item_ref）就在文字下面放作答卡；作答只存在這台裝置，按「依我的答案講解」才連同選項送出（docs/design/chat-teaching.md）。
 *   - 在對話裡打字追問時，剛才那一題會再附一次（可以取消，lib/followUp.ts）：AI 看不到先前輪數的題目。
 *   - 科目、回答方式、參考我的錯題收在輸入框上面的一行設定裡（components/ChatSettings.tsx）；新對話在桌機先看到輸入框與例句。
 *   - 焦點不搶：回答出來只由常駐的 live region 唸一次；學生還停在這一問一答時，把回答的開頭捲進畫面。
 *   - 送出時家教的索引還沒載好就先等它（最多 10 秒）：站內答得了的不會變成 AI 的一次。
 */
import { CHAT_LIMITS, isTeachRef, type ChatAbout, type ChatMessage, type ChatMode, type ChatSubject, type TeachRef } from '@gsat/shared';
import { History, Plus } from 'lucide-react';
import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useTopBarSlot } from '../../components/nav/topBarSlot';
import { btn, iconBtnCls } from '../../components/ui/buttons';
import { CardChevron, Section } from '../../components/ui/Card';
import { Sheet } from '../../components/ui/Sheet';
import { dataErrorMessage, forgetFailedLoads } from '../../data/client';
import { loadTutorCatalog, loadTutorTerms } from '../../data/units';
import { loadVocabIndex } from '../../data/vocab';
import { ApiRequestError, loginHref, useMe } from '../../lib/api';
import { useIsDesktop } from '../../lib/media';
import { APP_NAME } from '../../modules';
import { useOutcomes } from '../assistant/outcomes';
import { useTutorAi } from '../tutor/ai';
import { lessonOpen } from '../study/open';
import { prefsOf, useRecords } from '../tutor/store';
import { loadAssistDraft, saveAssistDraft } from '../assistant/lib/drafts';
import { ErrorMessage, Notice } from '../writing/components/ui';
import { useSignedIn } from '../writing/lib/access';
import type { ErrorView } from '../writing/lib/errors';
import { AttachedQuestion, attachmentStatusOf, type AttachmentStatus } from './components/AttachedQuestion';
import { ChatAccessNotice } from './components/ChatAccessNotice';
import { SettingsButton, SettingsSheet, settingsText } from './components/ChatSettings';
import { Composer } from './components/Composer';
import { FollowUpToggle, FollowUpUnavailable, useFollowUpItem } from './components/FollowUpToggle';
import { AiExchange, LocalExchange, moreRowCls } from './components/parts';
import { ThreadList, useThreads } from './components/ThreadList';
import { useChatAccess, type ChatQuotaPeriod } from './lib/access';
import { aboutFromState, isUnitAbout, loadAttachment, saveAttachment, subjectOfAbout } from './lib/attachment';
import { sendChatMessage } from './lib/chatApi';
import { chatQuotaPeriodOf, isUncertain, useChatErrorView } from './lib/errors';
import { followUpOf } from './lib/followUp';
import { EMPTY_VIEW, claimSession, dropView, loadPrefs, loadView, newLocalId, savePrefs, saveView, type ChatView, type LocalTurn } from './lib/session';
import { useChatBudgetOut } from './lib/useChatBudget';
import { useThreadPoller } from './lib/useThreadPoller';
import { loadWeakOn, saveWeakOn, weakFits, weakSpotsOf } from './lib/weak';
import { answerLocally, planLocal, type LocalPlan } from './local';
import { LOCAL_LINKS } from './local/links';
import { asksForItem, planUnitPage, type TutorIndex, type TutorPlanContext } from './local/tutor';
import { TeachCard } from './teach/TeachCard';
import { useTeachAnswers } from './teach/useTeachAnswers';
import type { TeachItemState } from './teach/useTeachItem';

const ItemByRef = lazy(() => import('../tutor/components/ItemByRef'));
const loadTutorIndex = async (): Promise<TutorIndex> => {
  const [catalog, terms] = await Promise.all([loadTutorCatalog(), loadTutorTerms()]);
  return { catalog, terms };
};
/** 送出時索引還沒載好：最多等這麼久（慢的手機第一次打開聊天大約 6 秒）。 */
const INDEX_WAIT_MS = 10_000;
/** 等索引；太久或讀不到是 null。 */
async function waitForIndex(): Promise<TutorIndex | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), INDEX_WAIT_MS)));
  try {
    return await Promise.race([loadTutorIndex(), late]);
  } catch {
    forgetFailedLoads();
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const LOCAL_EXAMPLES = ['affect 是什麼意思', '哪裡可以練閱讀測驗', '哪裡可以練物理'];
/** 只有 AI 能回答的例子：確定對這位使用者開放才列，跟著選的科目換。 */
const AI_EXAMPLES: Record<ChatSubject, string> = {
  english: '關係代名詞 that 和 which 怎麼選',
  chinese: '借代和借喻怎麼分',
  math: '條件機率和獨立事件差在哪裡',
  social: '機會成本是什麼',
  science: '酸鹼滴定的當量點是什麼',
  study: '學測前一個月怎麼安排複習',
};

/** 單元家教開放時多一個出題的例子：不用登入。 */
const TUTOR_EXAMPLE = '出一題詞彙題給我做';

const DELETED_TEXT = '已刪除對話。';

/** 第一層的回答唸一句內容：每次都不一樣，連續查幾個字都聽得到結果。 */
function announcementOf(answer: LocalTurn['answer']): string {
  switch (answer.kind) {
    case 'word':
      return `${answer.word}：${answer.hits.map((h) => h.entry.zh).join('；')}`;
    case 'links':
      return `可以到這裡：${answer.links.map((code) => LOCAL_LINKS[code].label).join('、')}`;
    case 'missing':
      return `本站的單字表沒有收錄 ${answer.word}。`;
    case 'error':
      return `現在讀不到：${answer.message}`;
    case 'item':
      return '出好一題了。';
    case 'choose':
      return `${answer.text}${answer.buttons.map((b) => b.label).join('、')}`;
    case 'unit':
      return `${answer.term ?? '單元'}的說明在下面。`;
    case 'no_item':
      return '這個單元沒有別的題了。';
  }
}

/** 回答出來了：學生還在看這一問一答時，把回答的開頭捲進畫面；捲去看別的地方就不動。 */
function showReply(id: string | undefined): void {
  const exchange = id === undefined ? null : document.getElementById(`chat-${id}`);
  const reply = exchange?.querySelector('[data-reply-start]');
  if (!exchange || !reply) return;
  const { top, bottom } = exchange.getBoundingClientRect();
  if (bottom > 0 && top < window.innerHeight) reply.scrollIntoView?.({ block: 'nearest' });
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
  /** 聊天的額度用完了（伺服器在送出時說的）；下一次送成功就清掉。 */
  const [quotaOut, setQuotaOut] = useState<ChatQuotaPeriod | null>(null);
  /** 檢討畫面帶進來、還沒送出的題目（只有新對話有）。 */
  const [attachment, setAttachmentState] = useState<ChatAbout | null>(() => (threadId === null ? (aboutFromState(location.state) ?? loadAttachment()) : null));
  const [attachedItem, setAttachedItem] = useState<TeachItemState | null>(null);
  const [unitStatus, setUnitStatus] = useState<AttachmentStatus>('loading');
  const [weakOn, setWeakOn] = useState(false);
  /** 出題與單元說明要的索引；沒有開放就不下載。讀不到時這一層不處理，其他照常。 */
  const [tutorIndex, setTutorIndex] = useState<TutorIndex | null>(null);
  const [withTutor] = useState(lessonOpen);
  useEffect(() => {
    if (!withTutor) return;
    let current = true;
    loadTutorIndex().then((v) => current && setTutorIndex(v), () => forgetFailedLoads());
    return () => {
      current = false;
    };
  }, [withTutor]);
  const tutorPrefs = prefsOf(useRecords());
  const tutorAi = useTutorAi();
  /** 學生動過「接著問這一題」的開關：只對那一題有效，換了題目回到預設（附上）。 */
  const [followPick, setFollowPick] = useState<{ ref: TeachRef; on: boolean } | null>(null);
  /** 第一層答不了：說明怎麼請 AI。 */
  const [needsAi, setNeedsAi] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const topBarSlot = useTopBarSlot();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState({ id: 0, text: '' });
  /** id 當 key：同一句話再唸一次時換掉節點，讀屏才會唸。 */
  const announce = useCallback((message: string) => setAnnouncement((a) => ({ id: a.id + 1, text: message })), []);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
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
  // 帶著題目開的對話就是那一題的科目。
  const subject = detail?.subject ?? (attachment ? subjectOfAbout(attachment) : prefs.subject);
  const rounds = detail?.rounds ?? 0;

  const access = useChatAccess(rounds);
  const ready = access.state === 'ready';
  /** AI 有對這位使用者開放（可能還要登入或申請）；沒開放或還不知道時，畫面不提 AI。 */
  const aiOpen = access.state !== 'closed' && access.state !== 'loading';
  /** 讀不到這段對話時不能接著送。 */
  const canAsk = ready && !pending && busy === null && (threadId === null || detail !== null);
  /** 附了題目但題目還沒讀到、或這一題不能問：先不能送給 AI（本站資料照常回答）。 */
  const attachmentBlocked = attachment !== null && (isUnitAbout(attachment) ? unitStatus : attachmentStatusOf(attachedItem)) !== 'ok';

  const teach = useTeachAnswers(threadId);
  const answeredOf = (ref: TeachRef) => teach.answerOf(ref) ?? messages.findLast((m) => m.about?.ref === ref && m.about.choice !== null)?.about?.choice ?? null;

  /** 對話裡打字追問時附的題目（新對話用 attachment）。 */
  const lastAsked = attachment === null && ready && !pending ? followUpOf(messages, answeredOf) : null;
  // 單元題只有家教對這位學生開放時伺服器才收。
  const followUp = lastAsked && isUnitAbout(lastAsked) && !tutorAi ? null : lastAsked;
  const { status: followStatus, origin: followOrigin } = useFollowUpItem(followUp);
  const followOn = followUp !== null && followStatus !== 'off' && (followPick?.ref !== followUp.ref || followPick.on);
  /** 題目還在讀、學生也沒取消：開關還沒出現，先不能送（不能悄悄附上，也不能悄悄漏掉）。 */
  const followWaiting = followOn && followStatus === 'wait';

  const outcomes = useOutcomes().value.items;
  const weakSpots = useMemo(() => (weakOn ? weakSpotsOf(outcomes, Date.now()) : []), [weakOn, outcomes]);

  const lastLocal = view.local.at(-1);
  const tutorContext = (index: TutorIndex | null): TutorPlanContext => ({
    index,
    last: lastLocal?.after === messages.length && lastLocal.answer.kind === 'item' ? lastLocal.answer : null,
    track: tutorPrefs.math_track,
    exam: tutorPrefs.exam,
  });
  const plan = planLocal(text, subject, messages.length > 0, tutorContext(tutorIndex));
  /** 今天或這個月給聊天的錢用完了：先說，不讓學生打完才知道（docs/design/tutor.md §6）。 */
  const budgetOut = useChatBudgetOut(ready && withTutor);

  const setText = (next: string) => {
    saveAssistDraft(draftKey, next);
    setTextState(next);
  };
  const setPrefs = (next: { mode?: ChatMode; subject?: ChatSubject }) => {
    const merged = { ...prefs, ...next };
    savePrefs(merged);
    setPrefsState(merged);
  };
  const setAttachment = (next: ChatAbout | null) => {
    saveAttachment(next);
    setAttachmentState(next);
    if (next === null) setAttachedItem(null);
    setUnitStatus('loading');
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
    // 按登出時草稿已經清空；登入過期時還在。
    setAttachmentState(threadId === null ? loadAttachment() : null);
    if (change === 'left') return;
    setTextState('');
    setReplaced(null);
    saveAssistDraft(draftKey, '');
  }, [loading, userId, draftKey, threadId]);

  useEffect(() => setWeakOn(loadWeakOn(userId)), [userId]);

  // 送出（本站或 AI）之後捲到最新一則；回答出來時不捲，學生可能正在看別的地方。
  const shown = view.local.length + (view.sent ? 1 : 0);
  const lastShown = useRef(shown);
  const sentId = view.sent?.id;
  const lastSent = useRef(sentId);
  useEffect(() => {
    if (shown > lastShown.current || sentId !== lastSent.current) endRef.current?.scrollIntoView?.({ block: 'end' });
    lastShown.current = shown;
    lastSent.current = sentId;
  }, [shown, sentId]);
  // 按送出後出現的說明（錯誤、額度用完、還不能用 AI）在最下面，手機上會被輸入區蓋住：捲到看得到的地方。
  useEffect(() => {
    if (error !== null || quotaOut !== null || needsAi) endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [error, quotaOut, needsAi]);

  // 打開既有的對話：停在最後一則提問。
  const lastId = saved.at(-1)?.id;
  const opened = useRef(false);
  const localCount = view.local.length;
  useEffect(() => {
    if (opened.current || lastId === undefined) return;
    opened.current = true;
    if (saved.length > 1 || localCount > 0) document.getElementById(`chat-${lastId}`)?.scrollIntoView?.({ block: 'start' });
  }, [lastId, saved.length, localCount]);

  // 一輪結束：唸出結果、更新列表。
  const wasPending = useRef(false);
  const lastStatus = messages.at(-1)?.status;
  const lastMessageId = messages.at(-1)?.id;
  const { reload } = list;
  useEffect(() => {
    if (wasPending.current && !pending) {
      announce(lastStatus === 'failed' ? '這一則沒有得到回答，可以再問一次。' : 'AI 回答好了。');
      showReply(lastMessageId);
      reload();
    } else if (pending && !wasPending.current) announce('已送出，AI 回答中。');
    wasPending.current = pending;
  }, [pending, lastStatus, lastMessageId, reload, announce]);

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

  /** 題目卡的「問 AI」：可以用就直接送；還不能用的（沒登入、沒申請）說明下一步，題目先留著。 */
  const askAbout = (about: ChatAbout) => {
    if (ready) void askAi(about.choice !== null || about.answer ? '請依我的答案講解這一題。' : '請講解這一題。', 'explain', about);
    else {
      if (threadId === null) setAttachment(about);
      setNeedsAi(true);
    }
  };

  /** about：這一則問的題目（作答卡、檢討畫面帶來的、或重問同一則）。 */
  const askAi = async (question: string, mode: ChatMode, about?: ChatAbout) => {
    if (!canAsk || sending.current) return;
    sending.current = true;
    setBusy('ai');
    setError(null);
    setQuotaOut(null);
    setNeedsAi(false);
    const typing = document.activeElement === inputRef.current;
    try {
      const accepted = await sendChatMessage(threadId, {
        text: question,
        mode,
        // 新對話帶著題目時，科目跟著那一題。
        subject: threadId === null && about ? subjectOfAbout(about) : subject,
        ...(about ? { about } : {}),
        ...(weakSpots.length > 0 && weakFits(subject) ? { weak: weakSpots } : {}),
      });
      const message: ChatMessage = {
        id: accepted.message_id,
        seq: (messages.at(-1)?.seq ?? 0) + 1,
        text: question,
        mode,
        ...(about ? { about } : {}),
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
        saveAttachment(null);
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
      if (!alive.current) return;
      // 從「請 AI 講解」或「再問一次」送出的問題不在輸入框裡：空的時候放回去，不會不見。
      // 從作答卡送出的不放回去：按鈕還在原處，少了題目的文字單獨送出也沒有意義。
      if (!about && loadAssistDraft(draftKey).trim() === '') setText(question);
      const quota = chatQuotaPeriodOf(err);
      setQuotaOut(quota);
      if (quota !== null) announce(quota === 'day' ? '今天的聊天額度用完了。' : '這個月的聊天額度用完了。');
      const fromCard = about !== undefined && loadAssistDraft(draftKey).trim() !== question;
      if (quota === null) setError(fromCard && isUncertain(err) ? { ...shownError, message: '沒有收到伺服器的回應。請先看這段對話裡有沒有這一則，沒有再按一次。' } : shownError);
      // 伺服器讀不到這一題：下一次預設不附，同一則改成直接問就送得出去。
      if (about && err instanceof ApiRequestError && err.reason === 'about_unavailable') setFollowPick({ ref: about.ref, on: false });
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
    if (plan) runTyped(question, plan);
    else if (withTutor && tutorIndex === null) void submitWithIndex(question);
    else sendToAi(question);
  };
  const runTyped = (question: string, local: LocalPlan) => {
    if (loadAssistDraft(draftKey).trim() === question) setText('');
    setReplaced(null);
    void runLocal(question, local);
  };
  /** 索引還沒載好就按了送出：先等它，站內答得了的不送給 AI。明說要題目的，等不到也不送（聊天的 AI 只有英文題可以出）。 */
  const submitWithIndex = async (question: string) => {
    setBusy('local');
    setError(null);
    setNeedsAi(false);
    const index = await waitForIndex();
    if (!alive.current) return;
    setBusy(null);
    if (index) setTutorIndex(index);
    const local = planLocal(question, subject, messages.length > 0, tutorContext(index));
    if (local) runTyped(question, local);
    else if (index === null && asksForItem(question)) setError({ message: '題目還沒載好，請再按一次送出。你打的字還在。' });
    else sendToAi(question);
  };
  /** 上課沒開放時平常不載索引：AI 不能用、學生又問了某個單元才載，給得出單元頁就不只說 AI 沒開放。 */
  const unitPageOr = async (question: string, giveUp: () => void) => {
    if (withTutor) return giveUp();
    setBusy('local');
    setError(null);
    setNeedsAi(false);
    const found = planUnitPage(question, subject, tutorContext(await waitForIndex()));
    if (!alive.current) return;
    setBusy(null);
    if (found) runTyped(question, found);
    else giveUp();
  };
  const sendToAi = (question: string) => {
    if (!ready || budgetOut) void unitPageOr(question, () => setNeedsAi(true));
    else if (!attachmentBlocked && !followWaiting) void askAi(question, prefs.mode, attachment ?? (followOn ? followUp : undefined));
  };

  // 首頁帶過來的文字、開新對話後還給輸入框的焦點：用過就把 navigation state 清掉。
  const handedOff = useRef(false);
  useEffect(() => {
    if (handedOff.current) return;
    handedOff.current = true;
    const state: unknown = location.state;
    const handed = chatTextOf(state);
    // 初始值已經從 navigation state 讀了題目：存起來，重新整理、登入回來還在。
    if (threadId === null && aboutFromState(state)) saveAttachment(attachment);
    if (typeof state === 'object' && state !== null && (state as { chatTyping?: unknown }).chatTyping === true) inputRef.current?.focus({ preventScroll: true });
    // 剛開的對話：頁面重新掛載，外框會先捲回頂端（Layout.tsx），下一個畫面再捲到剛送出的提問。
    if (typeof state === 'object' && state !== null && (state as { chatSent?: unknown }).chatSent === true && view.sent) {
      opened.current = true;
      requestAnimationFrame(() => endRef.current?.scrollIntoView?.({ block: 'end' }));
    }
    if (typeof state === 'object' && state !== null && (state as { chatDeleted?: unknown }).chatDeleted === true) {
      announce(DELETED_TEXT);
      headingRef.current?.focus({ preventScroll: true });
    }
    if (state !== null) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    if (handed === null) return;
    // 首頁沒有科目可選：不合上次選的科目時，照英文再看一次。
    const local = planLocal(handed, subject, false) ?? planLocal(handed, 'english', false);
    const giveUp = () => {
      fill(handed);
      setNeedsAi(true);
    };
    if (local) void runLocal(handed, local);
    else if (!withTutor && ready) giveUp();
    else if (!withTutor) void unitPageOr(handed, giveUp);
    else {
      // 出題與單元說明要等索引；讀不到就照原本的，字留在輸入框。
      setBusy('local');
      void loadTutorIndex()
        .then((index) => planLocal(handed, subject, false, tutorContext(index)) ?? planLocal(handed, 'english', false, tutorContext(index)), () => null)
        .then((found) => {
          if (!alive.current) return;
          if (found) void runLocal(handed, found);
          else {
            setBusy(null);
            giveUp();
          }
        });
    }
    // 只在掛載時跑一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitLabel =
    busy === 'local' ? '查詢中…' : busy === 'ai' ? '送出中…' : plan?.kind === 'word' ? '查單字' : '送出';
  const updateLocal = (id: number, patch: Partial<LocalTurn>) => {
    const current = loadView(key);
    const next = { ...current, local: current.local.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
    saveView(key, next);
    setViewState(next);
  };
  /** 本機回答裡的按鈕：等於學生打這一句，輸入框的字不動。 */
  const say = async (question: string) => {
    if (busy !== null) return;
    // 重新整理回來時，舊的按鈕比索引先出現。
    if (tutorIndex === null) setBusy('local');
    const index = tutorIndex ?? (await waitForIndex());
    if (!alive.current) return;
    setBusy(null);
    const next = planLocal(question, subject, messages.length > 0, tutorContext(index));
    if (next) void runLocal(question, next);
    else setError({ message: '題目還沒載好，請再按一次。' });
  };
  const localAfter = (index: number) =>
    view.local
      .filter((t) => (index === messages.length ? t.after >= index : t.after === index))
      .map((t) => (
        <LocalExchange
          key={`local-${t.id}`}
          turn={t}
          disabled={!canAsk || budgetOut}
          tutor={{
            onAttempt: (attempt) => updateLocal(t.id, { attempt }),
            onSay: t === lastLocal && t.after === messages.length && busy === null ? (q) => void say(q) : null,
            onAsk: tutorAi && !budgetOut ? askAbout : null,
          }}
          onAskAi={ready && !messages.some((m) => m.text === t.text) ? () => void askAi(t.text, prefs.mode) : null}
        />
      ));

  /** 最後一則回答附的題目：螢光筆與實心按鈕只留給它，講解過或往上捲的卡片不搶眼。 */
  const lastCardRef = messages.at(-1)?.reply?.item_ref ?? null;
  const teachCard = (ref: TeachRef, answered: string | null) => (
    <TeachCard
      itemRef={ref}
      current={ref === lastCardRef}
      answered={answered}
      onAnswer={(choice) => teach.setAnswer(ref, choice)}
      onExplain={ready ? (about) => void askAi(`我選 (${about.choice})，請依我的答案講解這一題。`, 'explain', about) : undefined}
      disabled={pending || busy !== null}
    />
  );
  /** 這一則問的題目：對話裡已經有那張作答卡就只寫一行，不重複放整題。 */
  const aboutNode = (m: ChatMessage, index: number) => {
    const { about } = m;
    if (!about) return null;
    if (isUnitAbout(about)) {
      if (messages.slice(0, index).some((p) => p.about?.ref === about.ref)) return <p className="text-right text-meta text-muted">問的是上面那一題</p>;
      return (
        <Suspense fallback={<p className="text-muted">題目載入中…</p>}>
          <ItemByRef itemRef={about.ref} about={about} fold />
        </Suspense>
      );
    }
    if (!isTeachRef(about.ref)) return null;
    if (!messages.slice(0, index).some((p) => p.about?.ref === about.ref || p.reply?.item_ref === about.ref)) return teachCard(about.ref, about.choice ?? answeredOf(about.ref));
    return <p className="text-right text-meta text-muted">問的是上面那一題</p>;
  };

  const empty = messages.length === 0 && view.local.length === 0;
  const title = detail?.title ?? '學習聊天';
  const onDeleted = (id: string) => {
    dropView(id);
    // 刪掉正在看的對話：頁面換成新對話，在那裡唸結果、放焦點。
    if (id === threadId) navigate('/chat', { replace: true, state: { chatDeleted: true } });
    else announce(DELETED_TEXT);
  };
  const threads = signedIn ? <ThreadList list={list} currentId={threadId} onDeleted={onDeleted} /> : null;
  // 開著對話時先留好左欄，登入狀態回來才不會把對話往右推。
  // 還沒有任何對話時不留空的左欄（標題會被推到右邊）。
  const noThreads = threadId === null && !list.loading && !list.error && list.threads.length === 0;
  const hasColumn = isDesktop && ((threads !== null && !noThreads) || (loading && threadId !== null));

  const settingsLine = settingsText(subject, aiOpen ? prefs.mode : null, ready && weakFits(subject) ? weakOn : null);
  const attachedToggle =
    followUp && plan === null && followStatus === 'ok' ? <FollowUpToggle about={followUp} origin={followOrigin} on={followOn} onChange={(on) => setFollowPick({ ref: followUp.ref, on })} /> : null;
  // 桌機的新對話：輸入框在標題下面，例句接在後面；開始之後才移到底部。
  const inline = isDesktop && empty && threadId === null && attachment === null;

  // 輸入框從標題下面換到底部時會重新掛載：焦點還給它。
  const wasInline = useRef(inline);
  useLayoutEffect(() => {
    if (wasInline.current && !inline && document.activeElement === document.body) inputRef.current?.focus({ preventScroll: true });
    wasInline.current = inline;
  }, [inline]);
  /** 按送出後的說明：緊鄰輸入框（在底部時在它上面，在標題下面時接在它下面）。 */
  const notices = (
    <>
      {error && <ErrorMessage view={error} />}
      {quotaOut !== null && <ChatAccessNotice access={{ state: 'quota', period: quotaOut }} />}
      {(needsAi || (access.state === 'full' && attachment === null)) && !ready && <ChatAccessNotice access={access} />}
      {budgetOut && quotaOut === null && (
        <Notice tone="warn">
          <p>今天的 AI 額度用完了，{withTutor ? '出題和講解' : '查單字和找練習'}照常。</p>
        </Notice>
      )}
      {needsAi && ready && !budgetOut && plan === null && quotaOut === null && text.trim() !== '' && (
        <Notice>
          <p>本站資料答不了這個問題。按「送出」請 AI 講解。</p>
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
    </>
  );
  const composer = (
    <Composer
      text={text}
      onText={setText}
      settings={<SettingsButton text={settingsLine} compact={attachedToggle !== null} weak={ready && weakFits(subject) && weakOn} onOpen={() => setSettingsOpen(true)} />}
      rounds={threadId !== null && detail ? `${rounds}／${CHAT_LIMITS.roundsPerThread} 輪` : null}
      attached={attachedToggle}
      reserve={threadId !== null && text === '' && (!detail || followWaiting)}
      inThread={threadId !== null}
      inline={inline}
      submitLabel={submitLabel}
      submitText={plan?.kind === 'word' && busy === null ? submitLabel : null}
      submitDisabled={busy !== null || (plan === null && (loading || (ready && (!canAsk || budgetOut || attachmentBlocked || followWaiting))))}
      busy={busy !== null}
      onSubmit={submit}
      inputRef={inputRef}
    />
  );

  const inTopBar = !isDesktop && topBarSlot !== null;
  const threadBar = (
    <div className={`flex min-h-11 min-w-0 items-center gap-1 ${inTopBar ? 'flex-1' : ''}`}>
      {/* 標題就是第一句提問，下面的泡泡會再出現一次：只留一行。 */}
      <h1 ref={headingRef} tabIndex={-1} title={title} className="min-w-0 flex-1 truncate text-card leading-7 font-bold lg:text-section">
        {title}
      </h1>
      {threads && !isDesktop && (
        <>
          <button type="button" aria-label="對話列表" aria-haspopup="dialog" onClick={() => setListOpen(true)} className={`${iconBtnCls} text-fg`}>
            <History aria-hidden="true" className="size-5.5" />
          </button>
          <Link to="/chat" aria-label="開新對話" className={`${iconBtnCls} text-fg`}>
            <Plus aria-hidden="true" className="size-6" />
          </Link>
        </>
      )}
    </div>
  );
  /** 手機放進頂端列（nav/topBarSlot.ts），桌機在對話上面。 */
  const threadHeader = inTopBar ? createPortal(threadBar, topBarSlot) : <header className="mb-3 lg:mb-6 lg:border-b lg:border-line lg:pb-4">{threadBar}</header>;

  return (
    <div className={hasColumn ? 'grid grid-cols-[14rem_minmax(0,1fr)] gap-10 @ws/main:grid-cols-[16rem_minmax(0,1fr)] @ws/main:gap-14' : ''}>
      <title>{threadId !== null && detail ? `${detail.title}｜學習聊天｜${APP_NAME}` : `學習聊天｜${APP_NAME}`}</title>
      {hasColumn && (
        <nav aria-label="對話列表" className="sticky top-8 -ml-3 max-h-[calc(100dvh-4rem)] space-y-3 self-start overflow-y-auto overscroll-contain">
          {threadId !== null && (
            <Link to="/chat" className={btn('secondary', 'sm', 'w-full')}>
              <Plus aria-hidden="true" className="size-4" />
              開新對話
            </Link>
          )}
          <h2 className="px-3 text-meta font-semibold text-muted">之前的對話</h2>
          {threads}
        </nav>
      )}
      <div className={`flex max-w-3xl lg:max-w-none min-w-0 flex-col min-h-[calc(100dvh-4.3125rem-var(--bottom-nav-h))] ${inline ? 'lg:min-h-[calc(100dvh-9rem)]' : 'lg:min-h-[calc(100dvh-2rem)]'}`}>
        {threadId === null ? (
          <header className="pb-5 lg:pb-6">
            <h1 ref={headingRef} tabIndex={-1} className="text-title lg:text-title-lg">
              {title}
            </h1>
            <p className="mt-1 text-muted">查單字、找練習不用登入。{aiOpen && '觀念、題目和讀書方法可以請 AI 講解。'}</p>
          </header>
        ) : (
          threadHeader
        )}

        {inline && composer}
        <div className="flex-1 space-y-6 pb-6">
          {inline && notices}
          <p role="status" aria-live="polite" className="sr-only">
            <span key={announcement.id}>{announcement.text}</span>
          </p>
          {threadId !== null && !loading && !signedIn && (
            <Notice>
              <p>登入後才看得到之前的對話。</p>
              <a href={loginHref(location.pathname)} className={btn('link', 'md')}>
                用 Google 登入
              </a>
            </Notice>
          )}
          {threadId !== null && signedIn && detail === null && !stopped && messages.length === 0 && <p className="text-muted">讀取中…</p>}
          {attachment && (
            <AttachedQuestion
              about={attachment}
              state={attachedItem}
              notice={!ready && !needsAi ? <ChatAccessNotice access={access} about /> : null}
              canAsk={ready && !budgetOut}
              unitStatus={unitStatus}
              onUnitStatus={setUnitStatus}
              onState={setAttachedItem}
              onAnswer={(choice) => setAttachment({ ...attachment, choice })}
              onPick={(question, mode) => {
                setPrefs({ mode });
                fill(question);
                inputRef.current?.focus();
              }}
              onRemove={() => {
                setAttachment(null);
                inputRef.current?.focus();
              }}
            />
          )}
          {empty && threadId === null && !attachment && (
            <div>
              <p aria-hidden="true" className="mb-1 text-meta font-semibold text-muted">
                可以這樣問
              </p>
              <ul aria-label="可以這樣問（按了填進輸入框）" className="divide-y divide-line border-y border-line">
                {[...LOCAL_EXAMPLES, ...(withTutor ? [TUTOR_EXAMPLE] : []), ...(aiOpen ? [AI_EXAMPLES[subject]] : [])].map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => {
                        fill(q);
                        inputRef.current?.focus();
                      }}
                      className={`${moreRowCls} w-[calc(100%+1.5rem)] cursor-pointer text-left`}
                    >
                      {q}
                      <CardChevron />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* 手機的新對話：之前的對話列在例句下面，不用再按一次。 */}
          {empty && threadId === null && !attachment && threads && !isDesktop && (
            <Section title="之前的對話" level={2} divided={false}>
              {threads}
            </Section>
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
                    onRetry={last && canAsk ? () => void askAi(m.text, m.mode, m.about) : null}
                    about={aboutNode(m, i)}
                    item={isTeachRef(m.reply?.item_ref) ? teachCard(m.reply.item_ref, answeredOf(m.reply.item_ref)) : null}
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
          {followUp && plan === null && <FollowUpUnavailable status={followStatus} />}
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
          {!inline && notices}
          <div ref={endRef} className="scroll-mb-52" />
        </div>

        {!inline && composer}
      </div>
      {listOpen && threads && !isDesktop && (
        <Sheet title="對話列表" onClose={() => setListOpen(false)}>
          {/* 點了哪一段都收起來（目前這一段不會換頁）。 */}
          <div onClick={(e) => e.target instanceof Element && e.target.closest('a') && setListOpen(false)}>{threads}</div>
          {/* 面板開著時頁面是 inert，刪除的結果在這裡唸。 */}
          <p role="status" className="sr-only">
            <span key={announcement.id}>{announcement.text}</span>
          </p>
        </Sheet>
      )}
      {settingsOpen && (
        <SettingsSheet
          subject={subject}
          onSubject={threadId === null && !attachment ? (next) => setPrefs({ subject: next }) : null}
          mode={aiOpen ? prefs.mode : null}
          onMode={(mode) => setPrefs({ mode })}
          weak={
            ready && weakFits(subject)
              ? {
                  on: weakOn,
                  spots: weakSpots,
                  onChange: (on) => {
                    if (userId !== null) saveWeakOn(userId, on);
                    setWeakOn(on);
                  },
                }
              : null
          }
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

/** key：換一段對話就重新開始。 */
export default function ChatPage() {
  const { id } = useParams();
  return <Conversation key={id ?? 'new'} threadId={id ?? null} />;
}
