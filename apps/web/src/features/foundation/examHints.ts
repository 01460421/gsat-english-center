/** 考題 → 能力的歸納（docs/design/foundation.md §11）。純函式。 */
import type { SkillId, SkillStatus } from '@gsat/shared/foundation';

/** 已經確認過會的：單題的「可能用到」不列。 */
export const SURE: readonly SkillStatus[] = ['confirmed', 'today', 'solid', 'kept', 'precram'];

/** 整份卷子：2 題以上的錯題都指到同一個能力才說；最多 3 個，多的先。 */
export function sharedSkills(wrong: readonly (readonly SkillId[])[]): Array<{ id: SkillId; count: number }> {
  const n = new Map<SkillId, number>();
  for (const ids of wrong) for (const id of new Set(ids)) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 2).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count).slice(0, 3);
}
