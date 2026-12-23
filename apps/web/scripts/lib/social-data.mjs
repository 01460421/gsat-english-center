// @ts-check
/**
 * 學測社會科歷屆試題的資料輸出：data/exams/parsed-social/*.json（gsat-social-exam/v1）→ public/data/social/。
 *
 *   social/index.json              每份卷子的摘要（年度、題數、三個分科的題數、單選滿分）
 *   social/{id}.json               一份卷子（去掉 sources、extraction；圖去掉 PDF 座標，file 換成相對 /data/ 的路徑）
 *   social/figures/{id}/{fig}.png  圖檔（從 data/exams/figures-social/ 原樣複製；照片是 .jpg）
 *
 * 官方非選擇題參考答案、評分原則、評分標準不輸出：試題檔本來就不收（tools/validate_social_exam.py 擋），這裡輸出前再檢查一次。
 * 圖的 rights_check（要確認出處）只給維護者看，不輸出；清單在 data/exams/parsed-social-todo.json。
 * 前端型別在 packages/shared/src/social-exam.ts。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

/** @param {ReturnType<typeof socialPaperDetail>} d */
export function socialPaperSummary(d) {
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
    subjects,
    sections,
  };
}

/**
 * 讀全部卷子，產生要輸出的檔案（新的年度在前）。
 * @param {{ parsedDir: string, repoRoot: string, relative: (f: string) => string }} opts
 */
export function buildSocialData({ parsedDir, repoRoot, relative }) {
  /** @type {Map<string, string>} 輸出路徑 → 來源圖檔 */
  const assets = new Map();
  const inputs = existsSync(parsedDir)
    ? readdirSync(parsedDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => path.join(parsedDir, f))
    : [];
  const papers = inputs.map((file) => {
    /** @type {unknown} */
    let raw;
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      throw new SocialDataError(`${relative(file)} 不是合法的 JSON：${err instanceof Error ? err.message : String(err)}`);
    }
    return socialPaperDetail(raw, file, { repoRoot, assets, relative });
  });
  papers.sort((a, b) => Number(b.year) - Number(a.year));
  return { inputs, papers, summaries: papers.map(socialPaperSummary), assets };
}
