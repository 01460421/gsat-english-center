/** 清單上的一題：先寫這一題問什麼，再寫是哪一段題目資料的。今天的複習與單元頁的錯題共用（docs/design/one-study.md §5.1）。 */
import { itemLines } from '../tutor/card';
import { InlineText } from '../tutor/components/TutorText';

export function ItemLine({ passage, stem }: { passage: string | null; stem: string }) {
  const { ask, from } = itemLines({ passage, stem });
  return (
    <>
      <span className="line-clamp-2">
        <InlineText text={ask} />
      </span>
      {from && (
        <span className="line-clamp-1 text-meta text-muted">
          <InlineText text={from} />
        </span>
      )}
    </>
  );
}
