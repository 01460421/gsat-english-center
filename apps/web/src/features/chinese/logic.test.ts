/** 國綜頁面的純邏輯：篩選、主題題組、搜尋、出處、段號、非選擇題的作答鍵。 */
import { describe, expect, it, vi } from 'vitest';
import { answeredChoices, writtenKey } from './attempt';
import { creditLines, hasParagraphNumbers, poemLines } from './components/PassageView';
import type { ChineseSearchRow } from './data';
import { NO_FILTER, filterParams, filterSections, parseFilter } from './filter';
import { SEARCH_MAX, searchRows } from './search';
import { itemOrigin, paperSet, passageName, setItems, unitSet } from './sets';
import { MINI_114, MINI_115, MINI_SEARCH, passage } from './testFixtures';

const labels = (sections: typeof MINI_115.sections) => setItems({ sections }).map((i) => i.label);

describe('篩選', () => {
  it('網址來回一致，其他參數不動；不認得的值當成沒選', () => {
    const f = { type: 'multi', unit: 'poetry_classical', level: '超越頂標', miss: true } as const;
    const p = filterParams(new URLSearchParams('item=3'), f);
    expect(p.toString()).toBe('item=3&type=multi&unit=poetry_classical&level=3&miss=1');
    expect(parseFilter(p)).toEqual(f);
    expect(filterParams(p, NO_FILTER).toString()).toBe('item=3');
    expect(parseFilter(new URLSearchParams('type=x&unit=y&level=9'))).toEqual(NO_FILTER);
  });
  it('留下符合的小題，題組的選文都在；沒拿滿分包含部分得分與沒寫，不含非選擇題', () => {
    const multi = filterSections(MINI_115.sections, { ...NO_FILTER, type: 'multi' });
    expect(labels(multi)).toEqual(['3']);
    expect(multi[0]?.groups[0]?.passages).toHaveLength(2);
    expect(labels(filterSections(MINI_115.sections, { ...NO_FILTER, miss: true }, { '1': 'B', '2': 'B', '3': ['A'], '5': 'B' }))).toEqual(['3']);
    expect(labels(filterSections(MINI_115.sections, { ...NO_FILTER, miss: true }))).toEqual(['1', '2', '3', '5']);
  });
});

describe('主題題組', () => {
  it('重新編號，題號與選文代號加上年度，段落指稱跟著改；不列大題配分', () => {
    const set = unitSet('prose_fiction', [MINI_115, MINI_114]);
    const items = setItems(set);
    expect(items.map((i) => [i.no, i.label])).toEqual([[1, '115-2'], [2, '115-3'], [3, '114-2'], [4, '114-3']]);
    expect(items[2]?.refs[0]?.passage).toBe('114-p2a');
    expect(set.sections[1]?.groups[0]?.passages.map((p) => p.id)).toEqual(['114-p2a', '114-p2b']);
    expect(set.groupTotals.get('115-s1g2')).toBe(3);
    expect(itemOrigin(items[2]!)).toBe('114 學年度第 2 題');
    expect(itemOrigin(setItems(paperSet(MINI_115))[0]!)).toBeNull();
  });
  it('詳解的鍵與原文依據一起加上年度', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = /solutions\/(.+)\.json$/.exec(url)?.[1];
      return new Response(JSON.stringify({ id, items: { '2': { no: 2, evidence: [{ passage: 'p2a', paragraph: 2, quote: null, point: 'x' }] } }, passages: { p2b: { translation: [], glossary: [] } } }), { status: 200 });
    }));
    const sol = await unitSet('prose_fiction', [MINI_115, MINI_114]).loadSolutions();
    expect(Object.keys(sol.items)).toEqual(['115-2', '114-2']);
    expect(sol.items['114-2']?.evidence[0]?.passage).toBe('114-p2a');
    expect(Object.keys(sol.passages)).toEqual(['115-p2b', '114-p2b']);
    vi.unstubAllGlobals();
  });
});

describe('搜尋', () => {
  it('每個詞都要出現；台、臺相同；作者符合的排前面', () => {
    expect(searchRows(MINI_SEARCH, '台灣').hits[0]).toMatchObject({ match: '臺灣' });
    expect(searchRows(MINI_SEARCH, '河邊').hits.map((h) => h.row.kind)).toEqual(['passage', 'item']);
    expect(searchRows(MINI_SEARCH, '林某 豆花').total).toBe(1);
    expect(searchRows(MINI_SEARCH, '林某 臺灣').total).toBe(0);
    expect(searchRows(MINI_SEARCH, '  ')).toEqual({ hits: [], total: 0 });
  });
  it('只列前幾筆，但回報總數', () => {
    const many: ChineseSearchRow[] = Array.from({ length: SEARCH_MAX + 5 }, (_, i) => ({ ...MINI_SEARCH[0]!, nos: [i + 1] }));
    const { hits, total } = searchRows(many, '河邊');
    expect([hits.length, total]).toEqual([SEARCH_MAX, SEARCH_MAX + 5]);
  });
});

describe('選文', () => {
  it('題本印了作者就只列出處；本站補註的作者看完答案才出現，並寫明是補的', () => {
    expect(creditLines(passage('a'), false)).toEqual(['出處：改寫自林某〈河邊〉']);
    const filled = passage('b', { source: { printed: null }, credit: { authors: [{ name: '王某', role: '作者' }], work: '〈秋〉', filled_in: true, note: null } });
    expect(creditLines(filled, false).join()).not.toContain('王某');
    const speaker = { ...filled, paragraphs: [{ n: null, kind: 'speech' as const, speaker: '王某', text: '一句話' }] };
    expect(creditLines(speaker, false)).toEqual(['題本沒有印出處；這篇的題目都看過答案後，顯示本站補註的作品。']);
    expect(creditLines(speaker, true)).toEqual(['作品：〈秋〉（題本沒有印，本站補註）']);
    expect(creditLines(filled, true)).toEqual(['作者：王某・作品：〈秋〉（題本沒有印，本站補註）']);
    expect(creditLines(passage('c', { source: { printed: null }, credit: { authors: [], work: null, filled_in: false, note: null } }), true)).toEqual(['題本沒有印出處。']);
  });
  it('兩段以上的文章標段號；一段的、一句一段的短句不標', () => {
    expect(hasParagraphNumbers(passage('a'))).toBe(true);
    expect(hasParagraphNumbers({ paragraphs: [{ n: 1, kind: 'p', text: '只有一段的文章，再長也不需要段號，因為題目不會這樣指。' }] })).toBe(false);
    expect(hasParagraphNumbers({ paragraphs: [1, 2, 3].map((n) => ({ n, kind: 'p' as const, text: '甲、短句' })) })).toBe(false);
  });
  it('現代詩的／換成分行；選文的稱呼', () => {
    expect(poemLines('一／二 ／ 三')).toBe('一\n二\n三');
    expect([passageName({ label: '甲', title: null }), passageName({ label: null, title: '秋' }), passageName({ label: null, title: null })]).toEqual(['甲文', '秋', '選文']);
  });
});

it('非選擇題打的字不算已答的選擇題', () => {
  expect(answeredChoices({ '1': 'A', '3': [], [writtenKey('4')]: ['秋天'] })).toBe(1);
});
