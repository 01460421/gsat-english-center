/**
 * 輸入框（docs/design/highlighter-redesign.md §4）：黏在對話底部，手機在底部導覽（--bottom-nav-h）與安全區域上方。
 * 上面一行是設定（ChatSettings.tsx）與輪數，下面是輸入框；打兩行字以內時手機不超過 120px。新對話在桌機放在標題下面（inline）。
 * 滑鼠鍵盤的裝置 Enter 送出、Shift＋Enter 換行；觸控裝置的 Enter 換行。中文輸入法選字中的 Enter 不送出。
 */
import { CHAT_LIMITS } from '@gsat/shared';
import { ArrowUp, LoaderCircle } from 'lucide-react';
import { useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { btn } from '../../../components/ui/buttons';
import { useStickyHeightVar } from '../../../components/desktop/scroll';
import { MQ, useMediaQuery } from '../../../lib/media';

/** 輸入區上緣到視窗底部的距離（高度＋sticky 的 bottom），再留一點空間給焦點框。 */
const reservedBelow = (el: HTMLElement) => el.getBoundingClientRect().height + (parseFloat(getComputedStyle(el).bottom) || 0) + 8;

export function Composer({
  text,
  onText,
  settings,
  rounds,
  attached,
  reserve,
  inThread,
  inline,
  submitLabel,
  submitText,
  submitDisabled,
  busy,
  onSubmit,
  inputRef,
}: {
  text: string;
  onText: (text: string) => void;
  settings: ReactNode;
  /** 右邊的「1／20 輪」；新對話沒有。 */
  rounds: string | null;
  /** 會跟著下一則送出的題目（「接著問這一題」）；沒有就是 null。 */
  attached: ReactNode;
  /** 還在讀對話或題目：先留好 attached 兩行字的高度，讀到時不跳動。 */
  reserve: boolean;
  /** 對話裡（/chat/:id）：手機沒有底部導覽，自己讓出安全區域。 */
  inThread: boolean;
  /** 桌機的新對話：不黏在底部。 */
  inline: boolean;
  /** 按鈕的名稱；submitText 有給時畫面上也寫出來（查單字），沒有時是箭頭。 */
  submitLabel: string;
  submitText: string | null;
  submitDisabled: boolean;
  busy: boolean;
  onSubmit: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useStickyHeightVar(formRef, '--composer-h', { enabled: !inline, measure: reservedBelow });
  const enterSends = useMediaQuery(MQ.pointerFine);
  const length = [...text].length;
  const over = length > CHAT_LIMITS.messageMaxChars;
  const disabled = submitDisabled || over || text.trim() === '';

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // keyCode 229：Safari 在 compositionend 之後才送 keydown，isComposing 已經是 false。
    if (e.key !== 'Enter' || !enterSends || e.shiftKey || e.repeat || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!disabled) onSubmit();
  };

  return (
    <form
      ref={formRef}
      data-composer=""
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onSubmit();
      }}
      className={
        inline
          ? 'mb-6'
          : `sticky bottom-(--bottom-nav-h) z-10 -mx-4 border-t border-line bg-bg px-4 lg:bottom-0 lg:-mx-3 lg:px-3 lg:pt-2 lg:pb-4 ${!inThread ? 'pb-1.5' : 'pb-[max(0.375rem,env(safe-area-inset-bottom))]'}`
      }
    >
      {/* 「接著問這一題」和設定同一列：輸入區不會變高（手機 ≤ 120px） */}
      <div className={`flex items-center justify-between gap-3 ${attached || reserve ? 'min-h-13.5 pt-1.5 pb-1' : 'min-h-11'}`}>
        {attached}
        {settings}
        {(!attached || length > CHAT_LIMITS.messageMaxChars * 0.8) && (
          <p className="shrink-0 text-meta text-muted tabular-nums">
            {length > CHAT_LIMITS.messageMaxChars * 0.8 ? (
              <span id={`${id}-count`} className={over ? 'font-semibold text-bad' : undefined}>
                {length}／{CHAT_LIMITS.messageMaxChars} 字
              </span>
            ) : (
              rounds
            )}
          </p>
        )}
      </div>
      {/* 點框裡的空白也進到輸入框。 */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) inputRef.current?.focus();
        }}
        className={`flex cursor-text items-center gap-2 rounded-xl border bg-surface p-1 pl-4 focus-within:ring-1 ${over ? 'border-bad focus-within:ring-bad' : 'border-line-strong focus-within:border-fg focus-within:ring-fg'} lg:p-1.5 lg:pl-5`}
      >
        <label htmlFor={`${id}-text`} className="sr-only">
          輸入問題
        </label>
        <textarea
          ref={inputRef}
          id={`${id}-text`}
          rows={1}
          value={text}
          onChange={(e) => onText(e.currentTarget.value)}
          onKeyDown={onKeyDown}
          aria-describedby={over ? `${id}-count` : undefined}
          aria-invalid={over || undefined}
          placeholder={!inThread ? '輸入問題或英文單字' : '繼續問，或查一個單字'}
          className="block max-h-30 min-w-0 flex-1 resize-none bg-transparent py-1 text-base leading-6 [field-sizing:content] placeholder:text-muted focus-visible:outline-none lg:max-h-44"
        />
        {/* 按送出時不搶走輸入框的焦點（手機的鍵盤不會收起又打開）。 */}
        <button type="submit" disabled={disabled} aria-label={submitText === null ? submitLabel : undefined} onMouseDown={(e) => e.preventDefault()} className={btn('primary', submitText === null ? 'icon' : 'sm', `self-end ${submitText === null ? 'lg:size-11' : 'whitespace-nowrap lg:min-h-11'}`)}>
          {submitText ??
            (busy ? <LoaderCircle aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" /> : <ArrowUp aria-hidden="true" className="size-5.5" />)}
        </button>
      </div>
    </form>
  );
}
