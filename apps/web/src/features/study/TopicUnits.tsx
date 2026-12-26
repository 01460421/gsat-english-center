/** 依主題挑歷屆題的每一頁，頁首連到單元複習：「重點與練習：指數與對數」。對照是建置時算好的（units/by-topic.json）。 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { loadTopicUnits, loadUnitIndex, unitOfRef, type TopicUnits as TopicFile, type UnitIndex } from '../../data/units';
import { unitPath } from '../tutor/paths';
import { prefsOf, useRecords } from '../tutor/store';

/** 一行的高度：手機與觸控螢幕 44px 才好按，滑鼠用的桌機 32px。 */
const LINE_CLS = 'min-h-11 lg:pointer-fine:min-h-8';

/** subjects：這一頁列的是哪幾科的題（單元複習的科目代號）。對不到單元就不顯示；載不到也不擋題目。 */
export function TopicUnits({ subjects, topic }: { subjects: readonly string[]; topic: string }) {
  const [data, setData] = useState<readonly [TopicFile, UnitIndex] | null | 'failed'>(null);
  const track = prefsOf(useRecords()).math_track ?? undefined;
  useEffect(() => {
    let alive = true;
    Promise.all([loadTopicUnits(), loadUnitIndex()]).then(
      (d) => alive && setData(d),
      () => alive && setData('failed'),
    );
    return () => {
      alive = false;
    };
  }, []);
  if (data === 'failed') return null;
  // 先留一行的高度，載好時下面的題目才不會跳。
  if (data === null) return <p aria-hidden="true" className={`${LINE_CLS} basis-full`} />;
  const [{ topics }, index] = data;
  const refs = [...new Set(subjects.flatMap((s) => topics[s]?.[topic] ?? []))];
  const units = refs.flatMap((ref) => unitOfRef(index, ref, track && subjects.includes(track) ? track : subjects.find((s) => topics[s]?.[topic]?.includes(ref))) ?? []);
  if (units.length === 0) return null;
  const many = new Set(units.map((u) => u.subject.code)).size > 1;
  return (
    <p className="flex basis-full flex-wrap items-center text-meta">
      重點與練習：
      {units.map(({ subject, unit }, i) => (
        // 頓號跟著前一個單元，折行時不會排到下一行的開頭。
        <span key={`${subject.code}/${unit.code}`} className="inline-flex max-w-full items-center">
          <Link to={unitPath(subject.code, unit.code)} className={`inline-flex items-center text-primary underline ${LINE_CLS}`}>
            {many ? `${unit.name}（${subject.name}）` : unit.name}
          </Link>
          {i < units.length - 1 && '、'}
        </span>
      ))}
    </p>
  );
}
