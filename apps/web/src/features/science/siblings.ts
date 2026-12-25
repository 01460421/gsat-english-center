/**
 * 題組只列出一部分的題目時（依主題挑題、篩選），找出「沒有它就做不出來」的同組題目：
 *   「承第24題」「第24題」  題文點名的那一題
 *   「承第1小題」        101–110 非選擇題同一大題的那一小題（「一、1」）
 *   「承上題」「上題題幹」「前一題」  題本上的前一題
 *   「圖11」「表2」「式3」  圖、表、算式寫在同組另一題裡
 * 被找出來的題目如果又要靠別題，一併帶出來。畫面把它們唯讀列在題目上面（components/ScienceItem.tsx）。
 */
import type { ScienceBlock, ScienceItem } from '@gsat/shared';

/** 圖號、表號、式號的寫法統一：「式（3）」「圖 $11$」→「式3」「圖11」。 */
const normal = (text: string) => text.replace(/[\s$（）()]/g, '');
const itemText = (i: ScienceItem) => [i.stem, ...Object.values(i.options ?? {})].join('\n');

/** 這一段自己帶的圖號、表號。 */
function labels(block: Pick<ScienceBlock, 'figures' | 'tables'>): string[] {
  const names = [...block.figures.map((f) => f.label ?? ''), ...block.tables.map((t) => t.caption ?? '')];
  return names.flatMap((n) => /^[圖表][\d一二三四五六七八九十]+/.exec(normal(n))?.[0] ?? []);
}

/** 一題直接用到的同組題目。siblings 是題組原本的全部題目，照題本順序；group 是共用題文。 */
function directNeeds(item: ScienceItem, siblings: readonly ScienceItem[], group: Pick<ScienceBlock, 'stem' | 'figures' | 'tables'>): ScienceItem[] {
  const at = siblings.findIndex((s) => s.label === item.label);
  const text = normal(itemText(item));
  const out = new Set<ScienceItem>();
  // 「第24題」；「承49題」少一個「第」字的也算。「承（1）」是同一題自己的小題，後面沒有「題」字。
  for (const m of itemText(item).matchAll(/[承第]\s*\$?(\d+)\$?\s*題/g)) {
    const named = siblings.find((s) => s.label.split('-').at(-1) === m[1]);
    if (named) out.add(named);
  }
  for (const m of itemText(item).matchAll(/第\s*\$?(\d+)\$?\s*小題/g)) {
    const named = siblings.find((s) => s.label.endsWith(`、${m[1]}`));
    if (named) out.add(named);
  }
  const previous = siblings[at - 1];
  if (previous && /(?<!以)上一?題|前一?題/.test(text)) out.add(previous);
  const here = new Set([...labels(group), ...labels(item)]);
  for (const s of siblings) {
    if (s.label !== item.label && labels(s).some((l) => !here.has(l) && new RegExp(`${l}(?![\\d一二三四五六七八九十])`).test(text))) out.add(s);
  }
  for (const [formula] of text.matchAll(/式\d+/g)) {
    const has = (t: string) => new RegExp(`${formula}(?!\\d)`).test(normal(t));
    const source = has(group.stem ?? '') ? undefined : siblings.slice(0, Math.max(0, at)).find((s) => has(itemText(s)));
    if (source) out.add(source);
  }
  out.delete(item);
  return [...out].filter((s) => s.label !== item.label);
}

/** 沒列出來、但列出來的題目用得到的同組題目（照題本順序）。 */
export function neededSiblings(shown: readonly ScienceItem[], siblings: readonly ScienceItem[], group: Pick<ScienceBlock, 'stem' | 'figures' | 'tables'>): ScienceItem[] {
  const visible = new Set(shown.map((i) => i.label));
  if (siblings.every((s) => visible.has(s.label))) return [];
  const needed = new Set<string>();
  const queue = [...shown];
  for (let item = queue.pop(); item; item = queue.pop()) {
    for (const s of directNeeds(item, siblings, group)) {
      if (visible.has(s.label) || needed.has(s.label)) continue;
      needed.add(s.label);
      queue.push(s);
    }
  }
  return siblings.filter((s) => needed.has(s.label));
}
