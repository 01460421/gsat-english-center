/** 清除作答（數學、社會的卷子頁共用）：先在原地確認一次，焦點在「取消」（連按 Enter 不會清掉）。 */
import { useEffect, useRef, useState } from 'react';
import { btn } from '../../../components/ui/buttons';

export function ClearControl({ onClear, label = '清除作答紀錄', question = '確定要清除這份卷子的作答與計時嗎？', verb = '清除' }: { onClear: () => void; label?: string; question?: string; /** 確認的按鈕寫「確定…」。 */ verb?: string }) {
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
      <button ref={triggerRef} type="button" onClick={() => setConfirming(true)} className={btn('link', 'sm')}>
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
      aria-label={`確認${verb}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
      }}
      className="inline-flex flex-wrap items-center gap-2 text-meta"
    >
      <span>{question}</span>
      <button ref={cancelRef} type="button" onClick={cancel} className={btn('secondary', 'sm')}>
        取消
      </button>
      <button type="button" onClick={onClear} className={btn('danger', 'sm')}>
        確定{verb}
      </button>
    </span>
  );
}
