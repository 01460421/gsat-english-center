/**
 * 國文專區每一筆從哪裡來：公有領域的古典原文、本站自己寫的、外部連結。
 *   node tools/chinese_library_sources.mjs           寫出 docs/chinese-library-sources.md
 *   node tools/chinese_library_sources.mjs --check   只檢查：有沒有不能放的內容、清單是不是最新的
 *
 * 會擋下來的：還在著作權保護期的作者、沒有列在名單上的原文或引文網站、不是本站畫的圖、出版社與補習班名稱。
 * 有沒有用過考古題的段落，用 validate_chinese_library.mjs --against 另外查。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary } from './validate_chinese_library.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'docs/chinese-library-sources.md');
/** 著作財產權存續到作者過世後第 50 年的年底（著作權法第 30、35 條），所以要早於「今年減 50」。 */
export const PROTECTED_FROM = new Date().getFullYear() - 50;
/** 專區引用或全文收錄、1870 年以後過世的作者與過世年份；新增一位要先查證再加進來。 */
export const LATE_AUTHORS = { 陳天華: 1905, 李寶嘉: 1906, 吳沃堯: 1910, 丘逢甲: 1912, 王國維: 1927, 洪繻: 1929, 梁啟超: 1929, 連橫: 1936, 魯迅: 1936, 賴和: 1943, 張我軍: 1955, 胡適: 1962, 張李德和: 1972 };
/** 原文與引文只能來自這些地方；後面是拿來做什麼。 */
const HOSTS = {
  'zh.wikisource.org': '公有領域原文', 'raw.githubusercontent.com': '古籍電子文本', 'www.gutenberg.org': '公有領域原文', 'commons.wikimedia.org': '古籍影像', 'sou-yun.cn': '古典詩詞原文',
  'cerclearning.tp.edu.tw': '只核對原文', 'www.diancang.xyz': '只核對原文', 'www.wenyiso.com': '只核對原文', 'm.gushiwen.cn': '只核對原文', 'vocus.cc': '只核對原文', 'www.aisixiang.com': '只核對原文', 'epaper.mc.ntu.edu.tw': '只核對原文', 'www.zdic.net': '只核對《說文》引文',
};
const PUBLISHERS = /(?:翰林|南一|龍騰|康熹|三民|九歌|洪範|遠流|麥田|聯經|爾雅|皇冠)(?:版|出版|文教|文化|書局|課本|教科書)|晟景|華逵|泰宇|奇鼎|鼎甲|大滿貫|東大圖書|時報出版|聯合文學|天下文化|補習班/;

const strings = (v) => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
const hostOf = (url) => { try { return new URL(url).host; } catch { return null; } };
/** @returns {'classical' | 'own' | 'link'} */
export const originOf = (kind) => ['core', 'extra', 'poems'].includes(kind) ? 'classical' : kind === 'links' ? 'link' : 'own';

/** 一筆有哪些不能放的地方。 */
export function problemsOf({ kind, r }) {
  const out = [];
  if (r.author) {
    const years = (r.author.dates.match(/\d{4}/g) ?? []).map(Number);
    const last = years.length > 0 ? Math.max(...years) : null;
    // 只寫出生年、或過世不滿 50 年的都不行。
    if (last !== null && last >= 1870) {
      const died = LATE_AUTHORS[r.author.name];
      if (died === undefined) out.push(`作者 ${r.author.name}（${r.author.dates}）不在查證過過世年份的名單裡`);
      else if (died !== last) out.push(`作者 ${r.author.name} 的過世年份和名單不同：${last}、${died}`);
      else if (died >= PROTECTED_FROM) out.push(`作者 ${r.author.name} 過世未滿 50 年`);
    }
  }
  if (originOf(kind) === 'classical' && !r.author) out.push('古典原文沒有寫作者');
  if (kind === 'modern' && r.check.text?.method !== 'own') out.push('現代閱讀要是本站自己寫的');
  for (const s of r.sources) {
    if (s.role !== 'text' && s.role !== 'quote') continue;
    const host = s.url && hostOf(s.url);
    if (host && !(host in HOSTS)) out.push(`原文或引文的網站不在名單裡：${host}`);
    if (!host && !/^本站|臺灣文獻叢刊/.test(s.title)) out.push(`原文或引文沒有網址：${s.title}`);
  }
  for (const f of [r.figures, ...r.questions.map((q) => q.figures)].flatMap((x) => x ?? [])) if (!f.src.endsWith(`/${r.id}.svg`)) out.push(`不是本站為這一筆畫的圖：${f.src}`);
  for (const s of strings(r)) { const m = PUBLISHERS.exec(s); if (m) out.push(`出現出版社或補習班名稱「${m[0]}」`); }
  return out;
}

const KIND_NAMES = { core: '推薦選文', extra: '課外文言', poems: '古典詩詞曲', modern: '現代閱讀', writing: '國寫練習', idioms: '成語', forms: '字音字形', words: '虛詞與一字多義', lore: '文學史與文化常識', links: '外部資源' };
const cell = (s) => String(s).replaceAll('|', '｜');
const uniq = (list) => [...new Set(list)];
/** 自己寫的那幾篇裡放了誰的原文。 */
const quoted = (r) => uniq(r.sources.filter((s) => s.role === 'text' || s.role === 'quote').map((s) => s.title.replace(/^(?:維基文庫|本站語料|古文島|古騰堡計畫)/, '').replace(/（[^）]*）$/, '')));

export function buildDoc(entries) {
  const by = (k) => entries.filter((e) => e.kind === k).map((e) => e.r).sort((a, b) => (a.id < b.id ? -1 : 1));
  const count = (o) => entries.filter((e) => originOf(e.kind) === o).length;
  const late = entries.filter((e) => e.r.author && e.r.author.name in LATE_AUTHORS).map((e) => e.r);
  const out = [
    '# 國文專區的內容從哪裡來', '',
    '這份清單由 `node tools/chinese_library_sources.mjs` 產生，不要直接改。改完資料要重跑；CI 用 `--check` 檢查內容與清單。', '',
    `共 ${entries.length} 筆：`, '',
    '| 來源 | 筆數 | 說明 |', '|---|---|---|',
    `| 公有領域的古典原文 | ${count('classical')} | 原文是公有領域；語譯、注釋、解讀與題目是本站寫的 |`,
    `| 本站自己寫的 | ${count('own')} | 文章、卡片、國寫題目與示範；引用的句子都出自公有領域作品 |`,
    `| 外部連結 | ${count('link')} | 只有介紹與網址，不轉載對方的內容 |`, '',
    '- 沒有全文收錄或摘錄還在著作權保護期的作品。現代作家只在文學史的卡片裡提到名字、篇名與年份。',
    '- 歷屆考卷的現代選文（101–115 學年度）都沒有收進來。15 篇推薦選文和古籍名句本來就是公有領域，考卷也引用過。',
    '- 沒有出版社、補習班的內容或名稱。圖都是本站畫的 SVG，檔名和那一篇的代號相同。',
    '- 辭典只用來查讀音與字義，解釋是自己寫的。', '',
    '## 1870 年以後過世的作者', '',
    '著作財產權存續到作者過世後第 50 年的年底。下面全文收錄的都已經過期；其他引用過的是 ' + Object.entries(LATE_AUTHORS).filter(([n]) => !late.some((r) => r.author.name === n)).map(([n, y]) => `${n}（${y} 年過世）`).join('、') + '。', '',
    '| 篇名 | 作者 | 過世 | 保護期到 |', '|---|---|---|---|',
    ...late.map((r) => `| ${cell(r.title)} | ${r.author.name} | ${LATE_AUTHORS[r.author.name]} | ${LATE_AUTHORS[r.author.name] + 50} 年底 |`), '',
    `## 一、公有領域的古典原文（${count('classical')} 筆）`, '',
  ];
  for (const k of ['core', 'extra', 'poems']) {
    const list = by(k);
    out.push(`### ${KIND_NAMES[k]}（${list.length}）`, '', '| 代號 | 篇名 | 作者 | 時代 | 原文核對 |', '|---|---|---|---|---|');
    for (const r of list) out.push(`| \`${r.id}\` | ${cell(r.title)} | ${cell(r.author.name)} | ${cell(r.era)} | ${uniq(r.sources.filter((s) => s.role === 'text').map((s) => (s.url ? hostOf(s.url) : '臺灣文獻叢刊'))).join('、') || '站內語料'} |`);
    out.push('');
  }
  out.push(`## 二、本站自己寫的（${count('own')} 筆）`, '');
  for (const k of ['modern', 'writing']) {
    const list = by(k);
    out.push(`### ${KIND_NAMES[k]}（${list.length}）`, '', '| 代號 | 題目 | 引用的公有領域文字 |', '|---|---|---|');
    for (const r of list) out.push(`| \`${r.id}\` | ${cell(r.title)} | ${cell(quoted(r).join('、') || '沒有')} |`);
    out.push('');
  }
  for (const k of ['idioms', 'forms', 'words', 'lore']) {
    const list = by(k);
    out.push(`### ${KIND_NAMES[k]}（${list.length}）`, '', list.map((r) => `${r.title} \`${r.id}\``).join('、'), '');
  }
  const links = by('links');
  out.push(`## 三、外部連結（${links.length} 筆）`, '', '| 代號 | 名稱 | 單位 | 網站 | 對方的授權 |', '|---|---|---|---|---|');
  for (const r of links) out.push(`| \`${r.id}\` | ${cell(r.title)} | ${cell(r.org)} | ${hostOf(r.url)} | ${cell(r.licence.name)} |`);
  return `${out.join('\n')}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { entries, fileErrors } = loadLibrary();
  const problems = [...fileErrors, ...entries.flatMap((e) => problemsOf(e).map((p) => `${e.r.id}：${p}`))];
  for (const p of problems) console.error(p);
  const doc = buildDoc(entries);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== doc) problems.push('stale'), console.error('docs/chinese-library-sources.md 不是最新的，請重跑 node tools/chinese_library_sources.mjs');
  } else fs.writeFileSync(OUT, doc);
  if (problems.length > 0) process.exit(1);
  console.log(`${entries.length} 筆的來源都查過，沒有要處理的`);
}
