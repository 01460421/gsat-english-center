/** 把這一輪的複習接成 SlotRunner 的一格一格；做完一筆就寫紀錄、記到哪裡。 */
import { scoreAttempt, tutorUnitKey, type TutorAttempt, type TutorUnitRef } from '@gsat/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { loadUnitMore } from '../../data/units';
import { closeRecall, closeReview, recordAnswers, resultOf } from '../tutor/actions';
import { SlotRunner, type Slot } from '../tutor/components/SlotRunner';
import { dayLabel, taiwanDay } from '../tutor/day';
import { freshCount, isDueNow, isSelfUnit, itemsForEntry, recallForCheck, reviewEntries, seenAtOf, UNIT_CHECK_ITEMS, type DueEntry } from '../tutor/review';
import { getOf, recordsNow } from '../tutor/store';
import type { Tally, UnitPart } from './today';

const stillDue = (e: DueEntry): boolean => isDueNow(recordsNow(), e.kind, e.key, taiwanDay());

/** 新題不足兩題：這次不會升級，先說。 */
const reviewOnly = (fresh: number): string => (fresh === 0 ? '這個單元的題你都做過了，這次只複習，不升級。' : '這個單元沒做過的題只剩 1 題，這次只複習，不升級。');

/** 要自己寫的單元，回想完下面寫的。 */
function AfterRecall({ unit }: { unit: TutorUnitRef }) {
  const [writing, setWriting] = useState<string | null>(null);
  const { subject, unit: code } = unit;
  useEffect(() => {
    let live = true;
    // 沒載到就不放這顆按鈕。
    loadUnitMore(subject, code).then(
      (m) => live && setWriting(m.writing),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [subject, code]);
  const today = taiwanDay();
  const next = reviewEntries(recordsNow(), today).find((e) => e.kind === 'unit' && e.key === tutorUnitKey(unit))?.due ?? null;
  return (
    <div className="space-y-2">
      <p>這個單元要自己寫，沒有自動批改{next !== null && next > today ? `；下次複習 ${dayLabel(next)}` : ''}。</p>
      {writing && (
        <Link to={writing} className={btn('secondary', 'md')}>
          去寫一題
        </Link>
      )}
    </div>
  );
}

export interface ReviewSessionProps {
  entries: readonly DueEntry[];
  nameOf: (e: DueEntry) => string;
  askAi: boolean;
  /** 前面已經做了幾題（重新整理回來）。 */
  offset?: number;
  /** 學生自己要先做的（還沒到期）：不因為沒到期就跳過。 */
  early?: boolean;
  focusFirst?: boolean;
  /** 最後一題的按鈕；後面還有基礎能力時不是「看結果」。 */
  lastLabel?: string | undefined;
  onMove?: (at: number) => void;
  /** 上次做到一半的單元確認；做了前面幾題、做完（null）時通知。 */
  part?: UnitPart | null;
  onPart?: (part: UnitPart | null) => void;
  onTally: (add: Tally) => void;
  onFinish: () => void;
}
export function ReviewSession({ entries, nameOf, askAi, offset = 0, early = false, focusFirst = false, lastLabel, onMove, part = null, onPart, onTally, onFinish }: ReviewSessionProps) {
  // 開始時就固定這一輪做哪些：做完一筆後到期清單會變。
  const [slots] = useState<Slot[]>(() =>
    entries.map((e) => {
      let fresh = 0;
      const isCheck = e.kind === 'unit';
      let before: UnitPart | null = isCheck && !early && part?.key === e.key ? part : null;
      const tallyOf = (a: TutorAttempt): Tally => ({ done: 1, alone: scoreAttempt(a) === 'pass' ? 1 : 0, recalled: 0, remembered: 0 });
      const slot: Slot = {
        key: `${e.kind} ${e.key}`,
        unit: e.unit,
        count: isCheck ? UNIT_CHECK_ITEMS - (before?.attempts.length ?? 0) : 1,
        note: () => `${nameOf(e)}・${isCheck ? '單元確認' : '上次沒做對'}`,
        notice: () => (isCheck && !early && fresh < UNIT_CHECK_ITEMS ? reviewOnly(fresh) : null),
        still: () => early || stillDue(e),
        pick: (u) => {
          // 接著上次的：同樣那幾題，新題的數目照當時算。題目更新過就整個重來。
          const same = before?.refs.flatMap((ref, i) => u.items.filter((x) => x.ref === ref && (before!.attempts[i]?.rev ?? x.rev) === x.rev)) ?? [];
          if (before && same.length === before.refs.length) {
            fresh = before.fresh;
            return same;
          }
          before = null;
          // 新題要在出題當時算：作答一寫進紀錄，剛做的就不是新題了。
          const [seenAt, today] = [seenAtOf(recordsNow(), e.unit), taiwanDay()];
          const items = itemsForEntry(e, u.items, seenAt, today);
          fresh = freshCount(items, seenAt, today);
          return items;
        },
        already: () => before?.attempts ?? [],
        onItem: (items, list) => {
          const [item, a] = [items[list.length - 1]!, list.at(-1)!];
          recordAnswers(e.unit, [resultOf(item, a)]);
          if (!early) onPart?.({ key: e.key, refs: items.map((x) => x.ref), fresh, attempts: list });
          onTally(tallyOf(a));
        },
        onDone: (items, list) => {
          closeReview(e, items, list, undefined, fresh, list.length - 1);
          if (isCheck) onPart?.(null);
          onTally(tallyOf(list.at(-1)!));
        },
      };
      if (!isCheck) return slot;
      return {
        ...slot,
        recall: {
          pick: (u) => {
            if (!isSelfUnit(u.items)) return null;
            fresh = UNIT_CHECK_ITEMS;
            return recallForCheck(getOf(recordsNow(), 'unit', e.key) ?? e.data, u.review.self_check.length, getOf(recordsNow(), 'lesson', e.key)?.forgot);
          },
          onDone: (shown, remembered, u) => {
            closeRecall(e.unit, shown, remembered, u.review.self_check.length);
            onTally({ done: 0, alone: 0, recalled: remembered.length, remembered: remembered.filter(Boolean).length });
          },
          after: () => <AfterRecall unit={e.unit} />,
        },
      };
    }),
  );
  return <SlotRunner slots={slots} askAi={askAi} offset={offset} focusFirst={focusFirst} {...(lastLabel !== undefined && { lastLabel })} onMove={onMove} onFinish={onFinish} />;
}
