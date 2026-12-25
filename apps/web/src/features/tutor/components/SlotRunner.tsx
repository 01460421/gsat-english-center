/**
 * 一題接一題（今天的複習、混合練習、幫我挑、上課前的暖身共用）：每一格先載單元檔再挑題，
 * 讀不到的那一格可以跳過，紀錄不動。挑題只在那一格出現時算一次，作答後紀錄變了也不會換題。
 */
import type { TutorAttempt, TutorItem, TutorUnitRef } from '@gsat/shared';
import { use, useEffect, useRef, useState, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { loadTutorUnit, type TutorUnitData } from '../../../data/units';
import { LoadBoundary } from './Boundary';
import { Recall } from './Recall';
import { TutorCard, type CardMode } from './TutorCard';

/** 沒有自動批改題的單元：改成回想複習檔的幾題。 */
export interface RecallSlot {
  /** self_check 的第幾題；null 表示這個單元有題目，照一般的出。 */
  pick: (unit: TutorUnitData) => number[] | null;
  onDone: (shown: readonly number[], remembered: readonly boolean[], unit: TutorUnitData) => void;
  /** 回想完下面寫的（下次複習哪一天、去寫一題）。 */
  after: () => ReactNode;
}
export interface Slot {
  key: string;
  unit: TutorUnitRef;
  /** 大概幾題（沒給是 1）；載入後照實際的算。 */
  count?: number;
  pick: (unit: TutorUnitData) => TutorItem[];
  onDone: (items: TutorItem[], attempts: TutorAttempt[], unit: TutorUnitData) => void;
  /** 這一格還有下一題時，每答一題就呼叫：先記下來，中途停下也不會白做。最後一題只呼叫 onDone。 */
  onItem?: (items: TutorItem[], attempts: TutorAttempt[]) => void;
  /** 上次做到一半的這一格，前面幾題的作答（挑好題才問）：從下一題接著做。 */
  already?: () => readonly TutorAttempt[];
  /** 標題旁的一行；answered：答完之後（混合練習這時才公布單元）。 */
  note?: (answered: boolean) => string | null;
  /** 題目上面的一行說明，挑好題才問。 */
  notice?: () => string | null;
  recall?: RecallSlot;
  /** 輪到這一格時還要不要做：別的分頁做過就跳過。 */
  still?: () => boolean;
}

export interface SlotRunnerProps {
  slots: readonly Slot[];
  mode?: CardMode;
  lastLabel?: string;
  askAi?: boolean;
  /** 重新整理回來時，前面已經做了幾題。 */
  offset?: number;
  /** 一出現就把焦點放到第一題：按「開始」進來時那顆按鈕會消失。 */
  focusFirst?: boolean;
  /** 換到第幾格；等於格數就是做完了。 */
  onMove?: (at: number) => void;
  onFinish: () => void;
}
export function SlotRunner({ slots, mode = 'practice', lastLabel = '看結果', askAi = false, offset = 0, focusFirst = false, onMove, onFinish }: SlotRunnerProps) {
  const [at, setAt] = useState(0);
  const [counts, setCounts] = useState<readonly number[]>(() => slots.map((s) => s.count ?? 1));
  const total = offset + counts.reduce((n, c) => n + c, 0);
  const before = offset + counts.slice(0, at).reduce((n, c) => n + c, 0);
  const slot = slots[at];
  const following = slots[at + 1];
  // 先載下一格：換題時不用等。
  useEffect(() => {
    if (following) loadTutorUnit(following.unit).catch(() => undefined);
  }, [following]);
  const forward = () => {
    const next = slots.findIndex((s, i) => i > at && s.still?.() !== false);
    const to = next < 0 ? slots.length : next;
    onMove?.(to);
    if (next < 0) return onFinish();
    // 跳過的不算在題數裡。
    if (next > at + 1) setCounts((c) => c.map((x, i) => (i > at && i < next ? 0 : x)));
    setAt(next);
  };
  if (!slot) return null;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-meta text-muted tabular-nums">共 {total} 題</span>
        <ProgressBar value={before} max={total} className="max-w-48" />
      </div>
      <LoadBoundary key={slot.key} skip={{ label: following ? '先跳過這一題' : '先到這裡', onClick: forward }}>
        <SlotBody slot={slot} mode={mode} askAi={askAi} focus={focusFirst || at > 0} last={!following} lastLabel={lastLabel} before={before} onCount={(n) => setCounts((c) => (c[at] === n ? c : c.map((x, i) => (i === at ? n : x))))} onNext={forward} />
      </LoadBoundary>
    </div>
  );
}

interface BodyProps {
  slot: Slot;
  mode: CardMode;
  askAi: boolean;
  focus: boolean;
  last: boolean;
  lastLabel: string;
  before: number;
  onCount: (n: number) => void;
  onNext: () => void;
}
function SlotBody(props: BodyProps) {
  const { slot, last, lastLabel, focus, onCount, onNext } = props;
  const unit = use(loadTutorUnit(slot.unit));
  const [recall] = useState(() => slot.recall?.pick(unit)?.filter((i) => unit.review.self_check[i]) ?? null);
  const [items] = useState(() => (recall ? [] : slot.pick(unit)));
  // 題庫不夠時實際的題數會比預估少。沒有題目的那一格仍然算一題，題號才不會倒退。
  const [already] = useState(() => (recall ? [] : (slot.already?.() ?? [])));
  const n = Math.max(1, recall ? recall.length : items.length - already.length);
  const report = useRef(onCount);
  useEffect(() => report.current(n), [n]);
  const nextLabel = last ? lastLabel : '下一題';
  if (recall && recall.length > 0) return <RecallBody unit={unit} shown={recall} slot={slot} recall={slot.recall!} focus={focus} nextLabel={nextLabel} onNext={onNext} />;
  if (items.length === 0) {
    return (
      <div className="space-y-3">
        <p>這個單元現在沒有可以換的題，這一題先留著。</p>
        <button type="button" onClick={onNext} className={btn('primary', 'lg')}>
          {nextLabel}
        </button>
      </div>
    );
  }
  return <ItemsBody {...props} unit={unit} items={items} already={already} nextLabel={nextLabel} />;
}

function ItemsBody({ slot, mode, askAi, focus, before, onNext, unit, items, already, nextLabel }: BodyProps & { unit: TutorUnitData; items: TutorItem[]; already: readonly TutorAttempt[]; nextLabel: string }) {
  const [i, setI] = useState(already.length);
  const [answered, setAnswered] = useState(false);
  const attempts = useRef<TutorAttempt[]>([...already]);
  const [notice] = useState(() => slot.notice?.() ?? null);
  const item = items[i]!;
  const more = i + 1 < items.length;
  return (
    <>
      {notice && <p className="mb-3 text-meta text-muted">{notice}</p>}
      <TutorCard
        key={`${item.ref} ${i}`}
        item={item}
        mode={mode}
        title={`第 ${before + i - already.length + 1} 題`}
        note={slot.note?.(answered) ?? null}
        review={unit.review}
        focus={focus || i > already.length}
        askAi={askAi}
        onDone={(a) => {
          attempts.current = [...attempts.current, a];
          setAnswered(true);
          if (more) slot.onItem?.(items, attempts.current);
          else slot.onDone(items, attempts.current, unit);
        }}
        next={{
          label: more ? '下一題' : nextLabel,
          onClick: () => {
            if (!more) return onNext();
            setAnswered(false);
            setI(i + 1);
          },
        }}
      />
    </>
  );
}

function RecallBody({ unit, shown, slot, recall, focus, nextLabel, onNext }: { unit: TutorUnitData; shown: readonly number[]; slot: Slot; recall: RecallSlot; focus: boolean; nextLabel: string; onNext: () => void }) {
  const [remembered, setRemembered] = useState<readonly boolean[] | null>(null);
  const [notice] = useState(() => slot.notice?.() ?? null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (remembered) headingRef.current?.focus();
  }, [remembered]);
  if (!remembered) {
    return (
      <>
        {notice && <p className="mb-3 text-meta text-muted">{notice}</p>}
        <Recall
          questions={shown.map((i) => unit.review.self_check[i]!)}
          focus={focus}
          note={slot.note?.(false) ?? null}
          onDone={(list) => {
            recall.onDone(shown, list, unit);
            setRemembered(list);
          }}
        />
      </>
    );
  }
  const yes = remembered.filter(Boolean).length;
  return (
    <div className="space-y-4">
      <h2 ref={headingRef} tabIndex={-1} className="text-section font-bold outline-none">
        {yes === remembered.length ? `${yes} 題都記得` : `記得 ${yes} 題，不記得 ${remembered.length - yes} 題`}
      </h2>
      {recall.after()}
      <button type="button" onClick={onNext} className={btn('primary', 'lg')}>
        {nextLabel}
      </button>
    </div>
  );
}
