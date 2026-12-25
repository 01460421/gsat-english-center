/** 對話裡的小元件：學生的泡泡、本站資料的回答、AI 的回答、等待與失敗。 */
import type { AiRefundReason, ChatMessage } from '@gsat/shared';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AiNote } from '../../../components/ui/AiNote';
import { btn } from '../../../components/ui/buttons';
import { CardChevron } from '../../../components/ui/Card';
import { AssistSafetyCare } from '../../assistant/components/parts';
import { useAssistantEnabled } from '../../assistant/lib/useAssistantEnabled';
import { posText } from '../../vocab/lib/text';
import { vocabSearch } from '../../vocab/navigation';
import type { LocalTurn } from '../lib/session';
import { LOCAL_LINKS, type LocalLinkCode } from '../local/links';
import type { LocalTutorProps } from './LocalTutor';
import { RichText } from './RichText';

/** 題目卡與單元說明用到才下載。 */
const LocalTutor = lazy(() => import('./LocalTutor'));

export function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[86%] lg:max-w-[40rem] rounded-[14px] rounded-br-sm bg-primary-soft px-4 py-2 text-body break-words whitespace-pre-wrap">
        <span className="sr-only">你問：</span>
        {children}
      </p>
    </div>
  );
}

/** 對話裡往站內頁面的一列：粗體字＋箭頭。 */
export const moreRowCls =
  'group -mx-3 flex min-h-13 items-center justify-between gap-3 rounded-nav px-3 py-2 font-semibold transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none';

/** 站內連結（文字與路徑來自 local/links.ts）；學習助手沒有開放時不列「貼上整題問解析」。 */
export function LinkButtons({ links }: { links: readonly LocalLinkCode[] }) {
  const assistant = useAssistantEnabled();
  const shown = links.filter((code) => Object.hasOwn(LOCAL_LINKS, code) && (code !== 'assistant_new' || assistant));
  if (shown.length === 0) return null;
  return (
    <ul aria-label="站內練習" className="divide-y divide-line border-y border-line">
      {shown.map((code) => (
        <li key={code}>
          <Link to={LOCAL_LINKS[code].path} className={moreRowCls}>
            {LOCAL_LINKS[code].label}
            <CardChevron />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const VIA_TEXT = { exact: null, variant: '收在這個字的條目裡', inflection: '是這個字的變化形' } as const;

type TutorHandlers = Pick<LocalTutorProps, 'onAttempt' | 'onSay' | 'onAsk'>;

function LocalBody({ turn, tutor }: { turn: LocalTurn; tutor: TutorHandlers }) {
  const { answer } = turn;
  switch (answer.kind) {
    case 'item':
    case 'choose':
    case 'unit':
    case 'no_item':
      return (
        <Suspense fallback={<p className="text-muted">載入中…</p>}>
          <LocalTutor answer={answer} attempt={turn.attempt ?? null} {...tutor} />
        </Suspense>
      );
    case 'links':
      return (
        <>
          <p>可以到這裡：</p>
          <LinkButtons links={answer.links} />
        </>
      );
    case 'missing':
      return (
        <p>
          本站的單字表沒有收錄「<span lang="en">{answer.word}</span>」（只收學測範圍的字）。也可以再看一次拼字。
        </p>
      );
    case 'error':
      return <p>現在讀不到：{answer.message}</p>;
    case 'word':
      return (
        <ul className="space-y-4">
          {answer.hits.map(({ entry, via }) => (
            <li key={entry.id}>
              {VIA_TEXT[via] && (
                <p className="text-meta text-muted">
                  <span lang="en">{answer.word}</span> {VIA_TEXT[via]}：
                </p>
              )}
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span lang="en" className="font-exam text-2xl leading-snug font-bold">
                  {entry.word}
                </span>
                <span className="text-meta text-muted">
                  <span lang="en">{posText(entry.pos)}</span>・Level {entry.level}
                </span>
              </p>
              <p className="break-words">{entry.zh}</p>
              <Link
                to={`/words${vocabSearch('library', entry.id)}`}
                aria-label={`看 ${entry.word}（${posText(entry.pos)}）的例句與用法`}
                className={btn('link', 'sm')}
              >
                看例句與用法
              </Link>
            </li>
          ))}
        </ul>
      );
  }
}

/** 第一層的一問一答；onAskAi 有給時才有「請 AI 講解」。 */
export function LocalExchange({ turn, onAskAi, disabled, tutor }: { turn: LocalTurn; onAskAi: (() => void) | null; disabled: boolean; tutor: TutorHandlers }) {
  // 出題與選單元沒有要 AI 講解的內容；題目卡看過答案後自己有「問 AI」。
  const noAi = turn.answer.kind === 'item' || turn.answer.kind === 'choose' || turn.answer.kind === 'no_item';
  return (
    <li className="space-y-3">
      <UserBubble>{turn.text}</UserBubble>
      <div data-testid="chat-local" className="space-y-2">
        <LocalBody turn={turn} tutor={tutor} />
        <p className="text-meta text-muted">本站資料</p>
        {onAskAi && !noAi && (
          <button type="button" onClick={onAskAi} disabled={disabled} className={btn('secondary', 'sm')}>
            請 AI 講解
          </button>
        )}
      </div>
    </li>
  );
}

const FAILURE_TEXT: Record<AiRefundReason, string> = {
  refusal: 'AI 無法回答這個問題',
  invalid_output: 'AI 的回答不符合顯示規則，沒有列出來',
  max_tokens: 'AI 的回答太長被截斷',
  api_error: 'AI 服務暫時發生錯誤',
  timeout: 'AI 回應逾時',
  paused: 'AI 功能暫停中，這一則已取消',
  expired: '排隊太久，這一則已取消',
  internal: '系統發生錯誤',
};

/** 線上回報還沒開放（同其他 AI 內容的說明），這裡寫聊天能做的事。 */
function ReportReply() {
  return (
    <details className="min-w-0 text-meta">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-fg [&::-webkit-details-marker]:hidden">
        回報不當內容
      </summary>
      <p className="rounded-control bg-surface-2 px-4 py-3">
        線上回報即將開放。在那之前，如果回答不恰當或明顯有錯，請不要照著做，也可以從對話列表刪除這段對話；需要的話，告訴你信任的老師或家人。
      </p>
    </details>
  );
}

/** 等待中：從送出的時間算起（重新整理也接著算）；文字每秒更新，但不放進 live region（頁面另外唸一次開始與結束）。 */
function Waiting({ since, queued, slow, trouble }: { since: number; queued: boolean; slow: boolean; trouble: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [start] = useState(() => Math.min(now, since * 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-muted">
      <span aria-hidden="true" className="size-2.5 shrink-0 animate-pulse rounded-full bg-fg motion-reduce:animate-none" />
      {queued ? '排隊中' : 'AI 正在想怎麼回答'}，已等 {Math.max(0, Math.round((now - start) / 1000))} 秒
      {slow && <span>比平常久；可以先離開，完成後回來看。</span>}
      {trouble && <span className="text-bad">連線不穩，正在重試。</span>}
    </p>
  );
}

export function AiExchange({
  message,
  poll,
  onRetry,
  onChip,
  about = null,
  item = null,
}: {
  message: ChatMessage;
  poll: { slow: boolean; trouble: boolean; stopped: boolean };
  /** 失敗時的「再問一次」；null＝現在不能送。 */
  onRetry: (() => void) | null;
  /** 建議問題填進輸入框；null＝不顯示（只有最後一則有）。 */
  onChip: ((text: string) => void) | null;
  /** 這一則問的題目（接在提問下面）。 */
  about?: ReactNode;
  /** 回覆附的站內題目（接在回答文字下面）。 */
  item?: ReactNode;
}) {
  const { reply } = message;
  const safety = reply?.safety_flag !== undefined && reply.safety_flag !== 'none';
  return (
    <li id={`chat-${message.id}`} className="scroll-mt-20 space-y-3">
      <UserBubble>{message.text}</UserBubble>
      {about}
      {(message.status === 'queued' || message.status === 'running') &&
        (poll.stopped ? <p className="text-muted">自動更新已停止，還不知道這一則有沒有完成。</p> : <Waiting since={message.created_at} queued={message.status === 'queued'} slow={poll.slow} trouble={poll.trouble} />)}
      {message.status === 'failed' && (
        <div className="space-y-2">
          <p className="text-bad">
            {(message.failure && FAILURE_TEXT[message.failure]) ?? '沒有得到回答'}。可以再問一次。
          </p>
          {onRetry && (
            <button type="button" onClick={onRetry} className={btn('secondary', 'sm')}>
              再問一次
            </button>
          )}
        </div>
      )}
      {message.status === 'done' && reply && (
        <div data-testid="chat-reply" className="space-y-3">
          {safety && <AssistSafetyCare note="下面的回答照常提供。" />}
          <span data-reply-start="" className="sr-only scroll-mt-20 scroll-mb-60">
            AI 回答：
          </span>
          <RichText text={reply.reply} />
          {item}
          <LinkButtons links={reply.links} />
          {onChip && reply.chips.length > 0 && (
            <ul aria-label="接著可以問（按了填進輸入框）" className="flex flex-wrap gap-2">
              {reply.chips.map((chip) => (
                <li key={chip} className="max-w-full">
                  <button type="button" onClick={() => onChip(chip)} className={btn('secondary', 'sm', 'text-left')}>
                    {chip}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-start gap-x-4">
            <AiNote className="flex min-h-11 items-center" />
            <ReportReply />
          </div>
        </div>
      )}
    </li>
  );
}
