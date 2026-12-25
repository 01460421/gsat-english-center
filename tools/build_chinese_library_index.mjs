/**
 * 國文擴充資料庫的索引：11 個單元各有哪些筆、每一筆和哪些筆相關。
 *   node tools/build_chinese_library_index.mjs           寫出 data/subjects/zh/library-index.json
 *   node tools/build_chinese_library_index.mjs --check   只檢查檔案是不是最新的
 *   node tools/build_chinese_library_index.mjs --stats   各單元、各難度題數與沒有連結的筆數
 *
 * 相關連結只從資料裡找得到的關係產生（互相引用、同作者、近反義、同字、常識卡談到的作者與話題），不靠猜測，
 * 所以改了資料就重跑這支工具，不要手改輸出檔。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, TIERS, loadLibrary } from './validate_chinese_library.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'data/subjects/zh/library-index.json');
const UNITS = path.join(ROOT, 'data/subjects/zh/units.json');
/** 有原文的三類；別的資料提到篇名時，連回這裡。 */
const TEXTS = new Set(['core', 'extra', 'poems']);
/** 每筆最多列幾個相關資料；理由排前面的先留。 */
const LIMIT = 8;
/** 理由由強到弱。 */
export const WHY = ['對讀', '出處', '引用', '近義', '反義', '同一個字', '易混字組', '例詞', '同作者', '談到這位作者', '提到這一篇', '同一個話題', '同主題', '同一類'];
const NAMELESS = new Set(['無名氏', '佚名', '作者不詳']);

const strings = (v) => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
/** 學生看得到的文字：不含來源與查證紀錄。 */
const visible = ({ sources, check, rare_chars, questions, ...rest }) => rest;
/** 〈篇名〉《書．篇名》裡的篇名。 */
const mentioned = (s) => [...s.matchAll(/[〈《]([^〈〉《》]+)[〉》]/g)].flatMap((m) => [m[1], ...m[1].split(/[．‧·]/)]);

/** 標題冒號前的名稱（至少兩個字），當成這張卡的話題，例如「漢賦」「詞牌」「夏曆」。「名家」常指有名的作者，不算。 */
const topicsOf = (titles) => titles.map((t) => t.split('：')[0].split(/[、，；和與]|[「」《》〈〉]/).map((x) => x.trim()).filter((x) => [...x].length > 1 && !/[有是怎的裡本]/.test(x) && x !== '名家'));

export function buildIndex(entries, units) {
  const sorted = [...entries].sort((a, b) => a.r.id < b.r.id ? -1 : 1);
  const byId = new Map(sorted.map((e) => [e.r.id, e]));
  const textByTitle = new Map(sorted.filter((e) => TEXTS.has(e.kind)).map((e) => [e.r.title, e.r.id]));
  const idiomByTitle = new Map(sorted.filter((e) => e.kind === 'idioms').map((e) => [e.r.title, e.r.id]));
  const links = new Map(sorted.map((e) => [e.r.id, new Map()]));
  const link = (a, b, why) => {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    for (const [x, y] of [[a, b], [b, a]]) {
      const old = links.get(x).get(y);
      if (old === undefined || WHY.indexOf(why) < WHY.indexOf(old)) links.get(x).set(y, why);
    }
  };
  const groupBy = (key) => { const m = new Map(); for (const e of sorted) for (const k of key(e)) m.set(k, [...m.get(k) ?? [], e]); return m; };

  for (const { kind, r } of sorted) {
    for (const t of r.linked_texts ?? []) link(r.id, t.record ?? textByTitle.get(t.title), '對讀');
    for (const c of r.compare ?? []) link(r.id, textByTitle.get(c.title), '對讀');
    if (kind === 'idioms') {
      for (const n of r.near) link(r.id, idiomByTitle.get(n.term), '近義');
      for (const n of r.opposite) link(r.id, idiomByTitle.get(n.term), '反義');
      for (const t of mentioned(r.origin.from ?? '')) link(r.id, textByTitle.get(t), '出處');
    }
    if (kind === 'forms') for (const w of r.members.flatMap((m) => m.words)) link(r.id, idiomByTitle.get(w), '例詞');
    (function quotes(v) {
      if (Array.isArray(v)) return v.forEach(quotes);
      if (!v || typeof v !== 'object') return;
      if (typeof v.at === 'string') {
        if (v.at.includes('#')) link(r.id, v.at.split('#')[0], '引用');
        else if (v.at.startsWith('corpus:')) link(r.id, textByTitle.get(v.at.slice(7)), '引用');
      }
      Object.values(v).forEach(quotes);
    })(visible(r));
    for (const t of strings(visible(r)).flatMap(mentioned)) link(r.id, textByTitle.get(t), '提到這一篇');
  }
  // 同作者：三類選文之間
  for (const [name, list] of groupBy((e) => TEXTS.has(e.kind) && e.r.author ? [e.r.author.name] : [])) {
    if (!NAMELESS.has(name)) for (const a of list) for (const b of list) link(a.r.id, b.r.id, '同作者');
  }
  // 常識卡：談到的作者、標題有同一個詞的另一張卡
  const authors = groupBy((e) => TEXTS.has(e.kind) && e.r.author && !NAMELESS.has(e.r.author.name) ? [e.r.author.name] : []);
  const lore = sorted.filter((e) => e.kind === 'lore'); const words = topicsOf(lore.map((e) => e.r.title));
  for (const [n, { r }] of lore.entries()) {
    // 只看標題、摘要與例句出處：正文順帶提到的人名不算這張卡在談他
    const text = [r.title, r.summary, r.example?.from ?? ''].join('\n');
    for (const [name, list] of authors) if (name.length > 1 && text.includes(name)) for (const e of list) link(r.id, e.r.id, '談到這位作者');
    for (const [m, other] of lore.entries()) if (m !== n && words[n].some((w) => `${other.r.title}\n${other.r.summary}`.includes(w))) link(r.id, other.r.id, '同一個話題');
  }
  for (const list of groupBy((e) => e.kind === 'extra' ? [e.r.theme] : []).values()) for (const a of list) for (const b of list) link(a.r.id, b.r.id, '同主題');
  // 同一類的前後兩筆：照檔案裡的順序（常識卡大致依時代排），讓沒有別的關係的資料也能接著讀
  const kin = new Map();
  for (const { kind, r } of entries) {
    const k = kind === 'lore' ? r.category : kind === 'modern' ? `modern ${r.genre}` : kind === 'writing' ? `writing ${r.task}` : null;
    if (k) { link(r.id, kin.get(k), '同一類'); kin.set(k, r.id); }
  }
  // 同一個字：多義字卡、字音字形卡
  for (const list of groupBy((e) => e.kind === 'words' ? [e.r.title] : e.kind === 'forms' ? new Set(e.r.members.map((m) => m.char)) : []).values()) {
    for (const a of list) for (const b of list) {
      const shared = a.kind === 'forms' && b.kind === 'forms' ? new Set(a.r.members.map((m) => m.char).filter((c) => b.r.members.some((m) => m.char === c))).size : 0;
      if (a.kind !== b.kind) link(a.r.id, b.r.id, '同一個字'); else if (shared) link(a.r.id, b.r.id, shared > 1 ? '易混字組' : '同一個字');
    }
  }

  const records = {};
  for (const { kind, r } of sorted) {
    const tiers = Object.fromEntries(TIERS.map((t) => [t, 0]));
    for (const g of r.questions) tiers[g.tier] += g.items.length;
    const related = [...links.get(r.id)].sort(([a, x], [b, y]) => WHY.indexOf(x) - WHY.indexOf(y) || (a < b ? -1 : 1)).slice(0, LIMIT).map(([id, why]) => ({ id, why }));
    records[r.id] = { kind, title: r.title, status: r.status, units: r.units, questions: tiers, related };
  }
  const perUnit = {};
  for (const u of units) {
    perUnit[u] = Object.fromEntries(Object.keys(KINDS).map((k) => [k, sorted.filter((e) => e.kind === k && e.r.units.includes(u)).map((e) => e.r.id)]).filter(([, v]) => v.length));
  }
  // 國寫題不屬於 11 個單元，另外放
  const writing = Object.fromEntries(['analytic', 'expressive'].map((t) => [t, sorted.filter((e) => e.kind === 'writing' && e.r.task === t).map((e) => e.r.id)]));
  return { schema: 'gsat-zh-library-index/v1', units: perUnit, writing, records };
}

/** 一筆一行，差異好讀。 */
export function render(index) {
  const lines = Object.entries(index.records).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`);
  const units = Object.entries(index.units).map(([u, v]) => `  ${JSON.stringify(u)}: ${JSON.stringify(v)}`);
  return `{\n "schema": ${JSON.stringify(index.schema)},\n "units": {\n${units.join(',\n')}\n },\n "writing": ${JSON.stringify(index.writing)},\n "records": {\n${lines.join(',\n')}\n }\n}\n`;
}

const unitCodes = () => { const d = JSON.parse(fs.readFileSync(UNITS, 'utf8')); return (d.units ?? d).map((u) => u.id ?? u.code); };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { entries, fileErrors } = loadLibrary();
  if (fileErrors.length) { console.error(fileErrors.join('\n')); process.exit(1); }
  const units = unitCodes(); const index = buildIndex(entries, units); const text = render(index);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) { console.error('library-index.json 不是最新的，請重跑 node tools/build_chinese_library_index.mjs'); process.exit(1); }
    console.log('索引是最新的');
  } else if (process.argv.includes('--stats')) {
    const all = Object.values(index.records);
    for (const u of units) {
      const t = Object.fromEntries(TIERS.map((x) => [x, 0]));
      for (const { r } of entries) for (const g of r.questions) if (g.unit === u) t[g.tier] += g.items.length;
      console.log(u.padEnd(18), `筆數 ${String(all.filter((x) => x.units.includes(u)).length).padStart(4)}`, `題數 ${TIERS.map((x) => t[x]).join('／')}`);
    }
    for (const k of Object.keys(KINDS)) { const l = all.filter((x) => x.kind === k); console.log(k.padEnd(18), `${l.length} 筆，沒有相關資料 ${l.filter((x) => !x.related.length).length} 筆`); }
  } else { fs.writeFileSync(OUT, text); console.log(`寫出 ${path.relative(ROOT, OUT)}：${entries.length} 筆`); }
}
