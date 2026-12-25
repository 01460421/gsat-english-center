/**
 * 你在這個單元錯的題（docs/design/one-study.md §1.4 第 7 點）：練習題讀錯題紀錄，歷屆題讀 note.exam。
 * 兩段都只有學生自己能移除；題目讀不到、或題庫換過了，照樣移除得掉。
 */
import type { ExamKey } from '@gsat/shared';
import { useEffect, useRef, useState } from 'react';
import { fromUnit } from '../study/BackToUnit';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { rowsGroupCls } from '../../components/ui/Card';
import { loadUnitBank, type UnitBank, type UnitMore } from '../../data/units';
import { examOfKey } from '../study/examKey';
import { ItemLine } from '../study/ItemLine';
import { practicePath } from '../tutor/paths';
import { byRefs } from './pick';
import { clearExamMiss, dayLabel, removeMiss, today, unitExamMisses, unitMisses, useRecords, type Miss } from './store';

const SHOWN = 5;

/** 題庫只有真的有錯題時才載。載入中 undefined，讀不到 null。 */
function useBank(unitRef: string): UnitBank | null | undefined {
  const [bank, setBank] = useState<UnitBank | null>();
  useEffect(() => {
    let live = true;
    loadUnitBank(unitRef).then((b) => live && setBank(b), () => live && setBank(null));
    return () => {
      live = false;
    };
  }, [unitRef]);
  return bank;
}

/** 按下去的那一列會消失：焦點接到這一段，讀屏與鍵盤才不會掉到頁面最上面。 */
function useList<T>(list: readonly T[]) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const more = list.length > SHOWN && !all && (
    <button type="button" onClick={() => setAll(true)} className={btn('link', 'sm')}>
      看全部 {list.length} 題
    </button>
  );
  return { box, shown: all ? list : list.slice(0, SHOWN), more, focus: () => {
    box.current?.focus({ preventScroll: true });
    // 移除的是最後一題：整塊會消失，焦點接到下一塊的標題。
    requestAnimationFrame(() => {
      if (!box.current) document.querySelector<HTMLElement>('#exams > summary')?.focus({ preventScroll: true });
    });
  } };
}

function dueText(m: Miss, day: string): string {
  if (m.due === null) return '考前不再排';
  return m.due <= day ? '今天會再出現' : `下次 ${dayLabel(m.due, day)}`;
}

function ItemMisses({ unitRef, subject, code, misses }: { unitRef: string; subject: string; code: string; misses: readonly Miss[] }) {
  const bank = useBank(unitRef);
  const { box, shown, more, focus } = useList(misses);
  const day = today();
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={`練習題 ${misses.length} 題`} className="outline-none">
      <p className={rowsGroupCls}>練習題</p>
      <ul className="divide-y divide-line">
        {shown.map((m, i) => {
          const [hit] = bank ? byRefs(bank, [m.ref]) : [];
          const gone = bank !== undefined && bank !== null && !hit;
          return (
            <li key={m.ref} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
              <div className="min-w-0 flex-1 basis-60">
                {hit ? <ItemLine passage={hit.group.stem} stem={hit.item.stem} /> : <p>{gone ? '這題換過了，複習時會出同類的題' : bank === null ? '題目現在讀不到' : '題目載入中…'}</p>}
                <p className="text-meta text-muted">{dueText(m, day)}</p>
              </div>
              <div className="flex shrink-0">
                {!gone && (
                  <Link to={practicePath(subject, code, `mistakes=1&item=${encodeURIComponent(m.ref)}`)} state={{ focus: true, fresh: true }} aria-label={`重做第 ${i + 1} 題`} className={btn('ghost', 'sm')}>
                    重做
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    removeMiss(m.ref);
                    focus();
                  }}
                  aria-label={`移除第 ${i + 1} 題`}
                  className={btn('danger-ghost', 'sm')}
                >
                  移除
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {more}
    </div>
  );
}

function ExamMisses({ keys, page, more: unitMore }: { keys: readonly ExamKey[]; page: string; more: UnitMore }) {
  const { box, shown, more, focus } = useList(keys);
  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={`歷屆題 ${keys.length} 題`} className="outline-none">
      <p className={rowsGroupCls}>歷屆題</p>
      <ul className="divide-y divide-line">
        {shown.map((key) => {
          const exam = unitMore.exams.find((e) => e.key === key) ?? examOfKey(key);
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
              {exam ? (
                <Link to={fromUnit(exam.to, page)} className="inline-flex min-h-11 min-w-0 items-center font-medium underline decoration-1 hover:decoration-2">
                  {exam.label}
                </Link>
              ) : (
                <span className="py-2.5">{key}</span>
              )}
              <button
                type="button"
                onClick={() => {
                  clearExamMiss(key);
                  focus();
                }}
                aria-label={`已經會了：${exam?.label ?? key}`}
                className={btn('ghost', 'sm')}
              >
                已經會了
              </button>
            </li>
          );
        })}
      </ul>
      {more}
      <p className="mt-2 text-meta text-muted">這個版本以前做的考卷，錯題在各份考卷的成績頁。</p>
    </div>
  );
}

/** 這個單元現在有幾題錯的（練習題＋歷屆題）。0 就整塊不顯示。 */
export function useMissCount(unitRef: string): number {
  const map = useRecords();
  return unitMisses(map, unitRef).length + unitExamMisses(map, unitRef).length;
}

export function UnitMisses({ unitRef, subject, code, more }: { unitRef: string; subject: string; code: string; more: UnitMore }) {
  const map = useRecords();
  const misses = [...unitMisses(map, unitRef)].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const exams = unitExamMisses(map, unitRef);
  return (
    <div className="max-w-3xl lg:max-w-none space-y-5">
      {misses.length > 0 && <ItemMisses unitRef={unitRef} subject={subject} code={code} misses={misses} />}
      {exams.length > 0 && <ExamMisses keys={exams} page={`${subject}/${code}`} more={more} />}
    </div>
  );
}
