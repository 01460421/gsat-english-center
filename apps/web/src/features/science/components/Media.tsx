/**
 * 圖與表。圖框、放大與表格的排法沿用社會（features/social/components/Media.tsx）；和社會不同的是圖號不在圖檔裡，要印在圖下面，
 * 表格的格子裡有公式。
 */
import type { ScienceFigure, ScienceTable } from '@gsat/shared';
import { useId, useState } from 'react';
import { FigureFrame, SocialTableView, ZoomButton } from '../../social/components/Media';
import { altText } from '../altText';
import { ScienceInline } from './ScienceText';

export const withPlainAlt = (figure: ScienceFigure): ScienceFigure => ({ ...figure, alt: altText(figure.alt) });

export function ScienceFigureView({ figure }: { figure: ScienceFigure }) {
  const [zoomed, setZoomed] = useState(false);
  const id = useId();
  return (
    <figure className="max-w-full">
      <FigureFrame figure={withPlainAlt(figure)} zoomed={zoomed} id={id} />
      {!figure.removed && (
        <figcaption className="flex flex-wrap items-center gap-x-4 text-meta">
          {figure.label && <span className="font-semibold">{figure.label}</span>}
          <ZoomButton name={figure.label ?? '圖片'} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={id} />
        </figcaption>
      )}
    </figure>
  );
}

const renderCell = (text: string) => <ScienceInline text={text} />;

export function ScienceTableView({ table }: { table: ScienceTable }) {
  return <SocialTableView table={table} renderText={renderCell} />;
}
