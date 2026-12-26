/**
 * 「只重寫錯的題」：把沒做對的選擇題連同選文再練一次。題目、工具列、詳解都用各科原本的元件，這裡只換一份作答紀錄
 * （retryPersistence），所以不會動到卷子的成績，也不寫進單元複習：那些題交卷時已經記過了。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { AttemptContext, useAttemptSelector, useAttemptStore } from '../AttemptContext';
import { AttemptStore, createAttempt, type AttemptState } from '../attempt';
import { clearRetry, retryPersistence } from './redo';

function begin(paper: string, of: string, fresh: boolean): AttemptStore {
  if (fresh) clearRetry(paper);
  const persistence = retryPersistence(of);
  return new AttemptStore(persistence.load(paper) ?? createAttempt(paper, 'practice', null), true, persistence);
}

function Frame({ total, correct, onExit, onAgain, children }: { total: number; correct: (answers: AttemptState['answers']) => number; onExit: () => void; onAgain: () => void; children: ReactNode }) {
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const right = useAttemptSelector((s) => (s.submittedAt === null ? null : correct(s.answers)));
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 進來時、交卷時都從標題開始看。
  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [submitted]);
  return (
    <div className="space-y-6">
      <section aria-label="只重寫錯的題" className={`mt-4 ${calloutCls}`}>
        <h2 ref={headingRef} tabIndex={-1} className="text-section font-bold">
          只重寫錯的題（{total} 題）
        </h2>
        {right === null ? (
          <p className="mt-1 text-meta">這是練習，不會改到這份卷子的成績。</p>
        ) : (
          <p role="status" className="mt-1">
            重寫 {total} 題，做對 <strong className="tabular-nums">{right}</strong> 題。這份卷子的成績沒有變。
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onExit} className={btn(right === null ? 'secondary' : 'primary', 'sm')}>
            回到成績
          </button>
          {right !== null && (
            <button type="button" onClick={onAgain} className={btn('secondary', 'sm')}>
              這幾題再練一次
            </button>
          )}
        </div>
      </section>
      {children}
    </div>
  );
}

/** correct：這幾題做對幾題。children 是各科的工具列與題目，讀到的是這裡的作答紀錄。 */
export function RetrySession({ paper, total, correct, onExit, children }: { paper: string; total: number; correct: (answers: AttemptState['answers']) => number; onExit: () => void; children: ReactNode }) {
  // 外面那一層是卷子交過卷的那一次：錯的題是從它挑的。
  const of = useAttemptStore().getState().startedAt;
  const [{ store, round }, setSession] = useState(() => ({ store: begin(paper, of, false), round: 0 }));
  return (
    <AttemptContext value={store}>
      <Frame key={round} total={total} correct={correct} onExit={onExit} onAgain={() => setSession((s) => ({ store: begin(paper, of, true), round: s.round + 1 }))}>
        {children}
      </Frame>
    </AttemptContext>
  );
}
