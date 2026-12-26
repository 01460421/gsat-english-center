// @ts-check
/**
 * 各科模擬卷的資料輸出（docs/design/subject-mocks.md §7）：data/subjects/{科}/mocks/ → public/data/mocks/。
 *
 *   mocks/index.json        清單：時間、大題、題數、題庫題的代號（開考前算看過幾題用）、PDF 大小
 *   mocks/{卷}.json          整份卷：大題、配分、題目、本站解答（TutorItem，和單元題庫同一種；不含提示與難度）
 *   mocks/pdf/{卷}-{q|a}.pdf 題本與詳解（tools/build_mock_pdf.mjs 產生、進版控）
 * 圖沿用 units/figures/。只輸出 status 是 ready 的；ready 卻沒通過檢查時建置失敗。MOCK_DRAFTS=1 連草稿一起輸出（本機預覽與印 PDF 用）。
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { MOCK_RULES_SCRIPT, MockLibrary, PARTS, checkMocks, paperGroup, paperSha, pdfFile, printSha } from './mock-rules.mjs';
import { HintReview, bankOf } from './tutor-data.mjs';
import { Figures } from './units-data.mjs';

export const MOCKS_DATA_SCRIPT = fileURLToPath(import.meta.url);
const KB = 1024;
export const MOCK_BUDGETS = { index: 25 * KB, paper: 60 * KB, pdf: 1536 * KB };
/** 模擬卷資料有問題。 */
export class MocksDataError extends Error {}

/** @typedef {any} Json */
/** @typedef {import('./tutor-data.mjs').TutorItem} TutorItem */

/**
 * @param {{ subjectsDir: string, drafts?: boolean }} o
 */
export function buildMocksData({ subjectsDir, drafts = false }) {
  /** @type {Map<string, Json>} */
  const files = new Map();
  /** @type {Map<string, string>} */
  const assets = new Map();
  /** 題庫題的代號 → 用在哪一份卷（單元練習把它排到其他沒看過的題後面）。 @type {Map<string, string>} */
  const used = new Map();
  /** @type {string[]} */
  const warnings = [];
  /** @type {string[]} */
  const errors = [];
  /** @type {Json[]} */
  const list = [];
  let lib;
  let results;
  try {
    lib = new MockLibrary(subjectsDir);
    results = lib.blueprints ? checkMocks(lib).results : [];
  } catch (err) {
    throw new MocksDataError(err instanceof Error ? err.message : String(err));
  }
  const noReview = new HintReview('', (f) => f);
  for (const { paper, groups, errors: bad } of results) {
    const raw = paper.raw;
    const ready = raw.status === 'ready';
    if (ready) errors.push(...bad.map((e) => `${paper.id}：${e}`));
    if (!ready && !drafts) continue;
    if (bad.length > 0) {
      if (!ready) warnings.push(`${paper.id} 是草稿，還有 ${bad.length} 個錯誤，沒有輸出`);
      continue;
    }
    /** @type {string[]} */
    const refs = [];
    const bySrc = new Map(groups.map((g) => [g.src, g]));
    let count = 0;
    const sections = raw.sections.map((/** @type {Json} */ s) => ({
      id: s.id, title: s.title, instructions: s.instructions, points_total: s.points_total,
      groups: s.groups.map((/** @type {Json} */ e) => {
        const g = bySrc.get(e.src);
        if (!g) throw new MocksDataError(`${paper.id}：找不到 ${e.src}`);
        const log = { issues: /** @type {string[]} */ ([]) };
        const figs = new Figures(path.join(subjectsDir, g.home), g.home, assets);
        const key = g.isNew ? `${paper.id.replace('-', '')}${g.key}` : g.key;
        const shown = paperGroup(g.raw);
        /** @type {TutorItem[]} */
        const items = shown.items.flatMap((/** @type {Json} */ i) => {
          const [home = '', unit = ''] = (g.unit ?? i.unit).split('/');
          return bankOf({ schema: 'gsat-bank-src/v1', subject: home, unit, groups: [{ ...shown, key, items: [i] }] }, /** @type {TutorItem['unit']['subject']} */ (home), unit, { figs, log, todo: [], review: noReview, skills: null });
        });
        if (log.issues.length > 0 || items.length !== g.raw.items.length) errors.push(...(log.issues.length > 0 ? log.issues : ['有題目不能輸出']).map((x) => `${paper.id} ${g.src}：${x}`));
        count += items.length;
        for (const i of items) {
          if (g.isNew) continue;
          refs.push(i.ref);
          used.set(i.ref, paper.id);
        }
        return { ...(g.isNew ? { fresh: true } : {}), points: e.points, ...(e.self_points ? { self_points: e.self_points } : {}), items: items.map((i) => ({ ...i, group: null, hints: [] })) };
      }),
    }));
    const sha = paperSha(paper, groups);
    const print = printSha(paper, groups);
    /** @type {Record<string, number>} */
    const pdf = {};
    for (const part of PARTS) {
      const file = pdfFile(paper.dir, paper.id, part);
      if (!existsSync(file)) continue;
      const size = statSync(file).size;
      if (size > MOCK_BUDGETS.pdf) errors.push(`${paper.id} 的 PDF（${part}）有 ${Math.round(size / KB)} KB，上限 ${MOCK_BUDGETS.pdf / KB} KB`);
      pdf[part] = size;
      assets.set(`mocks/pdf/${paper.id}-${part}.pdf`, file);
    }
    const head = { id: paper.id, subject: paper.subject, no: raw.no, title: raw.title, edition: raw.version, paper_sha: sha, time_minutes: raw.time_minutes, full_score: raw.full_score, items: count };
    list.push({
      ...head, sections: sections.map((/** @type {Json} */ s) => ({ title: s.title, points: s.points_total, items: s.groups.reduce((/** @type {number} */ n, /** @type {Json} */ g) => n + g.items.length, 0) })),
      refs, pdf: pdf.q && pdf.a ? pdf : null,
    });
    const doc = { ...head, print_sha: print, reference: raw.reference, notes: raw.notes, sections };
    const size = gzipSync(Buffer.from(JSON.stringify(doc), 'utf8'), { level: 9 }).length;
    if (size > MOCK_BUDGETS.paper) errors.push(`mocks/${paper.id}.json gzip 後 ${size} 位元組，上限 ${MOCK_BUDGETS.paper}`);
    files.set(`mocks/${paper.id}.json`, doc);
  }
  files.set('mocks/index.json', { count: list.length, papers: list });
  const indexSize = gzipSync(Buffer.from(JSON.stringify(list), 'utf8'), { level: 9 }).length;
  if (indexSize > MOCK_BUDGETS.index) errors.push(`mocks/index.json gzip 後 ${indexSize} 位元組，上限 ${MOCK_BUDGETS.index}`);
  if (errors.length > 0) throw new MocksDataError(`模擬卷有 ${errors.length} 個問題：\n  ${errors.slice(0, 40).join('\n  ')}`);
  return { files, assets, used, warnings, count: list.length, inputs: [MOCKS_DATA_SCRIPT, MOCK_RULES_SCRIPT, ...lib.inputs, ...assets.values()] };
}
