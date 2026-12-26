/** 五科共用：交卷結果標題列的「再寫一次」、較早的成績、列表那一列的次數與下一步、開始畫面的上次成績。 */
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { Disclosure } from '../../../components/ui/Disclosure';
import { ClearControl } from '../../math/components/ClearControl';
import { formatDuration } from '../labels';
import { RedoLabel } from './RedoLabel';
import { PER_PAPER, forgetAttempts, usePastAttempts, type Finished, type PastAttempt } from './history';

const fmt = (n: number): string => String(Math.round(n * 100) / 100);
const scoreText = (a: Pick<PastAttempt, 'earned' | 'max'>): string => `${fmt(a.earned)}／${fmt(a.max)}`;
/** 台灣時間的「12/25」；不是今年的加年份。 */
export function shortDate(iso: string, now = new Date()): string {
  const parts = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(d).map((p) => [p.type, p.value]));
  const d = parts(new Date(iso));
  return `${d['year'] === parts(now)['year'] ? '' : `${d['year']}/`}${d['month']}/${d['day']}`;
}
/** 滿分不一樣（題目資料改過）就不比。 */
export function changeText(now: Pick<PastAttempt, 'earned' | 'max'>, before: Pick<PastAttempt, 'earned' | 'max'> | undefined, than: string): string | null {
  if (!before || before.max !== now.max) return null;
  const d = Math.round((now.earned - before.earned) * 100) / 100;
  return d === 0 ? `和${than}同分` : `比${than}${d > 0 ? '多' : '少'} ${fmt(Math.abs(d))} 分`;
}

export interface Redo {
  /** 卷子代號。 */
  paper: string;
  /** 畫面上這一次開始作答的時間（這一次的代號）。 */
  start: string;
  finished: Finished;
  /** 有沒有打的字或自評：再寫一次會清掉，要先問過。 */
  hasOwnWork: () => boolean;
  /** 留下成績、回到開始畫面；存不下成績時什麼都不動，回傳 false。 */
  onRedo: () => boolean;
  /** 打開「只重寫錯的題」。 */
  onRetry: () => void;
}

/** 按之前就看得到什麼會留、什麼會清。 */
export const REDO_NOTE = '再寫一次時，成績會留著，作答會清空。';

/** 「再寫一次」。只有選擇題的作答直接重新開始；有打的字或自評，先在下面問一次。存不下成績時也在下面寫明。 */
export function RedoButton({ redo, variant = 'primary', children }: { redo: Pick<Redo, 'hasOwnWork' | 'onRedo'>; variant?: 'primary' | 'secondary'; children: (button: ReactNode, below: ReactNode) => ReactNode }) {
  const [state, setState] = useState<'idle' | 'asking' | 'full'>('idle');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const questionId = useId();
  useEffect(() => {
    if (state === 'asking') cancelRef.current?.focus();
  }, [state]);
  const run = () => {
    if (!redo.onRedo()) setState('full');
  };
  const cancel = () => {
    setState('idle');
    buttonRef.current?.focus();
  };
  const button = (
    <button ref={buttonRef} type="button" onClick={() => (redo.hasOwnWork() ? setState('asking') : run())} className={btn(variant, 'sm')}>
      <RedoLabel />
    </button>
  );
  const asking = state === 'asking' && (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
      }}
      className="mt-2 rounded-control bg-bad-soft p-3 text-meta"
    >
      <p id={questionId} className="font-medium">
        這次打的字和自評會一起清掉，無法復原。成績會留著。確定要再寫一次嗎？
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button ref={cancelRef} type="button" onClick={cancel} className={btn('secondary', 'sm')}>
          取消
        </button>
        <button type="button" onClick={run} className={btn('danger', 'sm')}>
          清掉並再寫一次
        </button>
      </div>
    </div>
  );
  const error = state === 'full' && (
    <Alert tone="error" role="alert" className="mt-2">
      這個瀏覽器存不下這次的成績（空間滿了，或停用了網站資料），所以還沒有重新開始，作答與成績都在。不需要留成績的話，可以用下面的「清除作答，重新開始」。
    </Alert>
  );
  return children(button, asking || error);
}

/** 「交卷結果」標題列：不用往下捲就看得到「再寫一次」。 */
export function ResultHeading({ id, headingRef, redo }: { id: string; headingRef: RefObject<HTMLHeadingElement | null>; redo: Redo }) {
  const wrong = redo.finished.wrong.length;
  return (
    <RedoButton redo={redo}>
      {(button, below) => (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id={id} ref={headingRef} tabIndex={-1} className="text-section font-bold">
              交卷結果
            </h2>
            {button}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4">
            <p className="text-meta text-muted">{REDO_NOTE}</p>
            {wrong > 0 && (
              <button type="button" onClick={redo.onRetry} className={btn('link', 'sm')}>
                只重寫錯的題（{wrong} 題）
              </button>
            )}
          </div>
          {below}
        </>
      )}
    </RedoButton>
  );
}

const SHOWN = 3;
function AttemptRow({ entry, before }: { entry: PastAttempt; before: PastAttempt | undefined }) {
  const change = changeText(entry, before, '前一次');
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2 text-meta tabular-nums">
      <time dateTime={entry.at} className="w-20">
        {shortDate(entry.at)}
      </time>
      <span className="font-semibold">{scoreText(entry)}</span>
      <span className="text-muted">
        {entry.mode === 'exam' ? '考試模式' : '練習模式'}・用時 {formatDuration(entry.sec)}
        {change && `・${change}`}
      </span>
    </li>
  );
}

/** 較早的成績：沒有就不顯示；剛刪掉時留一行字，焦點不會掉回頁首。 */
export function EarlierAttempts({ redo: { paper, start, finished } }: { redo: Pick<Redo, 'paper' | 'start' | 'finished'> }) {
  const past = usePastAttempts(paper, start);
  const titleId = useId();
  const [deleted, setDeleted] = useState(false);
  const deletedRef = useRef<HTMLParagraphElement>(null);
  const gone = deleted && past.length === 0;
  useEffect(() => {
    if (gone) deletedRef.current?.focus();
  }, [gone]);
  if (gone) {
    return (
      <p ref={deletedRef} role="status" tabIndex={-1} className="mt-5 text-meta">
        已刪除較早的成績。
      </p>
    );
  }
  if (past.length === 0) return null;
  const rows = past.map((entry, i) => <AttemptRow key={entry.start} entry={entry} before={past[i - 1]} />).reverse();
  const change = changeText(finished, past.at(-1), '上次');
  return (
    <section aria-labelledby={titleId} className="mt-5">
      <h3 id={titleId} className="text-card font-bold">
        較早的成績
      </h3>
      {change && <p className="text-meta">這次{change}。</p>}
      <ul className="mt-1 divide-y divide-line border-y border-line">{rows.slice(0, SHOWN)}</ul>
      {rows.length > SHOWN && (
        <Disclosure variant="inline" summary={`更早的 ${rows.length - SHOWN} 次`} className="text-meta">
          <ul className="divide-y divide-line border-y border-line">{rows.slice(SHOWN)}</ul>
        </Disclosure>
      )}
      {past.length >= PER_PAPER && <p className="mt-1 text-meta text-muted">每份卷子只留最近 {PER_PAPER} 次。</p>}
      <div className="mt-1">
        <ClearControl onClear={() => setDeleted(forgetAttempts(paper, start))} verb="刪除" label="刪除較早的成績" question={`確定要刪除較早的 ${past.length} 次成績嗎？這次的成績會留著，刪除後無法復原。`} />
      </div>
    </section>
  );
}

/** 「清除作答，重新開始」會連較早的成績一起刪，確認時寫明。 */
export function useClearWarning(redo: Pick<Redo, 'paper' | 'start'> | null): string {
  const n = usePastAttempts(redo?.paper ?? '', redo?.start).length;
  return n > 0 ? `較早的 ${n} 次成績也會一起刪除。` : '';
}

/** 開始畫面：上一次的成績。 */
export function LastScore({ paper }: { paper: string }) {
  const last = usePastAttempts(paper).at(-1);
  if (!last) return null;
  return (
    <p className="text-meta">
      上次（{shortDate(last.at)}）的成績 <strong className="tabular-nums">{scoreText(last)}</strong> 還留著，寫完會列出和這次差幾分。
    </p>
  );
}

/**
 * 列表那一列右邊的狀態。children 是各科原本的「已交卷・78／100」「作答中・…」（還沒開始是 null）；
 * 下面加一行：交過卷的寫次數與可以做什麼，正在重寫或還沒重寫的寫上次的分數。
 */
export function RowStatus({ paper, submitted, children, align = 'end' }: { paper: string; submitted: boolean; children: ReactNode; align?: 'start' | 'end' }) {
  const past = usePastAttempts(paper);
  const last = past.at(-1);
  if (!submitted && !last) return children;
  // 每份只留 PER_PAPER 次，滿了就不知道確切的次數。
  const count = past.length >= PER_PAPER ? `${PER_PAPER} 次以上` : `${past.length + (submitted ? 1 : 0)} 次`;
  return (
    <span className={`flex flex-col max-[359px]:max-w-28 ${align === 'end' ? 'items-end text-right' : 'items-start'}`}>
      {children}
      {!submitted && last && (
        <span className="text-meta">
          <span className="inline-block">上次 {scoreText(last)}・</span>
          <span className="inline-block">寫過 {count}</span>
        </span>
      )}
      {submitted && (
        <span className="text-meta">
          {last && <span className="inline-block">寫過 {count}・</span>}
          <span className="inline-block text-primary underline">看檢討或再寫</span>
        </span>
      )}
    </span>
  );
}
