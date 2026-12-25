/** 國文專區的搜尋（純函式）：篇名、作者、解釋、詞例與原文。每個詞都要找得到；臺／台、全形半形、標點不影響。 */
import type { SearchRow } from './data';
import { KIND_INFO, LIBRARY_KINDS, type LibraryKind } from './kinds';

export const LIBRARY_SEARCH_MAX = 40;
/** 同一個字的不同寫法，每組換成第一個字；一個字換一個字，句子的位置才不會跑掉。只用來比對，不會顯示。 */
const VARIANTS = ['臺台', '沉沈', '裡裏', '群羣', '峰峯', '眾衆', '為爲', '麵麪', '啟啓', '污汙', '祕秘', '線綫', '唇脣', '床牀', '痴癡', '嘆歎', '跡迹蹟', '遊游', '佔占', '布佈', '採采', '說説', '真眞', '青靑', '戶户', '教敎', '內内', '歲嵗', '卻却', '閒閑', '豔艷', '猿猨', '雞鷄', '腳脚', '杯盃', '踪蹤', '煙烟', '窗窻', '岩巖', '夢梦', '憑凭', '傑杰', '輝煇', '樑梁', '決决', '修脩', '凶兇', '略畧', '舖鋪', '婿壻', '韻韵'];
const SAME = new Map(VARIANTS.flatMap((g) => [...g].slice(1).map((c) => [c, g[0]!] as const)));
const SAME_RE = new RegExp(`[${[...SAME.keys()].join('')}]`, 'g');
const ZHUYIN = /[\u3105-\u312f\u31a0-\u31bf˙ˊˇˋ]/g;
export const fold = (s: string): string => s.normalize('NFKC').toLowerCase().replace(SAME_RE, (c) => SAME.get(c)!).replace(/[\s〈〉《》「」『』，。、；：！？．・,.;:!?()（）—…·]/g, '');
export const searchTerms = (query: string): string[] => query.replace(ZHUYIN, '').split(/[\s，、,]+/).map(fold).filter((t) => t !== '');

/** 注音還沒選字（「ㄙㄨ」）：不搜尋，也不說找不到。 */
export const onlyZhuyin = (query: string): boolean => query.trim() !== '' && searchTerms(query).length === 0 && query.search(ZHUYIN) >= 0;

/** 作者的字號：學生打的 → 資料裡寫的。整個詞一樣才換，「東坡志林」照原樣找。 */
const NAMES: Record<string, string> = { 蘇東坡: '蘇軾', 東坡: '蘇軾', 東坡居士: '蘇軾', 李太白: '李白', 太白: '李白', 杜子美: '杜甫', 杜少陵: '杜甫', 杜工部: '杜甫', 白樂天: '白居易', 王摩詰: '王維', 韓退之: '韓愈', 韓昌黎: '韓愈', 柳子厚: '柳宗元', 歐陽永叔: '歐陽脩', 王介甫: '王安石', 王荊公: '王安石', 李易安: '李清照', 辛稼軒: '辛棄疾', 稼軒: '辛棄疾', 陸放翁: '陸游', 陶潛: '陶淵明', 陶靖節: '陶淵明', 諸葛孔明: '諸葛亮', 孔明: '諸葛亮', 太史公: '司馬遷', 曹子建: '曹植', 曹孟德: '曹操', 歸震川: '歸有光', 蒲留仙: '蒲松齡', 論說文: '論說', 議論文: '論說', 判斷句式: '判斷句', 被動式: '被動句', 倒裝句型: '倒裝句', 省略句式: '省略句', 對仗: '對偶', 比喻: '譬喻', 擬人: '轉化', 誇張: '誇飾', 對比: '映襯', 反詰: '反問句' };
const ALIAS = new Map(Object.entries(NAMES).map(([k, v]) => [fold(k), fold(v)]));

/** 學生會打、但內容裡不會寫的詞（「文言文」「作文」「詞性」）：帶到那一類的清單。 */
export interface Place {
  to: string;
  title: string;
  note: string;
}
const WORDS: Partial<Record<LibraryKind, string>> = {
  core: '文言文 文言 古文 課文 選文 十五篇 核心古文 核心選文',
  extra: '文言文 文言 古文 課外 論說文',
  poems: '古詩 唐詩 宋詞 元曲 詩詞 詩詞曲 絕句 律詩 近體詩 樂府',
  modern: '白話文 現代文 新詩 現代詩 散文 小說 圖表 圖文 閱讀測驗 混合題',
  idioms: '四字成語 詞語',
  forms: '字音 字形 注音 讀音 錯字 錯別字 形近字 形似字 同音字 多音字 破音字 國字',
  words: '虛詞 實詞 一字多義 詞性 詞類 詞類活用 詞性活用 通同字 通假字 通假 假借 古今異義 句式 句型 特殊句式',
  lore: '文學史 國學常識 國學 文化常識 常識 應用文 題辭 稱謂 書信 節日 節慶 年齡代稱',
  writing: '作文 國寫 寫作 知性題 情意題 知性 情意 論說文 議論文 抒情文 記敘文 國語文寫作',
  links: '字典 辭典 參考資料',
};
const PAGES: readonly (Place & { words: string })[] = [
  { to: '/zh/unit/grammar_rhetoric', title: '語法、修辭與文意銜接', note: '這個單元會用到的內容', words: '修辭 修辭法 修辭格 語法 文法 句式 句型 特殊句式 倒裝句 判斷句 被動句 省略句 寫作手法' },
  { to: '/zh/top', title: '頂標題', note: '比較難的題目', words: '頂標 難題' },
];
const kindPlace = (k: LibraryKind): Place => ({ to: `/zh/${k}`, title: KIND_INFO[k].name, note: KIND_INFO[k].note });
const PLACES = [...LIBRARY_KINDS.map((k) => ({ ...kindPlace(k), words: WORDS[k] ?? '' })), ...PAGES].map(({ words, ...place }) => ({ place, name: fold(place.title), words: new Set(words.split(' ').map(fold)) }));
/** 頁面名稱打了兩個字以上，或打的是上面那些詞。 */
export function searchPlaces(query: string): Place[] {
  const q = searchTerms(query).join('');
  return q === '' ? [] : PLACES.filter((p) => p.words.has(q) || (q.length >= 2 && p.name.includes(q))).map((p) => p.place);
}
/** 什麼都找不到時列出來的。 */
export const BROWSE: readonly Place[] = (['core', 'extra', 'poems', 'modern', 'idioms', 'forms', 'words', 'lore', 'writing'] as const).map(kindPlace);

export interface LibraryHit {
  id: string;
  kind: LibraryKind;
  title: string;
  sub: string;
  /** 在哪一句找到的。 */
  line?: { id: string; text: string };
}
interface Folded {
  row: SearchRow;
  title: string;
  about: string;
  lines: string[];
  /** 句式與手法的名稱，在哪一句。 */
  names: [name: string, line: string][];
}
const cache = new WeakMap<readonly SearchRow[], Folded[]>();
function foldedRows(rows: readonly SearchRow[]): Folded[] {
  let list = cache.get(rows);
  if (!list) {
    list = rows.map((row) => ({ row, title: fold(row.t), about: fold(`${row.s} ${row.m ?? ''}`), lines: (row.x ?? []).map((x) => fold(x[1])), names: (row.p ?? []).map(([name, line]) => [fold(name), line]) }));
    cache.set(rows, list);
  }
  return list;
}

/** 沒有空格的「蘇軾赤壁賦」「師說韓愈」：能不能切成兩個字以上的幾段，每一段都在篇名或說明裡，而且至少一段在篇名裡。 */
function splits(term: string, title: string, about: string): boolean {
  const go = (rest: string, named: boolean): boolean => {
    if (rest === '') return named;
    for (let n = rest.length; n >= 2; n -= 1) {
      const part = rest.slice(0, n);
      const inTitle = title.includes(part);
      if ((inTitle || about.includes(part)) && go(rest.slice(n), named || inTitle)) return true;
    }
    return false;
  };
  return term.length >= 4 && go(term, false);
}

interface Match {
  rank: number;
  line?: [id: string, text: string] | undefined;
}
/** 一筆內容合不合這幾個詞；rank 越小越前面：篇名完全相同、篇名開頭、篇名裡有、說明裡有、內文裡有。 */
function matchRow(f: Folded, terms: readonly string[]): Match | null {
  // 引文常常跨兩句（「醉翁之意不在酒，在乎山水之間也」），所以也看整篇接起來。
  const all = f.title + f.about + f.lines.join('');
  const whole = terms.join('');
  if (terms.every((t) => all.includes(t))) {
    const inTitle = terms.every((t) => f.title.includes(t));
    const inAbout = terms.every((t) => f.title.includes(t) || f.about.includes(t));
    const rank = f.title === whole ? 0 : f.title.startsWith(whole) ? 1 : inTitle ? 2 : inAbout ? 3 : 4;
    if (rank < 4) return { rank };
    const lineAt = f.lines.findIndex((l) => terms.some((t) => l.includes(t)) && terms.every((t) => l.includes(t) || f.title.includes(t) || f.about.includes(t)));
    return { rank, line: f.row.x?.[lineAt >= 0 ? lineAt : crossing(f.lines, terms)] };
  }
  // 打的是「倒裝句」「譬喻」這類名稱：停在這一篇第一次用到的那一句。
  const names = f.names.filter(([name]) => terms.some((t) => !all.includes(t) && name.includes(t)));
  if (terms.every((t) => all.includes(t) || f.names.some(([name]) => name.includes(t)))) return { rank: 4, line: f.row.x?.find(([id]) => id === names[0]?.[1]) };
  return terms.every((t) => all.includes(t) || splits(t, f.title, f.about)) ? { rank: 2 } : null;
}

export function searchLibrary(rows: readonly SearchRow[], query: string, kind: LibraryKind | null = null): { hits: LibraryHit[]; total: number; kinds: Partial<Record<LibraryKind, number>> } {
  const typed = searchTerms(query);
  const kinds: Partial<Record<LibraryKind, number>> = {};
  if (typed.length === 0) return { hits: [], total: 0, kinds };
  // 「東坡」照原樣找，也換成「蘇軾」找。
  const same = typed.map((t) => ALIAS.get(t) ?? t);
  const ways = same.join(' ') === typed.join(' ') ? [typed] : [typed, same];
  const found: { hit: LibraryHit; rank: number; at: number }[] = [];
  foldedRows(rows).forEach((f, at) => {
    const best = ways.flatMap((terms) => matchRow(f, terms) ?? []).sort((a, b) => a.rank - b.rank)[0];
    if (!best) return;
    kinds[f.row.k] = (kinds[f.row.k] ?? 0) + 1;
    if (kind !== null && f.row.k !== kind) return;
    found.push({ hit: { id: f.row.id, kind: f.row.k, title: f.row.t, sub: f.row.s, ...(best.line ? { line: { id: best.line[0], text: best.line[1] } } : {}) }, rank: best.rank, at });
  });
  found.sort((a, b) => a.rank - b.rank || a.at - b.at);
  return { hits: found.slice(0, LIBRARY_SEARCH_MAX).map((f) => f.hit), total: found.length, kinds };
}

/** 跨句的引文從哪一句開始。 */
function crossing(lines: readonly string[], terms: readonly string[]): number {
  const all = lines.join('');
  const at = Math.min(...terms.map((t) => all.indexOf(t)).filter((i) => i >= 0));
  let end = 0;
  return lines.findIndex((l) => (end += l.length) > at);
}
