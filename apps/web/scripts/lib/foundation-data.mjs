// @ts-check
/**
 * 基礎能力的資料輸出（docs/design/foundation.md §15）：data/foundation/ → public/data/。
 *
 *   foundation/index.json            能力表（名稱、先備、路線、單元對照）；只有已經發布的能力
 *   foundation/s/{代號}.json          一個能力的短課與固定題，去掉內部出處與檢查紀錄
 *   foundation/tables/{科}.{表}.json   抽題用的資料表
 *   foundation/figures/{科}/…          短課與題目的圖
 *   foundation/bridge.json           考題 ↔ 能力（只有代號、連結與答對率，沒有題目內容）
 *
 * 單元的清單、內容與歷屆題對到哪個單元都是 units-data.mjs 的（units/…），這裡只拿來用，不另外存一份、也不另外猜。
 *
 * 沒有經過第二個人檢查的能力與資料表不輸出；依賴它的能力改接到它的先備，不會卡住。
 * FOUNDATION_DRAFTS=1 時草稿也輸出，index 的 draft 是 true，畫面會寫「還在檢查的內容」；只給本機與測試用，正式建置不設。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, readFoundation } from '../../../../packages/shared/scripts/foundation-content.mjs';
import { examItems, paperHref } from './units-data.mjs';
import { FOUNDATION_SRC, families, links as codeLinks, units as unitRules } from './foundation-rules.mjs';

export const FOUNDATION_DATA_SCRIPT = fileURLToPath(import.meta.url);
export class FoundationDataError extends Error {}

/** 原始大小上限（docs/design/foundation.md §15）。 */
export const FOUNDATION_BUDGETS = { index: 100 * 1024, skill: 60 * 1024, table: 60 * 1024, bridge: 192 * 1024 };
export const BRIDGE_PER_SKILL = 12;
const YEARS = [115, 114, 113, 112, 111];

/** @typedef {any} Json */
/** @typedef {{ ref: string, label: string, href: string, rate: number | null, year: number, no: number, skills: string[], units: string[], hint?: boolean }} ExamItem */

/** @param {unknown} ok @param {string} message @returns {asserts ok} */
function check(ok, message) {
  if (!ok) throw new FoundationDataError(message);
}
/** @param {string} file @returns {Json} */
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** 同 packages/shared/src/foundation/types.ts 的 isPublishable：sha 是現在的內容算出來的，和重做時的不同就是改過。 @param {Json} v @param {string} sha */
const published = (v, sha) => v?.solver !== null && v?.solver !== undefined && v.solver !== v.author && v.solved_at !== null && (v.open ?? []).length === 0 && v.sha === sha;

// ───────────────────────── 考題 ─────────────────────────

/**
 * 歷屆題 → 單元，和單元頁用同一份對照（units-data.mjs 的 examItems）。數B 共用數A 的單元寫成 ma/…。
 * @param {string} examsDir @param {Json} map
 */
function unitsByExam(examsDir, map) {
  const by = new Map(examItems(examsDir, map).items.map((i) => [i.key, [...i.units].flatMap(([s, codes]) => codes.map((c) => (s === 'mb' && !unitRules.isUnitRef(`mb/${c}`) ? `ma/${c}` : `${s}/${c}`)))]));
  return (/** @type {string} */ key) => by.get(key) ?? [];
}

/**
 * 111–115 正式考試與 110 指考英文裡「可以自動批改、答案已公布」的題目。只讀題號、標籤與答對率；非選擇題整題跳過，
 * 它們的參考答案與評分文字在這裡不讀也不輸出。考卷不在這個分支時，那一份就略過，exam-links.json 裡對應的列不起作用。
 * unitsOf：'{卷子}#{題號}' → 單元（unitsByExam）。
 * @param {{ examsDir: string, unitsOf?: (key: string) => string[], examLinks: Record<string, string[]>, unitLinks: Record<string, string[]> }} o
 */
export function readExamItems({ examsDir, unitsOf = () => [], examLinks, unitLinks }) {
  /** @type {ExamItem[]} */
  const out = [];
  /** @type {string[]} */
  const inputs = [];
  /** @param {string} rel */
  const load = (rel) => {
    const file = path.join(examsDir, rel);
    if (!existsSync(file)) return null;
    inputs.push(file);
    return read(file);
  };
  /** 沒有逐題指定時，用單元對照的前幾個。 @param {string[]} units */
  const viaUnits = (units) => [...new Set(units.flatMap((u) => unitLinks[u] ?? []))].slice(0, 3);
  /** 國綜、自然、社會、分科：只收逐題指定的，不用單元猜。 @param {string} rel @param {string} name @param {number} year */
  const choice = (rel, name, year) => {
    const id = path.basename(rel, '.json');
    for (const s of load(rel)?.sections ?? [])
      for (const g of s.groups)
        for (const q of g.items) {
          if (q.type === 'constructed' || q.answer === null || q.answer === undefined) continue;
          out.push({ ref: `exam:${id}#${q.no}`, label: `${year} ${name} 第 ${q.no} 題`, href: paperHref(id, String(q.no)), rate: q.stats?.P ?? null, year, no: q.no, units: unitsOf(`${id}#${q.no}`), skills: examLinks[`${id}#${q.no}`] ?? [] });
        }
  };
  /** 英文：由題目的標籤（文法點、考點、題型、線索）對照，不逐題指定。 @param {string} id @param {string} name @param {number} year @param {{ hint?: true }} [extra] */
  const english = (id, name, year, extra = {}) => {
    for (const s of load(`parsed/${id}.json`)?.sections ?? [])
      for (const g of s.groups)
        for (const q of g.questions) {
          if (!['single_choice', 'bank_choice', 'multi_select'].includes(q.mode)) continue;
          const t = q.tags ?? {};
          const codes = [t.grammar_point && `gp:${t.grammar_point}`, t.test_point && `tp:${t.test_point}`, t.item_type && `it:${t.item_type}`, t.clue && `cl:${t.clue}`].filter(Boolean);
          const label = String(q.label ?? q.no);
          out.push({ ref: `exam:${id}#${label}`, label: `${year} ${name} 第 ${label} 題`, href: paperHref(id, label), rate: q.stats?.correct_rate ?? null, year, no: Number(q.no), units: unitsOf(`${id}#${label}`), skills: codeLinks.skillsForCodes(codes), ...extra });
        }
  };
  for (const year of YEARS) {
    for (const [paper, name] of [['gsat-matha', '數A'], ['gsat-mathb', '數B'], ['ast-matha', '數學甲'], ['ast-mathb', '數學乙']]) {
      const id = `${paper}-${year}`;
      // 分科數學沒有逐題指定，只有單元對照：給寫錯的人提示用，不拿來算「考過幾題」，也不當能力頁的考古題。
      const hint = /** @type {string} */ (paper).startsWith('ast');
      for (const s of load(`parsed-math/${id}.json`)?.sections ?? [])
        for (const g of s.groups)
          for (const q of g.items) {
            // 選填題的答案在 fill，不在 answer。
            if (q.type === 'constructed' || (q.type !== 'fill' && (q.answer === null || q.answer === undefined))) continue;
            const units = unitsOf(`${id}#${q.no}`);
            const ref = `exam:${id}#${q.no}`;
            out.push({ ref, label: `${year} ${name} 第 ${q.no} 題`, href: paperHref(id, String(q.no)), rate: q.stats?.P ?? null, year, no: q.no, units, skills: examLinks[`${id}#${q.no}`] ?? viaUnits(units), ...(hint ? { hint } : {}) });
          }
    }
    choice(`parsed-chinese/gsat-chinese-${year}.json`, '國綜', year);
    for (const [id, name] of [[`gsat-nat-${year}`, '自然'], [`ast-phy-${year}`, '分科物理'], [`ast-chem-${year}`, '分科化學'], [`ast-bio-${year}`, '分科生物']])
      choice(`parsed-science/${id}.json`, /** @type {string} */ (name), year);
    choice(`parsed-social/gsat-social-${year}.json`, '社會', year);
    english(`gsat-${year}`, '英文', year);
  }
  // 110 指考英文：對照的方法和學測英文一樣，但不在「近五年」裡，所以只給寫錯的人提示用。
  english('ast-110', '指考英文', 110, { hint: true });
  return { items: out, inputs };
}

/** 一個能力最多 12 題：答對率高到低平均挑，年份新的優先。 @param {ExamItem[]} list @param {string} skill */
export function pickForSkill(list, skill) {
  // 最直接的能力是這一個的先；同樣直接的，新的先。
  const pool = list.filter((x) => !x.hint && x.skills.includes(skill)).sort((a, b) => a.skills.indexOf(skill) - b.skills.indexOf(skill) || b.year - a.year || a.no - b.no);
  if (pool.length <= BRIDGE_PER_SKILL) return pool;
  const byRate = pool.slice(0, BRIDGE_PER_SKILL * 2).sort((a, b) => (b.rate ?? 0.5) - (a.rate ?? 0.5));
  return Array.from({ length: BRIDGE_PER_SKILL }, (_, i) => /** @type {ExamItem} */ (byRate[Math.round((i * (byRate.length - 1)) / (BRIDGE_PER_SKILL - 1))]));
}

// ───────────────────────── 能力 ─────────────────────────

/** 圖只收畫好的 SVG，不准有腳本與外部連結。 @param {string} file */
function checkSvg(file) {
  const svg = readFileSync(file, 'utf8');
  check(!/<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["'](?!#|data:image\/png)|@import|url\(\s*["']?(?!#)/i.test(svg), `${path.relative(ROOT, file)} 有腳本或外部連結`);
}

/**
 * 出處給學生看的寫法：檔案路徑換成說得懂的名字。
 * @param {string} title
 */
export function publicTitle(title) {
  const t = title.replace(/(本站單字資料)\s*data\/vocab\/lexicon\.json/g, '$1').replace(/\s*data\/vocab\/lexicon\.json\s*/g, '本站單字表');
  check(!/data\/|\.json/.test(t), `出處不能寫檔案路徑：${title}`);
  return t;
}

/**
 * @param {{ drafts?: boolean, subjectsDir?: string, examsDir?: string, content?: ReturnType<typeof readFoundation>, only?: readonly string[] }} [o]
 *   drafts：連沒檢查過的也輸出；only：只留這幾個能力（測試用）
 */
export function buildFoundationData(o = {}) {
  const drafts = o.drafts ?? false;
  const dir = path.join(ROOT, 'data', 'foundation');
  const content = o.content ?? readFoundation();
  const subjectsDir = o.subjectsDir ?? path.join(ROOT, 'data', 'subjects');
  const examsDir = o.examsDir ?? path.join(ROOT, 'data', 'exams');
  /** @type {Map<string, Json>} */
  const files = new Map();
  /** @type {Map<string, string>} */
  const assets = new Map();
  /** @type {string[]} */
  const inputs = [FOUNDATION_DATA_SCRIPT, path.join(dir, 'unit-links.json'), path.join(dir, 'exam-links.json'), path.join(FOUNDATION_SRC, 'engine', 'links.ts'), path.join(FOUNDATION_SRC, 'gen', 'lock.json')];
  /** 沒發布的原因，建置紀錄用。 @type {Map<string, string>} */
  const held = new Map();

  // 1. 哪些能力可以發布
  /** @type {Map<string, { lesson: Json, tables: string[], file: string }>} */
  const ok = new Map();
  /** @type {Map<string, Json>} */
  const info = new Map();
  for (const s of content.subjects) {
    inputs.push(path.join(dir, s.subject, 'skills.json'));
    for (const g of s.map.groups) for (const k of g.skills) info.set(k.id, k);
    for (const { file, lesson } of s.lessons) {
      const id = lesson.id;
      const at = path.join(dir, s.subject, 'lessons', file);
      inputs.push(at);
      if (o.only && !o.only.includes(id)) continue;
      const k = info.get(id);
      if (!k) {
        // 內容檢查（validate_foundation）會擋；這裡只是不輸出。
        held.set(id, '能力表裡沒有');
        continue;
      }
      const specs = (families[s.subject] ?? []).filter((f) => f.skill === id && lesson.families.includes(f.family));
      const tables = [...new Set(specs.flatMap((f) => (f.table ? [f.table] : [])))];
      const why =
        specs.length < lesson.families.length ? '有題型家族還沒登記'
        : tables.some((t) => !s.tables[t]) ? '缺資料表'
        : drafts ? null
        : !published(lesson.verification, s.lessonSha(lesson)) ? '還沒有第二個人不看答案做過，或之後改過'
        : tables.some((t) => !published(s.tables[t]?.verification, s.tableSha(/** @type {Json} */ (s.tables[t])))) ? '資料表還沒複核，或之後改過'
        : null;
      if (why) held.set(id, why);
      else ok.set(id, { lesson, tables, file: at });
    }
  }

  // 2. 沒發布的能力拿掉，依賴它的改接到它的先備（可能好幾層）。
  /** @param {readonly string[]} ids @param {Set<string>} [seen] @returns {string[]} */
  const through = (ids, seen = new Set()) => ids.flatMap((id) => {
    if (seen.has(id)) return [];
    seen.add(id);
    return ok.has(id) ? [id] : through(info.get(id)?.needs ?? [], seen);
  });
  /** @param {readonly string[]} ids */
  const alive = (ids) => [...new Set(through(ids))];

  // 3. 考題
  const mapFile = path.join(subjectsDir, 'unit-map.json');
  const map = existsSync(mapFile) ? read(mapFile) : null;
  if (map) inputs.push(mapFile);
  /** @type {Record<string, string[]>} */
  const unitLinks = {};
  for (const [u, ids] of Object.entries(content.links.links)) unitLinks[u] = alive(/** @type {string[]} */ (ids));
  const examLinks = read(path.join(dir, 'exam-links.json')).items;
  for (const [ref, ids] of Object.entries(examLinks)) for (const id of /** @type {string[]} */ (ids)) check(info.has(id), `exam-links.json ${ref}：沒有 ${id} 這個能力`);
  const exams = readExamItems({ examsDir, unitsOf: map ? unitsByExam(examsDir, map) : undefined, examLinks, unitLinks });
  inputs.push(...exams.inputs);
  /** @type {Record<string, number>} */
  const examCount = {};
  for (const x of exams.items) if (!x.hint) for (const u of x.units) examCount[u] = (examCount[u] ?? 0) + 1;

  // 4. 能力表與每個能力的檔案
  const subjects = [];
  for (const s of content.subjects) {
    const groups = s.map.groups
      .map((/** @type {Json} */ g) => ({
        name: g.name,
        skills: g.skills.filter((/** @type {Json} */ k) => ok.has(k.id)).map((/** @type {Json} */ k) => {
          const { lesson } = /** @type {{ lesson: Json }} */ (ok.get(k.id));
          const needs = alive(k.needs);
          const units = Object.keys(unitLinks).filter((u) => /** @type {string[]} */ (unitLinks[u]).includes(k.id)).sort((a, b) => (examCount[b] ?? 0) - (examCount[a] ?? 0)).slice(0, 4);
          const all = [lesson.faded.item, ...lesson.items];
          return {
            id: k.id,
            name: k.name,
            goal: lesson.goal,
            needs,
            after: alive(k.after).filter((id) => !needs.includes(id)),
            ...(k.tracks ? { tracks: k.tracks } : {}),
            stage: k.stage,
            seconds: Math.round(all.reduce((n, i) => n + i.seconds, 0) / all.length),
            exam_count: exams.items.filter((x) => !x.hint && x.skills[0] === k.id).length,
            ...(lesson.families.length === 0 ? { fixed: lesson.items.filter((/** @type {Json} */ i) => i.use === 'practice').length } : {}),
            units,
          };
        }),
      }))
      .filter((/** @type {Json} */ g) => g.skills.length > 0);
    if (groups.length === 0) continue;
    const routes = s.map.routes
      .map((/** @type {Json} */ r) => {
        const { warmup, ...rest } = r;
        return { ...rest, stations: r.stations.filter((/** @type {string} */ id) => ok.has(id)), ...(warmup && ok.has(warmup) ? { warmup } : {}) };
      })
      .filter((/** @type {Json} */ r) => r.stations.length >= (drafts ? 1 : 2));
    subjects.push({ subject: s.subject, name: s.map.name, groups, routes });
  }
  const linked = Object.fromEntries(Object.entries(unitLinks).filter(([, ids]) => ids.length > 0));
  files.set('foundation/index.json', { schema: 'gsat-foundation-index/v1', draft: drafts, subjects, unit_links: linked });

  for (const s of content.subjects) {
    const usedTables = new Set();
    for (const { lesson } of s.lessons) {
      const e = ok.get(lesson.id);
      if (!e) continue;
      const { verification: _v, sources: _s, ...pub } = lesson;
      e.tables.forEach((t) => usedTables.add(t));
      /** @type {Map<string, { title: string, url?: string }>} */
      const credits = new Map();
      for (const src of [...lesson.sources, ...e.tables.flatMap((t) => s.tables[t]?.sources ?? [])]) credits.set(src.url ?? src.title, { title: publicTitle(src.title), ...(src.url ? { url: src.url } : {}) });
      files.set(`foundation/s/${lesson.id}.json`, { ...pub, name: info.get(lesson.id).name, subject: s.subject, table_ids: e.tables, credits: [...credits.values()] });
      for (const src of figuresOf(pub)) {
        check(s.hasFigure(src), `${lesson.id}：找不到圖 ${src}`);
        const file = path.join(dir, s.subject, src);
        checkSvg(file);
        inputs.push(file);
        assets.set(`foundation/${src.replace('figures/', `figures/${s.subject}/`)}`, file);
      }
    }
    for (const t of usedTables) {
      const table = s.tables[t];
      if (!table) continue;
      const { verification: _v, sources: _s, note: _n, ...pub } = table;
      inputs.push(path.join(dir, s.subject, 'tables', `${t}.json`));
      // sources 留空陣列：每一列的 src 索引只給檢查用，出處寫在能力檔的 credits。
      files.set(`foundation/tables/${s.subject}.${t}.json`, { ...pub, sources: [] });
    }
  }

  // 5. 考題 ↔ 能力
  /** @param {ExamItem} x */
  const brief = (x) => ({ ref: x.ref, label: x.label, href: x.href, rate: x.rate });
  /** @type {Record<string, Json[]>} */
  const bySkill = {};
  const usable = exams.items.map((x) => ({ ...x, skills: x.skills.filter((id) => ok.has(id)) }));
  for (const id of ok.keys()) {
    const list = pickForSkill(usable, id).map(brief);
    if (list.length > 0) bySkill[id] = list;
  }
  files.set('foundation/bridge.json', { schema: 'gsat-foundation-bridge/v1', skills: bySkill, items: Object.fromEntries(usable.filter((x) => x.skills.length > 0).map((x) => [x.ref, x.skills])) });

  for (const [rel, value] of files) {
    const max = rel === 'foundation/index.json' ? FOUNDATION_BUDGETS.index : rel === 'foundation/bridge.json' ? FOUNDATION_BUDGETS.bridge : rel.startsWith('foundation/s/') ? FOUNDATION_BUDGETS.skill : rel.startsWith('foundation/tables/') ? FOUNDATION_BUDGETS.table : Infinity;
    const size = Buffer.byteLength(JSON.stringify(value), 'utf8');
    check(size <= max, `${rel} 有 ${size} 位元組，超過上限 ${max}`);
  }
  return { files, assets, inputs: [...new Set(inputs)], held, skills: new Set(ok.keys()), published: ok.size, total: info.size, examItems: exams.items.length };
}

/** 內容裡用到的圖。 @param {Json} v @returns {string[]} */
function figuresOf(v) {
  if (Array.isArray(v)) return v.flatMap(figuresOf);
  if (v === null || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => (k === 'src' && typeof x === 'string' && x.startsWith('figures/') ? [x] : figuresOf(x)));
}
