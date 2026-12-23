/** 清除作答（數學、社會的卷子頁共用）：先在原地確認一次，焦點在「取消」（連按 Enter 不會清掉）。 */
import { useEffect, useRef, useState } from 'react';

export function ClearControl({ onClear, label = '清除作答紀錄', question = '確定要清除這份卷子的作答與計時嗎？' }: { onClear: () => void; label?: string; question?: string }) {
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (restore.current) triggerRef.current?.focus();
    restore.current = false;
  }, [confirming]);
  if (!confirming) {
    return (
      <button ref={triggerRef} type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2">
        {label}
      </button>
    );
  }
  const cancel = () => {
    restore.current = true;
    setConfirming(false);
  };
  return (
    <span
      role="group"
      aria-label="確認清除"
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
      }}
      className="inline-flex flex-wrap items-center gap-2 text-sm"
    >
      <span>{question}</span>
      <button ref={cancelRef} type="button" onClick={cancel} className="min-h-11 rounded-full border border-line px-4 py-1">
        取消
      </button>
      <button type="button" onClick={onClear} className="min-h-11 rounded-full bg-bad px-4 py-1 font-semibold text-on-primary">
        確定清除
      </button>
    </span>
  );
}
