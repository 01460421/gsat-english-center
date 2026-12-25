/** 想一想：先在心裡回答，再看答案，自己選記得或不記得。上課最後的三題與沒有自動批改題的單元確認共用。 */
import type { TutorUnitReview } from '@gsat/shared';
import { useEffect, useRef, useState } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { InlineText, TutorText } from './TutorText';

export function Recall({ questions, focus = false, note = null, onDone }: { questions: ReadonlyArray<TutorUnitReview['self_check'][number]>; focus?: boolean; note?: string | null; onDone: (remembered: boolean[]) => void }) {
  const [marks, setMarks] = useState<readonly boolean[]>([]);
  const [open, setOpen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) headingRef.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (open) answerRef.current?.focus();
  }, [open]);
  const q = questions[marks.length];
  if (!q) return null;
  const mark = (remembered: boolean) => {
    const next = [...marks, remembered];
    if (next.length >= questions.length) return onDone(next);
    setMarks(next);
    setOpen(false);
    headingRef.current?.focus();
  };
  return (
    <div className="space-y-5" data-testid="recall">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 ref={headingRef} tabIndex={-1} className="text-section font-bold outline-none">
          想一想（{marks.length + 1}／{questions.length}）
        </h2>
        {note && <span className="min-w-0 text-meta text-muted">{note}</span>}
      </div>
      <div className="text-lg leading-relaxed">
        <TutorText text={q.q} />
      </div>
      {open ? (
        <>
          <div ref={answerRef} tabIndex={-1} className={`${calloutCls} outline-none`}>
            <p className="font-bold">
              <InlineText text={q.a} />
            </p>
            <TutorText text={q.why} className="mt-1" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => mark(true)} className={btn('primary', 'lg')}>
              記得
            </button>
            <button type="button" onClick={() => mark(false)} className={btn('secondary', 'lg')}>
              不記得
            </button>
          </div>
        </>
      ) : (
        <div>
          <p className="mb-3 text-muted">先在心裡回答，再看答案。</p>
          <button type="button" onClick={() => setOpen(true)} className={btn('primary', 'lg')}>
            看答案
          </button>
        </div>
      )}
    </div>
  );
}
