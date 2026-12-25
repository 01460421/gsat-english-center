/** 還在複習的題（docs/design/one-study.md §5.1）：從家教的複習頁搬來。只有學生自己能移除。單元頁自己有一塊（features/review/UnitMisses.tsx）。 */
import { TUTOR_REVIEW_DONE, TUTOR_SUBJECTS, type TutorCatalog, type TutorItem, type TutorRef, type TutorUnitRef } from '@gsat/shared';
import { useEffect, useRef, useState } from 'react';
import { btn } from '../../components/ui/buttons';
import { Section } from '../../components/ui/Card';
import { loadUnitItems } from '../../data/units';
import { entryOfRef } from '../tutor/catalog';
import { dayLabel, taiwanDay } from '../tutor/day';
import { findItem } from '../tutor/pick';
import { reviewEntries, type DueEntry } from '../tutor/review';
import { prefsOf, removeRecord, useRecords } from '../tutor/store';
import { examOf, inExam } from './examDate';
import { ItemLine } from './ItemLine';

/** 「數學A・指數與對數」；目錄裡沒有的只寫科目。 */
export function unitLabel(catalog: TutorCatalog, unit: TutorUnitRef, track: 'ma' | 'mb' | null): string {
  const hit = entryOfRef(catalog, unit, track);
  return hit ? `${TUTOR_SUBJECTS[hit.subject].label}・${hit.unit.name}` : TUTOR_SUBJECTS[unit.subject].label;
}

/** 題目開頭：同一個單元的好幾題才分得出來。讀不到就不顯示，不擋移除。 */
function MissStem({ unit, itemRef }: { unit: TutorUnitRef; itemRef: TutorRef }) {
  const [item, setItem] = useState<TutorItem | null>(null);
  const { subject, unit: code } = unit;
  useEffect(() => {
    let live = true;
    loadUnitItems({ subject, unit: code }).then(
      (items) => {
        if (live) setItem(findItem(items, itemRef));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [subject, code, itemRef]);
  return item && <ItemLine passage={item.passage} stem={item.stem} />;
}

const FIRST = 5;
export function MissList({ catalog }: { catalog: TutorCatalog }) {
  const map = useRecords();
  const [all, setAll] = useState(false);
  const box = useRef<HTMLUListElement>(null);
  const today = taiwanDay();
  const track = prefsOf(map).math_track;
  const exam = inExam(examOf(prefsOf(map), today), today);
  // 日期和上面那一輪用同一個算法（effectiveDue）：考前會提早，考試那幾天不排。
  const when = (e: DueEntry): string => (exam ? '考完再複習' : e.due === null ? '考前不再排' : e.due <= today ? '今天複習' : dayLabel(e.due));
  const list = reviewEntries(map, today)
    .filter((e) => e.kind === 'item' && e.stage < TUTOR_REVIEW_DONE)
    .sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  if (list.length === 0) return null;
  const shown = all ? list : list.slice(0, FIRST);
  // 按下去的那一列會不見：焦點移到下一列，鍵盤才不會掉回頁首。
  const remove = (key: string, at: number) => {
    removeRecord('item', key);
    requestAnimationFrame(() => {
      const buttons = box.current?.querySelectorAll('button');
      buttons?.[Math.min(at, buttons.length - 1)]?.focus();
    });
  };
  return (
    <Section title="還在複習的題" note="第一次出原題，之後換同一種能力的新題。四次都過就不再出現。">
      <ul ref={box} className="divide-y divide-line">
        {shown.map((r, i) => {
          const name = unitLabel(catalog, r.unit, track);
          return (
            <li key={r.key} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block text-meta font-semibold">{name}</span>
                <MissStem unit={r.unit} itemRef={r.key as TutorRef} />
                <span className="block text-meta text-muted">
                  {when(r)}・已過 {r.stage}／{TUTOR_REVIEW_DONE} 次
                </span>
              </span>
              <button type="button" onClick={() => remove(r.key, i)} aria-label={`移除這一題：${name}`} className={btn('danger-ghost', 'sm', 'shrink-0')}>
                移除
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className={btn('link', 'md')}>
          看全部 {list.length} 題
        </button>
      )}
    </Section>
  );
}
