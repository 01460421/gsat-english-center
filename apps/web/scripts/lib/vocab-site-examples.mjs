// @ts-check
/**
 * 本站寫的單字例句（data/vocab/lexicon.json 的 site_examples）轉成前端的例句格式。
 * 由 scripts/build-vocab-site-examples.mjs 使用；格式說明見 src/data/vocab.ts 的 TatoebaExample（site 欄位）。
 */

/** @typedef {{ id: number, en: string, zh: string }} SiteExample */

const CLITIC = /['’](?:s|re|m|ll|ve|d)$/;

/**
 * 詞形 → 這個詞形最低的級別。用條目的原形、其他寫法與變化形算，用來判斷例句其他字的難度。
 * @param {readonly { word: string, level: number, variants?: string[], forms?: Record<string, string | null> }[]} lexicon
 * @returns {Map<string, number>}
 */
export function vocabForms(lexicon) {
  /** @type {Map<string, number>} */
  const out = new Map();
  for (const e of lexicon) {
    for (const f of [e.word, ...(e.variants ?? []), ...Object.values(e.forms ?? {})]) {
      if (!f) continue;
      const key = f.toLowerCase();
      out.set(key, Math.min(out.get(key) ?? e.level, e.level));
    }
  }
  return out;
}

/**
 * 句中其他字是不是都不超過「條目級別＋1」。大寫開頭的字（人名、地名、句首）查不到時不算；
 * 查不到的小寫字當成超過，寧可少標（標了的句子測驗會優先用）。
 * @param {string} en @param {string[]} own 條目自己的詞形 @param {number} level @param {Map<string, number>} forms
 */
export function isWithinLevel(en, own, level, forms) {
  const mine = new Set(own.map((w) => w.toLowerCase()));
  for (const raw of en.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) ?? []) {
    const word = raw.toLowerCase().replace(CLITIC, '').replace(/n['’]t$/, '');
    if (word.length <= 1 || mine.has(word)) continue;
    const at = forms.get(word);
    if (at === undefined ? !/^[A-Z]/.test(raw) : at > level + 1) return false;
  }
  return true;
}

/**
 * 條目加上本站例句，排在 Tatoeba 例句前面。編號用負數，和 Tatoeba 的句子編號不會相撞；作者、授權、連結都是 null。
 * @template {{ word: string, level: number, forms?: Record<string, string>, variants?: string[], examples: any[] }} T
 * @param {T} entry @param {readonly SiteExample[]} own @param {Map<string, number>} forms
 * @returns {T}
 */
export function withSiteExamples(entry, own, forms) {
  const words = [entry.word, ...(entry.variants ?? []), ...Object.values(entry.forms ?? {})];
  const rows = own.map((x) => ({
    tatoeba_id: -x.id,
    site: true,
    en: x.en,
    zh: x.zh,
    author: null,
    license: null,
    url: null,
    zh_id: -x.id,
    zh_author: null,
    zh_license: null,
    zh_converted: false,
    within_level: isWithinLevel(x.en, words, entry.level, forms),
  }));
  return { ...entry, examples: [...rows, ...entry.examples.filter((x) => x.site !== true)] };
}
