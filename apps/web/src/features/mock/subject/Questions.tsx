/** 一個大題的題目（作答與成績單共用）：題組的題文、圖表、每一題；作答元件與批改結果由呼叫端給。 */
import type { ReactNode } from 'react';
import { sectionAnchorId } from '../../exams/components/Paper';
import { questionAnchorId } from '../../exams/components/Questions';
import { InlineText, MediaScope, RestMedia, UnitText } from '../../review/components';
import { mediaPlan, TYPE_LABELS } from '../../review/Quiz';
import { ElementTable } from '../../science/components/ElementTable';
import { DisclosureChevron } from '../../../components/ui/Disclosure';
import type { LoadedPaper, MockPart, MockQuestion } from './data';
import { ELEMENTS } from './elements';

export function ReferenceBody({ reference }: { reference: NonNullable<LoadedPaper['file']['reference']> }) {
  if (reference === 'elements') return <ElementTable cells={ELEMENTS} />;
  return (
    <ol className="ml-5 list-decimal space-y-1">
      {reference.map((f, i) => (
        <li key={i}>
          <InlineText text={f} />
        </li>
      ))}
    </ol>
  );
}
/** 考卷附的參考公式或週期表：作答時隨時可以打開。 */
export function Reference({ reference }: { reference: LoadedPaper['file']['reference'] }) {
  if (!reference) return null;
  return (
    <details className="group rounded-control bg-surface-2 px-4 py-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-meta font-semibold [&::-webkit-details-marker]:hidden">
        <DisclosureChevron inline />
        {reference === 'elements' ? '元素週期表' : '參考公式'}
      </summary>
      <div className="pb-3">
        <ReferenceBody reference={reference} />
      </div>
    </details>
  );
}

/** 題組的題文上面那一行：「第 5–7 題共用」。 */
export const partRange = (qs: readonly MockQuestion[]): string => (qs.length > 1 ? `第 ${qs[0]!.n}–${qs.at(-1)!.n} 題共用` : `第 ${qs[0]!.n} 題的題文`);

/** 題目與解析裡的「第 1 題」說的是題組裡的第 1 小題，和卷子的題號不同時寫出來。 */
export const smallNo = ({ questions }: MockPart, at: number): string => (questions.length > 1 && questions[at]!.n !== at + 1 ? `・題組第 ${at + 1} 小題` : '');

function Part({ part, accessory, body, inert }: { part: MockPart; accessory?: ((q: MockQuestion) => ReactNode) | undefined; body: (q: MockQuestion) => ReactNode; inert: boolean }) {
  const { group, questions } = part;
  const media = mediaPlan(group, questions, []);
  const alone = !group.stem && questions.length === 1;
  return (
    <MediaScope figures={group.figures} tables={group.tables}>
      {(group.stem || (media.hasShared && !alone)) && (
        <div className="rounded-control bg-surface-2 p-4">
          <p className="mb-2 text-meta font-semibold text-muted">{partRange(questions)}</p>
          <div className="space-y-3">
            {group.stem && <UnitText text={group.stem} />}
            <RestMedia except={media.skipShared} />
          </div>
        </div>
      )}
      {questions.map((q, at) => {
        const id = `${questionAnchorId(q.label)}${inert ? '-r' : ''}`;
        return (
          <article key={q.label} id={id} aria-labelledby={`${id}-h`} {...(inert ? { tabIndex: -1 } : {})} className="break-words scroll-mt-28 border-t border-line pt-5 outline-none">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 id={`${id}-h`} className="flex flex-wrap items-baseline gap-x-3 text-card font-bold">
                第 {q.n} 題
                <span className="text-meta font-normal text-muted">
                  {TYPE_LABELS[q.item.type]}・{q.points} 分{smallNo(part, at)}
                </span>
              </h3>
              {accessory?.(q)}
            </div>
            <div className="mt-2 space-y-3 text-lg leading-relaxed">
              <UnitText text={q.item.stem} drawn={media.perItem[at]!} />
              {alone && <RestMedia except={media.skipShared} />}
            </div>
            {body(q)}
          </article>
        );
      })}
    </MediaScope>
  );
}

export function PaperSection({ section, accessory, body, inert = false }: { section: LoadedPaper['sections'][number]; accessory?: (q: MockQuestion) => ReactNode; body: (q: MockQuestion) => ReactNode; inert?: boolean }) {
  return (
    <section aria-labelledby={`${sectionAnchorId(section.id)}-title`} className="space-y-6">
      <header id={sectionAnchorId(section.id)} tabIndex={-1} className="scroll-mt-28 outline-none">
        <h2 id={`${sectionAnchorId(section.id)}-title`} className="text-section font-bold">
          {section.title}（{section.points} 分）
        </h2>
        <p className="mt-1 max-w-3xl text-meta text-muted">{section.instructions}</p>
      </header>
      {section.parts.map((p) => (
        <Part key={p.questions[0]!.label} part={p} accessory={accessory} body={body} inert={inert} />
      ))}
    </section>
  );
}
