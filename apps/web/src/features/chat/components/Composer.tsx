/**
 * 輸入框（docs/design/chat.md §3、§7）：黏在對話底部，手機在底部導覽與安全區域上方；輸入框加一列按鈕，手機不超過 120px。
 * 滑鼠鍵盤的裝置 Enter 送出、Shift＋Enter 換行；觸控裝置的 Enter 換行。中文輸入法選字中的 Enter 不送出。
 */
import { CHAT_LIMITS, CHAT_MODES, type ChatMode } from '@gsat/shared';
import { Send } from 'lucide-react';
import { useId, useRef, type KeyboardEvent, type RefObject } from 'react';
import { btn } from '../../../components/ui/buttons';
import { useStickyHeightVar } from '../../../components/desktop/scroll';
import { textareaBaseCls } from '../../../components/ui/fields';
import { ChoiceChip } from '../../../components/ui/Tabs';
import { MQ, useMediaQuery } from '../../../lib/media';

const MODE_LABELS: Record<ChatMode, string> = { guide: '引導', explain: '直接講解' };

/** 輸入區上緣到視窗底部的距離（高度＋sticky 的 bottom），再留一點空間給焦點框。 */
const reservedBelow = (el: HTMLElement) => el.getBoundingClientRect().height + (parseFloat(getComputedStyle(el).bottom) || 0) + 8;

export function Composer({
  text,
  onText,
  mode,
  onMode,
  submitLabel,
  submitDisabled,
  onSubmit,
  inputRef,
}: {
  text: string;
  onText: (text: string) => void;
  mode: ChatMode;
  onMode: (mode: ChatMode) => void;
  submitLabel: string;
  submitDisabled: boolean;
  onSubmit: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  useStickyHeightVar(formRef, '--composer-h', { enabled: true, measure: reservedBelow });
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
      className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 space-y-1.5 border-t border-line bg-bg px-4 py-2 lg:bottom-0 lg:mx-0 lg:px-0"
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
        placeholder="例如：affect 是什麼意思"
        className={`${textareaBaseCls} max-h-28 resize-none! lg:max-h-40 border-line-strong [field-sizing:content]`}
      />
      <div className="flex items-center gap-2">
        <div role="radiogroup" aria-label="回答方式" className="flex gap-2">
          {CHAT_MODES.map((m) => (
            <ChoiceChip key={m} name={`${id}-mode`} value={m} checked={mode === m} onChange={() => onMode(m)}>
              {MODE_LABELS[m]}
            </ChoiceChip>
          ))}
        </div>
        <button type="submit" disabled={disabled} className={btn('primary', 'sm', 'ml-auto whitespace-nowrap')}>
          <Send aria-hidden="true" className="hidden size-4 sm:block" />
          {submitLabel}
        </button>
      </div>
      {length > CHAT_LIMITS.messageMaxChars * 0.8 && (
        <p id={`${id}-count`} className={`text-xs tabular-nums ${over ? 'font-semibold text-bad' : 'text-muted'}`}>
          {length}／{CHAT_LIMITS.messageMaxChars} 字
        </p>
      )}
    </form>
  );
}
