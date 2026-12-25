/**
 * 一組要作答的題目：一份卷子，或同一個主題跨年度的歷屆試題。兩種用同一套作答畫面與計分。
 * 主題題組把每年的卷子當成一個大題：label 改成「115-23」（115 學年度第 23 題），作答紀錄與詳解用它當鍵；
 * 畫面上的題號（no）從 1 重新編。選文的 id 也加上年度，不同年度的 p9a 才不會撞在一起。
 */
import { CHINESE_UNITS, chineseItems, type ChineseItem, type ChinesePassage, type ChineseSection, type ChineseUnit } from '@gsat/shared';
import { loadChineseSolutions, type ChinesePaper, type ChineseSolutions } from './data';

export interface ChineseSet {
  kind: 'paper' | 'unit';
  /** 作答紀錄的鍵。 */
  id: string;
  /** 短名稱：「115 國綜」「古典詩詞曲」。 */
  name: string;
  sections: ChineseSection[];
  /** 題組原本有幾題（篩選後可能只剩幾題）。 */
  groupTotals: ReadonlyMap<string, number>;
  /** 題組 → 這一組裡用到它的選文的每一題（篩選前）。語譯與補註的作者要這些題目都看過答案才出現，不能只看篩選後留下的。 */
  groupLabels: ReadonlyMap<string, readonly string[]>;
  /** 要用時才下載詳解。 */
  loadSolutions: () => Promise<ChineseSolutions>;
}

const labelsOf = (sections: readonly ChineseSection[]) => new Map(sections.flatMap((s) => s.groups.map((g) => [g.id, g.items.map((i) => i.label)] as const)));
const totalsOf = (sections: readonly ChineseSection[]) => new Map(sections.flatMap((s) => s.groups.map((g) => [g.id, g.items.length] as const)));

export function paperSet(paper: ChinesePaper): ChineseSet {
  return {
    kind: 'paper',
    id: paper.id,
    name: `${paper.year} 國綜`,
    sections: paper.sections,
    groupTotals: totalsOf(paper.sections),
    groupLabels: labelsOf(paper.sections),
    loadSolutions: () => loadChineseSolutions(paper.id),
  };
}

export function unitSetId(unit: string): string {
  return `unit-${unit}`;
}
export const unitPath = (unit: string): string => `/chinese/units/${unit}`;

/** papers 的順序就是畫面的順序（新的年度在前）。 */
export function unitSet(unit: ChineseUnit, papers: readonly ChinesePaper[]): ChineseSet {
  const totals = new Map<string, number>();
  let no = 0;
  const sections = papers.flatMap((paper): ChineseSection[] => {
    const key = (id: string) => `${paper.year}-${id}`;
    const passage = (p: ChinesePassage): ChinesePassage => ({ ...p, id: key(p.id) });
    const groups = paper.sections.flatMap((s) =>
      s.groups.flatMap((g) => {
        const items = g.items
          .filter((i) => i.tags.units.includes(unit))
          .map((i) => ({
            ...i,
            no: ++no,
            label: key(i.label),
            passages: i.passages.map(passage),
            refs: i.refs.map((r) => (r.passage === null ? r : { ...r, passage: key(r.passage) })),
          }));
        if (items.length === 0) return [];
        totals.set(key(g.id), g.items.length);
        // 「第一題（占8分）」是整份卷子的配分，主題題組不列。
        return [{ ...g, id: key(g.id), heading: null, passages: g.passages.map(passage), items }];
      }),
    );
    if (groups.length === 0) return [];
    const points = groups.reduce((n, g) => n + g.items.reduce((m, i) => m + i.points, 0), 0);
    return [{ id: `y${paper.year}`, type: 'mixed', title: `${paper.year} 學年度`, instructions: '', points_total: points, groups }];
  });
  return {
    kind: 'unit',
    id: unitSetId(unit),
    name: CHINESE_UNITS[unit],
    sections,
    groupTotals: totals,
    groupLabels: labelsOf(sections),
    loadSolutions: async () => {
      const files = await Promise.all(papers.map(async (p) => ({ year: p.year, sol: await loadChineseSolutions(p.id) })));
      return {
        items: Object.fromEntries(
          files.flatMap(({ year, sol }) =>
            Object.entries(sol.items).map(([n, s]) => [`${year}-${n}`, { ...s, evidence: s.evidence.map((e) => (e.passage === null ? e : { ...e, passage: `${year}-${e.passage}` })) }] as const),
          ),
        ),
        passages: Object.fromEntries(files.flatMap(({ year, sol }) => Object.entries(sol.passages).map(([id, t]) => [`${year}-${id}`, t] as const))),
      };
    },
  };
}

export function setItems(set: Pick<ChineseSet, 'sections'>): ChineseItem[] {
  return chineseItems(set);
}

/** 畫面上的題號：整份卷子是題本的題號，主題題組是這一組裡的第幾題。 */
export function itemName(item: Pick<ChineseItem, 'no'>): string {
  return `第 ${item.no} 題`;
}

/** 主題題組的出處：「115 學年度第 23 題」；整份卷子是 null。 */
export function itemOrigin(item: Pick<ChineseItem, 'label'>): string | null {
  const [year, no] = item.label.split('-');
  return no === undefined ? null : `${year} 學年度第 ${no} 題`;
}

/** 主題題組的「115-23」是哪一份卷子的哪一題。 */
export function pastPlace(label: string): readonly [paper: string, label: string] | null {
  const [year, no] = label.split('-');
  return no === undefined ? null : [`gsat-chinese-${year}`, no];
}

/** 這一題會用到、已經下架的選文。 */
export function removedPassages(item: Pick<ChineseItem, 'passages'>, group: readonly ChinesePassage[]): ChinesePassage[] {
  return [...group, ...item.passages].filter((p) => p.removed);
}

/** 選文怎麼稱呼：「甲文」；沒有代號時用標題，再沒有就是「選文」。 */
export function passageName(p: Pick<ChinesePassage, 'label' | 'title'>): string {
  if (p.label) return `${p.label}文`;
  return p.title ?? '選文';
}
