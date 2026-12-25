/** 短課、例題、題目共用的小零件：步驟、圖、課文。 */
import type { Figure, FoundationSubject, Step } from '@gsat/shared/foundation';
import type { SkillFile } from '@gsat/shared/foundation/engine';
import { insetBoxCls } from '../../../components/ui/Card';
import { figureUrl } from '../data';
import { ClaimLine, Md } from './Md';

export function Steps({ steps, start = 1 }: { steps: readonly Step[]; start?: number }) {
  return (
    <ol className="space-y-4" start={start}>
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span aria-hidden="true" className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-meta font-semibold tabular-nums">
            {start + i}
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <Md text={s.do} />
            {s.show && <ClaimLine claim={s.show} />}
            {s.why && <Md text={s.why} className="text-meta text-muted" />}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** 圖本身是白底；深色時整張反轉明度、保留色相（--figure-filter），線條和文字的對比不變。 */
export function FigureView({ figure, subject, caption }: { figure: Figure; subject: FoundationSubject; caption?: string | undefined }) {
  return (
    <figure className="max-w-xl">
      <img src={figureUrl(subject, figure.src)} alt={figure.alt} className="h-auto w-full rounded-control border border-line bg-white [filter:var(--figure-filter)] print:[filter:none]" />
      {caption && (
        <figcaption className="mt-1.5 text-meta text-muted">
          <Md text={caption} />
        </figcaption>
      )}
    </figure>
  );
}

export function Passage({ passage }: { passage: NonNullable<SkillFile['passages']>[string] }) {
  return (
    <div className={insetBoxCls}>
      <Md text={passage.md} lang={passage.lang} className="text-lg" />
      {passage.credit && <p className="mt-2 text-meta text-muted">{passage.credit}</p>}
    </div>
  );
}
