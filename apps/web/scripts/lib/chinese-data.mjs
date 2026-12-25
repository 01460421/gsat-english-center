// @ts-check
/**
 * 國綜歷屆試題（/chinese）的資料輸出：data/exams/parsed-chinese/*.json（gsat-chinese-exam/v1）→ public/data/chinese/。
 *
 *   chinese/index.json              每份卷子的摘要（年度、題數、各單元題數、詳解題數）
 *   chinese/{id}.json               一份卷子（去掉 sources、extraction、著作權登記；每篇選文加上 credit；每題加上詳解檔的難度 level）
 *   chinese/solutions/{id}.json     本站詳解與文言語譯（data/exams/chinese-solutions/{id}.json，去掉核對紀錄）
 *   chinese/search.json             全文搜尋：每題與每篇選文的純文字（列表頁搜尋時才下載）
 *   chinese/figures/{id}/{fig}.png  圖檔（從 data/exams/figures-chinese/ 原樣複製）
 *
 * 選文的作者與作品：data/exams/chinese-passages.json。
 * 單篇下架：data/exams/chinese-unpublish.jsonl 一行一篇（paper、passage、date、reason）。內文、註釋、圖、表、語譯、
 * 詳解裡的原文引句都不輸出，也搜尋不到；出處照留，題目與計分不變（docs/design/chinese.md「下架一篇選文」）。
 * 官方的非選擇題參考答案、評分原則不輸出：試題檔本來就不收，這裡輸出前再檢查一次。
 * 前端型別在 src/features/chinese/data.ts 與 packages/shared/src/chinese-exam.ts。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonProblem } from './json-error.mjs';

/** 這個檔案的路徑：build-data.mjs 把它算進資料版本雜湊。 */
export const CHINESE_DATA_SCRIPT = fileURLToPath(import.meta.url);

export class ChineseDataError extends Error {}

export const CHINESE_SCHEMA = 'gsat-chinese-exam/v1';
export const CHINESE_SOLUTIONS_SCHEMA = 'gsat-chinese-solutions/v1';
/** 和 src/features/chinese/data.ts 相同。 */
export const CHINESE_PAPER_ID_PATTERN = /^gsat-chinese-\d{3}$/;
const SECTION_TYPES = new Set(['single', 'multi', 'mixed']);
const ITEM_TYPES = new Set(['single', 'multi', 'constructed']);
const FIGURE_EXTENSIONS = new Set(['.png', '.jpg']);
/** 不能公開的欄位（官方的非選擇題參考答案、評分標準）。 */
const BANNED_KEYS = new Set(['scoring_notes', 'reference_answer', 'official_answer', 'rubric', 'scoring_criteria', 'solution_official']);

/** @typedef {Record<string, unknown>} JsonObject */
/** @typedef {{ authors: { name: string, role: string }[], work: string | null, filled_in: boolean, note: string | null }} Credit */
/** @typedef {{ repoRoot: string, assets: Map<string, string>, relative: (f: string) => string, credits: Record<string, Credit>, removed: ReadonlySet<string>, levels: ReadonlyMap<string, unknown> }} Context */

/** @param {unknown} v @returns {v is JsonObject} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** @param {unknown} condition @param {string} message @returns {asserts condition} */
function check(condition, message) {
  if (!condition) throw new ChineseDataError(message);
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

/** 一張圖：只留畫面要用的欄位，記下要複製的圖檔。 @param {unknown} fig @param {string} paperId @param {string} at @param {Context} ctx */
function outFigure(fig, paperId, at, ctx) {
  check(isObject(fig) && typeof fig.id === 'string' && typeof fig.file === 'string', `${at}：圖缺 id 或 file`);
  check(/^[a-z0-9_-]+$/i.test(fig.id), `${at} 圖 ${fig.id}：id 只能用英數、底線、連字號`);
  check(typeof fig.alt === 'string' && fig.alt.trim().length >= 8, `${at} 圖 ${fig.id}：alt 太短`);
  const out = { id: fig.id, label: fig.label ?? null, kind: fig.kind, alt: fig.alt, file: '', width: fig.width, height: fig.height };
  if (fig.removed === true) return { ...out, removed: true };
  const ext = path.extname(fig.file);
  check(FIGURE_EXTENSIONS.has(ext), `${at} 圖 ${fig.id}：只收 .png、.jpg`);
  const source = path.join(ctx.repoRoot, fig.file);
  check(existsSync(source), `${at} 圖 ${fig.id}：找不到圖檔 ${fig.file}`);
  const rel = `chinese/figures/${paperId}/${fig.id}${ext}`;
  check((ctx.assets.get(rel) ?? source) === source, `${at} 圖 ${fig.id}：id 重複`);
  ctx.assets.set(rel, source);
  return { ...out, file: rel };
}

/** @param {unknown} figures @param {string} paperId @param {string} at @param {Context} ctx */
const outFigures = (figures, paperId, at, ctx) => list(figures, `${at} 的 figures`).map((f) => outFigure(f, paperId, at, ctx));

/** 一篇選文：加上作者與作品；在下架清單裡的只留出處。 @param {unknown} p @param {string} paperId @param {string} at @param {Context} ctx */
function outPassage(p, paperId, at, ctx) {
  check(isObject(p) && typeof p.id === 'string' && isObject(p.source), `${at}：選文格式不對`);
  const credit = ctx.credits[p.id];
  check(credit !== undefined, `${at} 選文 ${p.id}：chinese-passages.json 沒有作者紀錄`);
  const base = {
    id: p.id,
    label: p.label,
    title: p.title,
    kind: p.kind,
    before: p.before,
    boxed: p.boxed,
    source: { printed: p.source.printed },
    public_domain: p.public_domain,
    rights: [],
    credit: { authors: credit.authors, work: credit.work, filled_in: credit.filled_in, note: credit.note },
  };
  if (p.removed === true || ctx.removed.has(p.id)) return { ...base, paragraphs: [], notes: [], figures: [], tables: [], removed: true };
  return { ...base, paragraphs: p.paragraphs, notes: p.notes, figures: outFigures(p.figures, paperId, `${at} ${p.id}`, ctx), tables: p.tables };
}

/** @param {unknown} passages @param {string} paperId @param {string} at @param {Context} ctx */
const outPassages = (passages, paperId, at, ctx) => list(passages, `${at} 的 passages`).map((p) => outPassage(p, paperId, at, ctx));

/** 一份卷子的前端檔。 @param {unknown} raw @param {string} file @param {Context} ctx */
export function chinesePaperDetail(raw, file, ctx) {
  const at = ctx.relative(file);
  check(isObject(raw), `${at} 的最上層應該是物件`);
  check(raw.schema === CHINESE_SCHEMA, `${at}：schema 應該是 ${CHINESE_SCHEMA}`);
  const id = raw.id;
  check(typeof id === 'string' && CHINESE_PAPER_ID_PATTERN.test(id), `${at}：id 格式不對`);
  check(path.basename(file) === `${id}.json`, `${at}：檔名要和 id 相同`);
  check(id === `gsat-chinese-${String(raw.year)}`, `${at}：id 與 year 不一致`);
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
          passages: outPassages(g.passages, id, `${at} ${g.id}`, ctx),
          items: list(g.items, `${at} ${g.id} 的 items`).map((it) => {
            check(isObject(it) && typeof it.label === 'string' && ITEM_TYPES.has(String(it.type)), `${at} ${g.id}：小題格式不對`);
            const where = `${at} 第 ${it.label} 題`;
            check(!labels.has(it.label), `${where}：題號重複`);
            labels.add(it.label);
            check(isObject(it.tags) && Array.isArray(it.tags.units) && it.tags.units.length > 0, `${where}：沒有單元`);
            const { rights: _rights, ...rest } = it;
            /** @type {JsonObject} */
            const out = { ...rest, level: ctx.levels.get(it.label) ?? null, passages: outPassages(it.passages, id, where, ctx), figures: outFigures(it.figures, id, where, ctx) };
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
    year: Number(raw.year),
    session: raw.session,
    title: raw.title,
    time_minutes: raw.time_minutes,
    full_score: raw.full_score,
    scoring_rules: raw.scoring_rules ?? null,
    parts: raw.parts,
    sections,
    rights: [],
  };
}

/** @typedef {ReturnType<typeof chinesePaperDetail>} Paper */

/** @param {Paper} d @returns {{ group: JsonObject, item: JsonObject }[]} */
function itemsOf(d) {
  return /** @type {JsonObject[]} */ (/** @type {unknown} */ (d.sections)).flatMap((s) =>
    /** @type {JsonObject[]} */ (s.groups).flatMap((group) => /** @type {JsonObject[]} */ (group.items).map((item) => ({ group, item }))),
  );
}

/** @param {Paper} d @param {number} solutionCount */
export function chinesePaperSummary(d, solutionCount) {
  const counts = { single: 0, multi: 0, constructed: 0 };
  let autoMax = 0;
  let manualMax = 0;
  let removed = 0;
  /** @type {Record<string, number>} */
  const units = {};
  const items = itemsOf(d);
  const groups = new Set();
  for (const { group, item } of items) {
    counts[/** @type {keyof typeof counts} */ (item.type)] += 1;
    if (item.type === 'constructed') manualMax += Number(item.points);
    else autoMax += Number(item.points);
    for (const u of /** @type {{ units: string[] }} */ (item.tags).units) units[u] = (units[u] ?? 0) + 1;
    const passages = [.../** @type {JsonObject[]} */ (item.passages), ...(groups.has(group) ? [] : /** @type {JsonObject[]} */ (group.passages))];
    groups.add(group);
    removed += passages.filter((p) => p.removed === true).length;
  }
  return {
    id: d.id,
    year: d.year,
    title: d.title,
    time_minutes: d.time_minutes,
    full_score: d.full_score,
    question_count: items.length,
    single_count: counts.single,
    multi_count: counts.multi,
    constructed_count: counts.constructed,
    auto_max: autoMax,
    manual_max: manualMax,
    solution_count: solutionCount,
    removed_passages: removed,
    units,
  };
}

/**
 * 一份卷子的本站詳解：題號 → 詳解、篇章 → 語譯。解題者的作答與核對備註（flags）只給維護者看，不輸出。
 * checked 照紀錄的 check.independent：另一個人沒看過答案、獨立解出同樣的結果才是 true，事後看著答案釐清的不算；
 * review_note 是 check.note，獨立解題的人都答錯的題目要讓學生知道。
 * 已下架的選文：語譯與詞語解釋不輸出，詳解裡的原文引句改成 null。
 * @param {unknown} raw @param {string} file @param {string} paperId @param {(f: string) => string} relative @param {ReadonlySet<string>} [removed]
 */
export function chineseSolutions(raw, file, paperId, relative, removed = new Set()) {
  const at = relative(file);
  check(isObject(raw) && raw.schema === CHINESE_SOLUTIONS_SCHEMA, `${at}：schema 應該是 ${CHINESE_SOLUTIONS_SCHEMA}`);
  check(raw.paper_id === paperId, `${at}：paper_id 應該是 ${paperId}`);
  const found = bannedKeys(raw);
  check(found.size === 0, `${at} 含有不能公開的欄位：${[...found].join('、')}`);
  /** @type {Record<string, JsonObject>} */
  const items = {};
  for (const s of list(raw.items, `${at} 的 items`)) {
    check(isObject(s) && Number.isInteger(s.no) && isObject(s.difficulty) && isObject(s.check) && Array.isArray(s.flags), `${at}：詳解格式不對`);
    const key = String(s.no);
    check(items[key] === undefined, `${at} 第 ${key} 題：重複`);
    check(typeof s.check.independent === 'boolean', `${at} 第 ${key} 題：check 缺 independent`);
    items[key] = {
      no: s.no,
      type: s.type,
      key_idea: s.key_idea,
      evidence: list(s.evidence, `${at} 第 ${key} 題的 evidence`).map((e) => {
        check(isObject(e), `${at} 第 ${key} 題：evidence 格式不對`);
        return typeof e.passage === 'string' && removed.has(e.passage) ? { ...e, quote: null } : e;
      }),
      options: s.options ?? null,
      parts: s.parts ?? null,
      common_mistake: s.common_mistake ?? null,
      level: s.difficulty.level,
      checked: s.check.independent,
      review_note: s.check.note ?? null,
    };
  }
  /** @type {Record<string, JsonObject>} */
  const passages = {};
  for (const t of list(raw.passages, `${at} 的 passages`)) {
    check(isObject(t) && typeof t.passage === 'string' && Array.isArray(t.translation) && Array.isArray(t.glossary), `${at}：語譯格式不對`);
    if (!removed.has(t.passage)) passages[t.passage] = { translation: t.translation, glossary: t.glossary };
  }
  return { items, passages };
}

/** 搜尋用的純文字：拿掉標籤、[[…]] 標記與空白。 @param {string} text */
const plain = (text) => text.replace(/<\/?(?:u|w|b|i|box|small)>/g, '').replace(/\[\[[^\]]*\]\]/g, '').replace(/\s+/g, '');

/** @param {JsonObject[]} tables */
const tableText = (tables) => tables.flatMap((t) => [t.caption ?? '', .../** @type {string[][]} */ (t.rows).flat()]);

/**
 * 全文搜尋的資料：每題一筆、每篇選文一筆。nos 是用到這篇選文的題號。
 * @param {readonly Paper[]} papers
 */
export function chineseSearchRows(papers) {
  return papers.flatMap((d) => {
    /** @type {JsonObject[]} */
    const rows = [];
    /** @param {JsonObject} p @param {number[]} nos */
    const addPassage = (p, nos) => {
      const credit = /** @type {Credit} */ (p.credit);
      const parts = /** @type {{ text: string, speaker?: string }[]} */ (p.paragraphs).map((x) => (x.speaker ?? '') + x.text);
      const notes = /** @type {{ term: string | null, text: string }[]} */ (p.notes).map((n) => (n.term ?? '') + n.text);
      rows.push({
        kind: 'passage',
        paper: d.id,
        year: d.year,
        nos,
        name: [credit.authors.map((a) => a.name).join('、'), credit.work ?? p.title ?? ''].filter(Boolean).join(''),
        // 本站補註的作者與作品，題目頁看過答案才顯示：搜尋得到，結果不寫出來。
        ...(credit.filled_in && { hidden: true }),
        text: plain([p.title ?? '', ...parts, ...notes, ...tableText(/** @type {JsonObject[]} */ (p.tables))].join('')),
      });
    };
    const seen = new Set();
    for (const { group, item } of itemsOf(d)) {
      if (!seen.has(group)) {
        seen.add(group);
        const nos = /** @type {JsonObject[]} */ (group.items).map((i) => Number(i.no));
        for (const p of /** @type {JsonObject[]} */ (group.passages)) addPassage(p, nos);
      }
      const no = Number(item.no);
      for (const p of /** @type {JsonObject[]} */ (item.passages)) addPassage(p, [no]);
      const options = isObject(item.options) ? Object.values(item.options).map(String) : [];
      const notes = /** @type {{ term: string | null, text: string }[]} */ (item.notes).map((n) => (n.term ?? '') + n.text);
      rows.push({ kind: 'item', paper: d.id, year: d.year, nos: [no], name: '', text: plain([String(item.stem), ...options, ...notes, ...tableText(/** @type {JsonObject[]} */ (item.tables))].join('')) });
    }
    return rows;
  });
}

/** @param {string} file @param {(f: string) => string} relative @returns {unknown} */
function readJson(file, relative) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new ChineseDataError(`${relative(file)} 不是合法的 JSON：${jsonProblem(err)}`);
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

/** 下架清單：卷子 → 篇章代號。欄位不對、重複都停止建置，不會以為下架了其實沒有。 @param {string} text @param {string} at @returns {Map<string, Set<string>>} */
export function parseChineseUnpublish(text, at) {
  /** @type {Map<string, Set<string>>} */
  const out = new Map();
  text.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    const where = `${at} 第 ${i + 1} 行`;
    /** @type {unknown} */
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw new ChineseDataError(`${where}：不是合法的 JSON`);
    }
    check(isObject(row) && [row.paper, row.passage, row.date, row.reason].every((v) => typeof v === 'string' && v.trim() !== ''), `${where}：要有 paper、passage、date、reason`);
    const set = out.get(String(row.paper)) ?? new Set();
    check(!set.has(String(row.passage)), `${where}：重複`);
    set.add(String(row.passage));
    out.set(String(row.paper), set);
  });
  return out;
}

/** 卷子裡的每篇選文。 @param {unknown} raw @returns {{ id: string, removed?: boolean }[]} */
const rawPassages = (raw) => (isObject(raw) && Array.isArray(raw.sections) ? raw.sections : []).flatMap((s) => s.groups.flatMap((/** @type {any} */ g) => [...g.passages, ...g.items.flatMap((/** @type {any} */ i) => i.passages)]));

/**
 * 讀全部卷子與詳解，產生要輸出的檔案（新的年度在前）。
 * @param {{ parsedDir: string, solutionsDir: string, passagesFile: string, unpublishFile: string, repoRoot: string, relative: (f: string) => string }} opts
 */
export function buildChineseData({ parsedDir, solutionsDir, passagesFile, unpublishFile, repoRoot, relative }) {
  /** @type {Map<string, string>} 輸出路徑 → 來源圖檔 */
  const assets = new Map();
  const paperFiles = jsonFiles(parsedDir);
  const solutionFiles = jsonFiles(solutionsDir);
  const paperIds = new Set(paperFiles.map((f) => path.basename(f, '.json')));
  for (const f of solutionFiles) check(paperIds.has(path.basename(f, '.json')), `${relative(f)}：沒有對應的試題檔`);
  const record = readJson(passagesFile, relative);
  check(isObject(record) && isObject(record.papers), `${relative(passagesFile)}：缺 papers`);
  const credits = /** @type {Record<string, Record<string, Credit>>} */ (record.papers);
  check(existsSync(unpublishFile), `找不到 ${relative(unpublishFile)}（沒有要下架的選文也要留空檔）`);
  const unpublished = parseChineseUnpublish(readFileSync(unpublishFile, 'utf8'), relative(unpublishFile));
  for (const id of unpublished.keys()) check(paperIds.has(id), `${relative(unpublishFile)}：沒有 ${id} 這份卷子`);
  const built = paperFiles.map((file) => {
    const id = path.basename(file, '.json');
    const raw = readJson(file, relative);
    const all = rawPassages(raw);
    const known = new Set(all.map((p) => p.id));
    const removed = new Set(unpublished.get(id) ?? []);
    for (const p of removed) check(known.has(p), `${relative(unpublishFile)}：${id} 沒有 ${p} 這篇選文`);
    // 試題檔本身已經拿掉內文的（rights.json 的 remove），語譯與引句也一起不輸出。
    for (const p of all) if (p.removed === true) removed.add(p.id);
    const solutionFile = path.join(solutionsDir, `${id}.json`);
    const { items, passages } = existsSync(solutionFile) ? chineseSolutions(readJson(solutionFile, relative), solutionFile, id, relative, removed) : { items: {}, passages: {} };
    for (const p of Object.keys(passages)) check(known.has(p), `${relative(solutionFile)}：試題檔沒有 ${p} 這篇選文`);
    const levels = new Map(Object.entries(items).map(([no, s]) => [no, s.level]));
    const paper = chinesePaperDetail(raw, file, { repoRoot, assets, relative, credits: credits[id] ?? {}, removed, levels });
    // 詳解要對得上題目：題型相同，選擇題的選項一個不少。
    const byLabel = new Map(itemsOf(paper).map(({ item }) => [String(item.label), item]));
    for (const [no, s] of Object.entries(items)) {
      const it = byLabel.get(no);
      check(it !== undefined && it.type === s.type, `${relative(solutionFile)} 第 ${no} 題：和試題檔對不上`);
      if (s.options !== null) {
        check(Object.keys(/** @type {object} */ (s.options)).sort().join() === Object.keys(/** @type {object} */ (it.options ?? {})).sort().join(), `${relative(solutionFile)} 第 ${no} 題：選項和試題檔不同`);
      }
    }
    return { paper, items, passages };
  });
  built.sort((a, b) => b.paper.year - a.paper.year);
  const papers = built.map((b) => b.paper);
  return {
    inputs: [...paperFiles, ...solutionFiles, passagesFile, unpublishFile],
    papers,
    solutions: built.map((b) => ({ id: b.paper.id, count: Object.keys(b.items).length, items: b.items, passages: b.passages })),
    summaries: built.map((b) => chinesePaperSummary(b.paper, Object.keys(b.items).length)),
    search: chineseSearchRows(papers),
    assets,
  };
}
