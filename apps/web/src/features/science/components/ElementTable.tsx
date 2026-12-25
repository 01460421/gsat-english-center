/**
 * 化學卷封面的週期表（1～36 號元素）。題本是一張 1000 px 寬的圖，手機縮到 350 px 就看不清楚原子量，所以用圖的文字說明重排：
 * 寬螢幕照週期表的位置；手機八欄放主族，同一族照樣上下對齊，過渡元素另外排在最下面。
 * 數字全部來自轉錄時逐格核對過的文字說明，讀不齊 36 個就不重排、照樣顯示原圖。
 */
import { elementPosition, narrowPosition, type ElementCell } from '../elements';

export function ElementTable({ cells }: { cells: readonly ElementCell[] }) {
  return (
    <figure className="space-y-1">
      <ol aria-label="元素週期表（1～36 號元素）" className="grid grid-cols-8 gap-0.5 text-center tabular-nums sm:grid-cols-[repeat(18,minmax(0,1fr))]">
        {cells.map((c) => {
          const [period, group] = elementPosition(c.no);
          const [row, column] = narrowPosition(c.no);
          return (
            <li
              key={c.no}
              style={{ ['--r' as string]: period, ['--c' as string]: group, ['--nr' as string]: row, ['--nc' as string]: column }}
              className={`rounded-sm border border-line-strong bg-surface py-0.5 leading-tight [grid-column:var(--nc)] [grid-row:var(--nr)] sm:[grid-column:var(--c)] sm:[grid-row:var(--r)] ${row === 5 ? 'max-sm:mt-3' : ''}`}
            >
              <span className="block text-xs text-muted">{c.no}</span>
              <strong className="block">{c.symbol}</strong>
              <span className="block text-xs">{c.mass}</span>
            </li>
          );
        })}
      </ol>
      <figcaption className="text-meta text-muted">
        每格由上到下是原子序、元素符號、原子量。
        <span className="sm:hidden">畫面窄時，第 4 週期的過渡元素（21～30 號，原本在 Ca 和 Ga 中間）移到最下面。</span>
      </figcaption>
    </figure>
  );
}
