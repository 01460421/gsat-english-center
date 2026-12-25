/**
 * 缺的能力先補哪一個（docs/design/foundation.md §4、§8）。找起點的結果頁、今天這一輪與科目頁都用這一支，三個地方才會說同一個。
 */
import type { FoundationSubject, SkillId } from '../ids';

export interface OrderSkill {
  id: SkillId;
  subject: FoundationSubject;
  needs: readonly SkillId[];
  /** 階段 1–3。 */
  stage?: number | undefined;
}
/** 同學科的先備一共有幾個（往前全部走一遍）。 */
export function depthOf(id: SkillId, skills: ReadonlyMap<SkillId, OrderSkill>, seen = new Set<SkillId>()): number {
  const s = skills.get(id);
  for (const n of s?.needs ?? []) {
    if (skills.get(n)?.subject !== s!.subject || seen.has(n)) continue;
    seen.add(n);
    depthOf(n, skills, seen);
  }
  return seen.size;
}
/** 同一科裡：先備最少的先，再看階段，最後照能力表的順序。 */
export function startOrder(ids: readonly SkillId[], skills: ReadonlyMap<SkillId, OrderSkill>): SkillId[] {
  const place = new Map([...skills.keys()].map((id, i) => [id, i]));
  return ids
    .map((id) => ({ id, depth: depthOf(id, skills), stage: skills.get(id)?.stage ?? 1, at: place.get(id) ?? 0 }))
    .sort((a, b) => a.depth - b.depth || a.stage - b.stage || a.at - b.at)
    .map((x) => x.id);
}
