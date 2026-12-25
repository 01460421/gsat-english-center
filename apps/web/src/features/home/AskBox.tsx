/**
 * 首頁的提問框（docs/design/highlighter-redesign.md §4）：送出或按範例後帶著文字到 /chat（路由狀態 chatText），這裡不呼叫任何 API。
 *   桌機（≥ lg） 在大標題下面，三個範例一直看得到
 *   手機         固定在底部導覽上方；點進輸入框時範例出現，並蓋住底部導覽，把高度讓給鍵盤
 * 範例是聊天頁用本站資料就能回答的問題（查單字、找練習），沒登入也有用；聊天的 AI 對學生開放時換成有請 AI 講解的。
 * 打到一半的字由 HomePage 保管：轉向或拉視窗換版面時不會不見。跟著首頁打包進主程式，只用 react-router、共用樣式與 lib/api。
 */
import { CHAT_LIMITS } from '@gsat/shared';
import { ArrowUp } from 'lucide-react';
import { useLayoutEffect, useRef, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { useFeatures } from '../../lib/api';
import { lessonOpen } from '../study/open';

export const ASK_EXAMPLES = ['abandon 的意思？', '哪裡可以練閱讀測驗？', '我想做歷屆試題'] as const;
/** 聊天的 AI 開放時的範例；要請 AI 講解的到聊天頁只填進輸入框，不會自動送出。 */
export const ASK_AI_EXAMPLES = ['abandon 的意思？', 'that 和 which 怎麼選？', '出一題詞彙題給我做'] as const;

/** 單元家教開放時：出題不用登入，也不請 AI（docs/design/tutor.md §6）。 */
export const ASK_TUTOR_EXAMPLES = ['abandon 的意思？', '出一題詞彙題給我做', '哪裡可以練閱讀測驗？'] as const;

const exampleCls =
  'inline-flex min-h-11 shrink-0 items-center text-control text-muted underline decoration-line-strong underline-offset-[5px] hover:text-fg';

/** 按送出、範例時不搶走輸入框的焦點：手機的範例與版面跟著焦點變，搶走的話手指放開時按鈕已經移位。 */
const keepFocus = (e: MouseEvent) => e.preventDefault();

export interface AskBoxProps {
  text: string;
  onText: (text: string) => void;
  docked: boolean;
}

export function AskBox({ text, onText, docked }: AskBoxProps) {
  const navigate = useNavigate();
  const ai = useFeatures().chat === true;
  const inputRef = useRef<HTMLInputElement>(null);

  const ask = (question: string) => navigate('/chat', { state: { chatText: question } });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (question) ask(question);
    else inputRef.current?.focus();
  };

  // 中文輸入法選字中的 Enter 不送出（Safari 在選字結束後才發 keydown，這時只剩 keyCode 229 認得出來）。
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
  };

  const examples = (
    <div
      role="group"
      aria-label="範例問題"
      onMouseDown={keepFocus}
      className={docked ? 'hidden [scrollbar-width:none] gap-6 overflow-x-auto px-1 group-has-[input:focus]/ask:flex' : 'mt-1 flex flex-wrap gap-x-7'}
    >
      {(ai ? ASK_AI_EXAMPLES : lessonOpen() ? ASK_TUTOR_EXAMPLES : ASK_EXAMPLES).map((question) => (
        <button key={question} type="button" onClick={() => ask(question)} className={exampleCls}>
          {question}
        </button>
      ))}
    </div>
  );

  const form = (
    <form
      onSubmit={submit}
      className={`flex items-center gap-1.5 rounded-xl border border-line-strong bg-surface focus-within:border-fg focus-within:ring-1 focus-within:ring-fg ${docked ? 'py-1 pr-1 pl-4' : 'py-1.5 pr-1.5 pl-5'}`}
    >
      <label htmlFor="home-ask" className="sr-only">
        {ai ? '問觀念、查單字，或找想練的題型' : '查單字，或問想練的題型在哪裡'}
      </label>
      <input
        ref={inputRef}
        id="home-ask"
        value={text}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={onKeyDown}
        maxLength={CHAT_LIMITS.messageMaxChars}
        autoComplete="off"
        enterKeyHint="send"
        placeholder="輸入問題或英文單字"
        className={`min-w-0 flex-1 bg-transparent placeholder:text-muted focus-visible:outline-none ${docked ? 'h-11 text-body' : 'h-12.5 text-[1.0625rem]'}`}
      />
      <button type="submit" aria-label="送出問題" onMouseDown={keepFocus} className={btn('primary', 'icon', docked ? '' : 'lg:size-12')}>
        <ArrowUp aria-hidden="true" className="size-5.5" />
      </button>
    </form>
  );

  if (docked) {
    return (
      <Dock>
        {examples}
        {form}
      </Dock>
    );
  }
  return (
    <>
      {form}
      {examples}
    </>
  );
}

/**
 * 手機的底部停靠列。放在 body 底下：main 是 container，有些瀏覽器會把裡面的 position: fixed 改成相對於它定位。
 * 高度加進 --bottom-nav-h（main 的底部留白、提示訊息的位置）與 --composer-h（Tab 時的捲動留白），內容不會被蓋住；離開首頁還原。
 */
function Dock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    // 只量沒有打開範例時的高度：範例出現時內容不必跟著捲動。
    const write = () => {
      if (el.contains(document.activeElement)) return;
      const total = `calc(4rem + env(safe-area-inset-bottom) + ${Math.round(el.offsetHeight)}px)`;
      root.setProperty('--bottom-nav-h', total);
      root.setProperty('--composer-h', total);
    };
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.removeProperty('--bottom-nav-h');
      root.removeProperty('--composer-h');
    };
  }, []);
  return createPortal(
    <div
      ref={ref}
      data-testid="ask-dock"
      className="group/ask fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-bg px-4 py-2 has-[input:focus]:bottom-0 has-[input:focus]:z-30 has-[input:focus]:pt-0 has-[input:focus]:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto max-w-2xl">{children}</div>
    </div>,
    document.body,
  );
}
