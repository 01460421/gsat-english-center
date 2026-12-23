/**
 * 第二層（AI）對目前的使用者能不能用、不能用是哪一種（docs/design/chat.md §0、§8）。登入、同意、核准、暫停沿用寫作頁的 aiAccessOf；
 * 這裡另外加：開關沒對這位使用者開放、聊天的全站額度用完了、這段對話的輪數滿了。
 */
import { CHAT_LIMITS, type FeaturesResponse, type MeResponse } from '@gsat/shared';
import { useFeatures, useMe } from '../../../lib/api';
import { aiAccessOf, type AiAccess } from '../../writing/lib/access';

export type ChatQuotaPeriod = 'day' | 'month';
/** quota：送出時伺服器說聊天的額度用完了（不是事先知道的），所以由頁面記著，不在 chatAccessOf 裡判斷。 */
export type ChatAccess = AiAccess | { state: 'closed' } | { state: 'quota'; period: ChatQuotaPeriod } | { state: 'full' };

/** 公開開關（on），或管理員的預覽（開關是 admin）。 */
export function chatEnabledOf(features: FeaturesResponse, me: MeResponse): boolean {
  return features.chat === true || (me.user !== null && me.chat_preview === true);
}

export function chatAccessOf(features: FeaturesResponse, me: MeResponse, loading: boolean, rounds: number): ChatAccess {
  const access = aiAccessOf(features, me, loading);
  if (access.state === 'loading') return access;
  // 沒有開放時不要請學生去登入或申請：做了也還是不能用。
  if (access.state === 'off' || !chatEnabledOf(features, me)) return { state: 'closed' };
  if (access.state !== 'ready') return access;
  return rounds >= CHAT_LIMITS.roundsPerThread ? { state: 'full' } : access;
}

export function useChatAccess(rounds: number): ChatAccess {
  const features = useFeatures();
  const { me, loading } = useMe();
  return chatAccessOf(features, me, loading, rounds);
}

/** 「用聊天問這題」要不要出現：AI 對這位使用者開放就出現；還沒登入、還沒申請的，到聊天頁再說明下一步。 */
export function useChatOpen(): boolean {
  const features = useFeatures();
  const { me } = useMe();
  return features.auth && features.ai && chatEnabledOf(features, me);
}
