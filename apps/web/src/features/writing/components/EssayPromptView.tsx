/**
 * 作文題目：說明、背景提示、提示、圖的文字描述（表格另外畫成表）、字數與段數要求。
 * 原圖不轉載（可能有第三方著作權），看圖作文附官方題本 PDF 連結。
 */
import { RichText } from '../../exams/components/RichText';
import type { EssayFigure, EssayPrompt } from '../data';
import { essayRequirement } from '../lib/format';
import { ExternalA } from './ui';
import { calloutCls } from '../../../components/ui/Card';

function FigureView({ figure, index }: { figure: EssayFigure; index: number }) {
  const [head, ...body] = figure.rows ?? [];
  return (
    <figure className={calloutCls}>
      <figcaption className="text-meta font-semibold">{figure.caption ?? figure.label ?? `圖 ${index + 1}`}</figcaption>
      <p className="mt-1 text-base">
        <span className="sr-only">圖片的文字描述：</span>
        {figure.description}
      </p>
      {head && (
        <div className="mt-2 overflow-x-auto rounded-control bg-surface" role="region" aria-label={`${figure.caption ?? '圖表'}的資料`} tabIndex={0}>
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th key={i} scope="col" className="border-b border-line px-3 py-1.5 text-left font-semibold">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={r} className="border-t border-line">
                  {row.map((cell, i) => (
                    <td key={i} className="px-3 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}

export function EssayPromptView({ prompt }: { prompt: EssayPrompt }) {
  const requirement = essayRequirement(prompt);
  return (
    <section aria-label="題目" className="max-w-3xl lg:max-w-none space-y-3">
      {prompt.instructions && <p className="whitespace-pre-line text-base">{prompt.instructions}</p>}
      {prompt.passage && (
        <div className="text-base">
          <RichText text={prompt.passage} />
        </div>
      )}
      {prompt.stem && (
        <div className="text-lg">
          <RichText text={prompt.stem} />
        </div>
      )}
      {prompt.figures.length > 0 && (
        <div className="space-y-2">
          <p className="text-meta text-muted">
            圖片已改寫成文字描述
            {prompt.paper_url ? (
              <>
                ；原圖請看<ExternalA href={prompt.paper_url}>官方題本 PDF</ExternalA>
              </>
            ) : null}
            。
          </p>
          {prompt.figures.map((f, i) => (
            <FigureView key={i} figure={f} index={i} />
          ))}
        </div>
      )}
      {requirement && <p className="font-bold">要求：{requirement}</p>}
    </section>
  );
}
