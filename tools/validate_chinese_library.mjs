#!/usr/bin/env node
/**
 * 國文擴充資料庫的檢查（docs/chinese-library-guide.md）。只讀檔案，不呼叫任何 AI API。
 *   node tools/validate_chinese_library.mjs [類別] [代號]        格式、代號、答案、重複、缺字、長度、HTML
 *   … --release                   發布前：每筆都要 ready，15 篇推薦選文要齊
 *   … --blind <代號>              印出沒有答案的題目，給解題者
 *   … --compare <代號> 答案.json  和題庫答案比對，並印出要填進 check.solve 的 digest
 *   … --source <代號>             連到 sources 的網址，核對原文與引文的每一個字（要連網）
 *   … --moe a.tsv [b.tsv] [類別] [代號]   用辭典資料核對所有注音（tools/moe_dict_tsv.py 產生）
 *   … --against <檔案或資料夾…>   和考古題等 JSON、文字檔比對有沒有用過同一段
 *   … --rare-chars                列出 PDF 字型沒有的字，給 subset_fonts.py
 *   … --export <單元> [--draft]   轉成 gsat-bank-src/v1，給單元練習用（預設只輸出 ready）
 *   … --stats                     各類筆數、題數、狀態
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadFonts } from '../apps/web/scripts/font-coverage.mjs';
import { parseBoilerplate, parseClassics, readZhFingerprintFile, zhD8OfficialHitCount } from '../packages/shared/scripts/d8-zh-fingerprint.mjs';
import { ZH_RHETORIC_MAINLAND, ZH_SIMPLIFIED_ONLY, ZH_TW_FORM_MAP } from '../packages/shared/src/assist-zh-data.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'data/subjects/zh/library');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** 108 課綱推薦選文 15 篇：代號固定。 */
export const CORE = {
  'core-zhuzhiwu': '燭之武退秦師', 'core-datong': '大同與小康', 'core-jianzhuke': '諫逐客書', 'core-hongmen': '鴻門宴', 'core-chushibiao': '出師表',
  'core-taohuayuan': '桃花源記', 'core-shishuo': '師說', 'core-qiuranke': '虯髯客傳', 'core-chibi': '赤壁賦', 'core-liuqiao': '晚遊六橋待月記',
  'core-xiangjixuan': '項脊軒志', 'core-laoshan': '勞山道士', 'core-quanhe': '勸和論', 'core-lugang': '鹿港乘桴記', 'core-huaju': '畫菊自序',
};
export const TIERS = ['basic', 'advanced', 'top'];

// ── 欄位規格 ────────────────────────────────────────────────
// 長度＝去掉空白後的字數（含標點）。清單沒寫到的欄位一律算錯，避免拼錯欄名。
const S = (min, max, re) => ({ t: 'str', min, max, re });
const A = (of, min = 0, max = 400) => ({ t: 'arr', of, min, max });
const O = (f) => ({ t: 'obj', f });
const E = (...v) => ({ t: 'enum', v });
const N = (of) => ({ t: 'null', of }); // 欄位一定要在，可以是 null
const Q = (of) => ({ t: 'opt', of }); // 欄位可以不寫
const I = (min, max) => ({ t: 'int', min, max });
const B = { t: 'bool' };
const ANY = { t: 'any' };
const BPMF = '˙?[ㄅ-ㄩ]{1,3}[ˊˇˋ]?';
const READING = S(1, 60, new RegExp(`^${BPMF}(?: ${BPMF})*$`));
const DATE = S(10, 10, /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const HTTPS = S(10, 600, /^https:\/\/\S+$/);
const SENT = S(2, 5, /^[slp]\d{2,3}$/); // 句、詩行、段的代號
const AT = S(2, 600, /^([slp]\d{2,3}|corpus:.+|[a-z]+-[a-z0-9-]+#[slp]\d{2,3}|https:\/\/\S+)$/);

const QUOTE = { quote: S(1, 80), at: AT, from: S(2, 40) };
const NOTES = A(O({ term: S(1, 16), reading: N(READING), note: S(1, 120) }));
const SENTENCES = (min, max) => A(O({ id: SENT, para: I(1, 40), text: S(1, 220), translation: S(1, 360), subject: N(S(1, 30)), pattern: N(S(2, 60)), notes: NOTES }), min, max);
const MISTAKES = (min) => A(O({ wrong: S(4, 120), why: S(4, 160), right: S(4, 200) }), min, 12);
const GROUPS = (min) => A(ANY, min, 40);
const COMMON = {
  id: S(4, 60, /^[a-z]+-[a-z0-9]+(-[a-z0-9]+)*$/), title: S(1, 40), units: A(S(2, 40), 1, 6), status: E('draft', 'ready'),
  sources: A(O({ title: S(2, 80), url: N(HTTPS), role: E('text', 'quote', 'fact', 'dictionary'), accessed: DATE, note: Q(S(2, 160)) }), 0, 20),
  check: O({
    text: N(O({ method: E('corpus', 'two_sources', 'own'), corpus: N(S(2, 40)), date: DATE, variants: A(O({ at: S(2, 5), used: S(1, 40), other: S(1, 40), where: S(2, 60), why: S(2, 120) })) })),
    readings: N(O({ date: DATE, refs: A(S(2, 60), 1, 6) })),
    facts: A(O({ claim: S(4, 200), source: I(0, 40) })),
    solve: A(O({ date: DATE, digest: S(12, 12), result: S(2, 300) })),
    human_review: N(O({ date: DATE, role: S(2, 30), note: S(1, 300) })),
    open: A(S(2, 300)),
  }),
  rare_chars: A(O({ char: S(1, 2), note: S(2, 80) })),
  questions: GROUPS(0),
};
const AUTHOR = O({ name: S(1, 20), dates: S(2, 40), background: S(20, 500) });

/** 各類：代號開頭、每檔最多幾筆、題數下限、欄位。 */
export const KINDS = {
  core: { prefix: 'core', perFile: 1, items: 15, fields: {
    author: AUTHOR, era: S(1, 20), book: S(2, 60), genre: S(2, 30), context: S(40, 600), theme: S(20, 300),
    sentences: SENTENCES(5, 260),
    structure: A(O({ title: S(2, 30), from: SENT, to: SENT, gist: S(8, 200) }), 2, 14),
    words: A(O({ word: S(1, 6), here: S(1, 40), senses: A(O({ meaning: S(1, 40), reading: N(READING), pos: S(1, 12), examples: A(O(QUOTE), 1, 6) }), 1, 10) }), 8, 60),
    function_words: A(O({ word: S(1, 4), uses: A(O({ use: S(1, 60), quote: S(1, 80), at: SENT, translation: S(1, 120) }), 1, 10) }), 3, 24),
    allusions: A(O({ phrase: S(1, 40), at: SENT, origin: S(6, 240), effect: S(4, 200) })), allusions_note: N(S(4, 160)),
    technique: A(O({ name: S(2, 30), quote: S(1, 80), at: SENT, effect: S(8, 240) }), 3, 14),
    mistakes: MISTAKES(5),
    linked_texts: A(O({ title: S(2, 40), record: N(S(4, 60)), point: S(8, 240) }), 2, 10),
  } },
  extra: { prefix: 'extra', perFile: 1, items: 4, fields: {
    author: AUTHOR, era: S(1, 20), book: S(2, 60),
    theme: E('處世修身', '治國用人', '學問方法', '人物品格', '山水遊記', '器物藝術', '自然觀察', '親情友情', '臺灣風土', '醫藥農工', '斷案機智', '生死哲思'),
    genre: E('史傳', '筆記', '寓言', '論說', '書信', '序跋', '贈序', '奏議', '記', '墓誌祭文', '地方文獻', '語錄'),
    background: S(20, 400), sentences: SENTENCES(3, 60), gist: S(10, 200),
    outline: A(O({ from: SENT, to: SENT, gist: S(4, 160) }), 2, 10),
    key_words: A(O({ word: S(1, 6), meaning: S(1, 60), at: SENT, elsewhere: N(O(QUOTE)) }), 3, 16),
    mistakes: MISTAKES(2),
  } },
  poems: { prefix: 'poem', perFile: 1, items: 3, fields: {
    author: AUTHOR, era: S(1, 20), book: S(2, 60), category: E('古體', '近體', '詞', '曲'), form: S(2, 30),
    rhyme: N(O({ feet: A(S(1, 2), 1, 30), group: S(2, 40), note: N(S(2, 200)) })), pattern_note: N(S(4, 300)), background: S(10, 400),
    lines: A(O({ id: SENT, text: S(3, 80), paraphrase: S(4, 160), notes: NOTES }), 2, 60),
    reading: S(80, 700), technique: A(O({ name: S(2, 30), quote: S(1, 80), at: SENT, effect: S(8, 240) }), 2, 8),
    mistakes: MISTAKES(2), compare: A(O({ title: S(2, 40), author: S(1, 20), point: S(8, 240) }), 1, 5),
  } },
  idioms: { prefix: 'idiom', perFile: 25, items: 1, fields: {
    reading: READING, meaning: S(4, 120), literal: S(4, 160),
    origin: O({ status: E('certain', 'disputed', 'unknown'), quote: N(S(4, 160)), from: N(S(2, 60)), at: N(AT), note: S(4, 240) }),
    usage: O({ subject: S(2, 80), polarity: E('褒', '貶', '中性', '依語境'), grammar: S(2, 80) }),
    misuse: A(O({ sentence: S(8, 100), why: S(4, 160), fix: S(4, 120) }), 1, 5),
    near: A(O({ term: S(2, 12), diff: S(4, 120) }), 1, 5), opposite: A(O({ term: S(2, 12), diff: S(4, 120) }), 0, 5), example: S(12, 120),
  } },
  forms: { prefix: 'form', perFile: 25, items: 1, fields: {
    type: E('字形', '字音', '形音'),
    members: A(O({ char: S(1, 2), reading: READING, radical: N(S(1, 2)), meaning: S(2, 80), words: A(S(2, 10), 2, 10) }), 2, 6),
    reason: S(10, 260), trick: S(6, 160), traps: A(O({ wrong: S(1, 60), right: S(1, 60), why: S(4, 160) }), 1, 8), either_ok: N(S(4, 200)),
  } },
  words: { prefix: 'word', perFile: 10, items: 1, fields: {
    word_class: E('虛詞', '實詞'), overview: S(10, 260),
    senses: A(O({ id: S(1, 3, /^[a-z]\d?$/), label: S(2, 30), reading: READING, meaning: S(1, 80), only_one: N(S(4, 160)), examples: A(O({ ...QUOTE, translation: S(1, 160) }), 1, 8) }), 2, 14),
    how_to_tell: A(S(6, 200), 2, 8), drills: A(O({ ...QUOTE, answer: S(1, 3), why: S(4, 200) }), 4, 24),
  } },
  lore: { prefix: 'lore', perFile: 20, items: 1, fields: {
    category: E('文學史', '思想流派', '文體', '史書經典', '曆法節令', '禮俗', '稱謂', '職官科舉', '書信', '題辭柬帖', '對聯', '公文應用'),
    summary: S(10, 200), points: A(S(4, 200), 3, 10), table: N(O({ head: A(S(1, 20), 2, 6), rows: A(A(S(1, 100), 2, 6), 2, 16) })),
    example: N(O(QUOTE)), confusions: A(O({ wrong: S(4, 120), right: S(4, 200) }), 1, 6),
    quick_checks: A(O({ q: S(4, 120), a: S(1, 120), why: S(2, 200) }), 2, 6),
  } },
  modern: { prefix: 'modern', perFile: 1, items: 5, fields: {
    genre: E('知識', '散文', '小說', '新詩', '圖表'), topic: S(2, 30), fiction_note: N(S(4, 120)),
    paragraphs: A(O({ id: SENT, text: S(2, 700) }), 1, 30), figures: A(ANY), tables: A(ANY),
    vocab: A(O({ term: S(1, 16), meaning: S(2, 120) })), reading_guide: A(S(6, 200), 2, 6), design: S(10, 300),
  } },
  writing: { prefix: 'writing', perFile: 1, items: 1, fields: {
    task: E('analytic', 'expressive'), theme: S(2, 30), material: A(O({ label: N(S(1, 20)), text: S(40, 700) }), 1, 3), material_note: S(4, 200),
    prompt: O({ q1: N(S(10, 300)), body: S(20, 400) }),
    limits: O({ q1: N(O({ chars: I(20, 200), lines: I(1, 10) })), body: N(O({ chars: I(100, 1200), lines: I(4, 60) })) }), points: S(2, 40),
    tasks: A(S(4, 100), 2, 8), plan_steps: A(O({ step: S(2, 20), do: S(6, 200), minutes: I(1, 40) }), 4, 8),
    outlines: A(O({ title: S(2, 30), claim: S(6, 120), points: A(S(4, 160), 2, 6), fit: S(4, 160), risk: S(4, 160) }), 3, 5),
    off_topic: A(O({ idea: S(4, 100), why: S(4, 160) }), 1, 5),
    samples: A(O({ level: E('先寫完整', '再寫深入'), q1: N(S(20, 200)), body: S(120, 1200), commentary: A(O({ quote: S(4, 80), note: S(6, 240) }), 3, 10), next_step: S(6, 240) }), 2, 3),
    self_check: A(O({ aspect: E('回應題目', '內容', '組織', '語言'), question: S(6, 120) }), 6, 14),
  } },
  links: { prefix: 'link', perFile: 25, items: 0, fields: {
    org: S(2, 60), url: HTTPS, type: E('官方', '公有領域', '開放授權'), use_for: A(S(4, 120), 2, 6), how_to: A(S(4, 160), 2, 6),
    try_it: O({ task: S(6, 160), done_when: S(4, 120) }), licence: O({ name: S(2, 80), url: N(HTTPS), summary: S(6, 200), can_copy: B }),
    cost: S(2, 40), login: B, checked: O({ date: DATE, http_status: I(100, 599), note: N(S(2, 160)) }),
  } },
};
/** 內文總字數（含標點）的範圍。 */
const TEXT_LEN = { extra: [80, 700], 知識: [450, 1200], 散文: [350, 1200], 小說: [450, 1500], 新詩: [30, 350], 圖表: [80, 700] };

export const len = (s) => [...String(s).replace(/\s/g, '')].length;
const formed = (s) => [...String(s)].map((c) => ZH_TW_FORM_MAP[c] ?? c).join('');
/** 只留漢字、統一字碼後比對（標點、空白、異體字碼不影響）。 */
export const han = (s) => formed(String(s).normalize('NFKC')).replace(/[^\p{Script=Han}]/gu, '');

function walk(v, spec, at, err) {
  if (spec.t === 'any') return;
  if (spec.t === 'opt') { if (v !== undefined) walk(v, spec.of, at, err); return; }
  if (v === undefined) { err(`${at} 缺`); return; }
  if (spec.t === 'null') { if (v !== null) walk(v, spec.of, at, err); return; }
  if (spec.t === 'str') {
    if (typeof v !== 'string') { err(`${at} 要是文字`); return; }
    const n = len(v);
    if (n < spec.min || n > spec.max) err(`${at} 有 ${n} 字，應為 ${spec.min}–${spec.max}`);
    if (spec.re && !spec.re.test(v)) err(`${at} 格式不對：${v.slice(0, 40)}`);
    if (v !== v.trim()) err(`${at} 前後有空白`);
  } else if (spec.t === 'arr') {
    if (!Array.isArray(v)) { err(`${at} 要是清單`); return; }
    if (v.length < spec.min || v.length > spec.max) err(`${at} 有 ${v.length} 個，應為 ${spec.min}–${spec.max}`);
    v.forEach((x, i) => walk(x, spec.of, `${at}[${i}]`, err));
  } else if (spec.t === 'obj') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) { err(`${at} 要是物件`); return; }
    for (const [k, s] of Object.entries(spec.f)) walk(v[k], s, at ? `${at}.${k}` : k, err);
    for (const k of Object.keys(v)) if (!(k in spec.f)) err(`${at ? `${at}.` : ''}${k} 不是規定的欄位`);
  } else if (spec.t === 'enum') { if (!spec.v.includes(v)) err(`${at} 應為 ${spec.v.join('、')}`); }
  else if (spec.t === 'int') { if (!Number.isInteger(v) || v < spec.min || v > spec.max) err(`${at} 應為 ${spec.min}–${spec.max} 的整數`); }
  else if (spec.t === 'bool' && typeof v !== 'boolean') err(`${at} 要是 true 或 false`);
}

/** 記錄裡的內文單位：句、詩行或段。 */
export const partsOf = (r) => r.sentences ?? r.lines ?? r.paragraphs ?? [];

function strings(v, at = '', out = []) {
  if (typeof v === 'string') out.push([at, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${at}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['url', 'at', 'src', 'digest', 'rare_chars', 'variants'].includes(k)) strings(x, at ? `${at}.${k}` : k, out);
  return out;
}

const BANNED = [
  [/大考中心|大學入學考試中心|CEEC/i, '寫「官方」，不寫考試機構名稱'],
  [/ChatGPT|OpenAI|Claude|Anthropic|Gemini|Copilot|GPT-?\d|DeepSeek|Llama/i, '不寫 AI 廠商或模型名稱'],
  [/龍騰(文化|版)|翰林(版|出版|雲端)|三民書局|南一(書局|版)|康熹|康軒|泰宇(出版|版)|晟景|補教名師/, '不寫出版社或補習班名稱'],
  [/&(nbsp|amp|lt|gt|quot|#\d+);/i, '不可有 HTML 實體字元'],
];
const MAINLAND = /視頻|軟件|硬件|網絡|信息化|數據庫|質量好|高考|語文課本|公交|出租車|立馬|點贊/;

/** 字的檢查：HTML、禁用名稱、簡體與舊字形、PDF 字型沒有的字。 */
export function checkStrings(r, glyphs, err, warn) {
  const listed = new Set((r.rare_chars ?? []).map((x) => x.char)); const seen = new Set(); const missing = new Set();
  for (const [at, s] of strings(r)) {
    if (/<\/?[a-z!][^>]*>/i.test(s.replace(/\$[^$]*\$/g, ''))) err(`${at}：不可有 HTML`);
    for (const [re, why] of BANNED) if (re.test(s)) err(`${at}：${why}`);
    if (MAINLAND.test(s)) warn(`${at}：檢查是不是大陸用語「${s.match(MAINLAND)[0]}」`);
    for (const [bad, good] of Object.entries(ZH_RHETORIC_MAINLAND)) if (at.startsWith('technique') && at.endsWith('name') && s.includes(bad)) err(`${at}：修辭名稱用「${good}」`);
    for (const c of s) {
      if (/\s/.test(c)) continue;
      seen.add(c); const cp = c.codePointAt(0);
      if ((cp >= 0xe000 && cp <= 0xf8ff) || cp >= 0xf0000 || c === '\ufffd') { err(`${at}：有造字區或壞掉的字 U+${cp.toString(16).toUpperCase()}`); continue; }
      if (listed.has(c) || /[ㄅ-ㄩˊˇˋ˙]/.test(c)) continue;
      if (ZH_TW_FORM_MAP[c]) err(`${at}：「${c}」要寫成標準字「${ZH_TW_FORM_MAP[c]}」`);
      else if (SIMPLIFIED.has(c)) err(`${at}：「${c}」是簡體字`);
      else if (!glyphs.has(cp) && !/^(check|sources)\b/.test(at)) missing.add(c); // 查證紀錄不印給學生
    }
  }
  if (missing.size) err(`PDF 字型沒有這些字，請確認無誤後列進 rare_chars：${[...missing].join('')}`);
  for (const c of listed) if (!seen.has(c)) err(`rare_chars 的「${c}」沒有出現在內容裡`);
}
const SIMPLIFIED = new Set(ZH_SIMPLIFIED_ONLY);

/** 題目：和題庫格式（docs/subject-content-guide.md）相同，另外多 unit、subject、passage、accept、reject。 */
export function checkGroup(g, at, ctx, err) {
  const known = ['key', 'unit', 'subject', 'tier', 'passage', 'stem', 'figures', 'tables', 'items'];
  for (const k of Object.keys(g)) if (!known.includes(k)) err(`${at}.${k} 不是規定的欄位`);
  const skills = ctx.units[g.subject ?? 'zh']?.[g.unit];
  if (!skills) err(`${at}：沒有單元 ${g.subject ?? 'zh'}/${g.unit}`);
  if (!TIERS.includes(g.tier)) err(`${at}：tier 不對`);
  if (Array.isArray(g.passage)) { if (!g.passage.length || g.passage.some((p) => !ctx.parts.has(p))) err(`${at}：passage 的句子代號不存在`); } else if (g.passage !== null && g.passage !== 'all') err(`${at}：passage 應為 null、"all" 或句子代號清單`);
  if (g.passage === 'all' && !ctx.parts.size) err(`${at}：這筆沒有內文，passage 要是 null`);
  if ((g.items?.length ?? 0) > 1 && !g.passage && !g.stem) err(`${at}：題組沒有共用資料`);
  if (!Array.isArray(g.items) || !g.items.length) { err(`${at}：沒有題目`); return; }
  const all = [g.stem ?? '', ...g.items.map((i) => i.stem)].join('\n');
  if (!g.passage && !g.stem && /(閱讀|根據|依據|關於)(本|上)文/.test(all)) err(`${at}：題目提到內文，卻沒有 passage 或 stem`);
  (g.figures ?? []).forEach((f, n) => { if (!f?.src || !fs.existsSync(path.join(ROOT, 'data/subjects/zh', f.src)) || len(f.alt ?? '') < 6) err(`${at}：圖 ${n + 1} 不存在或缺說明`); if (!all.includes(`[[FIG:${n + 1}]]`)) err(`${at}：題文沒有 [[FIG:${n + 1}]]`); });
  (g.tables ?? []).forEach((t, n) => { if (!Array.isArray(t?.rows) || !all.includes(`[[TABLE:${n + 1}]]`)) err(`${at}：表 ${n + 1} 格式不對或題文沒有標位置`); });
  for (const m of all.matchAll(/\[\[(FIG|TABLE):(\d+)\]\]/g)) if (!(m[1] === 'FIG' ? g.figures : g.tables)?.[m[2] - 1]) err(`${at}：${m[0]} 沒有對應內容`);
  g.items.forEach((i, n) => {
    const a = `${at}#${i.no}`;
    if (i.no !== n + 1) err(`${a}：no 要從 1 連續編`);
    if (typeof i.stem !== 'string' || len(i.stem) < 4 || len(i.stem) > 400) err(`${a}：題幹要 4–400 字`);
    if (!(i.steps?.length >= 1) || !i.mistake || !i.check) err(`${a}：缺 steps、mistake 或 check`);
    if (!i.skills?.length || i.skills.some((k) => !skills?.has(k))) err(`${a}：skills 不在單元 ${g.unit} 的清單`);
    if (i.type !== 'constructed' && !(i.hints?.length >= 2)) err(`${a}：提示至少兩層`);
    if (typeof i.est_p !== 'number' || (g.tier === 'basic' ? i.est_p < 0.6 : g.tier === 'top' ? i.est_p >= 0.3 : i.est_p < 0.3 || i.est_p >= 0.6)) err(`${a}：est_p 和難度不符`);
    if (i.type === 'single' || i.type === 'multi') {
      const keys = Object.keys(i.options ?? {}); const vals = Object.values(i.options ?? {}).map((x) => String(x).trim());
      const want = i.type === 'multi' ? 'ABCDE' : 'ABCD';
      if (keys.join('') !== want) err(`${a}：選項要是 ${want}`);
      if (vals.some((x) => !x) || new Set(vals).size !== vals.length) err(`${a}：選項空白或重複`);
      if (vals.some((x) => /以上(皆|都)/.test(x))) err(`${a}：不出「以上皆是／非」`);
      const ans = i.type === 'multi' ? i.answer : [i.answer];
      if (!Array.isArray(ans) || !ans.length || ans.some((x) => !keys.includes(x)) || new Set(ans).size !== ans.length) err(`${a}：答案不在選項裡`);
      if (i.type === 'multi' && ans?.length < 2) err(`${a}：多選至少兩個正解`);
      if (keys.some((x) => len(i.option_notes?.[x] ?? '') < 4)) err(`${a}：每個選項都要有說明`);
    } else if (i.type === 'short') { if (!i.accepted?.length) err(`${a}：缺 accepted`); } else if (i.type === 'constructed') {
      if (len(i.model_answer ?? '') < 4 || !(i.self_check?.length >= 2)) err(`${a}：缺 model_answer 或 self_check`);
      if ((g.subject ?? 'zh') === 'zh' && (!(i.accept?.length >= 2) || !(i.reject?.length >= 2))) err(`${a}：簡答要列 accept（可接受的其他寫法）與 reject（看似對但缺要件）各 2 個以上`);
    } else err(`${a}：題型不對`);
  });
}

/** 正解明顯比其他選項長，不讀題也猜得到。回傳 true＝要改。 */
export function longAnswer(i) {
  if (i.type !== 'single' || !i.options?.[i.answer]) return false;
  const own = len(i.options[i.answer]); const rest = Math.max(...Object.entries(i.options).filter(([k]) => k !== i.answer).map(([, v]) => len(v)));
  return own >= 12 && own > rest * 1.25;
}

/** 只看會影響作答的內容；題目、選項、答案或內文改過，digest 就變，舊的盲解要重做。 */
export function digest(r) {
  const q = (r.questions ?? []).map((g) => [g.passage, g.stem, g.figures, g.tables, (g.items ?? []).map((i) => [i.type, i.stem, i.options, i.answer, i.accepted, i.model_answer])]);
  return createHash('sha256').update(JSON.stringify([partsOf(r).map((p) => p.text), r.tables, r.material, r.prompt, q])).digest('hex').slice(0, 12);
}
/** 字詞卡的練習句與常識卡的快問快答：句子、義項、問法或答案改過，指紋就變。沒有這兩種的回傳 null。 */
export function selfDigest(r) {
  const v = r.drills ? [r.senses.map((s) => [s.id, s.label]), r.drills.map((d) => [d.quote, d.answer])] : r.quick_checks ? r.quick_checks.map((d) => [d.q, d.a]) : null;
  return v && createHash('sha256').update(JSON.stringify(['self', v])).digest('hex').slice(0, 12);
}
const items = (r) => (r.questions ?? []).flatMap((g) => (g.items ?? []).map((i) => ({ g, i })));

/** 引文真的在它說的地方嗎？回傳 null＝查不到出處內容（網址，要用 --source 查）。 */
function quoteOk(quote, at, r, ctx) {
  const q = String(quote ?? '').split(/……|…/).map(han).filter(Boolean); let text;
  if (/^https:/.test(at)) return null;
  if (at.startsWith('corpus:')) text = ctx.corpus.get(at.slice(7));
  else if (at.includes('#')) { const [id, s] = at.split('#'); const o = ctx.byId.get(id); text = o && partsOf(o).find((p) => p.id === s)?.text; } else text = partsOf(r).find((p) => p.id === at)?.text;
  if (text === undefined) return false;
  const h = han(text); let pos = 0;
  return q.length > 0 && q.every((x) => { const k = h.indexOf(x, pos); if (k < 0) return false; pos = k + x.length; return true; });
}
function quotes(v, at = '', out = []) {
  if (Array.isArray(v)) v.forEach((x, i) => quotes(x, `${at}[${i}]`, out));
  else if (v && typeof v === 'object') { if (typeof v.at === 'string' && !at.startsWith('check')) { const q = v.quote ?? v.phrase ?? v.word; if (typeof q === 'string') out.push([at, q, v.at]); } for (const [k, x] of Object.entries(v)) if (k !== 'questions') quotes(x, at ? `${at}.${k}` : k, out); }
  return out;
}
const covers = (ranges, ids) => { let k = 0; for (const x of ranges) { if (ids[k] !== x.from) return false; const e = ids.indexOf(x.to); if (e < k) return false; k = e + 1; } return k === ids.length; };

/** 一筆資料的檢查。 */
export function checkRecord(kind, r, ctx) {
  const errors = []; const warns = []; const err = (m) => errors.push(m); const warn = (m) => warns.push(m);
  const spec = KINDS[kind];
  walk(r, O({ ...COMMON, ...spec.fields }), '', err);
  if (errors.length) return { errors, warns }; // 結構不對時，後面的檢查沒有意義
  if (!r.id.startsWith(`${spec.prefix}-`)) err(`代號要以 ${spec.prefix}- 開頭`);
  const zw = kind === 'writing';
  for (const u of r.units) if (!ctx.units[zw ? 'zw' : 'zh'][u]) err(`沒有單元 ${u}`);
  const parts = partsOf(r); const ids = parts.map((p) => p.id);
  const letter = r.lines ? 'l' : r.paragraphs ? 'p' : 's';
  ids.forEach((x, i) => { if (x !== `${letter}${String(i + 1).padStart(2, '0')}`) err(`內文代號要從 ${letter}01 連續編，第 ${i + 1} 個是 ${x}`); });
  const gctx = { ...ctx, parts: new Set(ids) }; const keys = new Set();
  r.questions.forEach((g, n) => { const want = `q${String(n + 1).padStart(2, '0')}`; if (g.key !== want) err(`questions[${n}].key 應為 ${want}`); keys.add(g.key); checkGroup(g, g.key ?? `questions[${n}]`, gctx, err); if (zw !== (g.subject === 'zw')) err(`${g.key}：只有 writing 類的題目寫 "subject":"zw"`); if (!r.units.includes(g.unit)) err(`${g.key}：單元 ${g.unit} 沒有列在 units`); });
  const its = items(r);
  if (its.length < spec.items) err(`只有 ${its.length} 題，至少 ${spec.items}`);
  const singles = its.filter((x) => x.i.type === 'single').map((x) => x.i.answer);
  const top = Math.max(0, ...['A', 'B', 'C', 'D'].map((a) => singles.filter((x) => x === a).length));
  if (singles.length >= 5 && top > singles.length * 0.4) warn(`單選正解太集中：${singles.join('')}`);

  for (const p of parts) for (const n of p.notes ?? []) if (!han(p.text).includes(han(n.term))) err(`${p.id}：注釋的「${n.term}」不在這一句`);
  for (const [at, q, where] of quotes(r)) { const ok = quoteOk(q, where, r, ctx); if (ok === false) err(`${at}：在 ${where} 找不到「${q}」`); else if (ok === null && !r.sources.some((s) => s.url === where)) err(`${at}：引文網址要列在 sources`); }
  for (const f of r.check.facts) if (!r.sources[f.source]) err(`check.facts 的 source ${f.source} 不存在`);

  // 原文核對
  const full = han(parts.map((p) => p.text).join(''));
  if (['core', 'extra', 'poems'].includes(kind)) {
    const t = r.check.text;
    if (!t || t.method === 'own') err('古典原文要有 check.text（corpus 或 two_sources）');
    else {
      const texts = r.sources.filter((s) => s.role === 'text');
      if (t.method === 'two_sources' && new Set(texts.map((s) => new URL(s.url ?? 'https://none.invalid').host + (s.url ?? ''))).size < 2) err('two_sources 要有兩個不同的原文來源（role: text）');
      if (!texts.length) err('原文至少要有一個 role: text 的來源');
      if (t.method === 'corpus') {
        const c = ctx.corpus.get(t.corpus ?? ''); if (c === undefined) err(`語料裡沒有「${t.corpus}」`);
        else { let h = han(c); for (const v of t.variants) if (h.includes(han(v.other))) h = h.replace(han(v.other), han(v.used)); const same = kind === 'extra' ? h.includes(full) : h === full; if (!same) { let k = 0; while (k < full.length && full[k] === h[k]) k++; err(`原文和語料不同，第 ${k + 1} 個字附近：這裡「${full.slice(k, k + 12)}」，語料「${h.slice(k, k + 12)}」`); } }
      }
      for (const v of t.variants) if (!ids.includes(v.at) || !han(parts.find((p) => p.id === v.at).text).includes(han(v.used))) err(`variants：${v.at} 沒有「${v.used}」`);
    }
  }
  const hasReading = JSON.stringify(r).includes('"reading":"'); if (hasReading && kind !== 'poems' && !r.check.readings) err('有注音就要填 check.readings');
  if (kind === 'poems' && !r.check.readings && r.lines.some((l) => l.notes.some((n) => n.reading))) err('有注音就要填 check.readings');

  const range = TEXT_LEN[kind === 'modern' ? r.genre : kind]; const size = parts.reduce((n, p) => n + len(p.text), 0);
  if (range && (size < range[0] || size > range[1])) err(`內文 ${size} 字，應為 ${range[0]}–${range[1]}`);
  if (kind === 'core') {
    if (CORE[r.id] !== r.title) err(`代號與篇名要照固定清單：${r.id} 應為 ${CORE[r.id] ?? '（不在清單）'}`);
    for (const t of TIERS) if (its.filter((x) => x.g.tier === t).length < 5) err(`${t} 至少 5 題`);
    if (its.filter((x) => x.i.type === 'multi').length < 2 || !its.some((x) => x.i.type === 'constructed')) err('推薦選文至少 2 題多選、1 題簡答');
    if (!covers(r.structure, ids)) err('structure 要從第一句到最後一句連續涵蓋全文');
    if (!r.allusions.length && !r.allusions_note) err('沒有典故時要在 allusions_note 說明');
    for (const l of r.linked_texts) if (l.record && !ctx.byId.has(l.record) && !(l.record in CORE)) err(`linked_texts 找不到 ${l.record}`);
    for (const w of r.words) if (!w.senses.some((s) => s.examples.some((x) => /^s\d/.test(x.at)))) err(`words「${w.word}」沒有一個義項引自本文`);
  }
  if (kind === 'extra' && !covers(r.outline, ids)) err('outline 要連續涵蓋全文');
  if (kind === 'poems') {
    const clauses = r.lines.flatMap((l) => l.text.split(/[，。？！；、\s]+/)).map(han).filter(Boolean);
    if (/律詩|絕句/.test(r.form) && r.category === '近體') { const n = /絕句/.test(r.form) ? 4 : 8; const w = /七言/.test(r.form) ? 7 : 5; if (clauses.length !== n || clauses.some((c) => [...c].length !== w)) err(`${r.form}應為 ${n} 句、每句 ${w} 字`); if (!r.rhyme) err('近體詩要寫韻腳'); }
    for (const f of r.rhyme?.feet ?? []) if (!clauses.some((c) => c.endsWith(han(f)))) err(`韻腳「${f}」不在句末`);
    if (r.category === '曲' && r.pattern_note) err('曲不寫平仄說明');
  }
  if (kind === 'idioms') { const o = r.origin; if (o.status === 'certain' && (!o.quote || !o.from || !o.at)) err('出處確定時要有原文、書篇與查證位置'); if (o.status !== 'certain' && o.quote) err('出處不確定就不要放原文，改寫在 note'); if (!r.example.includes(r.title)) err('例句沒有用到這個成語'); if (len(r.title) !== r.reading.split(' ').length) err('注音的音節數和成語字數不同'); }
  if (kind === 'forms') for (const m of r.members) for (const w of m.words) if (!w.includes(m.char)) err(`例詞「${w}」沒有「${m.char}」`);
  if (kind === 'words') {
    const sid = r.senses.map((s) => s.id); if (new Set(sid).size !== sid.length) err('senses 的 id 重複'); const used = new Set();
    for (const s of r.senses) { const from = new Set(s.examples.map((e) => e.from)); if (from.size < 2 && !s.only_one) err(`義項 ${s.id} 要有兩篇以上的例句，不然在 only_one 寫原因`); for (const e of s.examples) { used.add(han(e.quote)); if (!han(e.quote).includes(han(r.title))) err(`義項 ${s.id} 的例句沒有「${r.title}」`); } }
    for (const d of r.drills) { if (!sid.includes(d.answer)) err(`drills 的答案 ${d.answer} 不是義項`); if (used.has(han(d.quote))) err(`練習句「${d.quote}」和例句重複`); used.add(han(d.quote)); if (!han(d.quote).includes(han(r.title))) err(`練習句沒有「${r.title}」`); }
  }
  if (kind === 'lore' && r.table) for (const row of r.table.rows) if (row.length !== r.table.head.length) err('表格的欄數不一致');
  if (kind === 'modern') {
    if (!its.some((x) => x.i.type === 'constructed')) err('自寫文章至少 1 題簡答');
    if (['知識', '圖表'].includes(r.genre)) { if (r.sources.filter((s) => s.role === 'fact').length < 2 && !r.fiction_note) err('知識文與圖表要有兩個事實來源，虛構資料要寫 fiction_note'); if (!r.check.facts.length && !r.fiction_note) err('知識文要列 check.facts'); }
    if (r.check.text?.method !== 'own') err('自寫文章的 check.text.method 應為 own');
    const body = parts.map((p) => p.text).join('\n'); (r.tables ?? []).forEach((t, n) => { if (!Array.isArray(t.rows) || !body.includes(`[[TABLE:${n + 1}]]`)) err(`表 ${n + 1} 格式不對或內文沒有標位置`); }); (r.figures ?? []).forEach((f, n) => { if (!f.src || !fs.existsSync(path.join(ROOT, 'data/subjects/zh', f.src)) || !body.includes(`[[FIG:${n + 1}]]`)) err(`圖 ${n + 1} 不存在或內文沒有標位置`); });
    if ((r.tables.length || r.figures.length) && r.questions.some((g) => g.tables?.length || g.figures?.length)) err('圖表放在文章裡，題組就不要再放');
  }
  if (kind === 'writing') {
    const a = r.task === 'analytic'; if (r.units.join() !== r.task) err(`units 應為 ["${r.task}"]`);
    if (a !== Boolean(r.prompt.q1) || a !== Boolean(r.limits.q1) || a !== Boolean(r.limits.body)) err('知性題要有問題（一）與字數限制，情意題都寫 null');
    if (!r.samples.some((s) => s.level === '先寫完整') || !r.samples.some((s) => s.level === '再寫深入')) err('兩篇示範要一篇「先寫完整」、一篇「再寫深入」');
    for (const s of r.samples) { if (a !== Boolean(s.q1)) err('示範的問題（一）和題型不符'); if (r.limits.q1 && len(s.q1 ?? '') > r.limits.q1.chars) err(`${s.level}：問題（一）${len(s.q1)} 字，超過 ${r.limits.q1.chars}`); if (r.limits.body && len(s.body) > r.limits.body.chars) err(`${s.level}：長文 ${len(s.body)} 字，超過 ${r.limits.body.chars}`); for (const c of s.commentary) if (!`${s.q1 ?? ''}\n${s.body}`.includes(c.quote)) err(`${s.level}：講評引用的「${c.quote}」不在示範裡`); }
    for (const x of ['回應題目', '內容', '組織', '語言']) if (!r.self_check.some((c) => c.aspect === x)) err(`self_check 缺「${x}」`);
  }
  if (kind === 'links') { if (r.check.text) err('links 不用 check.text'); if (r.checked.http_status !== 200 && !r.checked.note) err('連不到的網址要寫 note'); }

  for (const { g, i } of its) if (longAnswer(i)) err(`${g.key}#${i.no}：正解比其他選項長太多，容易猜到`);
  checkStrings(r, ctx.glyphs, err, warn);
  const own = strings(r).filter(([at]) => !/^(sentences|lines)\[\d+\]\.text$/.test(at)).map(([, s]) => s).join('\n');
  const hits = ctx.official ? zhD8OfficialHitCount(own, ctx.official, ctx.boilerplate) : 0;
  if (hits >= 5) err(`有 ${hits} 處連續 8 字和受保護的官方文件相同，要改寫`); else if (hits) warn(`有 ${hits} 處連續 8 字和受保護的官方文件相同，請確認是常用語`);

  const d = digest(r); const fresh = r.check.solve.filter((s) => s.digest === d);
  if (r.status === 'ready') { if (its.length && fresh.length < 2) err(`ready 要有兩次獨立盲解的紀錄（digest ${d}），現在 ${fresh.length} 次`); if (r.check.open.length) err('還有待確認事項，不能標 ready'); } else if (r.check.solve.length && !fresh.length) warn('題目改過，之前的盲解要重做');
  return { errors, warns };
}

const grams = (s, n) => { const h = [...han(s)]; const out = new Set(); for (let k = 0; k + n <= h.length; k++) out.add(h.slice(k, k + n).join('')); return out; };
const share = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

/** 跨筆檢查：代號、篇名、題目、選文重複。bank＝[{ key, stem（題組）, items }]。 */
export function checkDuplicates(entries, bank) {
  const out = []; const add = (e, m, level = 'errors') => out.push({ id: e.r.id, level, message: m });
  const ids = new Map(); const names = new Map(); const sig = new Map(); const idx = new Map(); const metas = [];
  const enter = (label, e, i) => { const text = `${i.stem}\n${Object.values(i.options ?? {}).join('\n')}`; const s = `${han(i.stem)}|${Object.values(i.options ?? {}).map((x) => String(x).replace(/\s/g, '')).sort().join('|')}`; const g = grams(text, 6);
    if (e) { if (sig.has(s)) add(e, `${label}：和 ${sig.get(s)} 是同一題`); else if (g.size >= 12) { const c = new Map(); for (const x of g) for (const k of idx.get(x) ?? []) c.set(k, (c.get(k) ?? 0) + 1); for (const [k, n] of c) if (n / Math.min(g.size, metas[k].size) >= 0.6) { add(e, `${label}：和 ${metas[k].label} 太像（六成以上的字句相同）`); break; } } }
    if (!sig.has(s)) sig.set(s, label); const k = metas.push({ label, size: g.size || 1 }) - 1; for (const x of g) (idx.get(x) ?? idx.set(x, []).get(x)).push(k); };
  for (const b of bank) for (const i of b.items) enter(`題庫 ${b.key}#${i.no}`, null, i);
  const passages = bank.filter((b) => b.stem).map((b) => ({ label: `題庫 ${b.key}`, g: grams(b.stem, 8) }));
  for (const e of entries) {
    const { kind, r } = e;
    if (ids.has(r.id)) add(e, `代號和 ${ids.get(r.id)} 重複`); else ids.set(r.id, e.file);
    const name = `${kind}|${han(r.title) || r.title}|${kind === 'poems' || kind === 'extra' ? r.author?.name : ''}`; if (names.has(name)) add(e, `「${r.title}」和 ${names.get(name)} 重複`); else names.set(name, r.id);
    for (const { g, i } of items(r)) enter(`${r.id} ${g.key}#${i.no}`, e, i);
    if (['extra', 'poems', 'modern'].includes(kind)) {
      const g = grams(partsOf(r).map((p) => p.text).join('\n'), 8);
      const hit = passages.find((p) => share(g, p.g) >= Math.max(6, Math.min(g.size, p.g.size) * 0.3));
      if (hit) add(e, `選文和 ${hit.label} 用了同一段`, kind === 'extra' ? 'errors' : 'warns');
      passages.push({ label: r.id, g });
    }
  }
  return out;
}

/** 讀整個資料庫與檢查需要的對照資料。 */
export function loadContext() {
  const units = {}; for (const s of ['zh', 'zw']) units[s] = Object.fromEntries(readJson(path.join(ROOT, 'data/subjects', s, 'units.json')).units.map((u) => [u.code, new Set(u.skills.map((k) => k.id))]));
  const corpus = new Map(); for (const c of parseClassics(fs.readFileSync(path.join(ROOT, 'data/d8/zh-public-classics.txt'), 'utf8'))) corpus.set(c.title, `${corpus.get(c.title) ?? ''}${c.text}`);
  const glyphs = new Set(Object.values(loadFonts().cmaps).flatMap((s) => [...s]));
  const bank = fs.readdirSync(path.join(ROOT, 'data/subjects/zh/bank-src')).filter((f) => f.endsWith('.json')).flatMap((f) => { const b = readJson(path.join(ROOT, 'data/subjects/zh/bank-src', f)); return b.groups.map((g) => ({ ...g, key: `${b.unit}/${g.key}` })); });
  return { units, corpus, glyphs, bank, byId: new Map(), official: readZhFingerprintFile(readJson(path.join(ROOT, 'data/d8/zh-official.fp.json'))).set, boilerplate: parseBoilerplate(fs.readFileSync(path.join(ROOT, 'data/d8/zh-boilerplate.txt'), 'utf8')) };
}
export function loadLibrary(dir = LIB) {
  const entries = []; const fileErrors = [];
  for (const kind of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    if (!KINDS[kind]) { fileErrors.push(`library/${kind} 不是規定的類別`); continue; }
    for (const f of fs.readdirSync(path.join(dir, kind)).sort()) {
      const file = `${kind}/${f}`; if (!f.endsWith('.json')) { fileErrors.push(`${file}：只放 .json`); continue; }
      let d; try { d = readJson(path.join(dir, kind, f)); } catch (e) { fileErrors.push(`${file}：讀不到（${e.message}）`); continue; }
      if (d.schema !== 'gsat-zh-library/v1' || d.kind !== kind || !Array.isArray(d.records) || !d.records.length || Object.keys(d).length !== 3) { fileErrors.push(`${file}：外層只能有 schema、kind、records，而且要和資料夾一致`); continue; }
      if (d.records.length > KINDS[kind].perFile) fileErrors.push(`${file}：一個檔案最多 ${KINDS[kind].perFile} 筆`);
      if (KINDS[kind].perFile === 1 && f !== `${d.records[0]?.id}.json`) fileErrors.push(`${file}：檔名要和代號相同`);
      for (const r of d.records) entries.push({ kind, file, r: r && typeof r === 'object' ? r : {} });
    }
  }
  return { entries, fileErrors };
}

/** 題組轉成題庫格式：把內文補進 stem，代號變成「資料代號-qNN」。 */
export function toBankGroup(r, g) {
  const chosen = g.passage === 'all' ? partsOf(r) : partsOf(r).filter((p) => g.passage?.includes(p.id));
  const verse = Boolean(r.lines) || r.genre === '新詩'; const br = r.paragraphs && r.genre === '新詩' ? '\n\n' : '\n'; let text = ''; let prev = null; const ids = partsOf(r).map((p) => p.id);
  for (const p of chosen) { const gap = prev && ids.indexOf(p.id) !== ids.indexOf(prev.id) + 1; const brk = prev && (verse || r.paragraphs || p.para !== prev.para); text += `${gap ? '……' : ''}${brk ? br : ''}${p.text}`; prev = p; }
  const by = r.author ? `\n（${r.author.name}〈${r.title}〉${g.passage === 'all' ? '' : '，節錄'}）` : '';
  const stem = [text && `閱讀下${r.lines || verse ? '詩' : '文'}，回答問題。\n${text}${by}`, g.stem].filter(Boolean).join('\n\n') || null;
  const own = g.passage === 'all' && (r.tables?.length || r.figures?.length);
  return { key: `${r.id}-${g.key}`, tier: g.tier, stem, figures: own ? r.figures : g.figures ?? [], tables: own ? r.tables : g.tables ?? [], items: g.items };
}

const answerOf = (i) => i.type === 'multi' ? [...i.answer].sort().join('') : i.type === 'short' ? i.accepted : i.type === 'constructed' ? null : i.answer;
export function compareAnswers(r, mine) {
  const diff = []; let same = 0; let n = 0;
  for (const { g, i } of items(r)) { const want = answerOf(i); if (want === null) continue; n++; const k = `${g.key}#${i.no}`; const m = mine[k]; const got = Array.isArray(m) ? [...m].sort().join('') : String(m ?? ''); if (Array.isArray(want) ? want.includes(got) : want === got) same++; else diff.push(`不一致 ${k}：題庫 ${JSON.stringify(want)}，你 ${JSON.stringify(m ?? null)}`); }
  return { n, same, diff };
}

/** 注音核對：單字要是辭典收的音；詞語有收就要相同，沒收就逐字查。 */
export function checkReadings(r, dict) {
  const bad = []; const norm = (s) => s.replace(/[\s\u3000]+/g, ' ').trim();
  const visit = (v, own = r.title) => { if (Array.isArray(v)) return v.forEach((x) => visit(x, own)); if (!v || typeof v !== 'object') return; if (typeof v.reading === 'string' && /^˙?[ㄅ-ㄩ]/.test(v.reading)) { const t = v.term ?? v.char ?? own; const got = norm(v.reading); const known = dict.get(t); if (known ? !known.has(got) : true) { const c = [...t]; const syl = got.split(' '); if (known) bad.push(`「${t}」${got}：辭典是 ${[...known].join('、')}`); else if (c.length !== syl.length) bad.push(`「${t}」音節數和字數不同`); else c.forEach((x, k) => { const d = dict.get(x); if (!d) bad.push(`「${t}」的「${x}」辭典查無`); else if (!d.has(syl[k])) bad.push(`「${t}」的「${x}」${syl[k]}：辭典是 ${[...d].join('、')}`); }); } } Object.values(v).forEach((x) => visit(x, v.word ?? own)); };
  visit(r); return bad;
}
export function parseMoeTsv(text, dict = new Map()) {
  const [h, ...rows] = text.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')); const w = h.findIndex((x) => ['字詞名', '成語'].includes(x)); const z = h.findIndex((x) => ['注音一式', '注音'].includes(x)); const v = h.indexOf('變體注音');
  if (w < 0 || z < 0) throw new Error('辭典檔的欄位不對，要有字詞名與注音一式');
  for (const r of rows) for (const s of [r[z], v < 0 ? '' : r[v]]) { const x = String(s ?? '').replace(/（[^）]*）/g, '').replace(/[\s\u3000]+/g, ' ').trim(); if (x) (dict.get(r[w]) ?? dict.set(r[w], new Set()).get(r[w])).add(x); }
  return dict;
}

function fetchText(url) {
  const html = execFileSync('curl', ['-sSL', '--fail', '--retry', '3', '--retry-delay', '5', '-m', '60', '-A', 'Mozilla/5.0 (content check)', url], { encoding: 'utf8', maxBuffer: 5e7 });
  return han(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))));
}
function filesUnder(p) { return fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((f) => filesUnder(path.join(p, f))) : /\.(json|txt|tsv|md)$/.test(p) ? [p] : []; }

function main(argv) {
  const mode = argv[0]?.startsWith('--') ? argv.shift() : '--check'; const { entries, fileErrors } = loadLibrary();
  const find = (id) => { const e = entries.find((x) => x.r.id === id); if (!e) { console.error(`找不到 ${id}`); process.exit(2); } return e; };
  if (mode === '--blind') { const { r } = find(argv[0]); for (const g of r.questions) { const b = toBankGroup(r, g); console.log(`\n=== ${g.key}`); if (r.material) { console.log(r.material.map((m) => `${m.label ?? ''}\n${m.text}`).join('\n')); } if (b.stem) console.log(b.stem); for (const t of b.tables) console.log(JSON.stringify(t)); for (const f of b.figures) console.log(`圖 ${f.src}（${f.alt}）`); for (const i of g.items) console.log(`${g.key}#${i.no} [${i.type}] ${i.stem}\n${Object.entries(i.options ?? {}).map(([k, v]) => `  (${k}) ${v}`).join('\n')}`); } return 0; }
  if (mode === '--compare') { const { r } = find(argv[0]); const { n, same, diff } = compareAnswers(r, readJson(argv[1])); diff.forEach((x) => console.log(x)); console.log(`${n} 題，${same} 題一致；digest ${digest(r)}（簡答請自己對 self_check）`); return diff.length ? 1 : 0; }
  if (mode === '--export') { const draft = argv.includes('--draft'); const unit = argv.find((x) => !x.startsWith('--')); const groups = entries.filter((e) => draft || e.r.status === 'ready').flatMap((e) => e.r.questions.filter((g) => g.unit === unit).map((g) => toBankGroup(e.r, g))); console.log(JSON.stringify({ schema: 'gsat-bank-src/v1', subject: ['analytic', 'expressive'].includes(unit) ? 'zw' : 'zh', unit, groups }, null, 1)); return 0; }
  if (mode === '--rare-chars') { const m = new Map(); for (const { r } of entries) for (const c of r.rare_chars ?? []) m.set(c.char, [...(m.get(c.char) ?? []), r.id]); for (const [c, ids] of m) console.log(`${c}\tU+${c.codePointAt(0).toString(16).toUpperCase()}\t${ids.join(' ')}`); const glyphs = new Set(Object.values(loadFonts().cmaps).flatMap((s) => [...s])); console.log(`注音符號與聲調中字型沒有的：${[...'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦㄧㄨㄩˊˇˋ˙'].filter((c) => !glyphs.has(c.codePointAt(0))).join('')}`); return 0; }
  if (mode === '--stats') { for (const k of Object.keys(KINDS)) { const e = entries.filter((x) => x.kind === k); console.log(`${k}\t${e.length} 筆\t${e.reduce((n, x) => n + items(x.r).length, 0)} 題\tready ${e.filter((x) => x.r.status === 'ready').length}`); } return 0; }
  if (mode === '--source') {
    const { r } = find(argv[0]); let bad = 0; const cache = new Map(); const get = (u) => { if (!cache.has(u)) { try { cache.set(u, fetchText(u)); } catch (e) { cache.set(u, null); console.log(`✗ 連不到 ${u}：${String(e.message).split('\n')[0]}`); bad++; } } return cache.get(u); };
    for (const s of r.sources.filter((x) => x.role === 'text' && x.url)) { const t = get(s.url); if (t === null) continue; let miss = 0; for (const p of partsOf(r)) if (!p.text.split(/[，。！？；：、「」『』…—\s]+/).map(han).filter(Boolean).every((c) => t.includes(c))) { miss++; console.log(`  ${p.id} 有不同的字：${p.text}`); } console.log(`${miss ? '!' : '✓'} ${s.title}：${partsOf(r).length - miss}／${partsOf(r).length} 句每個停頓段都相同${miss ? '（異文要寫進 variants）' : ''}`); }
    for (const [at, q, where] of quotes(r)) if (/^https:/.test(where)) { const t = get(where); if (t !== null) { const ok = q.split(/……/).every((x) => t.includes(han(x))); if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${at}「${q}」`); } }
    return bad ? 1 : 0;
  }
  if (mode === '--against') {
    let bad = 0; const mine = entries.flatMap((e) => [...partsOf(e.r).map((p) => [e, p.id, p.text]), ...(e.r.material ?? []).map((m) => [e, 'material', m.text]), ...(e.kind === 'writing' ? [[e, 'prompt', e.r.prompt.body]] : []), ...items(e.r).map(({ g, i }) => [e, `${g.key}#${i.no}`, i.stem])]).filter(([e]) => e.kind !== 'core').map(([e, at, t]) => ({ e, at, g: grams(t, 12) }));
    for (const f of argv.flatMap(filesUnder)) { const g = grams(fs.readFileSync(f, 'utf8'), 12); for (const m of mine) { const n = share(m.g, g); if (n) { bad++; console.log(`${m.e.r.id} ${m.at}：和 ${f} 有 ${n} 處連續 12 字相同`); } } }
    console.log(bad ? `${bad} 處要處理（古典原文撞到考古題就換段，題目要重寫）` : '沒有相同的段落'); return bad ? 1 : 0;
  }
  let dict = null; if (mode === '--moe') { dict = new Map(); while (argv[0]?.endsWith('.tsv')) parseMoeTsv(fs.readFileSync(argv.shift(), 'utf8'), dict); if (!dict.size) { console.error('請給辭典 TSV'); return 2; } }
  else if (!['--check', '--release'].includes(mode)) { console.error(`沒有 ${mode} 這個用法，見檔案開頭`); return 2; }
  const [kind, id] = argv; if (kind && !KINDS[kind]) { console.error(`沒有類別 ${kind}`); return 2; }
  const ctx = loadContext(); for (const e of entries) ctx.byId.set(e.r.id, e.r);
  const dup = checkDuplicates(entries.filter((e) => typeof e.r.title === 'string' && typeof e.r.id === 'string'), ctx.bank);
  let bad = fileErrors.length; let shown = 0; fileErrors.forEach((x) => console.log(`✗ ${x}`));
  for (const e of entries) {
    if ((kind && e.kind !== kind) || (id && e.r.id !== id)) continue; shown++;
    let res; try { res = checkRecord(e.kind, e.r, ctx); } catch (x) { res = { errors: [`檢查時出錯：${x.message}`], warns: [] }; }
    for (const d of dup) if (d.id === e.r.id) res[d.level].push(d.message);
    if (dict && !res.errors.length) res.errors.push(...checkReadings(e.r, dict).map((x) => `注音 ${x}`));
    if (mode === '--release' && e.r.status !== 'ready') res.errors.push('還是 draft，不能發布');
    if (res.errors.length) bad++;
    if (res.errors.length || res.warns.length) console.log(`${e.file} ${e.r.id}\n${[...res.errors.slice(0, 60).map((x) => `  ✗ ${x}`), ...res.warns.map((x) => `  ! ${x}`)].join('\n')}`);
  }
  if (mode === '--release') { const lack = Object.entries(CORE).filter(([k]) => !ctx.byId.has(k)); if (lack.length) { bad++; console.log(`✗ 推薦選文還缺 ${lack.map(([, t]) => t).join('、')}`); } }
  console.log(`${shown} 筆，${bad ? `${bad} 處有錯` : '全部通過'}`); return bad || !shown ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
