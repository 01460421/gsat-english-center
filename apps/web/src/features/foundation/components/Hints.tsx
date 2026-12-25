/** 考題結果、學習報告、加強卷裡的基礎能力連結。內容只有「可能用到」：錯一題不代表那個能力不會。 */
import type { SkillId } from '@gsat/shared/foundation';
import { skillsForCodes, statusOf } from '@gsat/shared/foundation/engine';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { Row, Rows } from '../../../components/ui/Card';
import type { BridgeFile } from '@gsat/shared/foundation/engine';
import { loadBridge, loadMap, type SkillMap } from '../data';
import { SURE, sharedSkills } from '../examHints';
import { nameList } from '../next';
import { useFoundation } from '../store';

const refOf = (paper: string, label: string): string => `exam:${paper}#${label}`;
const fixPath = (skill: SkillId, from: string): string => `/foundation/fix?${new URLSearchParams({ skill, from }).toString()}`;

/** 連結要的兩個檔。 */
export interface HintData {
  map: SkillMap;
  bridge: BridgeFile;
}
export const loadHintData = async (): Promise<HintData> => {
  const [map, bridge] = await Promise.all([loadMap('map'), loadBridge()]);
  return { map, bridge };
};
const publishedIn = (map: SkillMap, ids: readonly SkillId[]): SkillId[] => ids.filter((id) => map.skills.has(id));

export function PaperHints({ data, paper, wrong, from }: { data: HintData; paper: string; wrong: readonly string[]; from: string }) {
  const { items } = data.bridge;
  const { skills } = data.map;
  const id = useId();
  const list = sharedSkills(wrong.map((label) => publishedIn(data.map, items[refOf(paper, label)] ?? [])));
  if (list.length === 0) return null;
  return (
    <section aria-labelledby={id} className="mt-8">
      <h3 id={id} className="text-card font-bold">
        先補基礎
      </h3>
      <p className="mt-1 text-meta text-muted">答錯的題目裡，有些用到同一個基礎。先試 2 題就知道要不要補。</p>
      <Rows className="mt-2">
        {list.map((x) => (
          <Row key={x.id} to={fixPath(x.id, from)} title={skills.get(x.id)!.name} note={`有 ${x.count} 題都用到`} />
        ))}
      </Rows>
    </section>
  );
}

export function ItemHint({ data, paper, label, from }: { data: HintData; paper: string; label: string; from: string }) {
  const { rows } = useFoundation();
  const { skills } = data.map;
  const ref = refOf(paper, label);
  const ids = publishedIn(data.map, data.bridge.items[ref] ?? []);
  if (ids.length === 0) return null;
  const todo = ids.filter((id) => !SURE.includes(statusOf(rows.get(id))));
  if (todo.length === 0) return <p className="text-meta text-muted">這一題用到的基礎你都練過了，看解析找出卡在哪一步。</p>;
  return (
    <p>
      <Link to={`/foundation/fix?${new URLSearchParams({ ref, from }).toString()}`} className="inline-flex min-h-11 items-center gap-1 font-medium underline underline-offset-2">
        <span>這一題可能用到：{nameList(todo.map((id) => skills.get(id)!.name))}</span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </Link>
    </p>
  );
}

export function CodeHints({ data, codes, from }: { data: HintData; codes: readonly string[]; from: string }) {
  const { skills } = data.map;
  const id = useId();
  const ids = publishedIn(data.map, [...new Set(codes.flatMap((c) => skillsForCodes([c], 1)))]).slice(0, 4);
  if (ids.length === 0) return null;
  return (
    <section aria-labelledby={id} className="report-screen-only">
      <h3 id={id} className="text-meta font-semibold">
        可以先補的基礎
      </h3>
      <Rows className="mt-1">
        {ids.map((x) => (
          <Row key={x} to={fixPath(x, from)} title={skills.get(x)!.name} />
        ))}
      </Rows>
    </section>
  );
}
