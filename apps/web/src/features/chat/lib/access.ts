/**
 * 第二層（AI）對目前的使用者能不能用、不能用是哪一種（docs/design/chat.md §0、§1）。登入、同意、核准、暫停沿用寫作頁的 aiAccessOf；
 * 這裡另外加：開關沒對這位使用者開放、點數不夠、這段對話的輪數滿了。
 */
import { AI_TASK_POINTS, CHAT_LIMITS, type AiQuotaResponse, type FeaturesResponse, type MeResponse } from '@gsat/shared';
import { useFeatures, useMe } from '../../../lib/api';
import { aiAccessOf, type AiAccess } from '../../writing/lib/access';

export const CHAT_POINTS = AI_TASK_POINTS.assist_chat;

export type ChatAccess = AiAccess | { state: 'closed' } | { state: 'no_points'; period: 'day' | 'month'; resetsAt: string } | { state: 'full' };

/** 公開開關（on），或管理員的預覽（開關是 admin）。 */
export function chatEnabledOf(features: FeaturesResponse, me: MeResponse): boolean {
  return features.chat === true || (me.user !== null && me.chat_preview === true);
}

export function chatAccessOf(features: FeaturesResponse, me: MeResponse, loading: boolean, quota: AiQuotaResponse | null, rounds: number): ChatAccess {
  const access = aiAccessOf(features, me, loading);
  if (access.state === 'loading') return access;
  // 沒有開放時不要請學生去登入或申請：做了也還是不能用。
  if (access.state === 'off' || !chatEnabledOf(features, me)) return { state: 'closed' };
  if (access.state !== 'ready') return access;
  if (rounds >= CHAT_LIMITS.roundsPerThread) return { state: 'full' };
  if (quota) {
    const { points, resets_at } = quota;
    if (points.month_limit - points.month_used < CHAT_POINTS) return { state: 'no_points', period: 'month', resetsAt: resets_at.month };
    if (points.day_limit - points.day_used < CHAT_POINTS) return { state: 'no_points', period: 'day', resetsAt: resets_at.day };
  }
  return access;
}

export function useChatAccess(quota: AiQuotaResponse | null, rounds: number): ChatAccess {
  const features = useFeatures();
  const { me, loading } = useMe();
  return chatAccessOf(features, me, loading, quota, rounds);
}
