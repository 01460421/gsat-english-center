/**
 * 圖與表。
 *
 * 圖：官方題本裁切的原圖，圖號已經印在圖裡，不再重複。width／height 先佔好位置，載入時版面不跳；底色固定白色、不反轉，
 * 深色模式的灰階地圖才看得清楚。已下架的圖不發請求、沒有「放大」，改顯示說明。「放大」在原地換成至少原圖大小，超出的部分在圖框裡捲動，頁面不會水平捲動。
 * 表：合併儲存格照題本；太寬時在表格框裡捲動。answer_form 是非選擇題的作答表格，請學生照樣畫在紙上。
 */
import type { SocialFigure, SocialTable } from '@gsat/shared';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { btn } from '../../../components/ui/buttons';
import { isRemovedFigure, socialFigureUrl } from '../data';
import { InlineText } from './InlineText';

/** 圖框要用的欄位（自然科的圖種類不同，共用這個圖框）。 */
export type FrameFigure = Pick<SocialFigure, 'label' | 'alt' | 'file' | 'width' | 'height'> & { removed?: boolean };

/** 只有圖框；放大狀態由外面決定（選項的圖要放在 <label> 裡，按鈕在外面）。 */
export function FigureFrame({ figure, zoomed, id }: { figure: FrameFigure; zoomed: boolean; id?: string }) {
  const [failed, setFailed] = useState(false);
  // 原圖是 200 dpi：縮成約題本上的大小；很小的圖至少顯示 240 px（不超過原圖）。
  const inline = Math.max(Math.round(figure.width / 1.6), Math.min(figure.width, 240));
  if (isRemovedFigure(figure)) {
    return (
      <span className="block rounded-nav border border-dashed border-line-strong p-3 text-meta text-muted">
        {figure.label && `${figure.label}：`}圖片已移除，請看官方試題。圖的說明：{figure.alt}
      </span>
    );
  }
  if (failed) {
    return <span className="block rounded-nav border border-dashed border-line-strong p-3 text-meta text-muted">圖片已移除或暫時讀不到，請看官方試題。圖的說明：{figure.alt}</span>;
  }
  return (
    <span
      id={id}
      tabIndex={zoomed ? 0 : undefined}
      role={zoomed ? 'group' : undefined}
      aria-label={zoomed ? `${figure.label ?? '圖片'}（放大，可以捲動）` : undefined}
      className={`block w-fit max-w-full rounded-nav bg-paper p-1 ring-1 ring-line ${zoomed ? 'max-h-[85dvh] overflow-auto' : ''}`}
    >
      <img
        src={socialFigureUrl(figure.file)}
        alt={figure.alt}
        width={figure.width}
        height={figure.height}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        style={{ width: `${zoomed ? Math.max(figure.width, 640) : inline}px` }}
        className={`block h-auto ${zoomed ? 'max-w-none' : 'max-w-full'}`}
      />
    </span>
  );
}

export function ZoomButton({ name, zoomed, onToggle, controls }: { name: string; zoomed: boolean; onToggle: () => void; controls: string }) {
  const Icon = zoomed ? ZoomOut : ZoomIn;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={zoomed}
      aria-controls={controls}
      className={btn('link', 'sm', 'min-h-11!')}
    >
      <Icon aria-hidden="true" className="size-4" />
      {zoomed ? '縮回' : '放大'}
      {name}
    </button>
  );
}

export function SocialFigureView({ figure }: { figure: SocialFigure }) {
  const [zoomed, setZoomed] = useState(false);
  const id = useId();
  return (
    <figure className="max-w-full">
      <FigureFrame figure={figure} zoomed={zoomed} id={id} />
      {!isRemovedFigure(figure) && <ZoomButton name={figure.label ?? '圖片'} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={id} />}
    </figure>
  );
}

interface Cell {
  text: string;
  col: number;
  rowSpan: number;
  colSpan: number;
}

/** 依 merges 算出每一列真正要畫的儲存格（被合併掉的不畫）。 */
export function tableCells(table: Pick<SocialTable, 'rows' | 'merges'>): Cell[][] {
  const covered = new Set<string>();
  const spans = new Map<string, { rowSpan: number; colSpan: number }>();
  for (const [r, c, rowSpan, colSpan] of table.merges ?? []) {
    spans.set(`${r},${c}`, { rowSpan, colSpan });
    for (let i = r; i < r + rowSpan; i += 1) for (let j = c; j < c + colSpan; j += 1) if (i !== r || j !== c) covered.add(`${i},${j}`);
  }
  return table.rows.map((row, r) =>
    row.flatMap((text, col) => (covered.has(`${r},${col}`) ? [] : [{ text, col, ...(spans.get(`${r},${col}`) ?? { rowSpan: 1, colSpan: 1 }) }])),
  );
}

const WIDE_TABLE_COLUMNS = 10;

const renderInline = (text: string): ReactNode => <InlineText text={text} />;

/** renderText：格子裡的文字怎麼畫（自然科的格子有公式）。 */
export function SocialTableView({ table, renderText = renderInline }: { table: SocialTable; renderText?: (text: string) => ReactNode }) {
  // 手機上切齊欄界時看不出右邊還有欄位：真的超出表格框才提示可以捲動。
  const frameRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => setOverflow(el.scrollWidth > el.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const cells = tableCells(table);
  const form = table.kind === 'answer_form';
  const name = table.caption ?? (form ? '作答表格' : '表格');
  // 欄數多的表（例如 14 個時刻的潮位）：桌機把格子收緊，整張放得進題目的寬度。
  const columns = Math.max(0, ...table.rows.map((r) => r.length));
  const cellCls = `border border-line px-2 py-1.5 whitespace-pre-line ${form ? 'min-w-28 text-left align-top' : `min-w-14 text-center ${columns > WIDE_TABLE_COLUMNS ? 'lg:min-w-0 lg:px-1' : ''}`}`;
  return (
    <div className="space-y-1">
      {(table.caption || form) && (
        <p className="text-meta font-semibold">
          {table.caption}
          {form && <span className={table.caption ? 'ml-2 font-normal text-muted' : ''}>作答表格（請照樣畫在紙上作答）</span>}
        </p>
      )}
      <div ref={frameRef} className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label={name}>
        <table className="w-full border-collapse text-meta">
          <caption className="sr-only">{name}</caption>
          {table.header_rows > 0 && (
            <thead className="bg-surface-2">
              {cells.slice(0, table.header_rows).map((row, r) => (
                <tr key={r}>
                  {row.map((cell) => {
                    const Tag = cell.text === '' ? 'td' : 'th';
                    return (
                      <Tag key={cell.col} scope={Tag === 'td' ? undefined : cell.colSpan > 1 ? 'colgroup' : 'col'} rowSpan={cell.rowSpan} colSpan={cell.colSpan} className={`${cellCls} font-semibold`}>
                        {renderText(cell.text)}
                      </Tag>
                    );
                  })}
                </tr>
              ))}
            </thead>
          )}
          <tbody>
            {cells.slice(table.header_rows).map((row, r) => (
              <tr key={r}>
                {row.map((cell) => {
                  const head = !form && cell.col === 0 && cell.text !== '';
                  const Tag = head ? 'th' : 'td';
                  return (
                    <Tag key={cell.col} scope={head ? 'row' : undefined} rowSpan={cell.rowSpan} colSpan={cell.colSpan} className={`${cellCls} ${head ? 'bg-surface-2 font-semibold' : ''} ${form && cell.text === '' ? 'h-11' : ''}`}>
                      {renderText(cell.text)}
                    </Tag>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {overflow && <p className="text-meta text-muted">表格比畫面寬，可以左右捲動。</p>}
      {table.note && <p className="text-meta text-muted">註：{renderText(table.note)}</p>}
    </div>
  );
}
