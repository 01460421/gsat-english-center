/** 題文：文字段落之間照 [[FIG:k]]、[[TABLE:k]] 的位置放圖與表；沒有標位置的接在最後，不會漏掉。 */
import { parseSocialText, referencedSocialMedia, type SocialFigure, type SocialTable, type SocialToken } from '@gsat/shared';
import type { ReactNode } from 'react';
import { TextToken } from './InlineText';
import { SocialFigureView, SocialTableView } from './Media';

type TextPart = Extract<SocialToken, { kind: 'text' }>;

/** 換行切成各自的段落：題本用縮排與行距分段，這裡用段距；圖、表前後與連續的換行不留空白段。 */
function lines(parts: TextPart[]): TextPart[][] {
  const out: TextPart[][] = [[]];
  for (const part of parts) {
    part.text.split('\n').forEach((text, i) => {
      if (i > 0) out.push([]);
      if (text !== '') out[out.length - 1]?.push({ ...part, text });
    });
  }
  return out.filter((line) => line.length > 0);
}

function Paragraph({ parts }: { parts: TextPart[] }) {
  return (
    <div className="space-y-1.5">
      {lines(parts).map((line, i) => (
        <p key={i} className="leading-relaxed break-words">
          {line.map((p, j) => (
            <TextToken key={j} token={p} />
          ))}
        </p>
      ))}
    </div>
  );
}

export function SocialText({ text, figures, tables }: { text: string; figures: readonly SocialFigure[]; tables: readonly SocialTable[] }) {
  const nodes: ReactNode[] = [];
  let run: TextPart[] = [];
  const flush = () => {
    if (lines(run).length > 0) nodes.push(<Paragraph key={`p${nodes.length}`} parts={run} />);
    run = [];
  };
  for (const t of parseSocialText(text)) {
    if (t.kind === 'text') {
      run.push(t);
      continue;
    }
    flush();
    if (t.kind === 'figure') {
      const figure = figures[t.index - 1];
      if (figure) nodes.push(<SocialFigureView key={figure.id} figure={figure} />);
    } else {
      const table = tables[t.index - 1];
      if (table) nodes.push(<SocialTableView key={table.id} table={table} />);
    }
  }
  flush();
  const placed = referencedSocialMedia(text);
  figures.forEach((f, i) => {
    if (!placed.figures.has(i + 1)) nodes.push(<SocialFigureView key={f.id} figure={f} />);
  });
  tables.forEach((t, i) => {
    if (!placed.tables.has(i + 1)) nodes.push(<SocialTableView key={t.id} table={t} />);
  });
  return <div className="space-y-3">{nodes}</div>;
}
