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

/** 設定面板裡的說明；開關在輸入框上面，只有接著問同一題時才出現。 */
export const FOLLOW_UP_TEXT = '在對話裡接著問同一題時，輸入框上面會有「接著問這一題」：打勾時，那一題與你選的答案會跟著下一則一起送出；要問別的就取消打勾。';

/** 題目附不上時的說明，放在對話裡（不占輸入區的高度）。 */
export function FollowUpUnavailable({ state }: { state: TeachItemState }) {
  if (followUpStatusOf(state) !== 'off') return null;
  return <p className="text-meta text-muted">剛才那一題現在不能附上，下一則會直接問。</p>;
}

/** 輸入框上面的一列：送出前看得到附的是哪一題，可以取消。 */
export function FollowUpToggle({ about, state, on, onChange }: { about: ChatAbout; state: TeachItemState; on: boolean; onChange: (on: boolean) => void }) {
  if (state.status !== 'ready' || !state.item.aiAllowed) return null;
  return (
    <Check
      checked={on}
      onChange={(e) => onChange(e.currentTarget.checked)}
      labelClassName="min-w-0 flex-1 leading-snug"
      label={
        <span className="block text-meta">
          <span className="block truncate font-semibold">接著問這一題：{state.item.origin}</span>
          <span className="block truncate text-muted">{about.choice === null ? '題目' : '題目與你的答案'}會一起送出</span>
        </span>
      }
    />
  );
}
