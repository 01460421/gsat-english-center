/** 原文與題目：桌機左右對照（SplitView），手機原文只放一次、作答時下面一直有「看原文」，打開面板對照，關掉回到原本的位置。 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sheet } from '../../components/ui/Sheet';
import { useIsDesktop } from '../../lib/media';
import { PassageButton } from '../exams/components/PassageButton';
import { SplitView } from '../exams/components/SplitView';

export function PassageBeside({ label, passage, children }: { label: string; passage: ReactNode; children: ReactNode }) {
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  /** 面板上次捲到哪裡：看完一題再打開，接著看。 */
  const saved = useRef(0);
  const shown = open && !desktop;
  // Dialog 打開時先把內容捲回最上面（它的 effect 先跑），這裡再捲到上次的地方。
  useEffect(() => {
    const scroller = body.current?.parentElement;
    if (shown && scroller) scroller.scrollTop = saved.current;
  }, [shown]);
  const close = () => {
    saved.current = body.current?.parentElement?.scrollTop ?? 0;
    setOpen(false);
  };
  return (
    <div className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      {/* pl-px：左欄自己捲動，貼邊的圖框不會被切掉一條線。 */}
      <SplitView passage={<div className="pl-px"><p className="mb-2 text-meta font-semibold text-muted">{label}</p>{passage}</div>}>
        <div className="space-y-6">{children}</div>
        <PassageButton onClick={() => setOpen(true)} label="看原文" />
      </SplitView>
      <Sheet open={shown} onClose={close} title={label} size="lg">
        {shown && <div ref={body}>{passage}</div>}
      </Sheet>
    </div>
  );
}
