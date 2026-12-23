/**
 * 標章（docs/design/highlighter-redesign.md §1、§6）：安靜的小字，不搶標題：
 *   tone  neutral（題數、類型）、primary（新制、本站仿真、上次）、ok（完成、答對）、bad（答錯、失敗）、
 *         warn（真正的警告；整站只有這個是黃色）、ai（AI 出題、AI 批改：灰字，整塊內容的揭露用 AiNote）
 *   size  xs：高 20、12px（下限）；sm：高 24、14px。圓角 6，不是膠囊
 * 狀態一定有文字或圖示，不只靠顏色。badgeCls() 給已經有自己結構的標章用（例如 <span className={badgeCls('ok')}>）。
 */
import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'primary' | 'ok' | 'bad' | 'warn' | 'ai';
export type BadgeSize = 'xs' | 'sm';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-muted',
  primary: 'bg-primary-soft text-primary',
  ok: 'bg-ok-soft text-ok',
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-badge-bg text-badge-fg',
  ai: 'bg-surface-2 text-muted',
};

const SIZES: Record<BadgeSize, string> = {
  xs: 'min-h-5 gap-1 px-1.5 text-xs leading-4',
  sm: 'min-h-6 gap-1 px-2 text-meta leading-5',
};

/** 只有形狀與尺寸（顏色由呼叫端給，例如依對錯換 tone 的既有標章）。 */
export function badgeShapeCls(size: BadgeSize = 'xs'): string {
  return `inline-flex shrink-0 items-center rounded-md font-medium whitespace-nowrap ${SIZES[size]}`;
}

export function badgeCls(tone: BadgeTone = 'neutral', size: BadgeSize = 'xs', extra = ''): string {
  return `${badgeShapeCls(size)} ${TONES[tone]}${extra ? ` ${extra}` : ''}`;
}

export interface BadgeProps {
  tone?: BadgeTone;
  size?: BadgeSize;
  /** 前面的圖示。 */
  icon?: ReactNode;
  className?: string;
  title?: string;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', size = 'xs', icon, className, title, children }: BadgeProps) {
  return (
    <span title={title} className={badgeCls(tone, size, className)}>
      {icon}
      {children}
    </span>
  );
}
