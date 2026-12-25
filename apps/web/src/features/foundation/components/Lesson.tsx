/** 短課、例題、補一步、常見錯誤。能力頁、今天的複習與找起點的「先做一題」共用。 */
import type { LessonBlock } from '@gsat/shared/foundation';
import type { SkillFile } from '@gsat/shared/foundation/engine';
import { Disclosure } from '../../../components/ui/Disclosure';
import { insetBoxCls } from '../../../components/ui/Card';
import { ScrollRegion, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { fadedItem } from '../words';
import { ItemCard, type ItemOutcome } from './ItemCard';
import { ClaimLine, Inline, Md, WideHint } from './Md';
import { FigureView, Passage, Steps } from './Pieces';

function Block({ b, file }: { b: LessonBlock; file: SkillFile }) {
  switch (b.t) {
    case 'text':
      return <Md text={b.md} />;
    case 'claim':
      return (
        <div className="space-y-2">
          <ClaimLine claim={b.claim} />
          {b.md && <Md text={b.md} />}
        </div>
      );
    case 'table':
      return (
        <WideHint what="表格">
          <ScrollRegion label={b.caption.replace(/\\times/g, '×').replace(/[$*]/g, '')}>
            <table className={tableCls}>
              <caption className="pb-2 text-left text-meta text-muted"><Md text={b.caption} /></caption>
              <thead>
                <tr>
                  {b.head.map((h, i) =>
                    h.trim() === '' ? (
                      <td key={i} className={thCls} />
                    ) : (
                      <th key={i} scope="col" className={thCls}>
                        <Inline text={h} />
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, k) => (
                      <td key={k} className={tdCls}>
                        <Inline text={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </WideHint>
      );
    case 'figure':
      return <FigureView figure={b.figure} subject={file.subject} caption={b.caption} />;
    case 'think':
      return (
        <div className={insetBoxCls}>
          <p className="text-meta font-semibold text-muted">想一下</p>
          <Md text={b.q} />
          <Disclosure summary="想好了，看說明" variant="inline">
            <Md text={b.a} className="pb-1" />
          </Disclosure>
        </div>
      );
  }
}
export function LessonBody({ file }: { file: SkillFile }) {
  return (
    <div className="max-w-3xl space-y-5">
      {file.blocks.map((b, i) => (
        <Block key={i} b={b} file={file} />
      ))}
    </div>
  );
}
export function Example({ file }: { file: SkillFile }) {
  const e = file.example;
  const passage = e.passage ? file.passages?.[e.passage] : undefined;
  return (
    <div className="max-w-3xl space-y-4">
      {passage && <Passage passage={passage} />}
      <Md text={e.problem} lang={e.lang} className="text-lg" />
      {e.figure && <FigureView figure={e.figure} subject={file.subject} />}
      <Steps steps={e.steps} />
      <div className={`${insetBoxCls} space-y-1`}>
        <p className="text-meta font-semibold text-muted">答案</p>
        <Md text={e.answer} />
        <Md text={e.check} className="text-meta text-muted" />
      </div>
    </div>
  );
}
/** 前面做好了，最後一步自己來。 */
export function Faded({ file, onAnswer, onNext, nextLabel }: { file: SkillFile; onAnswer: (o: ItemOutcome) => void; onNext: () => void; nextLabel: string }) {
  return <ItemCard item={fadedItem(file)} file={file} given={file.faded.given} onAnswer={onAnswer} onNext={onNext} nextLabel={nextLabel} />;
}
export function Mistakes({ file, highlight = null }: { file: SkillFile; highlight?: number | null }) {
  return (
    <ol className="max-w-3xl space-y-6">
      {file.mistakes.map((m, i) => (
        <li key={i} id={`mistake-${i + 1}`} tabIndex={-1} className={`scroll-mt-24 space-y-2 outline-none ${highlight === i ? 'rounded-control bg-surface-2 p-3' : ''}`}>
          {highlight === i && <p className="text-meta font-semibold text-muted">剛才的錯和這一種最像</p>}
          {m.figure && <FigureView figure={m.figure} subject={file.subject} />}
          <Line label="錯的寫法" tone="text-bad" text={m.wrong} />
          <Line label="錯在哪" text={m.where} />
          <Line label="正確" tone="text-ok" text={m.right} />
        </li>
      ))}
    </ol>
  );
}
function Line({ label, text, tone = 'text-muted' }: { label: string; text: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-x-3 sm:flex-row">
      <span className={`w-20 shrink-0 text-meta leading-relaxed font-semibold ${tone}`}>{label}</span>
      <Md text={text} className="flex-1" />
    </div>
  );
}
export function Credits({ file }: { file: SkillFile }) {
  return (
    <Disclosure summary="內容怎麼來" className="max-w-3xl border-t border-line pt-2">
      <p className="max-w-3xl text-meta text-muted">
        短課與題目由 AI 依課綱範圍編寫，算式和題目的答案用程式檢查過；不是歷屆試題，也不是課本或參考書的內容。發現錯誤請以課本為準。
      </p>
      {file.credits.length > 0 && (
        <ul className="mt-2 text-meta text-muted lg:space-y-1">
          {file.credits.map((c) => (
            <li key={c.url ?? c.title}>
              {c.url ? (
                <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center break-words underline lg:min-h-0">
                  {c.title}
                </a>
              ) : (
                c.title
              )}
            </li>
          ))}
        </ul>
      )}
    </Disclosure>
  );
}
