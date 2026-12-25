/**
 * 一組要作答的題目：一份卷子，或同一個主題跨年度的歷屆試題。兩種用同一套作答畫面與計分。
 * 主題題組把每年的卷子當成一個大題：label 改成「115-23」（115 學年度第 23 題），作答紀錄與詳解用它當鍵；
 * 畫面上的題號（no）從 1 重新編，不同年度才不會有兩個「第 2 題」。
 */
import { SCIENCE_UNIT_LABELS, scienceCorrectRate, scienceInSyllabus, scienceItems, type ScienceBlock, type ScienceItem, type ScienceSection, type ScienceSubject } from '@gsat/shared';
import { loadScienceSolutions, type SciencePaper, type ScienceSolutionMap } from './data';
import { YEAR_RANGES, examName, isOldPaper, paperName, type YearRange } from './subjects';

export interface ScienceSet {
  kind: 'paper' | 'unit';
  /** 作答紀錄的鍵。 */
  id: string;
  subject: ScienceSubject;
  /** 考試與考科：「分科物理」「指考物理」。 */
  exam: string;
  /** 短名稱：「115 自然」「力與牛頓運動定律」。 */
  name: string;
  sections: ScienceSection[];
  reference: ScienceBlock | null;
  /** 題組原本的全部題目（篩選後可能只列出幾題，其他題的題文與圖還是可能用得到）。 */
  groupItems: ReadonlyMap<string, readonly ScienceItem[]>;
  /** 要用時才下載詳解：題號 → 詳解。 */
  loadSolutions: () => Promise<ScienceSolutionMap>;
}

export function paperSet(paper: SciencePaper): ScienceSet {
  return {
    kind: 'paper',
    id: paper.id,
    subject: paper.subject,
    exam: examName(paper.subject, isOldPaper(paper)),
    name: paperName(paper),
    sections: paper.sections,
    reference: paper.reference,
    groupItems: new Map(paper.sections.flatMap((s) => s.groups.map((g) => [g.id, g.items] as const))),
    loadSolutions: () => loadScienceSolutions(paper.id),
  };
}

export function unitSetId(subject: ScienceSubject, unit: string, range: YearRange = YEAR_RANGES[0]): string {
  return `unit-${subject}-${unit}${range.old ? `-${range.key}` : ''}`;
}

/** 卷子代號的最後一段：「115」「109r」（109 有正式考試與補考，光看學年度分不出來）。 */
const yearKey = (paper: Pick<SciencePaper, 'id'>) => paper.id.split('-').at(-1) ?? '';

const PAPER_PREFIX: Record<ScienceSubject, string> = { science: 'gsat-nat', physics: 'ast-phy', chemistry: 'ast-chem', biology: 'ast-bio' };
/** 主題題組的「115-23」是哪一份卷子的哪一題。 */
export function pastPlace(subject: ScienceSubject, label: string): readonly [paper: string, label: string] | null {
  const [year, no] = splitLabel(label);
  return year === null ? null : [`${PAPER_PREFIX[subject]}-${year}`, no];
}

/** 一題在哪一份卷子：整份卷子的 setId 就是卷子代號，主題題組看題號前面的年度。 */
export function placeOf(setId: string, label: string): readonly [paper: string, label: string] {
  const subject = /^unit-([a-z]+)-/.exec(setId)?.[1];
  return (subject !== undefined && pastPlace(subject as ScienceSubject, label)) || [setId, label];
}

/** papers 的順序就是畫面的順序（新的年度在前）。超出現行課程的題目不收，只當同題組的參考。 */
export function unitSet(subject: ScienceSubject, unit: string, papers: readonly SciencePaper[], range: YearRange = YEAR_RANGES[0]): ScienceSet {
  const groupItems = new Map<string, readonly ScienceItem[]>();
  let no = 0;
  const sections = papers.flatMap((paper): ScienceSection[] => {
    const year = yearKey(paper);
    const groups = paper.sections.flatMap((s) =>
      s.groups.flatMap((g) => {
        const all = g.items.map((i) => ({ ...i, label: `${year}-${i.label}` }));
        const items = all.filter((i) => i.tags.units.includes(unit) && scienceInSyllabus(i)).map((i) => ({ ...i, no: ++no }));
        if (items.length === 0) return [];
        const id = `${year}-${g.id}`;
        groupItems.set(id, all);
        return [{ ...g, id, items }];
      }),
    );
    if (groups.length === 0) return [];
    const points = groups.reduce((n, g) => n + g.items.reduce((m, i) => m + i.points, 0), 0);
    return [{ id: `y${year}`, type: 'mixed', title: yearName(year), instructions: '', points_total: points, groups }];
  });
  return {
    kind: 'unit',
    id: unitSetId(subject, unit, range),
    subject,
    exam: examName(subject, range.old),
    name: SCIENCE_UNIT_LABELS[unit] ?? unit,
    sections,
    reference: papers.find((p) => p.reference)?.reference ?? null,
    groupItems,
    loadSolutions: async () => {
      const files = await Promise.all(papers.map(async (p) => Object.entries(await loadScienceSolutions(p.id)).map(([no, s]) => [`${yearKey(p)}-${no}`, s] as const)));
      return Object.fromEntries(files.flat());
    },
  };
}

export function setItems(set: Pick<ScienceSet, 'sections'>): ScienceItem[] {
  return scienceItems(set);
}

/** 有沒有官方的全國答對率可以對照（學測自然有，分科測驗沒有）；沒有時只列本站估計的難度，不寫任何全國數字。 */
export function hasNationalRates(set: Pick<ScienceSet, 'sections'>): boolean {
  return setItems(set).some((i) => scienceCorrectRate(i) !== null);
}

const yearName = (key: string) => (key.endsWith('r') ? `${key.slice(0, -1)} 學年度補考` : `${key} 學年度`);
const splitLabel = (label: string): [year: string | null, no: string] => {
  const at = label.indexOf('-');
  return at < 0 ? [null, label] : [label.slice(0, at), label.slice(at + 1)];
};
/** 題本的題號；101–110 的非選擇題另外編號：「一、2」。 */
const numberName = (no: string) => (/^\d+$/.test(no) ? `第 ${no} 題` : `非選擇題${no}`);

/** 畫面上的題號（表格、題號列用的短寫法）：整份卷子是題本的題號，主題題組是這一組裡的第幾題。 */
export function itemNumber(item: Pick<ScienceItem, 'no' | 'label'>): string {
  const [year, no] = splitLabel(item.label);
  return year === null ? no : String(item.no);
}

export function itemName(item: Pick<ScienceItem, 'no' | 'label'>): string {
  return numberName(itemNumber(item));
}

/** 主題題組的出處：「115 學年度第 23 題」；整份卷子是 null。 */
export function itemOrigin(item: Pick<ScienceItem, 'label'>): string | null {
  const [year, no] = splitLabel(item.label);
  return year === null ? null : `${yearName(year)}${numberName(no)}`;
}
