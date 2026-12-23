/** 課綱標記與作答狀態（列表與卷子頁共用）。 */
import type { MathEra } from '@gsat/shared';
import { Badge } from '../../../components/ui/Badge';
import type { MathProgress } from '../attempt';

export function EraBadge({ era }: { era: MathEra }) {
  return <Badge>{era}</Badge>;
}

function fmt(x: number): string {
  return Number.isInteger(x) ? String(x) : x.toFixed(1);
}

/** 列右邊的一句狀態；還沒開始就不寫。 */
export function ProgressBadge({ progress, total }: { progress: MathProgress | null; total: number }) {
  if (!progress) return null;
  if (progress.status === 'submitted') {
    return <span>已交卷{progress.earned !== null && progress.autoMax !== null ? `・${fmt(progress.earned)}／${fmt(progress.autoMax)}` : ''}</span>;
  }
  return (
    <span className="font-semibold text-fg">
      作答中・{progress.answered}／{total}
    </span>
  );
}
