/**
 * 進度條（docs/design/highlighter-redesign.md §2、§6）：6px 高、progress 色、軌道是淡底。旁邊一定要有數字（「18／62 題」），
 * 進度條只是輔助：給 label 時是 role="progressbar"；數字已經寫在旁邊時不給 label，整條對讀屏隱藏，不重複唸。
 */
export interface ProgressBarProps {
  value: number;
  max: number;
  /** 讀屏的名稱（「115 學測的進度」）；旁邊已經有同樣的文字時不給。 */
  label?: string;
  /** 寬度（預設撐滿；列的右邊用 w-24 之類）。 */
  className?: string;
  /** bad：用完了（旁邊的文字也要寫出來，不能只靠顏色）。 */
  tone?: 'progress' | 'bad';
}

export function ProgressBar({ value, max, label, className = 'w-full', tone = 'progress' }: ProgressBarProps) {
  const safeMax = max > 0 ? max : 1;
  const now = Math.min(Math.max(0, value), safeMax);
  const a11y = label
    ? { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': safeMax, 'aria-valuenow': now, 'aria-valuetext': `${now}／${safeMax}` }
    : { 'aria-hidden': true as const };
  return (
    <span {...a11y} className={`block h-1.5 overflow-hidden rounded-full bg-primary-soft forced-colors:border ${className}`}>
      <span className={`block h-full rounded-full ${tone === 'bad' ? 'bg-bad' : 'bg-progress'} forced-colors:bg-[color:Highlight]`} style={{ width: `${(now / safeMax) * 100}%` }} />
    </span>
  );
}
