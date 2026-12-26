/** 一題的答案與解法（成績單與列印的詳解共用）。題組的圖表要在外層的 MediaScope 裡。 */
import { InlineText, UnitText } from '../../review/components';
import { AnswerText } from '../../review/Quiz';
import type { UnitItem } from '../../../data/units';

export function Solution({ item }: { item: UnitItem }) {
  const reasons = (item.options ?? []).filter((o) => o.why);
  return (
    <div className="space-y-4">
      {item.type === 'constructed' ? (
        <div>
          <h4 className="font-semibold">本站解答</h4>
          <UnitText text={item.model_answer ?? ''} className="mt-1" />
        </div>
      ) : (
        <p>
          <span className="font-semibold">答案：</span>
          <AnswerText item={item} />
        </p>
      )}
      {item.steps.length > 0 && (
        <div>
          <h4 className="font-semibold">解法</h4>
          <ol className="mt-1 max-w-3xl space-y-2">
            {item.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span aria-hidden="true" className="mt-0.5 shrink-0 text-meta font-semibold text-muted tabular-nums">
                  {i + 1}
                </span>
                <UnitText text={s} className="min-w-0 flex-1" />
              </li>
            ))}
          </ol>
        </div>
      )}
      {reasons.length > 0 && (
        <div>
          <h4 className="font-semibold">每個選項為什麼對或錯</h4>
          <dl className="mt-1 space-y-2">
            {reasons.map((o) => (
              <div key={o.key} className="flex gap-3">
                <dt className="shrink-0 font-semibold">({o.key})</dt>
                <dd className="min-w-0 flex-1">
                  <InlineText text={o.why ?? ''} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {item.mistake && (
        <p>
          <span className="font-semibold">常見錯誤：</span>
          <InlineText text={item.mistake} />
        </p>
      )}
    </div>
  );
}
