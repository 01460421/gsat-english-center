/** 國文專區的十類內容：名稱、一行說明、網址。單元複習與歷屆試題也用，所以和資料載入分開放。 */
export const LIBRARY_KINDS = ['core', 'extra', 'poems', 'modern', 'idioms', 'forms', 'words', 'lore', 'writing', 'links'] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];
/** 一筆一張卡片的類別，可以排進「字詞卡」。 */
export const CARD_KINDS = ['idioms', 'forms', 'words', 'lore'] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export type TextKind = 'core' | 'extra' | 'poems' | 'modern';

export const KIND_INFO: Record<LibraryKind, { name: string; note: string; unit: string }> = {
  core: { name: '推薦選文', note: '點一句，看註解和翻譯', unit: '篇' },
  extra: { name: '課外文言', note: '先秦到臺灣古典散文，練沒讀過的文章', unit: '篇' },
  poems: { name: '古典詩詞曲', note: '逐句的意思、格律與手法', unit: '首' },
  modern: { name: '現代閱讀', note: '知識文章、散文、小說、新詩與圖表', unit: '篇' },
  idioms: { name: '成語', note: '意思、誤用與近義比較', unit: '個' },
  forms: { name: '字音字形', note: '容易混淆的字和讀音', unit: '組' },
  words: { name: '虛詞與一字多義', note: '之、其、而、以、於……怎麼分辨', unit: '個' },
  lore: { name: '文學史與文化常識', note: '流派、典籍、稱謂、節令與應用文', unit: '則' },
  writing: { name: '國寫練習', note: '題目、構思步驟與兩種程度的示範', unit: '題' },
  links: { name: '外部資源', note: '辭典、原典與展覽，附用法和授權', unit: '個' },
};

export const isLibraryKind = (v: string | undefined): v is LibraryKind => (LIBRARY_KINDS as readonly string[]).includes(v ?? '');
export const isCardKind = (v: string | null | undefined): v is CardKind => (CARD_KINDS as readonly string[]).includes(v ?? '');

const PREFIX: Record<string, LibraryKind> = { core: 'core', extra: 'extra', poem: 'poems', modern: 'modern', idiom: 'idioms', form: 'forms', word: 'words', lore: 'lore', writing: 'writing', link: 'links' };
/** 代號開頭就是類別（core-chibi、poem-1-chilege）。 */
export const kindOfId = (id: string): LibraryKind | null => PREFIX[id.split('-')[0] ?? ''] ?? null;

/** 一筆內容的網址；資源連結沒有自己的頁，跳到清單裡那一筆。go 是「代號」或「代號#句子」。 */
export function recordPath(go: string): string {
  const [id = '', at] = go.split('#');
  const kind = kindOfId(id) ?? 'core';
  if (kind === 'links') return `/zh/links#${id}`;
  return `/zh/${kind}/${id}${at ? `?s=${at}` : ''}`;
}
export const unitLibraryPath = (unit: string): string => `/zh/unit/${unit}`;
