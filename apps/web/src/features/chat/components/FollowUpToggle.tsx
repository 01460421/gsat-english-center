/**
 * 接著問同一題：AI 每一輪只看得到這一次附上的題目（先前的只剩代號），所以打字追問時要再附一次。
 * 寫明附的是哪一題（lib/followUp.ts），預設附上、可以取消。題目的狀態由 ChatPage 管：看不到這個開關時就不會附（followUpStatusOf）。
 */
import type { ChatAbout } from '@gsat/shared';
import { Check } from '../../../components/ui/Check';
import type { TeachItemState } from '../teach/useTeachItem';

/** ok＝可以附；wait＝還在讀，先不能決定；off＝下架、讀不到或授權不能給 AI，附了也送不出去。 */
export function followUpStatusOf(state: TeachItemState): 'ok' | 'wait' | 'off' {
  if (state.status === 'loading') return 'wait';
  return state.status === 'ready' && state.item.aiAllowed ? 'ok' : 'off';
}

export function FollowUpToggle({ about, state, on, onChange }: { about: ChatAbout; state: TeachItemState; on: boolean; onChange: (on: boolean) => void }) {
  if (state.status === 'loading') return null;
  if (state.status !== 'ready' || !state.item.aiAllowed) return <p className="text-meta text-muted">剛才那一題現在不能附上，下一則會直接問。</p>;
  return (
    <Check
      checked={on}
      onChange={(e) => onChange(e.currentTarget.checked)}
      label={<span className="text-meta font-semibold">接著問這一題：{state.item.origin}</span>}
      description={`打勾時，這一題${about.choice === null ? '' : '與你選的答案'}會跟著下一則一起送出；要問別的就取消。`}
    />
  );
}
