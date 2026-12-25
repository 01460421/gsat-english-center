/** 單元重點（docs/design/tutor.md §4.2、§7.1）：課裡的「講重點」與聊天的單元說明用。單元的重點頁是 features/review/ReviewUnitPage.tsx，這裡不再放一份。 */
import type { TutorUnitReview } from '@gsat/shared';
import { DataTable, Figure, InlineText, TutorText } from './TutorText';

export function KeyPoint({ point, level = 3 }: { point: TutorUnitReview['key_points'][number]; level?: 3 | 4 }) {
  const Heading = level === 3 ? 'h3' : 'h4';
  return (
    <section className="py-2">
      <Heading className="text-card font-bold">
        <InlineText text={point.title} />
      </Heading>
      <TutorText text={point.body} className="mt-1" />
      {point.points.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {point.points.map((p, i) => (
            <li key={i}>
              <InlineText text={p} />
            </li>
          ))}
        </ul>
      )}
      {point.figure && <Figure figure={point.figure} />}
      {point.table && <DataTable table={point.table} label={point.title.replace(/[$*]/g, '')} />}
    </section>
  );
}

export function MistakeList({ list }: { list: TutorUnitReview['mistakes'] }) {
  return (
    <ul className="divide-y divide-line">
      {list.map((m, i) => (
        <li key={i} className="space-y-1 py-3">
          <p>
            <span className="font-semibold text-bad">常見寫法：</span>
            <InlineText text={m.wrong} />
          </p>
          <p>
            <span className="font-semibold">問題在哪：</span>
            <InlineText text={m.why} />
          </p>
          <p>
            <span className="font-semibold text-ok">要這樣做：</span>
            <InlineText text={m.right} />
          </p>
        </li>
      ))}
    </ul>
  );
}

/** 「先要會」提到的單元：直接連過去。 */
export interface UnitLink {
  to: string;
  name: string;
}
