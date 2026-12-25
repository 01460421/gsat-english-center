// @ts-check
/**
 * 學測社會科歷屆試題的資料輸出：data/exams/parsed-social/*.json（gsat-social-exam/v1）→ public/data/social/。
 *
 *   social/index.json              每份卷子的摘要（年度、題數、三個分科的題數、單選滿分）
 *   social/{id}.json               一份卷子（去掉 sources、extraction；圖去掉 PDF 座標，file 換成相對 /data/ 的路徑）
 *   social/solutions/{id}.json     本站詳解（data/exams/social-solutions/{id}.json；沒有詳解檔時 items 是空的）
 *   social/units.json              詳解用的單元清單（data/exams/social-units.json）
 *   social/unit-items.json         每一題屬於哪些單元（依主題挑歷屆題用；詳解還沒公開的題目也列，只有單元、沒有答案與詳解）
 *   social/figures/{id}/{fig}.png  圖檔（從 data/exams/figures-social/ 原樣複製；照片是 .jpg）
 *
 * 官方非選擇題參考答案、評分原則、評分標準不輸出：試題檔本來就不收（tools/validate_social_exam.py 擋），這裡輸出前再檢查一次。
 * 圖的 rights_check（要確認出處）只給維護者看，不輸出；清單在 data/exams/parsed-social-todo.json。
 * 詳解（gsat-social-solutions/v1，docs/social-solutions-guide.md，tools/validate_social_solutions.py 檢查）只輸出複核過的題目，
 * 去掉 check、flags；其他的略過並印出警告，不讓建置失敗。
 * 前端型別在 packages/shared/src/social-exam.ts、social-solutions.ts。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonProblem } from './json-error.mjs';

/** 這個檔案的路徑：build-data.mjs 把它算進資料版本雜湊。 */
export const SOCIAL_DATA_SCRIPT = fileURLToPath(import.meta.url);

export class SocialDataError extends Error {}

export const SOCIAL_SCHEMA = 'gsat-social-exam/v1';
export const SOCIAL_PAPER_ID_PATTERN = /^gsat-social-\d{3}$/;
const SUBJECTS = ['history', 'geography', 'civics'];
const SECTION_TYPES = new Set(['single', 'mixed', 'constructed']);
const ITEM_TYPES = new Set(['single', 'constructed']);
const FIGURE_EXTENSIONS = new Set(['.png', '.jpg']);
/** 不能公開的欄位（官方的非選擇題參考答案、評分標準）。 */
const BANNED_KEYS = new Set(['scoring_notes', 'reference_answer', 'official_answer', 'rubric', 'scoring_criteria', 'solution_official']);

export const SOCIAL_SOLUTIONS_SCHEMA = 'gsat-social-solutions/v1';
export const SOCIAL_UNITS_SCHEMA = 'gsat-social-units/v1';
/** 詳解輸出的欄位；check、flags 只給維護者看。 */
const SOLUTION_FIELDS = [
  'no', 'type', 'subject', 'units', 'tested', 'reading', 'reasoning', 'wrong_options', 'answer_display',
  'model_answer', 'self_check', 'takeaway', 'common_mistake', 'time_sensitive',
];
/** 複核過、可以公開的 check.status。 */
const PUBLISHED_STATUS = new Set(['passed', 'resolved']);
/** 還沒解決的 flag：不管 status 寫什麼都不公開。 */
const WITHHOLD_SEVERITIES = new Set(['needs_check', 'owner_review']);
const BANNED_SOLUTION_WORDS = ['大考中心', '大學入學考試中心', 'CEEC', '評分原則', '參考答案'];

/** @typedef {Record<string, unknown>} JsonObject */
/** @typedef {{ repoRoot: string, assets: Map<string, string>, relative: (f: string) => string }} Context */

/** @param {unknown} v @returns {v is JsonObject} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** @param {unknown} condition @param {string} message @returns {asserts condition} */
function check(condition, message) {
  if (!condition) throw new SocialDataError(message);
}

/** 物件裡有沒有禁止欄位（遞迴）。 @param {unknown} value @param {Set<string>} [found] */
function bannedKeys(value, found = new Set()) {
  if (Array.isArray(value)) for (const v of value) bannedKeys(v, found);
  else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (BANNED_KEYS.has(k)) found.add(k);
      bannedKeys(v, found);
    }
  }
  return found;
}

/**
 * 一張圖：只留畫面要用的欄位，記下要複製的圖檔。
 * removed: true 是已下架的圖：不複製圖檔（原檔可以已經刪掉），file 給空字串，頁面改顯示文字說明。
 * @param {unknown} fig @param {string} paperId @param {string} at @param {Context} ctx
 */
function outFigure(fig, paperId, at, ctx) {
  check(isObject(fig) && typeof fig.id === 'string' && typeof fig.file === 'string', `${at}：圖缺 id 或 file`);
  check(/^[a-z0-9_-]+$/i.test(fig.id), `${at} 圖 ${fig.id}：id 只能用英數、底線、連字號`);
  check(typeof fig.alt === 'string' && fig.alt.trim().length >= 8, `${at} 圖 ${fig.id}：alt 太短`);
  const ext = path.extname(fig.file);
  check(FIGURE_EXTENSIONS.has(ext), `${at} 圖 ${fig.id}：只收 .png、.jpg`);
  check(fig.removed === undefined || typeof fig.removed === 'boolean', `${at} 圖 ${fig.id}：removed 只能是 true 或 false`);
  const removed = fig.removed === true;
  const source = path.join(ctx.repoRoot, fig.file);
  check(removed || existsSync(source), `${at} 圖 ${fig.id}：找不到圖檔 ${fig.file}`);
  const rel = `social/figures/${paperId}/${fig.id}${ext}`;
  check((ctx.assets.get(rel) ?? source) === source, `${at} 圖 ${fig.id}：id 重複`);
  const out = { id: fig.id, label: fig.label ?? null, kind: fig.kind, alt: fig.alt, file: removed ? '' : rel, width: fig.width, height: fig.height };
  if (removed) return { ...out, removed: true };
  ctx.assets.set(rel, source);
  return out;
}

/** @param {unknown} list @param {string} paperId @param {string} at @param {Context} ctx */
function outFigures(list, paperId, at, ctx) {
  check(Array.isArray(list), `${at}：figures 必須是陣列`);
  return list.map((f) => outFigure(f, paperId, at, ctx));
}

/**
 * 一份卷子的前端檔。
 * @param {unknown} raw @param {string} file @param {Context} ctx
 */
export function socialPaperDetail(raw, file, ctx) {
  const at = ctx.relative(file);
  check(isObject(raw), `${at} 的最上層應該是物件`);
  check(raw.schema === SOCIAL_SCHEMA, `${at}：schema 應該是 ${SOCIAL_SCHEMA}`);
  const id = raw.id;
  check(typeof id === 'string' && SOCIAL_PAPER_ID_PATTERN.test(id), `${at}：id 格式不對`);
  check(path.basename(file) === `${id}.json`, `${at}：檔名要和 id 相同`);
  check(raw.subject === 'social', `${at}：subject 應該是 social`);
  check(Array.isArray(raw.sections) && Array.isArray(raw.parts), `${at}：缺 sections 或 parts`);
  const found = bannedKeys(raw);
  check(found.size === 0, `${at} 含有不能公開的欄位：${[...found].join('、')}`);
  const sections = /** @type {unknown[]} */ (raw.sections).map((s) => {
    check(isObject(s) && typeof s.id === 'string' && SECTION_TYPES.has(String(s.type)) && Array.isArray(s.groups), `${at}：大題格式不對`);
    return {
      ...s,
      groups: /** @type {unknown[]} */ (s.groups).map((g) => {
        check(isObject(g) && typeof g.id === 'string' && Array.isArray(g.items), `${at} ${s.id}：題組缺 items`);
        return {
          ...g,
          figures: outFigures(g.figures, id, `${at} ${g.id}`, ctx),
          items: /** @type {unknown[]} */ (g.items).map((it) => {
            check(isObject(it) && typeof it.label === 'string' && ITEM_TYPES.has(String(it.type)), `${at} ${g.id}：小題格式不對`);
            const where = `${at} 第 ${it.label} 題`;
            check(SUBJECTS.includes(String(it.subject)), `${where}：subject 不對`);
            /** @type {JsonObject} */
            const out = { ...it, figures: outFigures(it.figures, id, where, ctx) };
            if (isObject(it.options_figures)) {
              out.options_figures = Object.fromEntries(Object.entries(it.options_figures).map(([k, f]) => [k, outFigure(f, id, `${where}(${k})`, ctx)]));
            }
            return out;
          }),
        };
      }),
    };
  });
  return {
    schema: raw.schema,
    id,
    exam: raw.exam,
    subject: raw.subject,
    year: raw.year,
    session: raw.session,
    title: raw.title,
    time_minutes: raw.time_minutes,
    full_score: raw.full_score,
    scoring_rules: raw.scoring_rules ?? null,
    parts: raw.parts,
    sections,
  };
}

/**
 * 單元清單。
 * @param {unknown} raw @param {string} at
 */
export function socialUnits(raw, at) {
  check(isObject(raw) && raw.schema === SOCIAL_UNITS_SCHEMA && Array.isArray(raw.units), `${at}：schema 應該是 ${SOCIAL_UNITS_SCHEMA}，並且有 units`);
  const seen = new Set();
  return raw.units.map((u) => {
    check(isObject(u) && ['id', 'theme', 'name'].every((k) => typeof u[k] === 'string' && u[k] !== ''), `${at}：單元缺 id、theme 或 name`);
    check(SUBJECTS.includes(String(u.subject)) && ['senior', 'junior'].includes(String(u.stage)), `${at} ${u.id}：subject 或 stage 不對`);
    check(!seen.has(u.id), `${at}：單元 ${u.id} 重複`);
    seen.add(u.id);
    return { id: u.id, subject: u.subject, stage: u.stage, theme: u.theme, name: u.name };
  });
}

/**
 * 一卷的詳解 → 前端的詳解（依題號）。不能公開或格式不對的題目記在 skipped。
 * @param {unknown} raw @param {ReturnType<typeof socialPaperDetail>} paper @param {Set<unknown>} unitIds @param {string} at
 */
export function socialSolutions(raw, paper, unitIds, at) {
  check(isObject(raw) && raw.schema === SOCIAL_SOLUTIONS_SCHEMA && Array.isArray(raw.items), `${at}：schema 應該是 ${SOCIAL_SOLUTIONS_SCHEMA}，並且有 items`);
  check(raw.paper_id === paper.id, `${at}：paper_id 應該是 ${paper.id}`);
  const itemByNo = new Map(
    paper.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((it) => /** @type {[unknown, JsonObject]} */ ([/** @type {JsonObject} */ (it).no, it])))),
  );
  /** @type {Record<string, JsonObject>} */
  const items = {};
  /** @type {string[]} */
  const skipped = [];
  for (const x of raw.items) {
    const item = isObject(x) ? itemByNo.get(x.no) : undefined;
    if (!isObject(x) || !item) {
      skipped.push(`題號 ${isObject(x) ? String(x.no) : '（格式不對）'} 不在卷子裡`);
      continue;
    }
    const reason = solutionProblem(x, item, unitIds) ?? (items[String(x.no)] ? '重複' : null);
    if (reason) skipped.push(`第 ${String(x.no)} 題${reason}`);
    else items[String(x.no)] = Object.fromEntries(SOLUTION_FIELDS.map((k) => [k, x[k]]));
  }
  return { items, skipped };
}

/** 這題詳解不能公開的原因；可以公開回傳 null。 @param {JsonObject} x @param {JsonObject} item @param {Set<unknown>} unitIds */
function solutionProblem(x, item, unitIds) {
  if (!isObject(x.check) || !PUBLISHED_STATUS.has(String(x.check.status))) return '還沒複核';
  if (!Array.isArray(x.flags) || x.flags.some((f) => !isObject(f) || WITHHOLD_SEVERITIES.has(String(f.severity)))) return '還有待確認的 flag';
  const missing = SOLUTION_FIELDS.filter((k) => x[k] === undefined);
  if (missing.length > 0) return `缺欄位 ${missing.join('、')}`;
  if (x.type !== item.type || x.subject !== item.subject) return '的 type 或 subject 和試題不同';
  if (item.type === 'single' && x.answer_display !== item.answer) return '的答案和官方答案不同';
  if (item.type === 'constructed' && !isObject(x.model_answer)) return '沒有 model_answer';
  if (!Array.isArray(x.units) || x.units.length === 0 || !x.units.every((u) => unitIds.has(u))) return '的單元不在清單裡';
  const text = JSON.stringify(SOLUTION_FIELDS.map((k) => x[k]));
  const banned = BANNED_SOLUTION_WORDS.find((w) => text.includes(w));
  return banned ? `含禁止字詞「${banned}」` : null;
}

/**
 * 一卷裡每一題的單元（題本順序）。詳解還在確認的題目也列：單元標籤不會透露答案，學生照樣可以練這一題。
 * @param {unknown} raw 詳解檔 @param {ReturnType<typeof socialPaperDetail>} paper @param {Set<unknown>} unitIds
 */
export function socialUnitItems(raw, paper, unitIds) {
  const solutions = isObject(raw) && Array.isArray(raw.items) ? raw.items.filter(isObject) : [];
  const unitsByNo = new Map(solutions.map((x) => [x.no, x.units]));
  return paper.sections.flatMap((s) =>
    s.groups.flatMap((g) =>
      g.items.flatMap((it) => {
        const item = /** @type {JsonObject} */ (it);
        const units = unitsByNo.get(item.no);
        if (!Array.isArray(units) || units.length === 0 || !units.every((u) => unitIds.has(u))) return [];
        return [{ paper: paper.id, year: Number(paper.year), label: String(item.label), units: units.map(String) }];
      }),
    ),
  );
}

/** @param {ReturnType<typeof socialPaperDetail>} d @param {number} [solutionCount] */
export function socialPaperSummary(d, solutionCount = 0) {
  let singleCount = 0;
  let constructedCount = 0;
  let autoMax = 0;
  let manualMax = 0;
  let hasStats = false;
  /** @type {Record<string, number>} */
  const subjects = Object.fromEntries(SUBJECTS.map((s) => [s, 0]));
  const sections = /** @type {JsonObject[]} */ (d.sections).map((s) => {
    const items = /** @type {JsonObject[]} */ (s.groups).flatMap((g) => /** @type {JsonObject[]} */ (g.items));
    for (const it of items) {
      subjects[String(it.subject)] = (subjects[String(it.subject)] ?? 0) + 1;
      if (it.type === 'single') {
        singleCount += 1;
        autoMax += Number(it.points);
      } else {
        constructedCount += 1;
        manualMax += Number(it.points);
      }
      if (isObject(it.stats) && typeof it.stats.P === 'number') hasStats = true;
    }
    return { id: s.id, type: s.type, title: s.title, question_count: items.length, points_total: s.points_total };
  });
  return {
    id: d.id,
    subject: d.subject,
    year: d.year,
    session: d.session,
    title: d.title,
    time_minutes: d.time_minutes,
    full_score: d.full_score,
    question_count: singleCount + constructedCount,
    single_count: singleCount,
    constructed_count: constructedCount,
    auto_max: autoMax,
    manual_max: manualMax,
    has_stats: hasStats,
    solution_count: solutionCount,
    subjects,
    sections,
  };
}

/** @param {string} file @param {(f: string) => string} relative @returns {unknown} */
function readJson(file, relative) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new SocialDataError(`${relative(file)} 不是合法的 JSON：${jsonProblem(err)}`);
  }
}

/** @param {string} dir */
function listJson(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
}

/**
 * 讀全部卷子與詳解，產生要輸出的檔案（新的年度在前）。詳解目錄可以不存在。
 * @param {{ parsedDir: string, solutionsDir: string, unitsFile: string, repoRoot: string, relative: (f: string) => string }} opts
 */
export function buildSocialData({ parsedDir, solutionsDir, unitsFile, repoRoot, relative }) {
  /** @type {Map<string, string>} 輸出路徑 → 來源圖檔 */
  const assets = new Map();
  /** @type {string[]} */
  const warnings = [];
  const units = socialUnits(readJson(unitsFile, relative), relative(unitsFile));
  const unitIds = new Set(units.map((u) => u.id));
  const inputs = listJson(parsedDir).map((f) => path.join(parsedDir, f));
  const papers = inputs.map((file) => socialPaperDetail(readJson(file, relative), file, { repoRoot, assets, relative }));
  papers.sort((a, b) => Number(b.year) - Number(a.year));
  inputs.push(unitsFile);
  /** @type {ReturnType<typeof socialUnitItems>} */
  const unitItems = [];
  const solutions = papers.map((d) => {
    const file = path.join(solutionsDir, `${d.id}.json`);
    if (!existsSync(file)) return { id: d.id, count: 0, items: {} };
    inputs.push(file);
    const raw = readJson(file, relative);
    const { items, skipped } = socialSolutions(raw, d, unitIds, relative(file));
    unitItems.push(...socialUnitItems(raw, d, unitIds));
    for (const s of skipped) warnings.push(`${relative(file)}：${s}（不輸出）`);
    return { id: d.id, count: Object.keys(items).length, items };
  });
  for (const name of listJson(solutionsDir)) {
    if (!papers.some((d) => `${d.id}.json` === name)) warnings.push(`${relative(path.join(solutionsDir, name))}：檔名對不到卷子（不輸出）`);
  }
  return { inputs, papers, summaries: papers.map((d, i) => socialPaperSummary(d, solutions[i]?.count)), units, unitItems, solutions, assets, warnings };
}
