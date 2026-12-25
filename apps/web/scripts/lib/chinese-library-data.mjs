// @ts-check
/**
 * 國文專區的資料輸出（docs/design/chinese-library.md §3）：data/subjects/zh/library/ → public/data/zhlib/。
 *
 *   zhlib/index.json          各類筆數、每個單元各有多少（入口頁只下載這一份）
 *   zhlib/list/{類別}.json     一類的清單：篇名、一行說明、分類、單元；資源連結的內容全部在這裡
 *   zhlib/text/{代號}.json     一篇文章、一首詩或一題寫作的內容，不含題目
 *   zhlib/quiz/{代號}.json     那一篇的題目，按下練習才下載
 *   zhlib/pack/{檔名}.json     一包字詞卡或常識卡（和原始檔同一批，最多 25 張），含題目
 *   zhlib/search.json         全文搜尋，開始打字才下載
 *
 * 不輸出：est_p、題目的 check、解題紀錄的說明文字。查證紀錄只輸出欄位真的記了什麼（checkOf），頁面照著寫。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { jsonProblem } from './json-error.mjs';
import { outTable, text } from './tutor-data.mjs';
import { Figures } from './units-data.mjs';

export const CHINESE_LIBRARY_SCRIPT = fileURLToPath(import.meta.url);
export class ChineseLibraryError extends Error {}

/** 類別的順序就是頁面的順序。 */
export const LIBRARY_KINDS = /** @type {const} */ (['core', 'extra', 'poems', 'modern', 'idioms', 'forms', 'words', 'lore', 'writing', 'links']);
/** 一筆一個檔案的類別；其他是卡片，整包下載。 */
const PAGES = new Set(['core', 'extra', 'poems', 'modern', 'writing']);
const PACKS = new Set(['idioms', 'forms', 'words', 'lore']);
/** 推薦選文照課本常見的年代順序。 */
const CORE_ORDER = ['zhuzhiwu', 'datong', 'jianzhuke', 'hongmen', 'chushibiao', 'taohuayuan', 'shishuo', 'qiuranke', 'chibi', 'liuqiao', 'xiangjixuan', 'laoshan', 'quanhe', 'lugang', 'huaju'].map((x) => `core-${x}`);
const TIERS = ['basic', 'advanced', 'top'];

/** @typedef {any} Json */
/** @param {unknown} v @returns {Json[]} */
const arr = (v) => (Array.isArray(v) ? v : []);
/** @param {unknown} v */
const texts = (v) => arr(v).map((x) => text(String(x ?? ''))).filter(Boolean);
/** @param {Json} r @returns {Json[]} */
const partsOf = (r) => r.sentences ?? r.lines ?? r.paragraphs ?? [];
/** 只留漢字，比對引文用。 @param {string} s */
const han = (s) => String(s).normalize('NFKC').replace(/[^\p{Script=Han}]/gu, '');

/** 只看會影響作答的內容；和 tools/validate_chinese_library.mjs 的 digest 相同（chinese-library-data.test.ts 比對）。 @param {Json} r */
export function digest(r) {
  const q = arr(r.questions).map((g) => [g.passage, g.stem, g.figures, g.tables, arr(g.items).map((i) => [i.type, i.stem, i.options, i.answer, i.accepted, i.model_answer])]);
  return createHash('sha256').update(JSON.stringify([partsOf(r).map((p) => p.text), r.tables, r.material, r.prompt, q])).digest('hex').slice(0, 12);
}

/** 卡片練習句與快問快答的指紋；和驗證工具的 selfDigest 相同（同一個測試比對）。 @param {Json} r */
export function selfDigest(r) {
  const v = r.drills ? [r.senses.map((/** @type {Json} */ s) => [s.id, s.label]), r.drills.map((/** @type {Json} */ d) => [d.quote, d.answer])] : r.quick_checks ? r.quick_checks.map((/** @type {Json} */ d) => [d.q, d.a]) : null;
  return v && createHash('sha256').update(JSON.stringify(['self', v])).digest('hex').slice(0, 12);
}

/** 出題者自己做的、或作答的人沒答對的，不算「不看答案的作答」。 */
const NOT_BLIND = /不是盲解，不能|不能算獨立|自己出、自己作答|只有命題|不算一致/;
/** 作答之後文字又改過：頁面要另外說明。 */
const EDITED = /沒有別人盲解|還沒有另外|改寫|改過|換掉|改了|只改|只把|換[一兩二三四五]個|換成|修正了題|更動過|調過選項|潤飾|縮到|改為|補上|改成|加長/;
/** 只有一部分題目再做一次：不算進整份的次數。 */
const PARTIAL = /^只重解/;
const UNTOUCHED = /題目沒有更動|題目與答案都沒有更動|內容沒有更動/;
/** open 裡「還要第二個人解題」這一類，頁面用自己的話寫一次就好。 */
const ABOUT_SOLVING = /盲解|獨立解題|獨立作答|解題者|沒看過答案|沒有答案|重解|再解|作答/;

/**
 * 查證紀錄裡寫給維護者看的說法換成學生看得懂的：檔案路徑、句子與題目的代號、辭典版本的檔名、「請站主決定」。
 * 只寫給維護者、和這一頁無關的整句（提到檔案路徑的）回傳空字串。意思不能變，沒確定的仍然要寫沒確定。
 * @param {unknown} v
 */
export function publicText(v) {
  const s = String(v);
  if (/\bdata\/\S+/.test(s)) return '';
  return s
    .replace(/\s*\d{4}_\d{6,8}/g, '')
    .replace(/(?:\s*第)?\s*\bq0?\d+(?:、q0?\d+)*(?:\s*題(?![目幹]))?\s*/g, '練習題')
    .replace(/(?:\s*第)?\s*\bs0?(\d+)(?:\s*句)?\s*/g, '第 $1 句')
    .replace(/(?:\s*第)?\s*\bl0?(\d+)(?:\s*[行句])?\s*/g, '第 $1 句')
    .replace(/(?:\s*第)?\s*\bp0?(\d+)(?:\s*段)?\s*/g, '第 $1 段')
    .replace(/，是否換篇請站主或老師決定/g, '')
    .replace(/，請負責[^，。；]*一併處理/g, '')
    .replace(/上線前要再連一次，仍連不上就先撤下/g, '還要再連一次確認')
    .replace(/要在發布前|發布前(?!請第二人)(?:請|要|最好)?/g, '還要')
    .replace(/(?:發布前)?請第二人/g, '還要請第二個人')
    .replace(/(古典選文|古文)語料/g, '$1')
    .replace(/本站語料/g, '本站收錄的公版全文')
    .replace(/語料/g, '公版全文')
    .trim();
}

/** 頁面要寫的查證紀錄：只有欄位裡真的有的。 @param {Json} r */
export function checkOf(r) {
  const c = r.check;
  const d = digest(r);
  const count = arr(r.questions).reduce((n, g) => n + arr(g.items).length, 0);
  const fresh = count === 0 ? [] : arr(c.solve).filter((s) => s.digest === d && !NOT_BLIND.test(s.result));
  const solves = fresh.filter((s) => !PARTIAL.test(s.result));
  const self = selfDigest(r);
  const open = arr(c.open).map(String);
  return {
    text: c.text ? { method: c.text.method, date: c.text.date, variants: arr(c.text.variants).map(({ used, other, where, why }) => ({ used, other, where: publicText(where), why: publicText(why) })) } : null,
    readings: c.readings ? { date: c.readings.date, refs: arr(c.readings.refs).map(publicText) } : null,
    facts: arr(c.facts).length,
    solves: solves.length,
    partial: fresh.length > solves.length,
    self_solves: self === null ? 0 : arr(c.solve).filter((s) => s.digest === self).length,
    edited: fresh.some((s) => EDITED.test(s.result) && !UNTOUCHED.test(s.result)),
    teacher: c.human_review ? { date: c.human_review.date, role: c.human_review.role } : null,
    open: open.filter((x) => !ABOUT_SOLVING.test(x)).map(publicText).filter((x) => x !== ''),
    more_solving: open.some((x) => ABOUT_SOLVING.test(x)),
  };
}

/** 清單上的一行說明與分類。 @param {string} kind @param {Json} r @returns {[sub: string, tag: string]} */
function rowText(kind, r) {
  switch (kind) {
    case 'core': return [`${r.author.name}・${r.era}`, r.genre];
    case 'extra': return [`${r.author.name}・${r.era}`, r.theme];
    case 'poems': return [`${r.author.name}・${r.form}`, r.category];
    case 'modern': return [r.topic, r.genre];
    case 'idioms': return [r.meaning, r.usage.polarity];
    case 'forms': return [arr(r.members).map((m) => m.words[0]).join('、'), r.type];
    case 'words': return [`${r.senses.length} 種用法：${arr(r.senses).map((s) => s.label.replace(/^[^：]*：/, '')).join('；')}`, r.word_class];
    case 'lore': return [r.summary, r.category];
    case 'writing': return [r.theme, r.task === 'analytic' ? '知性' : '情意'];
    default: return [r.org, r.type];
  }
}

/** 句式欄寫到的，換成學生會打的名稱。 @type {[string, RegExp][]} */
const PATTERNS = [['判斷句', /判斷/], ['被動句', /被動/], ['倒裝句', /倒裝/], ['省略句', /省略/], ['反問句', /反問/], ['使動用法', /使動/], ['意動用法', /意動/], ['名詞當動詞', /名詞當動詞/]];
/** 搜尋「倒裝句」「譬喻」時找得到：每個名稱列這一篇第一次出現的句子。 @param {Json} c @returns {[string, string][]} */
function namesOf(c) {
  const out = new Map();
  for (const s of arr(c.sentences)) for (const [name, re] of PATTERNS) if (s.pattern && re.test(s.pattern) && !out.has(name)) out.set(name, s.id);
  for (const t of arr(c.technique)) if (t.go && !t.go.includes('-') && !out.has(t.name)) out.set(t.name, t.go);
  return [...out];
}

/** 不給頁面的欄位。 @param {Json} r */
const visible = ({ sources: _s, check: _c, rare_chars: _r, questions: _q, status: _t, design: _d, ...rest }) => rest;

/**
 * 要讀到第幾段才能作答：看題目用到的原文，加上題幹、選項裡引用的句子。沒有分段的（詩詞、現代閱讀）與看不出來的是 null。
 * @param {Json[]} parts @param {Json[]} chosen @param {Json} g
 */
function paraOf(parts, chosen, g) {
  if (parts.some((p) => typeof p.para !== 'number')) return null;
  const quotes = [g.stem, ...arr(g.items).flatMap((i) => [i.stem, ...Object.values(i.options ?? {})])]
    .flatMap((t) => [...String(t ?? '').matchAll(/「([^「」]+)」/g)].flatMap((m) => String(m[1]).split(/[，。；：？！…]+/).map(han)))
    .filter((q) => q.length >= 4);
  const quoted = parts.filter((p) => quotes.some((q) => han(p.text).includes(q)));
  const paras = [...chosen, ...quoted].map((p) => p.para);
  return paras.length > 0 ? Math.max(...paras) : null;
}
/** 每一段有幾個字。 @param {Json[]} sentences @returns {number[]} */
function paraChars(sentences) {
  /** @type {number[]} */
  const out = [];
  for (const s of sentences) out[s.para - 1] = (out[s.para - 1] ?? 0) + han(s.text).length;
  return Array.from(out, (n) => n ?? 0);
}

/** 題目內容改過就不同（提示與說明改了不算），做到一半的練習用它判斷能不能接著做。 @param {string | null} passage @param {Json} it */
const revOf = (passage, it) => createHash('sha256').update(JSON.stringify([passage, it.stem, it.options, it.answer, it.fill?.template ?? null])).digest('hex').slice(0, 8);

const ITEM_TYPES = new Set(['single', 'multi', 'fill', 'short', 'constructed']);

/** 一題；有問題回 null 並記進 issues。 @param {Json} i @param {string | null} passage @param {string} at @param {{ issues: string[] }} log @returns {Json | null} */
function itemOf(i, passage, at, log) {
  const bad = (/** @type {string} */ why) => (log.issues.push(`${at}：${why}`), null);
  if (!ITEM_TYPES.has(i.type)) return bad(`不認得的題型 ${i.type}`);
  if (!text(i.stem)) return bad('沒有題目');
  const notes = i.option_notes ?? {};
  const options = Object.entries(i.options ?? {}).map(([key, t]) => ({ key, text: String(t), ...(text(notes[key]) ? { why: text(notes[key]) } : {}) }));
  /** @type {Json} */
  const out = { no: Number(i.no), type: i.type, stem: String(i.stem), skills: arr(i.skills).map(String), steps: texts(i.steps), hints: texts(i.hints), ...(text(i.mistake) ? { mistake: text(i.mistake) } : {}) };
  if (i.type === 'single' || i.type === 'multi') {
    const keys = [i.answer].flat().map(String);
    if (options.length < 2 || keys.length === 0 || !keys.every((k) => options.some((o) => o.key === k))) return bad('答案不在選項裡');
    if (i.type === 'single' && keys.length !== 1) return bad('單選題只能有一個答案');
    Object.assign(out, { options, answer: keys });
  } else if (i.type === 'fill') {
    const cells = arr(i.fill?.cells).map((c) => String(c).replace('−', '-'));
    const boxes = (text(i.fill?.template).match(/\\square/g) ?? []).length;
    if (cells.length === 0 || boxes !== cells.length) return bad('選填的格數和答案對不上');
    if (!cells.every((c) => /^(?:[0-9]|-|±)$/.test(c))) return bad('選填的格子只能是 0–9、−、±');
    Object.assign(out, { fill: { template: text(i.fill.template), cells } });
  } else if (i.type === 'short') {
    const accepted = texts(i.accepted);
    if (accepted.length === 0) return bad('沒有可接受的答案');
    Object.assign(out, { accepted });
  } else {
    if (!text(i.model_answer)) return bad('沒有示範答案');
    Object.assign(out, { model_answer: text(i.model_answer), self_check: texts(i.self_check), ...(texts(i.accept).length > 0 ? { accept: texts(i.accept) } : {}), ...(texts(i.reject).length > 0 ? { reject: texts(i.reject) } : {}) });
  }
  out.rev = revOf(passage, { stem: i.stem, options: options.map((o) => ({ key: o.key, text: o.text })), answer: i.type === 'single' ? i.answer : (i.answer ?? i.accepted ?? out.fill?.cells ?? null), fill: i.fill });
  return out;
}

/** @param {Json} r @param {Json} g @param {Figures} figs @param {{ issues: string[] }} log */
function questionOf(r, g, figs, log) {
  const at = `${r.id} ${g.key}`;
  const all = g.passage === 'all';
  const parts = partsOf(r);
  const chosen = all ? parts : parts.filter((p) => arr(g.passage).includes(p.id));
  const verse = Boolean(r.lines) || r.genre === '新詩';
  /** 新詩一個段落是一節，節與節之間空一行（docs/exam-json-schema.md 的 passage 同一個寫法）。 */
  const br = r.paragraphs && r.genre === '新詩' ? '\n\n' : '\n';
  let body = '';
  let prev = -1;
  for (const p of chosen) {
    const i = parts.indexOf(p);
    const gap = prev >= 0 && i !== prev + 1;
    const line = prev >= 0 && (verse || r.paragraphs || p.para !== parts[prev].para);
    body += `${gap ? '……' : ''}${line ? br : ''}${p.text}`;
    prev = i;
  }
  const own = all && (arr(r.tables).length > 0 || arr(r.figures).length > 0);
  const items = arr(g.items).map((i) => itemOf(i, body || null, `${at}#${i?.no}`, log)).filter((i) => i !== null);
  if (!TIERS.includes(g.tier)) log.issues.push(`${at}：難度不對`);
  return {
    key: g.key, unit: g.unit, tier: g.tier, para: paraOf(parts, chosen, g), passage: body || null, whole: all, stem: g.stem ?? null,
    figures: arr(own ? r.figures : g.figures).map((f) => figs.take(f, at, log)).filter((f) => f !== null),
    tables: arr(own ? r.tables : g.tables).map(outTable).filter((t) => t !== null),
    items,
  };
}

/**
 * @param {{ subjectsDir: string, relative?: (f: string) => string }} o
 */
export function buildChineseLibrary(o) {
  const relative = o.relative ?? ((f) => f);
  const base = path.join(o.subjectsDir, 'zh');
  const dir = path.join(base, 'library');
  /** @type {Map<string, Json>} */
  const files = new Map();
  /** @type {Map<string, string>} */
  const assets = new Map();
  /** @type {string[]} */
  const inputs = [];
  const log = { issues: /** @type {string[]} */ ([]) };
  /** @param {string} file @returns {Json} */
  const read = (file) => {
    inputs.push(file);
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      throw new ChineseLibraryError(`${relative(file)} 讀不到或不是 JSON：${jsonProblem(err)}`);
    }
  };
  if (!existsSync(dir)) return { files, assets, inputs, counts: null };

  /** @type {{ kind: string, pack: string, r: Json }[]} */
  const entries = [];
  for (const kind of LIBRARY_KINDS) {
    const sub = path.join(dir, kind);
    if (!existsSync(sub)) continue;
    for (const f of readdirSync(sub).filter((x) => x.endsWith('.json')).sort()) {
      const file = path.join(sub, f);
      const d = read(file);
      if (d.schema !== 'gsat-zh-library/v1' || d.kind !== kind || !Array.isArray(d.records)) throw new ChineseLibraryError(`${relative(file)}：外層格式不對`);
      for (const r of d.records) entries.push({ kind, pack: f.slice(0, -5), r });
    }
  }
  const byId = new Map(entries.map((e) => [String(e.r.id), e]));
  if (byId.size !== entries.length) throw new ChineseLibraryError('國文資料庫有重複的代號');
  const related = read(path.join(base, 'library-index.json')).records;
  const units = arr(read(path.join(base, 'units.json')).units);
  const figs = new Figures(base, 'zh', assets);
  const coreByTitle = new Map(entries.filter((e) => e.kind === 'core').map((e) => [e.r.title, e.r]));

  /** 引文在哪裡：本文的句子、別篇的句子；站內沒有的就是 null。 @param {Json} r @param {string} at @param {string} quote */
  const goTo = (r, at, quote) => {
    if (/^[slp]\d+$/.test(at)) return partsOf(r).some((p) => p.id === at) ? at : null;
    const direct = /^([a-z]+-[a-z0-9-]+)#([slp]\d+)$/.exec(at);
    if (direct) return byId.has(direct[1] ?? '') ? at : null;
    const target = coreByTitle.get(/^corpus:(.+)$/.exec(at)?.[1]);
    if (!target) return null;
    const hit = target.sentences.find((/** @type {Json} */ s) => han(s.text).includes(han(quote)));
    const ref = hit ? `${target.id}#${hit.id}` : target.id;
    return target.id === r.id ? (hit?.id ?? null) : ref;
  };
  /** 引文的 at 換成站內位置 go。 @param {Json} r @param {Json} v @returns {Json} */
  const withPlaces = (r, v) => {
    if (Array.isArray(v)) return v.map((x) => withPlaces(r, x));
    if (!v || typeof v !== 'object') return v;
    const { at, ...rest } = v;
    const out = Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, withPlaces(r, x)]));
    if (typeof at === 'string') out.go = goTo(r, at, String(v.quote ?? v.phrase ?? v.word ?? ''));
    return out;
  };

  /** @type {Record<string, Json[]>} */
  const lists = Object.fromEntries(LIBRARY_KINDS.map((k) => [k, []]));
  /** @type {Map<string, Json[]>} */
  const packs = new Map();
  /** @type {Json[]} */
  const search = [];
  const counts = Object.fromEntries(LIBRARY_KINDS.map((k) => [k, { records: 0, questions: 0 }]));
  for (const { kind, pack, r } of entries) {
    const [sub, tag] = rowText(kind, r);
    const questions = arr(r.questions).map((g) => questionOf(r, g, figs, log));
    const n = questions.reduce((m, g) => m + g.items.length, 0);
    const count = /** @type {{ records: number, questions: number }} */ (counts[kind]);
    count.records += 1;
    count.questions += n;
    const content = {
      kind, ...withPlaces(r, visible(r)),
      ...(r.tables ? { tables: arr(r.tables).map(outTable) } : {}),
      ...(r.table ? { table: outTable(r.table) } : {}),
      ...(r.figures ? { figures: arr(r.figures).map((f) => figs.take(f, r.id, log)).filter((f) => f !== null) } : {}),
      sources: arr(r.sources).map(({ title, url, role }) => ({ title: publicText(title), url, role })),
      check: checkOf(r),
      related: arr(related[r.id]?.related).filter((x) => byId.has(x.id)).map((x) => {
        const e = /** @type {{ kind: string, r: Json }} */ (byId.get(x.id));
        return { id: x.id, kind: e.kind, title: e.r.title, why: x.why };
      }),
    };
    const top = questions.filter((q) => q.tier === 'top').reduce((m, q) => m + q.items.length, 0);
    const row = { id: r.id, title: r.title, sub, tag, units: r.units, n, ...(top > 0 && PAGES.has(kind) ? { top } : {}) };
    if (PAGES.has(kind)) {
      files.set(`zhlib/text/${r.id}.json`, { ...content, n });
      if (n > 0) files.set(`zhlib/quiz/${r.id}.json`, { id: r.id, questions });
      lists[kind]?.push(row);
    } else if (PACKS.has(kind)) {
      packs.set(pack, [...(packs.get(pack) ?? []), { ...content, questions }]);
      lists[kind]?.push({ ...row, pack });
    } else lists[kind]?.push({ ...row, ...content });
    // 搜尋：標題、作者、解釋，原文一句一筆，找到時可以跳到那一句。
    const more = kind === 'forms' ? [...r.members.flatMap((/** @type {Json} */ m) => m.words), ...arr(r.traps).map((x) => x.right)].join('、') : kind === 'links' ? r.use_for.join('；') : ['core', 'extra', 'modern'].includes(kind) ? r.genre : '';
    const lines = ['core', 'extra', 'poems', 'modern'].includes(kind) ? partsOf(r).map((p) => [p.id, String(p.text).replace(/\s*\[\[(?:FIG|TABLE):\d+\]\]\s*/g, '')]) : [];
    const names = namesOf(content);
    search.push({ id: r.id, k: kind, t: r.title, s: sub, ...(more ? { m: more } : {}), ...(lines.length > 0 ? { x: lines } : {}), ...(names.length > 0 ? { p: names } : {}) });
  }
  if (log.issues.length > 0) throw new ChineseLibraryError(`國文資料庫有 ${log.issues.length} 個問題：\n  ${log.issues.slice(0, 30).join('\n  ')}`);

  lists.core?.sort((a, b) => CORE_ORDER.indexOf(a.id) - CORE_ORDER.indexOf(b.id));
  for (const [kind, rows] of Object.entries(lists)) if (rows.length > 0) files.set(`zhlib/list/${kind}.json`, { kind, rows });
  for (const [name, cards] of packs) files.set(`zhlib/pack/${name}.json`, { cards });
  files.set('zhlib/search.json', { rows: search });

  /** 單元 → 各類筆數。國寫題不在國綜的單元裡，另外列。 @type {{ code: string, name: string, kinds: Record<string, number> }[]} */
  const byUnit = units.map((u) => ({
    code: u.code, name: u.name,
    kinds: Object.fromEntries(LIBRARY_KINDS.map((k) => [k, entries.filter((e) => e.kind === k && e.r.units.includes(u.code)).length]).filter(([, n]) => Number(n) > 0)),
  }));
  const tasks = { analytic: 0, expressive: 0 };
  for (const e of entries) if (e.kind === 'writing') tasks[/** @type {'analytic'} */ (e.r.task)] += 1;
  files.set('zhlib/index.json', {
    kinds: LIBRARY_KINDS.filter((k) => (counts[k]?.records ?? 0) > 0).map((k) => ({ kind: k, ...counts[k] })),
    units: byUnit, tasks,
    core: arr(lists.core).map(({ id, title }) => ({ id, title, chars: paraChars(byId.get(id)?.r.sentences), asks: arr(files.get(`zhlib/quiz/${id}.json`)?.questions).flatMap((q) => arr(q.items).filter((i) => i.type !== 'constructed').map((i) => [`${q.key}#${i.no}`, q.para])) })),
    modern: arr(lists.modern).map(({ id, title }) => ({ id, title, chars: han(byId.get(id)?.r.paragraphs.map((/** @type {Json} */ p) => p.text).join('')).length })),
    top: Object.values(lists).flat().reduce((n, x) => n + (x.top ?? 0), 0),
  });
  const total = { records: entries.length, questions: Object.values(counts).reduce((n, c) => n + c.questions, 0) };
  return { files, assets, inputs: [...new Set([...inputs, ...assets.values()])], counts: total, units: byUnit, tasks };
}
