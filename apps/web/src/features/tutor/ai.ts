/** 「問 AI」與「存到帳號」要不要出現：看公開開關，或管理員預覽。關著時畫面完全不提。 */
import { useFeatures, useMe } from '../../lib/api';
import { useChatOpen } from '../chat/lib/access';

export function useTutorAi(): boolean {
  const features = useFeatures();
  const { me } = useMe();
  const chat = useChatOpen();
  return chat && (features.tutor === true || (me.user !== null && me.tutor_preview === true));
}
export function useTutorSyncOpen(): boolean {
  const features = useFeatures();
  const { me } = useMe();
  return features.auth && (features.tutorSync === true || (me.user !== null && me.tutor_sync_preview === true));
}
