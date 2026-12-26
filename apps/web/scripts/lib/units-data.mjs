// @ts-check
/**
 * 單元的資料輸出（docs/design/one-study.md §5.3）：data/subjects/ → public/data/units/。單元頁、上課、計畫、聊天與歷屆試題都讀這一份。
 *
 *   units/index.json                       全部科目與單元：名稱、狀態、題數、歷屆題數、先會的單元（入口頁只下載這一份）
 *   units/terms.json                       單元名、技能名、名詞 → 單元（學生打觀念問題時才下載）
 *   units/{科}/{單元}/review.json           一個單元的複習內容
 *   units/{科}/{單元}/bank.json             一個單元的題庫：TutorItem[]，加上有獨立重解紀錄的題組（英文由本站題庫練習的題組轉來）
 *   units/{科}/{單元}/more.json             這個單元的歷屆題（每題有 key：{卷子}#{題號}）、基礎能力與寫作連結
 *   units/by-paper/{卷子}.json              這份卷子的題號 → 單元（可能好幾個，第一個最主要），與各單元是從哪個主題對過來的
 *   units/by-topic.json                    歷屆題的主題（依主題挑歷屆題的每一頁）→ 單元
 *   units/by-bank.json                     題庫練習的題組（uid@版本）與題號 → 英文單元
 *   units/figures/{科}/{單元}/*.svg         圖
 *
 * 內容有什麼就輸出什麼：加單元、加題目都只改 data/subjects/，不改程式。題目轉換、提示檢查在 tutor-data.mjs。
 * 每個單元都要有重點、例題、快速自測，少一樣就建置失敗；題庫不夠的單元標成 partial。
 * data/subjects/complete.json 標成「寫完」的單元，其他部分缺了、或有任何一題一圖不能輸出，也建置失敗；沒標的只警告。
 * 不輸出的欄位：sources（內部出處紀錄）、check（驗算紀錄）、est_p（作者估的答對率，不是真的統計）。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { rules } from './shared-rules.mjs';
import { HintReview, TUTOR_DATA_INPUTS, UNIT_TIERS, UnitsDataError, bankOf, check, englishBank, englishTags, matchesRule, outTable, prerequisiteUnits, readJson, termsOf, text } from './tutor-data.mjs';

export { UNIT_TIERS, UnitsDataError };
export const UNITS_DATA_SCRIPT = fileURLToPath(import.meta.url);

/** 科目的順序與所屬考試。名稱讀 units.json。 */
export const UNIT_SUBJECTS = /** @type {const} */ ([
  ['zh', 'gsat'], ['zw', 'gsat'], ['en', 'gsat'], ['ma', 'gsat'], ['mb', 'gsat'], ['so', 'gsat'], ['ns', 'gsat'],
  ['mj', 'ast'], ['my', 'ast'], ['ph', 'ast'], ['ch', 'ast'], ['bi', 'ast'],
]);
/** 沒有自動批改題庫的單元（要寫一段文字的）：連到寫作練習，沒有題庫不算缺。 */
const WRITING_UNITS = /** @type {Record<string, string | null>} */ ({
  'en/translation': '/writing/translation',
  'en/composition': '/writing/essay',
  'zw/analytic': '/zh/writing?f=知性',
  'zw/expressive': '/zh/writing?f=情意',
});
/** exam_count 只算這幾年的正式考試（計畫與推薦的順序用）；歷屆題清單從 101 學年度起。 */
const RECENT = new Set([111, 112, 113, 114, 115]);
const LIST_FROM = 101;
const KB = 1024;
/** 每種檔案的上限；gzip 後的大小，bankRaw 是原始大小（伺服器會讀整份題庫）。 */
export const UNIT_BUDGETS = { index: 30 * KB, terms: 60 * KB, review: 28 * KB, bank: 80 * KB, bankRaw: 300 * KB, more: 5 * KB, byPaper: 3 * KB, byTopic: 8 * KB, byBank: 20 * KB };
/** 分級小測一級 4 題，題庫少於這個數就不算寫完。 */
export const TEST_SIZE = 4;
/** 每個單元都要有的；少一樣就建置失敗。 */
const REQUIRED = new Set(['重點', '例題', '快速自測']);
const REVIEW_PARTS = /** @type {const} */ ([
  ['key_points', '重點'], ['examples', '例題'], ['self_check', '快速自測'], ['last_minute', '考前 10 分鐘'], ['essentials', '必背'], ['mistakes', '常見錯誤'],
]);

/** @typedef {any} Json */
/** @typedef {import('./tutor-data.mjs').Log} Log */
/** @typedef {import('./tutor-data.mjs').HintTodo} HintTodo */
/** @typedef {import('../../../../packages/shared/src/tutor-items').TutorItem} TutorItem */
/** @typedef {import('../../../../packages/shared/src/tutor-items').TutorSubject} TutorSubject */
/** @typedef {{ file: string, alt: string, width: number, height: number }} Figure */

/** @param {unknown} v @returns {Json[]} */
const arr = (v) => (Array.isArray(v) ? v : []);
/** @param {unknown} v */
const texts = (v) => arr(v).map((x) => text(String(x ?? ''))).filter(Boolean);
/** @param {string} s */
const sha = (s) => createHash('sha256').update(s).digest('hex');
const UNSAFE_SVG = /<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["'](?!#|data:image\/png)|@import|url\(\s*["']?(?!#)/i;

/** 圖：同一科 figures/ 裡的 SVG，不准有腳本與外部連結。有問題的圖不輸出，記進 issues。 */
export class Figures {
  /** @param {string} dir @param {string} subject @param {Map<string, string>} assets */
  constructor(dir, subject, assets) {
    this.dir = dir;
    this.subject = subject;
    this.assets = assets;
  }
  /** @param {Json} raw @param {string} at @param {Log} log @returns {Figure | null} */
  take(raw, at, log) {
    if (raw === null || raw === undefined) return null;
    const src = text(raw?.src);
    const alt = text(raw?.alt);
    const fail = (/** @type {string} */ why) => (log.issues.push(`${at}：圖 ${src || JSON.stringify(raw)} ${why}`), null);
    if (!/^figures\/[a-zA-Z0-9_]+\/[a-zA-Z0-9_.-]+\.svg$/.test(src)) return fail('路徑或格式不對（要有 src 與 alt）');
    if (alt.length < 4) return fail('沒有文字說明');
    const file = path.join(this.dir, src);
    if (!existsSync(file)) return fail('找不到圖檔');
    const svg = readFileSync(file, 'utf8');
    if (UNSAFE_SVG.test(svg)) return fail('有腳本或外部連結');
    const head = /<svg[^>]*>/.exec(svg)?.[0] ?? '';
    const box = /viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/.exec(head);
    /** @param {string} name @param {string | undefined} fromBox */
    const size = (name, fromBox) => Math.round(Number(fromBox ?? new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`).exec(head)?.[1] ?? 0));
    const width = size('width', box?.[1]);
    const height = size('height', box?.[2]);
    if (!(width > 0 && height > 0)) return fail('讀不到寬高');
    const rel = `units/${src.replace('figures/', `figures/${this.subject}/`)}`;
    this.assets.set(rel, file);
    return { file: rel, alt, width, height };
  }
}

/** @param {Json} raw @param {string} subject @param {string} unit @param {Figures} figs @param {Log} log */
function reviewOf(raw, subject, unit, figs, log) {
  const at = `${subject}/${unit} 複習`;
  if (raw?.schema !== 'gsat-unit-review/v1' || raw.subject !== subject || raw.unit !== unit) {
    log.issues.push(`${at}：schema、科目或單元不對`);
    return null;
  }
  return {
    subject,
    unit,
    overview: text(raw.overview),
    exam_focus: text(raw.exam_focus),
    prerequisites: texts(raw.prerequisites),
    skills: arr(raw.skills).map((s) => ({ id: String(s.id), name: String(s.name) })),
    key_points: arr(raw.key_points).map((k) => ({
      title: text(k.title), body: text(k.body), points: texts(k.points), skill: k.skill ?? null, figure: figs.take(k.figure, at, log), table: outTable(k.table),
    })),
    essentials: arr(raw.essentials).map((e) => ({ term: text(e.term), formula: text(e.formula) || null, meaning: text(e.meaning), condition: text(e.condition) || null })),
    examples: arr(raw.examples).map((e) => ({
      stem: text(e.stem), figure: figs.take(e.figure, at, log), steps: texts(e.steps), answer: text(e.answer), takeaway: text(e.takeaway), skill: e.skill ?? null,
    })),
    mistakes: arr(raw.mistakes).map((m) => ({ wrong: text(m.wrong), why: text(m.why), right: text(m.right), ...(text(m.skill) ? { skill: text(m.skill) } : {}) })),
    self_check: arr(raw.self_check).map((q) => ({ q: text(q.q), a: text(q.a), why: text(q.why), skill: q.skill ?? null })),
    last_minute: texts(raw.last_minute),
  };
}

// ───────────────────────── 重解紀錄 ─────────────────────────

/** 一組題目的內容雜湊：題目、表或圖（說明與圖檔內容）改過，舊的重解紀錄就不算數。沒給 figText 又有圖的題組一定對不上，不會誤認成核對過。 @param {Json} group 原始檔的題組 @param {(src: string) => string} [figText] 由 src 讀圖檔文字 */
export const groupSha = (group, figText = () => '') => sha(JSON.stringify([group.stem ?? null, arr(group.tables), arr(group.figures).map((f) => [f.src ?? null, f.alt ?? null, sha(figText(f.src))]), arr(group.items).map((i) => [i.no, i.stem, i.options ?? null, i.answer ?? null, i.fill ?? null, i.accepted ?? null])]));

/**
 * runs/{單元}.json（gsat-unit-run/v1）裡，哪些題組有「另一次獨立作答、結論和答案一致」的紀錄。
 * 只認四件事都成立的：gate 是 solve、independent 是 true、result 是 agree、input_sha 和現在的題目相同。
 * 其他一律當成沒有紀錄：頁面上寫的檢查狀態不會比紀錄多。
 * @param {Json} run @param {Json} bank @param {(src: string) => string} [figText]
 */
export function solvedGroups(run, bank, figText) {
  if (run?.schema !== 'gsat-unit-run/v1') return [];
  const shas = new Map(arr(bank?.groups).map((g) => [g.key, groupSha(g, figText)]));
  const ok = arr(run.records).filter((r) => r?.gate === 'solve' && r.independent === true && r.result === 'agree' && r.input_sha !== undefined && r.input_sha === shas.get(r.group));
  return [...new Set(ok.map((r) => String(r.group)))];
}

// ───────────────────────── 歷屆題 ─────────────────────────

/**
 * 卷子代號開頭 → 用哪幾科的標籤、名稱與頁面。old 是 110 學年度以前的名稱（指定科目考試）。
 * 舊課綱數學（gsat-math-*）看不出是數A 還是數B，兩科的標籤都查。
 * @type {Record<string, { subjects: TutorSubject[], name: string, old?: string, page: string, anchor: string, list?: false }>}
 */
const PAPERS = {
  gsat: { subjects: ['en'], name: '英文', page: 'exams', anchor: 'q-' },
  ast: { subjects: ['en'], name: '指考英文', page: 'exams', anchor: 'q-', list: false },
  ref: { subjects: ['en'], name: '參考試卷英文', page: 'exams', anchor: 'q-', list: false },
  'gsat-chinese': { subjects: ['zh'], name: '國綜', page: 'chinese', anchor: 'zq-' },
  'gsat-math': { subjects: ['ma', 'mb'], name: '數學', page: 'math', anchor: 'mq-' },
  'gsat-matha': { subjects: ['ma'], name: '數學A', page: 'math', anchor: 'mq-' },
  'gsat-mathb': { subjects: ['mb'], name: '數學B', page: 'math', anchor: 'mq-' },
  'ast-matha': { subjects: ['mj'], name: '數學甲', page: 'math', anchor: 'mq-' },
  'ast-mathb': { subjects: ['my'], name: '數學乙', page: 'math', anchor: 'mq-' },
  'gsat-social': { subjects: ['so'], name: '社會', page: 'social', anchor: 'sq-' },
  'gsat-nat': { subjects: ['ns'], name: '自然', page: 'science', anchor: 'nq-' },
  'ast-phy': { subjects: ['ph'], name: '分科物理', old: '指考物理', page: 'science', anchor: 'nq-' },
  'ast-chem': { subjects: ['ch'], name: '分科化學', old: '指考化學', page: 'science', anchor: 'nq-' },
  'ast-bio': { subjects: ['bi'], name: '分科生物', old: '指考生物', page: 'science', anchor: 'nq-' },
};
/** 和 packages/shared/src/notes.ts 的 isExamKey 同一個寫法（units-data.data.test.ts 會對）。 */
const EXAM_KEY = /^[a-z0-9-]{3,40}#[^\s#]{1,12}$/;
/** 歷屆題在站上的網址：卷子頁加那一題的錨點（components/HashJump.tsx）。全站的資料檔只有這一種寫法。 @param {string} paper @param {string} label */
export function paperHref(paper, label) {
  const spec = PAPERS[paper.replace(/-\d.*$/, '')];
  check(spec, `${paper}：認不出是哪一科的卷子`);
  return `/${spec.page}/${paper}#${spec.anchor}${label}`;
}
const PAPER_DIRS = ['parsed', 'parsed-chinese', 'parsed-math', 'parsed-social', 'parsed-science'];

/** @typedef {{ paper: string, key: string, units: Map<string, string[]>, tags: string[], year: number, regular: boolean, list: boolean, no: number, label: string, title: string, to: string, rate: number | null }} ExamItem units：科目 → 單元代碼 */
/** @typedef {{ paper: string, total: number, mapped: number, out: number, unmapped: string[] }} PaperStat out：現行課程不考的題 */

/**
 * 站上每一份卷子的每一題屬於哪些單元。
 * 出現 unit-map.json 沒列的標籤就建置失敗；對照是空陣列的、現行課程不考的（舊卷）不屬於任何單元，但算進 stats。
 * map.questions：標籤跨時代、單元照時代分，對出來不對的題逐題改寫。
 * @param {string} examsDir @param {Json} map
 */
export function examItems(examsDir, map) {
  /** @type {ExamItem[]} */
  const items = [];
  /** @type {PaperStat[]} */
  const stats = [];
  /** @type {Set<string>} */
  const unknown = new Set();
  /** @type {Set<string>} */
  const fixed = new Set();
  /** @type {string[]} */
  const files = [];
  const read = (/** @type {string} */ file) => {
    files.push(file);
    return readJson(file);
  };
  /** 另外存的標籤：題號 → 那一題。 @param {string} dir @param {string} name */
  const beside = (dir, name) => {
    const file = path.join(examsDir, dir, name);
    return new Map(existsSync(file) ? arr(read(file).items).map((i) => [i.no, i]) : []);
  };
  for (const dir of PAPER_DIRS) {
    const names = existsSync(path.join(examsDir, dir)) ? readdirSync(path.join(examsDir, dir)).filter((f) => f.endsWith('.json')).sort() : [];
    for (const name of names) {
      // 補考與參考試卷：109r、109-makeup、107-a。
      const m = /^([a-z]+(?:-[a-z]+)?)-(\d{2,3})(r|-[a-z]+)?\.json$/.exec(name);
      const spec = m ? PAPERS[m[1] ?? ''] : undefined;
      check(m && spec, `${dir}/${name}：認不出是哪一科的卷子，units-data.mjs 的 PAPERS 要補`);
      const id = name.slice(0, -'.json'.length);
      const year = Number(m[2]);
      const regular = m[3] === undefined;
      const raw = read(path.join(examsDir, dir, name));
      // 社會的單元、舊課綱數學的範圍都寫在本站詳解裡。
      const social = spec.subjects[0] === 'so' ? beside('social-solutions', name) : null;
      const scope = m[1] === 'gsat-math' ? beside('math-solutions', name) : null;
      /** @type {PaperStat} */
      const stat = { paper: id, total: 0, mapped: 0, out: 0, unmapped: [] };
      stats.push(stat);
      for (const s of arr(raw.sections)) for (const g of arr(s.groups)) for (const q of g.items ?? g.questions ?? []) {
        const label = String(q.label ?? q.no);
        const key = `${id}#${label}`;
        check(EXAM_KEY.test(key), `${dir}/${name}：題號 ${label} 不能當歷屆題的代號`);
        stat.total += 1;
        /** @type {string[]} */
        const tags = social ? arr(social.get(q.no)?.units) : arr(q.tags?.units);
        /** @type {Map<string, string[]>} */
        const units = new Map();
        for (const subject of spec.subjects) {
          /** @type {string[]} */
          let codes = [];
          if (subject === 'en') {
            const t = englishTags(s.type, q, {});
            // 觀念單元與解題單元（整個大題）都算，照對照表的順序。
            codes = Object.keys(map.english).filter((u) => map.english[u].from.some((/** @type {string} */ r) => matchesRule(r, t)));
          } else {
            const own = map.questions?.[key];
            if (own) {
              fixed.add(key);
              const extra = Object.keys(own).filter((t) => !tags.includes(t));
              check(spec.subjects.length === 1 && extra.length === 0, `unit-map.json 的 questions：${key} 沒有標籤 ${extra.join('、')}`);
            }
            for (const tag of tags) {
              const to = own?.[tag] ?? map.exams[subject]?.[tag];
              if (to) codes.push(...to);
              else unknown.add(`${subject} ${tag}`);
            }
          }
          if (codes.length > 0) units.set(subject, [...new Set(codes)]);
        }
        if (q.syllabus?.scope === 'out' || q.out_of_syllabus !== undefined || scope?.get(q.no)?.curriculum_108?.gsat_scope === 'out') {
          stat.out += 1;
          continue;
        }
        if (units.size === 0) {
          stat.unmapped.push(label);
          continue;
        }
        stat.mapped += 1;
        const to = s.type === 'translation' ? `/writing/translation/${id}` : s.type === 'composition' ? `/writing/essay/${id}` : paperHref(id, label);
        const rate = q.stats?.correct_rate ?? q.stats?.P;
        const paperName = `${year} ${year <= 110 && spec.old ? spec.old : spec.name}${regular || m[1] === 'ref' ? '' : '補考'}`;
        items.push({
          paper: id, key, units, tags, year, regular, list: regular && spec.list !== false && year >= LIST_FROM, no: Number(q.no), label,
          title: /^[\dA-Z]/.test(label) ? `${paperName} 第 ${label} 題` : `${paperName} ${label}`, to, rate: typeof rate === 'number' ? Math.round(rate * 100) : null,
        });
      }
    }
  }
  const stale = Object.keys(map.questions ?? {}).filter((k) => !fixed.has(k));
  check(stale.length === 0, `unit-map.json 的 questions 有不存在的題：${stale.join('、')}`);
  check(unknown.size === 0, `歷屆試題有 data/subjects/unit-map.json 沒列的標籤：${[...unknown].slice(0, 12).join('、')}`);
  return { items, stats, files, papers: new Set(items.filter((i) => i.list).flatMap((i) => [...i.units.keys()])) };
}

/** 單元 → 相關的基礎能力。only：只連到有發布的那些（foundation-data.mjs 的 skills），沒給就全部。 @param {string} dir @param {ReadonlySet<string> | undefined} only */
function foundationLinks(dir, only) {
  const linkFile = path.join(dir, 'unit-links.json');
  if (!existsSync(linkFile)) return { of: () => [], ids: () => [], files: [] };
  const files = [linkFile];
  /** @type {Map<string, string>} */
  const names = new Map();
  for (const d of readdirSync(dir).sort()) {
    const file = path.join(dir, d, 'skills.json');
    if (!existsSync(file)) continue;
    files.push(file);
    for (const g of arr(readJson(file).groups)) for (const s of arr(g.skills)) if (!only || only.has(s.id)) names.set(s.id, s.name);
  }
  const links = readJson(linkFile).links ?? {};
  return {
    files,
    ids: (/** @type {string} */ ref) => arr(links[ref]).map(String).filter((id) => names.has(id)),
    of: (/** @type {string} */ ref) => arr(links[ref]).filter((id) => names.has(id)).map((id) => ({ name: names.get(id), to: `/foundation/${String(id).split('.').slice(1).join('/')}` })),
  };
}

// ───────────────────────── 全部 ─────────────────────────

/** 標成「寫完」的單元。 @param {string} file @param {Map<string, Json>} lists */
function completeUnits(file, lists) {
  /** @type {Set<string>} */
  const out = new Set();
  if (!existsSync(file)) return out;
  const raw = readJson(file);
  check(raw.schema === 'gsat-units-complete/v1' && typeof raw.units === 'object', `${file}：格式不對`);
  for (const [s, codes] of Object.entries(raw.units)) {
    const all = arr(lists.get(s)?.units).map((u) => u.code);
    check(codes === 'all' || Array.isArray(codes), `${file} 的 ${s} 要是 "all" 或單元代碼的陣列`);
    for (const c of codes === 'all' ? all : /** @type {string[]} */ (codes)) {
      check(all.includes(c), `${file} 寫了不存在的單元 ${s}/${c}`);
      out.add(`${s}/${c}`);
    }
  }
  return out;
}

/** @param {Json} v */
const gz = (v) => gzipSync(Buffer.from(JSON.stringify(v), 'utf8'), { level: 9 }).length;

/**
 * @param {{ subjectsDir: string, examsDir: string, foundationDir: string, foundationSkills?: ReadonlySet<string>, practice: readonly Json[], mocks?: ReadonlyMap<string, string>, relative?: (f: string) => string }} o
 *   mocks：在各科模擬卷裡的題 → 卷名（mocks-data.mjs），練習時排在其他沒看過的題後面。
 *   practice：已經去掉內部欄位的本站題組（bank-data.mjs 的輸出），英文單元的題目由它轉。
 */
export function buildUnitsData(o) {
  const relative = o.relative ?? ((f) => f);
  /** @type {Map<string, Json>} */
  const files = new Map();
  /** @type {Map<string, string>} */
  const assets = new Map();
  /** @type {string[]} */
  const inputs = [UNITS_DATA_SCRIPT, ...TUTOR_DATA_INPUTS];
  /** @type {string[]} */
  const warnings = [];
  /** @type {string[]} */
  const errors = [];
  /** @type {Map<TutorSubject, Json>} */
  const lists = new Map();
  for (const [s] of UNIT_SUBJECTS) {
    const file = path.join(o.subjectsDir, s, 'units.json');
    if (!existsSync(file)) continue;
    const list = readJson(file);
    check(list.schema === 'gsat-units/v1' && list.subject === s && Array.isArray(list.units) && text(list.name), `${relative(file)}：格式不對`);
    for (const u of list.units) check(rules.isTutorUnitRef({ subject: s, unit: u.code }) && text(u.name), `${relative(file)}：單元代碼或名稱不對（${u.code}）`);
    check(new Set(list.units.map((/** @type {Json} */ u) => u.code)).size === list.units.length, `${relative(file)}：單元代碼重複`);
    inputs.push(file);
    lists.set(s, { ...list, units: [...list.units].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
  }
  const completeFile = path.join(o.subjectsDir, 'complete.json');
  const complete = completeUnits(completeFile, lists);
  if (existsSync(completeFile)) inputs.push(completeFile);

  const mapFile = path.join(o.subjectsDir, 'unit-map.json');
  const hasMap = existsSync(mapFile);
  const map = hasMap ? readJson(mapFile) : { exams: {}, english: {} };
  if (hasMap) {
    check(map.schema === 'gsat-unit-map/v1', `${relative(mapFile)}：schema 不對`);
    inputs.push(mapFile);
  }
  const exams = hasMap ? examItems(o.examsDir, map) : { items: [], stats: [], files: [], papers: new Set() };
  inputs.push(...exams.files);
  const socialUnitsFile = path.join(o.examsDir, 'social-units.json');
  if (existsSync(socialUnitsFile)) inputs.push(socialUnitsFile);
  /** @type {Map<string, string>} */
  const socialNames = new Map(existsSync(socialUnitsFile) ? arr(readJson(socialUnitsFile).units).map((u) => [u.id, u.name]) : []);
  const foundation = foundationLinks(o.foundationDir, o.foundationSkills);
  inputs.push(...foundation.files);
  const hintFile = path.join(o.subjectsDir, 'hint-review.json');
  const hintReview = new HintReview(hintFile, relative);
  if (existsSync(hintFile)) inputs.push(hintFile);
  /** @type {HintTodo[]} */
  const hintTodo = [];

  /** 單元（照放內容的那一科）→ 清單要的欄位。 @type {Map<string, Json>} */
  const info = new Map();
  /** @type {Record<string, [string, string[], string[]]>} */
  const terms = {};
  /** 題庫練習的題組與題號 → 收了這一題的英文單元。 @type {Record<string, Record<string, string[]>>} */
  const byBank = {};
  for (const [subject, list] of lists) {
    const dir = path.join(o.subjectsDir, subject);
    const figs = new Figures(dir, subject, assets);
    for (const u of list.units) {
      const ref = `${subject}/${u.code}`;
      /** @type {Log} */
      const log = { issues: [] };
      /** 寫到一半的檔案（JSON 還沒寫完）和其他問題一起列出來。 @param {string} part */
      const tryRead = (part) => {
        const file = path.join(dir, part, `${u.code}.json`);
        if (!existsSync(file)) return null;
        inputs.push(file);
        try {
          return readJson(file);
        } catch (err) {
          log.issues.push(relative(err instanceof Error ? err.message : String(err)));
          return null;
        }
      };
      const rawReview = tryRead('review');
      const review = rawReview ? reviewOf(rawReview, subject, u.code, figs, log) : null;
      const rawBank = tryRead('bank-src');
      // 英文：站上題庫轉來的題，後面接另外寫的起步短題（bank-src）；其他科只有 bank-src。
      const english = subject === 'en' && map.english[u.code] ? englishBank(u.code, map.english[u.code], o.practice, hintTodo, hintReview) : [];
      const skills = review && new Set(review.skills.map((s) => s.id));
      const lost = [...new Set(english.flatMap((i) => i.skills))].filter((s) => skills && !skills.has(s));
      check(lost.length === 0, `${relative(mapFile)}：${ref} 寫了單元複習沒有的技能 ${lost.join('、')}`);
      const items = [...english, ...(rawBank ? bankOf(rawBank, subject, u.code, { figs, log, todo: hintTodo, review: hintReview, skills }) : [])];
      for (const i of english) {
        const [group = '', no = ''] = i.ref.slice('bank:'.length).split('#');
        ((byBank[group] ??= {})[no] ??= []).push(u.code);
      }

      /** @type {string[]} */
      const missing = REVIEW_PARTS.filter(([k]) => !review || review[k].length === 0).map(([, name]) => name);
      const without = missing.filter((m) => REQUIRED.has(m));
      const auto = /** @type {[number, number, number]} */ (UNIT_TIERS.map((t) => items.filter((i) => i.tier === t && i.mode !== 'self').length));
      if (!(ref in WRITING_UNITS) && auto.some((n) => n < TEST_SIZE)) missing.push('分級題庫');
      if (without.length > 0) errors.push(`${ref} 缺：${without.join('、')}`, ...log.issues);
      else if (complete.has(ref)) {
        if (missing.length > 0) errors.push(`${ref} 標成寫完，但缺：${missing.join('、')}`);
        errors.push(...log.issues.map((i) => `${ref} 標成寫完，但${i}`));
      } else warnings.push(...log.issues);
      info.set(ref, { state: without.length > 0 ? 'none' : missing.length > 0 ? 'partial' : 'full', missing, items: items.length, bank: auto, prerequisites: review?.prerequisites ?? [] });
      if (review) {
        files.set(`units/${ref}/review.json`, { ...review, name: u.name });
        terms[ref] = termsOf(u.name, review);
      }
      const rawRun = rawBank ? tryRead('runs') : null;
      const kept = new Set(items.map((i) => /^unit:[^#]+\.([^.#]+)#/.exec(i.ref)?.[1]));
      const figText = (/** @type {string} */ src) => (existsSync(path.join(dir, src)) ? readFileSync(path.join(dir, src), 'utf8') : '');
      // 沒有題庫的寫作單元也輸出一份空的：上課和聊天才不用另外判斷 404。
      files.set(`units/${ref}/bank.json`, { subject, unit: u.code, items: items.map((i) => (o.mocks?.has(i.ref) ? { ...i, mock: o.mocks.get(i.ref) } : i)), solved: rawRun ? solvedGroups(rawRun, rawBank, figText).filter((k) => kept.has(k)) : [] });
    }
  }
  if (hintReview.stale.size > 0) warnings.push(`hint-review.json 有 ${hintReview.stale.size} 處提示改過，原本的結論不算了，請重看：${[...hintReview.stale].map((k) => k.replace(' ', ' 第 ')).join(' 層、')} 層`);

  const bad = Object.entries({ ...map.exams, en: map.english }).flatMap(([s, units]) => {
    const list = lists.get(/** @type {TutorSubject} */ (s));
    if (!list) return [];
    const codes = new Set([...list.units.map((/** @type {Json} */ u) => u.code), ...Object.values(list.shared_from ?? {}).flat()]);
    return (s === 'en' ? Object.keys(units) : /** @type {string[]} */ (Object.values(units).flat())).filter((c) => !codes.has(c)).map((c) => `${s}/${c}`);
  });
  // 逐題改寫的：看那一題最後屬於哪些單元。
  for (const x of exams.items) for (const [s, codes] of map.questions?.[x.key] ? x.units : []) {
    const known = new Set((lists.get(/** @type {TutorSubject} */ (s))?.units ?? []).map((/** @type {Json} */ u) => u.code));
    bad.push(...codes.filter((c) => !known.has(c)).map((c) => `${s}/${c}（${x.key}）`));
  }
  if (bad.length > 0) errors.push(`unit-map.json 寫了不存在的單元：${[...new Set(bad)].join('、')}`);
  check(errors.length === 0, `單元資料有 ${errors.length} 個問題：\n  ${errors.slice(0, 40).join('\n  ')}`);

  const own = new Map([...lists].map(([s, list]) => [s, list.units]));
  const subjects = UNIT_SUBJECTS.flatMap(([subject, exam]) => {
    const list = lists.get(subject);
    if (!list) return [];
    /** @param {Json} u @param {TutorSubject} home */
    const entry = (u, home) => {
      const ref = `${home}/${u.code}`;
      const it = info.get(ref);
      const past = exams.items.filter((x) => x.list && x.units.get(subject)?.includes(u.code)).sort((a, b) => b.year - a.year || a.paper.localeCompare(b.paper) || a.no - b.no);
      /** @type {Map<string, number>} */
      const tags = new Map();
      for (const x of past) for (const t of x.tags) if ((map.questions?.[x.key]?.[t] ?? map.exams[subject]?.[t])?.includes(u.code)) tags.set(t, (tags.get(t) ?? 0) + 1);
      const topics = subject === 'so' ? [...tags].map(([t, n]) => ({ name: socialNames.get(t) ?? t, to: `/social/units?unit=${t}`, n }))
        : subject === 'ns' ? [...tags].map(([t, n]) => ({ name: null, unit: t, to: `/science/units/science/${t}`, n })) : [];
      files.set(`units/${subject}/${u.code}/more.json`, {
        exams: past.map(({ key, year, title, to, rate }) => ({ key, year, label: title, to, rate })),
        topics,
        foundation: foundation.of(ref),
        writing: WRITING_UNITS[ref] ?? null,
        papers: exams.papers.has(subject),
      });
      return {
        code: u.code, name: u.name, ...(u.field ? { field: u.field } : {}), ...(home !== subject ? { home } : {}),
        state: it.state, ...(it.missing.length > 0 ? { missing: it.missing } : {}), items: it.items, bank: it.bank,
        exams: past.length, exam_count: past.filter((x) => RECENT.has(x.year)).length,
        before: prerequisiteUnits(home, u.code, it.prerequisites, own), foundation: foundation.ids(ref),
      };
    };
    const shared = Object.entries(list.shared_from ?? {}).flatMap(([home, codes]) => {
      const from = lists.get(/** @type {TutorSubject} */ (home));
      check(from, `${subject}/units.json 的 shared_from 指到不存在的科目 ${home}`);
      return /** @type {string[]} */ (codes).map((c) => {
        const u = from.units.find((/** @type {Json} */ x) => x.code === c);
        check(u, `${subject}/units.json 的 shared_from 指到不存在的單元 ${home}/${c}`);
        return entry(u, /** @type {TutorSubject} */ (home));
      });
    });
    return [{ code: subject, name: list.name, exam, units: [...shared, ...list.units.map((/** @type {Json} */ u) => entry(u, subject))] }];
  });

  /** 寫內容所在的那一科（數B 的共用單元寫 ma/…），和進度的鍵相同。 @param {string} s @param {string} c */
  const refOf = (s, c) => (info.has(`${s}/${c}`) ? `${s}/${c}` : `${Object.entries(lists.get(/** @type {TutorSubject} */ (s))?.shared_from ?? {}).find(([, own]) => /** @type {string[]} */ (own).includes(c))?.[0] ?? s}/${c}`);
  // 題號 → 單元。
  for (const { paper } of exams.stats) {
    /** @type {Record<string, string[]>} */
    const units = {};
    /** 每個單元是從哪個主題對過來的，順序和 units 相同。英文沒有主題頁。 @type {Record<string, string[]>} */
    const topics = {};
    for (const x of exams.items) {
      if (x.paper !== paper) continue;
      /** @type {Map<string, string>} */
      const from = new Map();
      for (const [s, codes] of x.units) for (const c of codes) {
        const ref = refOf(s, c);
        if (!from.has(ref)) from.set(ref, x.tags.find((/** @type {string} */ t) => (map.questions?.[x.key]?.[t] ?? map.exams[s]?.[t])?.includes(c)) ?? '');
      }
      units[x.label] = [...from.keys()];
      if (!x.units.has('en')) topics[x.label] = [...from.values()];
    }
    files.set(`units/by-paper/${paper}.json`, { paper, units, ...(Object.keys(topics).length > 0 ? { topics } : {}) });
  }
  // 歷屆題的主題 → 單元，題數多的在前；沒有題目的照對照表。逐題改寫過的照那一題，所以和主題頁列出的題目一致。
  /** @type {Record<string, Record<string, string[]>>} */
  const topics = {};
  for (const [s, tags] of Object.entries(map.exams)) {
    if (!lists.has(/** @type {TutorSubject} */ (s))) continue;
    const own = exams.items.filter((x) => x.units.has(s));
    topics[s] = {};
    for (const [tag, codes] of Object.entries(tags)) {
      /** @type {Map<string, number>} */
      const n = new Map();
      for (const x of own) if (x.tags.includes(tag)) for (const c of map.questions?.[x.key]?.[tag] ?? codes) n.set(c, (n.get(c) ?? 0) + 1);
      const order = n.size > 0 ? [...n].sort((a, b) => b[1] - a[1]).map(([c]) => c) : codes;
      if (order.length > 0) topics[s][tag] = order.map((/** @type {string} */ c) => refOf(s, c));
    }
  }
  files.set('units/by-topic.json', { topics });
  files.set('units/by-bank.json', { groups: byBank });
  files.set('units/terms.json', { units: terms });
  const states = [...info.values()];
  const count = { units: states.length, full: states.filter((s) => s.state === 'full').length, partial: states.filter((s) => s.state === 'partial').length, none: states.filter((s) => s.state === 'none').length, items: states.reduce((n, s) => n + s.items, 0) };
  files.set('units/index.json', { count, subjects });

  /** @param {string} rel @returns {number} */
  const limit = (rel) => UNIT_BUDGETS[rel === 'units/index.json' ? 'index' : rel === 'units/terms.json' ? 'terms' : rel === 'units/by-bank.json' ? 'byBank' : rel === 'units/by-topic.json' ? 'byTopic' : rel.startsWith('units/by-paper/') ? 'byPaper' : /** @type {'review' | 'bank' | 'more'} */ (path.basename(rel, '.json'))];
  const large = [...files].flatMap(([rel, v]) => {
    const size = gz(v);
    const raw = rel.endsWith('/bank.json') ? Buffer.byteLength(JSON.stringify(v)) : 0;
    return [...(size > limit(rel) ? [`${rel} gzip 後 ${size} 位元組，上限 ${limit(rel)}`] : []), ...(raw > UNIT_BUDGETS.bankRaw ? [`${rel} 有 ${raw} 位元組，上限 ${UNIT_BUDGETS.bankRaw}`] : [])];
  });
  check(large.length === 0, `單元檔案太大：\n  ${large.join('\n  ')}`);
  return { files, assets, inputs: [...new Set([...inputs, ...assets.values()])], warnings, count, papers: exams.stats, hintTodo, hintsCleared: hintReview.cleared.size };
}
