// @ts-check
/**
 * 自然科歷屆試題（/science）的資料輸出：data/exams/parsed-science/*.json（gsat-science-exam/v1）→ public/data/science/。
 *
 *   science/index.json              每份卷子的摘要（考科、年度、題數、各領域與各單元題數、詳解題數）
 *   science/{id}.json               一份卷子（去掉 sources、extraction；圖去掉 PDF 座標，file 換成相對 /data/ 的路徑；每題加上詳解檔的難度 level）
 *   science/solutions/{id}.json     本站詳解（data/exams/science-solutions/{id}.json，去掉核對紀錄；沒有詳解檔時 items 是空的）
 *   science/figures/{id}/{fig}.png  圖檔（從 data/exams/figures-science/ 原樣複製；照片是 .jpg）
 *
 * 學測自然與分科測驗物理、化學、生物走同一條路：放進資料夾的卷子就會輸出，沒有卷子的考科不會出現在頁面。
 * 官方的非選擇題參考答案、評分原則不輸出：試題檔本來就不收（tools/validate_science_exam.py 擋），這裡輸出前再檢查一次。
 * 前端型別在 src/features/science/data.ts 與 packages/shared/src/science-exam.ts。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonProblem } from './json-error.mjs';

/** 這個檔案的路徑：build-data.mjs 把它算進資料版本雜湊。 */
export const SCIENCE_DATA_SCRIPT = fileURLToPath(import.meta.url);

export class ScienceDataError extends Error {}

export const SCIENCE_SCHEMA = 'gsat-science-exam/v1';
export const SCIENCE_SOLUTIONS_SCHEMA = 'gsat-science-solutions/v1';
/** 考科 → id 的開頭、exam。順序就是列表的順序。 */
const SUBJECT_IDS = {
  science: { prefix: 'gsat-nat', exam: 'gsat' },
  physics: { prefix: 'ast-phy', exam: 'ast' },
  chemistry: { prefix: 'ast-chem', exam: 'ast' },
  biology: { prefix: 'ast-bio', exam: 'ast' },
};
const SUBJECT_ORDER = Object.keys(SUBJECT_IDS);
/** 和 src/features/science/data.ts 相同；結尾的 r 是補考（109r）。 */
export const SCIENCE_PAPER_ID_PATTERN = /^(?:gsat-nat-\d{2,3}|ast-(?:phy|chem|bio)-\d{2,3}r?)$/;
const FIELDS = ['physics', 'chemistry', 'biology', 'earth_science'];
const SECTION_TYPES = new Set(['single', 'multi', 'choice', 'mixed']);
const ITEM_TYPES = new Set(['single', 'multi', 'constructed']);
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
  if (!condition) throw new ScienceDataError(message);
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

/** @param {unknown} v @param {string} at @returns {unknown[]} */
function list(v, at) {
  check(Array.isArray(v), `${at} 必須是陣列`);
  return v;
}

/**
 * 一張圖：只留畫面要用的欄位，記下要複製的圖檔。removed: true 是已下架的圖：不複製圖檔，頁面改顯示文字說明。
 * @param {unknown} fig @param {string} paperId @param {string} at @param {Context} ctx
 */
function outFigure(fig, paperId, at, ctx) {
  check(isObject(fig) && typeof fig.id === 'string' && typeof fig.file === 'string', `${at}：圖缺 id 或 file`);
  check(/^[a-z0-9_-]+$/i.test(fig.id), `${at} 圖 ${fig.id}：id 只能用英數、底線、連字號`);
  check(typeof fig.alt === 'string' && fig.alt.trim().length >= 8, `${at} 圖 ${fig.id}：alt 太短`);
  check(fig.removed === undefined || typeof fig.removed === 'boolean', `${at} 圖 ${fig.id}：removed 只能是 true 或 false`);
  const out = { id: fig.id, label: fig.label ?? null, kind: fig.kind, alt: fig.alt, file: '', width: fig.width, height: fig.height };
  if (fig.removed === true) return { ...out, removed: true };
  const ext = path.extname(fig.file);
  check(FIGURE_EXTENSIONS.has(ext), `${at} 圖 ${fig.id}：只收 .png、.jpg`);
  const source = path.join(ctx.repoRoot, fig.file);
  check(existsSync(source), `${at} 圖 ${fig.id}：找不到圖檔 ${fig.file}`);
  const rel = `science/figures/${paperId}/${fig.id}${ext}`;
  check((ctx.assets.get(rel) ?? source) === source, `${at} 圖 ${fig.id}：id 重複`);
  ctx.assets.set(rel, source);
  return { ...out, file: rel };
}

/** @param {unknown} figures @param {string} paperId @param {string} at @param {Context} ctx */
const outFigures = (figures, paperId, at, ctx) => list(figures, `${at} 的 figures`).map((f) => outFigure(f, paperId, at, ctx));

/**
 * 一份卷子的前端檔。levels：no → 詳解檔標的難度（101–110 的非選擇題 label 是「一、1」，詳解檔用 no 對）。
 * @param {unknown} raw @param {string} file @param {Context} ctx @param {ReadonlyMap<string, unknown>} [levels]
 */
export function sciencePaperDetail(raw, file, ctx, levels = new Map()) {
  const at = ctx.relative(file);
  check(isObject(raw), `${at} 的最上層應該是物件`);
  check(raw.schema === SCIENCE_SCHEMA, `${at}：schema 應該是 ${SCIENCE_SCHEMA}`);
  const id = raw.id;
  check(typeof id === 'string' && SCIENCE_PAPER_ID_PATTERN.test(id), `${at}：id 格式不對`);
  check(path.basename(file) === `${id}.json`, `${at}：檔名要和 id 相同`);
  const expected = SUBJECT_IDS[/** @type {keyof typeof SUBJECT_IDS} */ (String(raw.subject))];
  check(
    expected !== undefined && id === `${expected.prefix}-${String(raw.year)}${raw.session === 'makeup' ? 'r' : ''}` && raw.exam === expected.exam,
    `${at}：id、exam、year、session 與 subject 不一致`,
  );
  const found = bannedKeys(raw);
  check(found.size === 0, `${at} 含有不能公開的欄位：${[...found].join('、')}`);
  const labels = new Set();
  const sections = list(raw.sections, `${at} 的 sections`).map((s) => {
    check(isObject(s) && typeof s.id === 'string' && SECTION_TYPES.has(String(s.type)), `${at}：大題格式不對`);
    return {
      ...s,
      groups: list(s.groups, `${at} ${s.id} 的 groups`).map((g) => {
        check(isObject(g) && typeof g.id === 'string', `${at} ${s.id}：題組格式不對`);
        return {
          ...g,
          figures: outFigures(g.figures, id, `${at} ${g.id}`, ctx),
          items: list(g.items, `${at} ${g.id} 的 items`).map((it) => {
            check(isObject(it) && typeof it.label === 'string' && ITEM_TYPES.has(String(it.type)), `${at} ${g.id}：小題格式不對`);
            const where = `${at} 第 ${it.label} 題`;
            check(!labels.has(it.label), `${where}：題號重複`);
            labels.add(it.label);
            check(FIELDS.includes(String(it.field)), `${where}：field 不對`);
            check(isObject(it.tags) && Array.isArray(it.tags.units) && it.tags.units.length > 0, `${where}：沒有單元`);
            /** @type {JsonObject} */
            const out = { ...it, level: levels.get(String(it.no)) ?? null, figures: outFigures(it.figures, id, where, ctx) };
            if (isObject(it.options_figures)) {
              out.options_figures = Object.fromEntries(Object.entries(it.options_figures).map(([k, f]) => [k, outFigure(f, id, `${where}(${k})`, ctx)]));
            }
            return out;
          }),
        };
      }),
    };
  });
  const ref = raw.reference ?? null;
  check(ref === null || isObject(ref), `${at}：reference 應該是物件或 null`);
  return {
    schema: raw.schema,
    id,
    exam: raw.exam,
    subject: String(raw.subject),
    year: Number(raw.year),
    session: raw.session,
    ...(raw.curriculum !== undefined && { curriculum: raw.curriculum }),
    title: raw.title,
    time_minutes: raw.time_minutes,
    full_score: raw.full_score,
    scoring_rules: raw.scoring_rules ?? null,
    reference: ref === null ? null : { ...ref, figures: outFigures(ref.figures, id, `${at} 參考資料`, ctx) },
    parts: raw.parts,
    sections,
  };
}

/** @param {ReturnType<typeof sciencePaperDetail>} d @param {number} solutionCount */
export function sciencePaperSummary(d, solutionCount) {
  const counts = { single: 0, multi: 0, constructed: 0 };
  let autoMax = 0;
  let manualMax = 0;
  let hasStats = false;
  /** @type {Record<string, number>} */
  const fields = {};
  /** @type {Record<string, number>} */
  const units = {};
  const items = /** @type {JsonObject[]} */ (d.sections).flatMap((s) => /** @type {JsonObject[]} */ (s.groups).flatMap((g) => /** @type {JsonObject[]} */ (g.items)));
  for (const it of items) {
    counts[/** @type {keyof typeof counts} */ (it.type)] += 1;
    if (it.type === 'constructed') manualMax += Number(it.points);
    else autoMax += Number(it.points);
    fields[String(it.field)] = (fields[String(it.field)] ?? 0) + 1;
    // 依主題挑歷屆題不收超出現行課程的題目（shared 的 scienceInSyllabus），題數也不算。
    if (it.out_of_syllabus === undefined) for (const u of /** @type {{ units: string[] }} */ (it.tags).units) units[u] = (units[u] ?? 0) + 1;
    if (isObject(it.stats) && typeof it.stats.P === 'number') hasStats = true;
  }
  return {
    id: d.id,
    exam: d.exam,
    subject: d.subject,
    year: d.year,
    session: d.session,
    ...(d.curriculum !== undefined && { curriculum: d.curriculum }),
    title: d.title,
    time_minutes: d.time_minutes,
    full_score: d.full_score,
    question_count: items.length,
    single_count: counts.single,
    multi_count: counts.multi,
    constructed_count: counts.constructed,
    auto_max: autoMax,
    manual_max: manualMax,
    has_stats: hasStats,
    solution_count: solutionCount,
    fields,
    units,
  };
}

/**
 * 一份卷子的本站詳解：no → 詳解（buildScienceData 再換成以題號 label 為鍵）。解題者的作答與核對備註只給維護者看，不輸出；checked＝兩次獨立解題一致，或重解後已經釐清。
 * @param {unknown} raw @param {string} file @param {string} paperId @param {(f: string) => string} relative
 * @returns {Record<string, JsonObject>}
 */
export function scienceSolutions(raw, file, paperId, relative) {
  const at = relative(file);
  check(isObject(raw) && raw.schema === SCIENCE_SOLUTIONS_SCHEMA, `${at}：schema 應該是 ${SCIENCE_SOLUTIONS_SCHEMA}`);
  check(raw.paper_id === paperId, `${at}：paper_id 應該是 ${paperId}`);
  const found = bannedKeys(raw);
  check(found.size === 0, `${at} 含有不能公開的欄位：${[...found].join('、')}`);
  /** @type {Record<string, JsonObject>} */
  const out = {};
  for (const s of list(raw.items, `${at} 的 items`)) {
    check(isObject(s) && Number.isInteger(s.no) && isObject(s.difficulty) && isObject(s.check) && Array.isArray(s.flags), `${at}：詳解格式不對`);
    const key = String(s.no);
    check(out[key] === undefined, `${at} 第 ${key} 題：重複`);
    const flags = /** @type {unknown[]} */ (s.flags);
    const disputed = disputedOptions(s);
    const open = flags.some((f) => isObject(f) && f.severity === 'owner_review');
    out[key] = {
      no: s.no,
      type: s.type,
      key_idea: s.key_idea,
      steps: s.steps,
      options: s.options ?? null,
      parts: s.parts ?? null,
      common_mistake: s.common_mistake ?? null,
      level: s.difficulty.level,
      // 還有待確認的事，或解題者事先看過結論（verified: false），就不能說「已獨立驗算」。
      checked: !open && s.check.verified !== false && (s.check.agree === true || flags.length > 0),
      ...(disputed.length > 0 && { disputed }),
      ...(open && disputed.length === 0 && { pending: true }),
    };
  }
  return out;
}

/**
 * 有爭議的選項，頁面在詳解最前面說明。詳解檔有 disputed 就照它（逐題讀過才標，兩次解題都和官方相同的題目也可能有疑義）；
 * 沒有的話看核對紀錄：重解的結論和官方答案不同，而且還沒有定論（owner_review），回傳結論不同的那幾個選項。
 * 只把選項代號帶到前端；解題者的作答與備註照舊不輸出，學生看的理由已經寫在那個選項的 reason。
 * @param {JsonObject} s
 * @returns {string[]}
 */
function disputedOptions(s) {
  if (Array.isArray(s.disputed)) return s.disputed.map(String).sort();
  const c = /** @type {JsonObject} */ (s.check);
  const open = /** @type {unknown[]} */ (s.flags).some((f) => isObject(f) && f.severity === 'owner_review');
  if (!isObject(s.options) || c.agree === true || !open) return [];
  const official = String(c.official ?? '');
  const solvers = [c.solver_a, c.solver_b].filter((x) => typeof x === 'string').map(String);
  return Object.keys(s.options)
    .sort()
    .filter((l) => solvers.some((x) => x.includes(l) !== official.includes(l)));
}

/** @param {string} file @param {(f: string) => string} relative @returns {unknown} */
function readJson(file, relative) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new ScienceDataError(`${relative(file)} 不是合法的 JSON：${jsonProblem(err)}`);
  }
}

/** @param {string} dir */
const jsonFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => path.join(dir, f))
    : [];

/**
 * 讀全部卷子與詳解，產生要輸出的檔案（學測自然在前，再依分科考科；同一科新的年度在前，補考排在同一年的後面）。
 * @param {{ parsedDir: string, solutionsDir: string, repoRoot: string, relative: (f: string) => string }} opts
 */
export function buildScienceData({ parsedDir, solutionsDir, repoRoot, relative }) {
  /** @type {Map<string, string>} 輸出路徑 → 來源圖檔 */
  const assets = new Map();
  const paperFiles = jsonFiles(parsedDir);
  const solutionFiles = jsonFiles(solutionsDir);
  const paperIds = new Set(paperFiles.map((f) => path.basename(f, '.json')));
  for (const f of solutionFiles) check(paperIds.has(path.basename(f, '.json')), `${relative(f)}：沒有對應的試題檔`);
  const built = paperFiles.map((file) => {
    const id = path.basename(file, '.json');
    const solutionFile = path.join(solutionsDir, `${id}.json`);
    const items = existsSync(solutionFile) ? scienceSolutions(readJson(solutionFile, relative), solutionFile, id, relative) : {};
    const levels = new Map(Object.entries(items).map(([no, s]) => [no, s.level]));
    const paper = sciencePaperDetail(readJson(file, relative), file, { repoRoot, assets, relative }, levels);
    // 詳解要對得上題目：題型相同，選擇題的選項一個不少。
    const byNo = new Map(
      /** @type {JsonObject[]} */ (paper.sections).flatMap((s) => /** @type {JsonObject[]} */ (s.groups).flatMap((g) => /** @type {JsonObject[]} */ (g.items))).map((it) => [String(it.no), it]),
    );
    /** @type {typeof items} */
    const byLabel = {};
    for (const [no, s] of Object.entries(items)) {
      const it = byNo.get(no);
      check(it !== undefined && it.type === s.type, `${relative(solutionFile)} 第 ${no} 題：和試題檔對不上`);
      if (s.options !== null) {
        check(Object.keys(/** @type {object} */ (s.options)).sort().join() === Object.keys(/** @type {object} */ (it.options ?? {})).sort().join(), `${relative(solutionFile)} 第 ${no} 題：選項和試題檔不同`);
      }
      const disputed = /** @type {string[]} */ (s.disputed ?? []);
      check(disputed.every((l) => Object.hasOwn(/** @type {object} */ (it.options ?? {}), l)), `${relative(solutionFile)} 第 ${no} 題：disputed 有題目沒有的選項`);
      byLabel[String(it.label)] = s;
    }
    return { paper, items: byLabel };
  });
  built.sort((a, b) => SUBJECT_ORDER.indexOf(a.paper.subject) - SUBJECT_ORDER.indexOf(b.paper.subject) || b.paper.year - a.paper.year || Number(a.paper.session === 'makeup') - Number(b.paper.session === 'makeup'));
  return {
    inputs: [...paperFiles, ...solutionFiles],
    papers: built.map((b) => b.paper),
    solutions: built.map((b) => ({ id: b.paper.id, count: Object.keys(b.items).length, items: b.items })),
    summaries: built.map((b) => sciencePaperSummary(b.paper, Object.keys(b.items).length)),
    assets,
  };
}
