// @ts-check
/**
 * 英文歷屆試題的本站詳解（gsat-english-solutions/v1，docs/english-solutions-guide.md）→ 前端資料：
 *   exams/solutions/{id}.json   一份考卷已複核的詳解（依題號）；沒有任何一題可以公開的考卷不產生這個檔案
 *
 * 內容（證據是不是原文、每個錯誤選項有沒有說明、解題紀錄有沒有過期）由 tools/validate_english_solutions.py 檢查。
 * 這裡只擋不能公開的題目：還沒複核、有待確認的 flag、答案和試題不同、題型不是選擇題。
 * 前端型別在 src/features/exams/solutions.ts。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonProblem } from './json-error.mjs';

/** 資料版本要跟著這份規則變。 */
export const ENGLISH_SOLUTIONS_SCRIPT = fileURLToPath(import.meta.url);

export const ENGLISH_SOLUTIONS_SCHEMA = 'gsat-english-solutions/v1';
const FIELDS = ['tested', 'evidence', 'reason', 'wrong_options'];
const PUBLISHED_STATUS = new Set(['passed', 'resolved']);
const CHOICE_MODES = new Set(['single_choice', 'multi_select', 'bank_choice']);

/** @typedef {Record<string, any>} JsonObject */

/** 這題詳解不能公開的原因；可以公開是 null。 @param {JsonObject} x @param {JsonObject | undefined} q */
function problem(x, q) {
  if (!q || !CHOICE_MODES.has(q.mode)) return '不是這份考卷的選擇題';
  if (!PUBLISHED_STATUS.has(x.check?.status)) return '還沒複核';
  if (!Array.isArray(x.flags) || x.flags.some((/** @type {JsonObject} */ f) => f?.severity !== 'resolved')) return '還有待確認的問題';
  if ([q.answer].flat().join('') !== x.check.official) return '的答案和試題不同';
  const missing = FIELDS.filter((k) => x[k] === undefined);
  return missing.length > 0 ? `缺欄位 ${missing.join('、')}` : null;
}

/**
 * 讀全部詳解檔。papers 是要輸出的考卷；目錄可以不存在。
 * @param {{ solutionsDir: string, papers: readonly JsonObject[], relative: (f: string) => string }} opts
 */
export function buildEnglishSolutions({ solutionsDir, papers, relative }) {
  /** @type {string[]} */
  const warnings = [];
  const inputs = existsSync(solutionsDir) ? readdirSync(solutionsDir).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(solutionsDir, f)) : [];
  const byId = new Map(papers.map((p) => [p.id, p]));
  /** @type {{ id: string, count: number, items: Record<string, JsonObject> }[]} */
  const solutions = [];
  let withheld = 0;
  for (const file of inputs) {
    const at = relative(file);
    const id = path.basename(file, '.json');
    /** @type {JsonObject} */
    let raw;
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`${at} 不是合法的 JSON：${jsonProblem(err)}`);
    }
    const paper = byId.get(id);
    if (raw?.schema !== ENGLISH_SOLUTIONS_SCHEMA || raw.paper_id !== id || !Array.isArray(raw.items)) throw new Error(`${at}：schema 應該是 ${ENGLISH_SOLUTIONS_SCHEMA}，paper_id 要和檔名相同，並且有 items`);
    if (!paper) {
      warnings.push(`${at}：檔名對不到考卷（不輸出）`);
      continue;
    }
    const questions = new Map(paper.sections.flatMap((/** @type {JsonObject} */ s) => s.groups.flatMap((/** @type {JsonObject} */ g) => g.questions.map((/** @type {JsonObject} */ q) => [q.label, q]))));
    /** @type {Record<string, JsonObject>} */
    const items = {};
    for (const x of raw.items) {
      const reason = problem(x, questions.get(x.label));
      if (reason === null) items[x.label] = Object.fromEntries(FIELDS.map((k) => [k, x[k]]));
      else if (reason === '還沒複核') withheld += 1;
      else warnings.push(`${at}：第 ${x.label} 題${reason}（不輸出）`);
    }
    const count = Object.keys(items).length;
    if (count > 0) solutions.push({ id, count, items });
  }
  return { inputs, solutions, warnings, withheld };
}
