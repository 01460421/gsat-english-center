/**
 * 一組要作答的題目：一份卷子，或同一個單元跨年度的歷屆試題。兩種用同一套作答畫面與計分。
 * 單元題組把每年的卷子當成一個大題：label 改成「115-23」（115 學年度第 23 題），作答紀錄與詳解用它當鍵；
 * 畫面上的題號（no）從 1 重新編，不同年度才不會有兩個「第 2 題」。
 */
import { SCIENCE_UNIT_LABELS, scienceItems, type ScienceBlock, type ScienceItem, type ScienceSection, type ScienceSubject } from '@gsat/shared';
import { loadScienceSolutions, type SciencePaper, type ScienceSolutionMap } from './data';
import { SUBJECT_CONFIG } from './subjects';

export interface ScienceSet {
  kind: 'paper' | 'unit';
  /** 作答紀錄的鍵。 */
  id: string;
  subject: ScienceSubject;
  /** 短名稱：「115 自然」「力與牛頓運動定律」。 */
  name: string;
  sections: ScienceSection[];
  reference: ScienceBlock | null;
  /** 題組原本有幾題（篩選後可能只剩幾題）。 */
  groupTotals: ReadonlyMap<string, number>;
  /** 要用時才下載詳解：題號 → 詳解。 */
  loadSolutions: () => Promise<ScienceSolutionMap>;
}

const totalsOf = (sections: readonly ScienceSection[]) => new Map(sections.flatMap((s) => s.groups.map((g) => [g.id, g.items.length] as const)));

export function paperSet(paper: SciencePaper): ScienceSet {
  return {
    kind: 'paper',
    id: paper.id,
    subject: paper.subject,
    name: `${paper.year} ${SUBJECT_CONFIG[paper.subject].short}`,
    sections: paper.sections,
    reference: paper.reference,
    groupTotals: totalsOf(paper.sections),
    loadSolutions: () => loadScienceSolutions(paper.id),
  };
}

export function unitSetId(subject: ScienceSubject, unit: string): string {
  return `unit-${subject}-${unit}`;
}

/** papers 的順序就是畫面的順序（新的年度在前）。 */
export function unitSet(subject: ScienceSubject, unit: string, papers: readonly SciencePaper[]): ScienceSet {
  const totals = new Map<string, number>();
  let no = 0;
  const sections = papers.flatMap((paper): ScienceSection[] => {
    const groups = paper.sections.flatMap((s) =>
      s.groups.flatMap((g) => {
        const items = g.items.filter((i) => i.tags.units.includes(unit)).map((i) => ({ ...i, no: ++no, label: `${paper.year}-${i.label}` }));
        if (items.length === 0) return [];
        const id = `${paper.year}-${g.id}`;
        totals.set(id, g.items.length);
        return [{ ...g, id, items }];
      }),
    );
    if (groups.length === 0) return [];
    const points = groups.reduce((n, g) => n + g.items.reduce((m, i) => m + i.points, 0), 0);
    return [{ id: `y${paper.year}`, type: 'mixed', title: `${paper.year} 學年度`, instructions: '', points_total: points, groups }];
  });
  return {
    kind: 'unit',
    id: unitSetId(subject, unit),
    subject,
    name: SCIENCE_UNIT_LABELS[unit] ?? unit,
    sections,
    reference: papers.find((p) => p.reference)?.reference ?? null,
    groupTotals: totals,
    loadSolutions: async () => {
      const files = await Promise.all(papers.map(async (p) => Object.entries(await loadScienceSolutions(p.id)).map(([no, s]) => [`${p.year}-${no}`, s] as const)));
      return Object.fromEntries(files.flat());
    },
  };
}

export function setItems(set: Pick<ScienceSet, 'sections'>): ScienceItem[] {
  return scienceItems(set);
}

/** 畫面上的題號：整份卷子是題本的題號，單元題組是這一組裡的第幾題。 */
export function itemName(item: Pick<ScienceItem, 'no'>): string {
  return `第 ${item.no} 題`;
}

/** 單元題組的出處：「115 學年度第 23 題」；整份卷子是 null。 */
export function itemOrigin(item: Pick<ScienceItem, 'label'>): string | null {
  const [year, no] = item.label.split('-');
  return no === undefined ? null : `${year} 學年度第 ${no} 題`;
}
