/**
 * 從題庫抽題（純函式）。同一個題組的題目排在一起；題數不夠放整組時只出其中幾題，沒出的前面幾小題由 earlierItems 找出來，
 * 頁面會把題目、答案和它們的圖表一起附上，「承上題」才看得懂。沒做過的先出，同樣都做過時先出上次沒答對的。
 */
import type { Tier, UnitBank, UnitFigure, UnitGroup, UnitItem, UnitTable } from '../../data/units';

export interface Picked {
  /** 題目代號：unit:科目.單元.題組#題號（英文是 bank:uid@版本#題號），和其他頁面共用。 */
  ref: string;
  group: UnitGroup;
  item: UnitItem;
  /** 同一段題文裡的題目難度不同時（國文專區），這一題自己的難度；沒有就是題組的。 */
  tier?: Tier;
  /** 共用題文之外，這一題（或接連幾題，同一個物件）自己另有的題文與圖表：緊接在題目前面。 */
  lead?: Lead;
  /** 題號旁邊要先說的一句（國文專區：這題考還沒讀到的段落）。 */
  note?: string;
}
export interface Lead {
  stem: string | null;
  figures: UnitFigure[];
  tables: UnitTable[];
}
export type Seen = Readonly<Record<string, 0 | 1>>;

export function itemRef(bank: Pick<UnitBank, 'subject' | 'unit'>, group: UnitGroup, no: number): string {
  return group.origin ? `bank:${group.origin}#${no}` : `unit:${bank.subject}.${bank.unit}.${group.key}#${no}`;
}
export const allItems = (bank: UnitBank): Picked[] => bank.groups.flatMap((group) => group.items.map((item) => ({ ref: itemRef(bank, group, item.no), group, item })));

export function byRefs(bank: UnitBank, refs: readonly string[]): Picked[] {
  const all = new Map(allItems(bank).map((p) => [p.ref, p]));
  return refs.flatMap((r) => all.get(r) ?? []);
}

/** 照題庫的順序排，同一個題組的題目排在一起（錯題是照答錯的時間存的）。 */
export function inBankOrder(bank: UnitBank, picked: readonly Picked[]): Picked[] {
  const at = new Map(allItems(bank).map((p, i) => [p.ref, i]));
  return [...picked].sort((a, b) => (at.get(a.ref) ?? 0) - (at.get(b.ref) ?? 0));
}

/** 題目直接接著前面的小題（「承上題」「依上題結果」「第 1 小題」）。漏掉的寫法也看得到前面的題目，只是要自己打開。 */
const FOLLOWS = /承上|承第|承前|接續|沿用|上一?小?題|前一?小?題|前[兩二]題|第\s*[（(]?\s*\d+\s*[)）]?\s*小?題/;
/**
 * 題組裡排在前面、這一頁沒有出的小題，以及這幾題是不是非看不可。
 * 英文題庫的小題各自對著選文作答，不互相接續，不用附。
 */
export function earlierItems(group: UnitGroup, picked: readonly Picked[]): { items: UnitItem[]; needed: boolean } {
  if (group.origin) return { items: [], needed: false };
  const here = new Set(picked.map((p) => p.item.no));
  const last = Math.max(...here);
  const items = group.items.filter((i) => i.no < last && !here.has(i.no));
  return { items, needed: items.length > 0 && picked.some((p) => FOLLOWS.test(p.item.stem) && items.some((i) => i.no < p.item.no)) };
}

const wordsIn = (group: UnitGroup, items: readonly Picked[]): number =>
  [group.stem ?? '', ...items.flatMap((p) => [p.item.stem, ...(p.item.options ?? []).map((x) => x.text)])].join(' ').match(/[A-Za-z][A-Za-z'’-]*/g)?.length ?? 0;

const shuffled = <T>(list: readonly T[], random: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

export interface PickOptions {
  tier: Tier | 'mix';
  count: number;
  /** 只要能自動批改的（分級小測、10 分鐘版）。 */
  autoOnly?: boolean;
  seen?: Seen;
  /** 英文字數的上限（10 分鐘版）：先挑讀得少的題組，超過就停，至少出一組。 */
  maxWords?: number;
  random?: () => number;
}

export function pickItems(bank: UnitBank, o: PickOptions): Picked[] {
  const random = o.random ?? Math.random;
  const seen = o.seen ?? {};
  const groups = bank.groups
    .filter((g) => o.tier === 'mix' || g.tier === o.tier)
    .map((group) => ({ group, items: group.items.filter((i) => !o.autoOnly || i.type !== 'constructed').map((item) => ({ ref: itemRef(bank, group, item.no), group, item })) }))
    .filter((g) => g.items.length > 0);
  /** 越小越先出：0 沒做過、0.5 沒做過但在模擬卷裡、1 上次沒答對、2 上次答對。 */
  const rank = (items: readonly Picked[]) => items.reduce((n, p) => n + (seen[p.ref] === undefined ? (p.item.mock ? 0.5 : 0) : seen[p.ref] === 0 ? 1 : 2), 0) / items.length;
  /** 平均一題要讀多少字，每 60 字一級：同一級裡面仍然隨機。沒有字數上限時不看。 */
  const load = (g: { group: UnitGroup; items: readonly Picked[] }) => (o.maxWords === undefined ? 0 : Math.floor(wordsIn(g.group, g.items) / Math.min(g.items.length, o.count) / 60));
  const pool = shuffled(groups, random).sort((a, b) => rank(a.items) - rank(b.items) || load(a) - load(b));
  let words = 0;
  const out: Picked[] = [];
  const skills = new Set<string>();
  while (out.length < o.count && pool.length > 0) {
    const best = rank(pool[0]!.items);
    const light = load(pool[0]!);
    // 同樣優先的裡面，先挑還沒考到的技能。
    const at = Math.max(0, pool.findIndex((g) => rank(g.items) === best && load(g) === light && g.items.some((p) => p.item.skills.some((s) => !skills.has(s)))));
    const [next] = pool.splice(at, 1);
    const take = [...next!.items].sort((a, b) => rank([a]) - rank([b])).slice(0, o.count - out.length).sort((a, b) => a.item.no - b.item.no);
    if (o.maxWords !== undefined) {
      words += wordsIn(next!.group, take);
      if (out.length > 0 && words > o.maxWords) break;
    }
    out.push(...take);
    for (const p of take) for (const s of p.item.skills) skills.add(s);
  }
  // 由易到難：基礎、進階、頂標；同一級照抽到的順序，同一組的題目相鄰。
  const order: Record<Tier, number> = { basic: 0, advanced: 1, top: 2 };
  return out.map((p, i) => ({ p, i })).sort((a, b) => order[a.p.group.tier] - order[b.p.group.tier] || a.i - b.i).map((x) => x.p);
}

/** 同一個題組連在一起的題目排成一段，題文只出現一次。 */
export function groupPicked(picked: readonly Picked[]): { group: UnitGroup; items: Picked[] }[] {
  const out: { group: UnitGroup; items: Picked[] }[] = [];
  for (const p of picked) {
    const last = out.at(-1);
    if (last?.group === p.group) last.items.push(p);
    else out.push({ group: p.group, items: [p] });
  }
  return out;
}
