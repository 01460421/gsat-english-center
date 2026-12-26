// @ts-check
/**
 * 各科模擬卷的讀檔、雜湊與結構檢查（docs/design/subject-mocks.md §4）。建置（mocks-data.mjs）與 tools/subject_mock.mjs 共用。
 * 只用 Node 內建模組；要 KaTeX 的新題格式檢查在 tools/subject_mock.mjs。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupSha, solvedGroups } from './units-data.mjs';

export const MOCK_RULES_SCRIPT = fileURLToPath(import.meta.url);
export const MOCK_SUBJECTS = /** @type {const} */ (['ma', 'mb', 'mj', 'my', 'ph', 'ch', 'bi', 'ns', 'so', 'zh']);
/** 新題每一題至少要有幾次獨立作答一致。 */
export const NEW_SOLVES = 2;
const MIX_TOLERANCE = 0.08;
/** 單選答案最多連續幾題相同。 */
const SAME_ANSWER_MAX = 3;
const LETTER = /** @type {Record<string, string>} */ ({ single: 'S', multi: 'M', fill: 'F', short: 's', constructed: 'C' });
export const PARTS = /** @type {const} */ (['q', 'a']);

/** @typedef {any} Json */
/** @typedef {{ src: string, isNew: boolean, home: string, unit: string | null, key: string, raw: Json, solved: boolean, sha: string, figText: (src: string) => string }} MockGroup */
/** @typedef {{ id: string, subject: string, file: string, raw: Json, fresh: Json | null, run: Json | null, dir: string, problems: string[] }} MockPaper */

/** @param {unknown} v @returns {Json[]} */
const arr = (v) => (Array.isArray(v) ? v : []);
/** @param {string} s */
const sha = (s) => createHash('sha256').update(s).digest('hex');
/** @param {number[]} v */
const sum = (v) => v.reduce((a, b) => a + b, 0);
/** @param {readonly string[]} v */
const ascii = (v) => [...v].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** 題型的字母。 @param {Json} item */
export const letterOf = (item) => LETTER[item.type] ?? '?';
/** 題組形狀：字母照 ASCII 排（C F M S s）。 @param {Json} g */
export const shapeOf = (g) => ascii(arr(g.items).map(letterOf)).join('');
/** `CMS|CMM` 裡有沒有這個形狀。 @param {string} pattern @param {string} shape */
export const allows = (pattern, shape) => pattern.split('|').includes(shape);
/** 難度：0 易、1 中、2 難。 @param {number} p */
export const bandOf = (p) => (p >= 0.6 ? 0 : p >= 0.3 ? 1 : 2);
/** 自動批改的題。 @param {Json} item */
export const isAuto = (item) => item.type !== 'constructed';

/** 模擬卷用的題組雜湊：現有的 groupSha 加上每題的單元、本站解答與自評項目。 @param {Json} g @param {(src: string) => string} figText */
export const mockGroupSha = (g, figText) => sha(JSON.stringify([groupSha(g, figText), arr(g.items).map((i) => [i.unit ?? null, i.model_answer ?? null, i.self_check ?? null])]));

/** 卷子（不含 status）加上每個題組目前的雜湊。題目、配分、答案或自評項目改過就不同。 @param {MockPaper} p @param {readonly MockGroup[]} groups */
export function paperSha(p, groups) {
  const { status: _, ...rest } = p.raw;
  return sha(JSON.stringify([rest, groups.map((g) => g.sha)]));
}
/** 印出來的全部內容（多了解法、選項說明與表格圖檔）：改了就要重印 PDF，但不必重新試做。 @param {MockPaper} p @param {readonly MockGroup[]} groups */
export const printSha = (p, groups) => sha(JSON.stringify([paperSha(p, groups), groups.map((g) => arr(g.raw.items).map((i) => [i.steps ?? null, i.option_notes ?? null, i.mistake ?? null]))]));

/** @param {string} tex */
const looseRows = (tex) => tex.replace(/\\begin\{([bpvBV]?matrix)\}[\s\S]*?\\end\{\1\}/g, (m) => (/\\frac/.test(m) ? m.replace(/\\\\(?!\[)/g, '\\\\[0.4em]') : m));
const TYPE_NOTE = /（(?:([^（）]*)；)?(?:單選|多選|選填|非選擇)題?(?:，\s*\d+\s*分)?）\s*$/;
const FIG_NO = /** @type {Record<string, number>} */ ({ 一: 1, 二: 2, 三: 3, 四: 4 });
/**
 * 題組放進整份卷時的文字（建置、盲解卷、PDF 檢查用同一份；資料檔不改，作答紀錄才對得起來）：
 *   - 題目結尾的「（非選擇題，6 分）」拿掉：題型與配分已經寫在題號旁
 *   - 「第 2 題」說的是題組裡的第 2 小題，和卷子的題號會混：改成「本題組第 2 小題」（表格裡只寫「第 2 小題」）
 *   - 「圖一」：有兩張以上時改成和圖上面一樣的「圖 1」，只有一張時寫「下圖」（解法裡寫「圖」）
 *   - 公式和中文之間補空格；矩陣裡有分數時拉開行距，不然上下兩列的分數會黏在一起
 * @param {Json} g @returns {Json}
 */
export function paperGroup(g) {
  const count = arr(g.items).length;
  const figures = arr(g.figures).length;
  /** @param {string} text @param {string} key @param {boolean} cell */
  const fix = (text, key, cell) => {
    let t = text;
    if (key === 'stem') t = t.replace(TYPE_NOTE, (_, keep) => (keep ? `（${keep}）` : ''));
    if (count > 1) t = t.replace(/第\s*(\d)\s*題/g, (all, n) => (Number(n) >= 1 && Number(n) <= count ? `${cell ? '' : '本題組'}第 ${n} 小題` : all));
    if (figures > 0) t = t.replace(/圖([一二三四])(?=(\p{Script=Han})?)/gu, (_, n, next) => (figures > 1 ? `圖 ${FIG_NO[n]}${next ? ' ' : ''}` : key === 'stem' ? '下圖' : '圖'));
    return t
      .split(/(\$\$[^$]+\$\$|\$[^$]+\$)/)
      .map((part, i, all) => (i % 2 === 1 ? looseRows(part) : part.replace(/^(?=\p{Script=Han})/u, i > 0 ? ' ' : '').replace(/(?<=\p{Script=Han})$/u, i < all.length - 1 ? ' ' : '')))
      .join('');
  };
  /** @param {Json} v @param {string} key @param {boolean} cell @returns {Json} */
  const walk = (v, key, cell) => {
    if (typeof v === 'string') return key === 'src' || key === 'key' || key === 'unit' ? v : fix(v, key, cell);
    if (Array.isArray(v)) return v.map((x) => walk(x, key, cell));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'accepted' || k === 'fill' || k === 'answer' || k === 'skills' ? x : walk(x, k, cell || k === 'tables')]));
    return v;
  };
  return walk(g, '', false);
}

/** PDF 的 Subject 欄位（tools/build_mock_pdf.mjs 寫的）：`paper={卷} part={q|a} paper_sha=… print_sha=…`。 @param {string} file @returns {Record<string, string> | null} */
export function pdfStamp(file) {
  if (!existsSync(file)) return null;
  const all = [...readFileSync(file).toString('latin1').matchAll(/\/Subject \((paper=[^)]*)\)/g)];
  const last = all.at(-1)?.[1];
  return last ? Object.fromEntries(last.split(' ').map((x) => x.split('='))) : {};
}
/** @param {string} dir @param {string} id @param {string} part */
export const pdfFile = (dir, id, part) => path.join(dir, 'mocks', 'pdf', `${id}-${part}.pdf`);

/** 讀題庫、單元清單與卷子；同一個檔只讀一次。 */
export class MockLibrary {
  /** @param {string} subjectsDir */
  constructor(subjectsDir) {
    this.root = subjectsDir;
    /** @type {Set<string>} */
    this.inputs = new Set();
    /** @type {Map<string, { bank: Json, groups: Map<string, Json>, solved: Set<string> } | null>} */
    this.units = new Map();
    const file = path.join(subjectsDir, 'mock-blueprints.json');
    this.blueprints = existsSync(file) ? this.read(file) : null;
    if (this.blueprints && this.blueprints.schema !== 'gsat-mock-blueprints/v1') throw new Error('mock-blueprints.json 的 schema 不對');
  }
  /** @param {string} file @returns {Json} */
  read(file) {
    this.inputs.add(file);
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      // 不接錯誤原文：裡面會有檔案內容的片段。
      throw new Error(`${path.relative(this.root, file)} 不是正確的 JSON`);
    }
  }
  /** @param {string} subject */
  figText(subject) {
    return (/** @type {string} */ src) => {
      const file = path.join(this.root, subject, String(src));
      return existsSync(file) ? readFileSync(file, 'utf8') : '';
    };
  }
  /** 這一科可以用的單元，含和別科共用的：`科/單元` → 名稱。 @param {string} subject @returns {Map<string, string>} */
  unitNames(subject) {
    const list = this.read(path.join(this.root, subject, 'units.json'));
    const out = new Map(list.units.map((/** @type {Json} */ u) => [`${subject}/${u.code}`, u.name]));
    for (const [home, codes] of Object.entries(list.shared_from ?? {})) {
      const names = new Map(this.read(path.join(this.root, home, 'units.json')).units.map((/** @type {Json} */ u) => [u.code, u.name]));
      for (const c of /** @type {string[]} */ (codes)) out.set(`${home}/${c}`, names.get(c) ?? c);
    }
    return out;
  }
  /** 單元題庫與有重解紀錄的題組。 @param {string} home @param {string} unit */
  bank(home, unit) {
    const ref = `${home}/${unit}`;
    const known = this.units.get(ref);
    if (known !== undefined) return known;
    const file = path.join(this.root, home, 'bank-src', `${unit}.json`);
    const runFile = path.join(this.root, home, 'runs', `${unit}.json`);
    const bank = existsSync(file) ? this.read(file) : null;
    const run = bank && existsSync(runFile) ? this.read(runFile) : null;
    const out = bank && {
      bank,
      groups: new Map(arr(bank.groups).map((g) => [String(g.key), g])),
      solved: new Set(run ? solvedGroups(run, bank, this.figText(home)) : []),
    };
    this.units.set(ref, out);
    return out;
  }
  /** 全部的卷子，照科目與編號。 @returns {MockPaper[]} */
  papers() {
    /** @type {MockPaper[]} */
    const out = [];
    for (const subject of MOCK_SUBJECTS) {
      const dir = path.join(this.root, subject);
      const mocks = path.join(dir, 'mocks');
      if (!existsSync(mocks)) continue;
      for (const name of readdirSync(mocks).filter((f) => f.endsWith('.json')).sort()) out.push(this.paper(subject, name.slice(0, -5)));
    }
    return out;
  }
  /** @param {string} subject @param {string} id @returns {MockPaper} */
  paper(subject, id) {
    const dir = path.join(this.root, subject);
    const file = path.join(dir, 'mocks', `${id}.json`);
    /** @type {string[]} */
    const problems = [];
    const tryRead = (/** @type {string} */ f) => {
      if (!existsSync(f)) return null;
      try {
        return this.read(f);
      } catch (err) {
        problems.push(err instanceof Error ? err.message : String(err));
        return null;
      }
    };
    return { id, subject, dir, file, raw: tryRead(file) ?? {}, fresh: tryRead(path.join(dir, 'mocks', 'new', `${id}.json`)), run: tryRead(path.join(dir, 'mocks', 'runs', `${id}.json`)), problems };
  }
  /** 卷子裡的一個 src。找不到回 null。 @param {MockPaper} p @param {string} src @returns {MockGroup | null} */
  group(p, src) {
    const fresh = /^new\.([a-z0-9_]+)$/.exec(src);
    if (fresh) {
      const raw = arr(p.fresh?.groups).find((g) => g.key === fresh[1]);
      if (!raw) return null;
      const figText = this.figText(p.subject);
      return { src, isNew: true, home: p.subject, unit: null, key: String(fresh[1]), raw, solved: false, sha: mockGroupSha(raw, figText), figText };
    }
    const m = /^([a-z]{2})\/([a-z][a-z0-9_]*)\.([a-z0-9_]+)$/.exec(src);
    const bank = m && this.bank(String(m[1]), String(m[2]));
    const raw = bank?.groups.get(String(m?.[3]));
    if (!m || !bank || !raw) return null;
    const figText = this.figText(String(m[1]));
    return { src, isNew: false, home: String(m[1]), unit: `${m[1]}/${m[2]}`, key: String(m[3]), raw, solved: bank.solved.has(String(m[3])), sha: mockGroupSha(raw, figText), figText };
  }
  /** 一份卷子的全部題組，照順序；找不到的略過（檢查會另外報）。 @param {MockPaper} p */
  groupsOf(p) {
    return arr(p.raw.sections).flatMap((s) => arr(s.groups).flatMap((g) => this.group(p, String(g.src)) ?? []));
  }
}

/** 一個單元最多能放幾分。 @param {Json} bp @param {string} unit */
export function unitCap(bp, unit) {
  const biggest = Math.max(...bp.sections.flatMap((/** @type {Json} */ s) => /** @type {number[]} */ (Object.values(s.item_points).flat())));
  const room = Math.max(bp.full_score * 0.05, biggest);
  const [, avg, max] = bp.units[unit] ?? [0, 0, 0];
  return max === 0 ? room : Math.max(max, avg + room);
}
/** 每份卷都要出現的單元：平均占滿分 5% 以上。 @param {Json} bp */
export const requiredUnits = (bp) => Object.entries(bp.units).filter(([, v]) => (/** @type {number[]} */ (v)[1] ?? 0) >= bp.full_score * 0.05).map(([k]) => k);

/** 題幹去空白；共用題文算在內。題幹太短（「下列敘述何者正確？」）時連選項一起比。 @param {Json} g @param {Json} i */
function stemKey(g, i) {
  const s = `${g.stem ?? ''}${i.stem ?? ''}`.replace(/\s+/g, '');
  return s.length < 30 ? `${s}|${JSON.stringify(i.options ?? '').replace(/\s+/g, '')}` : s;
}

/** 新題的每一題有幾次獨立作答一致（雜湊相符的才算）。 @param {MockPaper} p @param {MockGroup} g @returns {Record<string, number>} */
export function newSolves(p, g) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const r of p.run?.schema === 'gsat-mock-run/v1' ? arr(p.run.records) : []) {
    if (r.group !== g.key || r.gate !== 'solve' || r.independent !== true || r.result !== 'agree' || r.input_sha !== g.sha) continue;
    for (const [no, n] of Object.entries(r.independent_agree ?? {})) out[no] = (out[no] ?? 0) + Number(n);
  }
  return out;
}

/** @param {Json} spec @param {readonly MockGroup[]} groups @param {string} at @param {(m: string) => void} err */
function checkShapes(spec, groups, at, err) {
  const left = groups.map((g) => shapeOf(g.raw));
  for (const [pattern, n] of Object.entries(spec)) {
    const hit = left.filter((s) => allows(pattern, s)).length;
    if (hit !== n) err(`${at}：${pattern} 要 ${n} 組，現在 ${hit} 組`);
  }
  const other = left.filter((s) => !Object.keys(spec).some((p) => allows(p, s)));
  if (other.length > 0) err(`${at}：多出不在藍圖的題組形狀 ${other.join('、')}`);
}

/**
 * 一份卷子自己的檢查（§4.6 的 1、2、3、4、5、7；6 在 tools/subject_mock.mjs）。
 * @param {MockLibrary} lib @param {MockPaper} p
 */
export function checkPaper(lib, p) {
  /** @type {string[]} */
  const errors = [...p.problems];
  /** @type {string[]} */
  const warns = [];
  const err = (/** @type {string} */ m) => void errors.push(m);
  const raw = p.raw;
  const ready = raw.status === 'ready';
  /** 草稿只提醒的項目。 */
  const later = (/** @type {string} */ m) => void (ready ? errors : warns).push(m);
  const bp = lib.blueprints?.subjects?.[p.subject];
  if (!bp) return { errors: [...errors, `mock-blueprints.json 沒有 ${p.subject}`], warns, groups: [], units: new Map() };
  if (raw.schema !== 'gsat-mock-paper/v1') err('schema 不對');
  if (raw.id !== p.id || raw.subject !== p.subject || raw.id !== `${raw.subject}-${raw.no}`) err('id、subject、no 和檔名對不上');
  if (!Number.isInteger(raw.version) || raw.version < 1) err('version 要是 1 以上的整數');
  if (raw.status !== 'draft' && raw.status !== 'ready') err('status 只能是 draft 或 ready');
  if (typeof raw.title !== 'string' || raw.title.trim() === '') err('沒有 title');
  if (raw.time_minutes !== bp.time_minutes || raw.full_score !== bp.full_score) err(`時間或滿分和藍圖不同（要 ${bp.time_minutes} 分鐘、${bp.full_score} 分）`);
  if (!(raw.reference === null || raw.reference === 'elements' || (Array.isArray(raw.reference) && raw.reference.every((/** @type {unknown} */ x) => typeof x === 'string')))) err('reference 只能是 null、"elements" 或字串陣列');
  if (!Array.isArray(raw.notes) || raw.notes.some((/** @type {unknown} */ x) => typeof x !== 'string')) err('notes 要是字串陣列');
  if (p.fresh && (p.fresh.schema !== 'gsat-mock-src/v1' || p.fresh.paper !== p.id)) err('新題檔的 schema 或 paper 不對');
  if (p.run && (p.run.schema !== 'gsat-mock-run/v1' || p.run.paper !== p.id)) err('紀錄檔的 schema 或 paper 不對');

  const names = lib.unitNames(p.subject);
  /** @type {Map<string, number>} */
  const units = new Map();
  /** @type {MockGroup[]} */
  const all = [];
  const seen = new Set();
  const stems = new Map();
  /** @type {{ at: string, answer: string }[]} */
  const singles = [];
  /** @type {[number, number, number]} */
  const mix = [0, 0, 0];
  const sections = arr(raw.sections);
  if (sections.map((s) => s.id).join() !== bp.sections.map((/** @type {Json} */ s) => s.id).join()) err(`大題要是 ${bp.sections.map((/** @type {Json} */ s) => s.id).join('、')}`);
  for (const s of sections) {
    const spec = bp.sections.find((/** @type {Json} */ x) => x.id === s.id);
    if (!spec) continue;
    if (typeof s.title !== 'string' || !s.title.trim() || typeof s.instructions !== 'string' || !s.instructions.trim()) err(`${s.id}：沒有 title 或 instructions`);
    /** @type {MockGroup[]} */
    const groups = [];
    /** @type {{ letter: string, points: number }[]} */
    const items = [];
    for (const e of arr(s.groups)) {
      const at = `${s.id} ${e.src}`;
      const g = lib.group(p, String(e.src));
      if (!g) {
        err(`${at}：找不到這個題組`);
        continue;
      }
      if (seen.has(g.src)) err(`${at}：同一份卷出現兩次`);
      seen.add(g.src);
      groups.push(g);
      all.push(g);
      if (g.isNew) {
        const solves = newSolves(p, g);
        const few = arr(g.raw.items).filter((i) => (solves[String(i.no)] ?? 0) < NEW_SOLVES).map((i) => i.no);
        if (few.length > 0) later(`${at}：第 ${few.join('、')} 小題不到 ${NEW_SOLVES} 次獨立作答一致（或題目改過、紀錄失效）`);
      } else if (!g.solved) later(`${at}：題庫裡沒有有效的重解紀錄，不能用`);
      const list = arr(g.raw.items);
      const points = arr(e.points);
      if (points.length !== list.length || points.some((n) => !Number.isInteger(n) || n < 1)) {
        err(`${at}：points 要剛好 ${list.length} 個正整數`);
        continue;
      }
      const self = e.self_points ?? {};
      const built = list.filter((i) => i.type === 'constructed');
      for (const k of Object.keys(self)) if (!built.some((i) => String(i.no) === k)) err(`${at}：self_points 的 ${k} 不是非選擇題`);
      list.forEach((i, n) => {
        const unit = g.unit ?? String(i.unit ?? '');
        const value = Number(points[n]);
        items.push({ letter: letterOf(i), points: value });
        if (!names.has(unit)) err(`${at}#${i.no}：單元 ${unit || '（沒寫）'} 不屬於這一科`);
        units.set(unit, (units.get(unit) ?? 0) + value);
        const key = stemKey(g.raw, i);
        if (stems.has(key)) err(`${at}#${i.no}：題幹和 ${stems.get(key)} 相同`);
        stems.set(key, `${g.src}#${i.no}`);
        if (i.type === 'constructed') {
          const v = self[String(i.no)];
          if (!Array.isArray(v) || v.length !== arr(i.self_check).length || v.some((x) => !Number.isInteger(x) || x < 0) || sum(v) !== value) err(`${at}#${i.no}：self_points 要有 ${arr(i.self_check).length} 個整數，加起來是 ${value} 分`);
        } else mix[bandOf(Number(i.est_p))] = Number(mix[bandOf(Number(i.est_p))]) + 1;
        if (i.type === 'multi' && Object.keys(i.options ?? {}).length !== 5) err(`${at}#${i.no}：多選要剛好 5 個選項（卷首的給分說明是照 5 個寫的）`);
        if (i.type === 'single') singles.push({ at: `${g.src}#${i.no}`, answer: String(i.answer) });
      });
    }
    checkShapes(spec.bank, groups.filter((g) => !g.isNew), `${s.id} 題庫題組`, err);
    const fresh = groups.filter((g) => g.isNew);
    if (spec.new.groups !== undefined) {
      const list = fresh.flatMap((g) => arr(g.raw.items));
      const sizes = fresh.map((g) => arr(g.raw.items).length).sort((a, b) => a - b);
      if (fresh.length !== spec.new.groups || list.length !== spec.new.items) err(`${s.id} 新題：要 ${spec.new.groups} 組 ${spec.new.items} 題，現在 ${fresh.length} 組 ${list.length} 題`);
      else if (sizes.join() !== [...spec.new.sizes].sort((a, b) => a - b).join()) err(`${s.id} 新題：每組題數要是 ${spec.new.sizes.join('、')}，現在 ${sizes.join('、')}`);
      for (const [pattern, n] of Object.entries(spec.new.types)) {
        const hit = list.filter((i) => allows(pattern, letterOf(i))).length;
        if (hit !== n) err(`${s.id} 新題：${pattern} 要 ${n} 題，現在 ${hit} 題`);
      }
    } else checkShapes(spec.new, fresh, `${s.id} 新題`, err);
    for (const [pattern, want] of Object.entries(spec.item_points)) {
      const got = items.filter((i) => allows(pattern, i.letter)).map((i) => i.points).sort((a, b) => a - b);
      const list = [.../** @type {number[]} */ (want)].sort((a, b) => a - b);
      if (list.length === 1 ? got.some((n) => n !== list[0]) : got.join() !== list.join()) err(`${s.id}：${pattern} 的配分要是 ${list.length === 1 ? `每題 ${list[0]}` : list.join('、')}，現在 ${got.join('、')}`);
    }
    const total = sum(items.map((i) => i.points));
    if (s.points_total !== spec.points_total || total !== spec.points_total) err(`${s.id}：要 ${spec.points_total} 分，points_total 寫 ${s.points_total}，各題加起來 ${total}`);
  }
  const unused = arr(p.fresh?.groups).filter((g) => !seen.has(`new.${g.key}`)).map((g) => g.key);
  if (unused.length > 0) err(`新題檔有沒用到的題組 ${unused.join('、')}`);

  for (const u of requiredUnits(bp)) if (!units.get(u)) err(`缺單元 ${u}（${names.get(u) ?? ''}），五年平均占 5% 以上，每份都要有`);
  for (const [u, n] of units) if (n > unitCap(bp, u)) err(`單元 ${u} 有 ${n} 分，上限 ${unitCap(bp, u)} 分`);
  const autos = sum(mix);
  if (autos > 0) mix.forEach((n, k) => {
    if (Math.abs(n / autos - bp.mix[k]) > MIX_TOLERANCE + 1e-9) err(`難度比例：${['易', '中', '難'][k]} ${n}／${autos}（${(n / autos).toFixed(2)}），藍圖 ${bp.mix[k]}，差超過 ${MIX_TOLERANCE}`);
  });
  const figures = all.filter((g) => arr(g.raw.figures).length > 0).length;
  if (figures < bp.min_figures) err(`有圖的題組 ${figures} 個，至少 ${bp.min_figures} 個`);
  for (let n = SAME_ANSWER_MAX; n < singles.length; n += 1) {
    const run = singles.slice(n - SAME_ANSWER_MAX, n + 1);
    if (run.every((x) => x.answer === run[0]?.answer)) err(`單選答案連續 ${SAME_ANSWER_MAX + 1} 題都是 ${run[0]?.answer}：${run.map((x) => x.at).join('、')}`);
  }
  const now = paperSha(p, all);
  const sitting = p.run?.sitting;
  if (!sitting || sitting.independent !== true || sitting.result !== 'agree') later('沒有整份試做紀錄');
  else if (sitting.paper_sha !== now) later('整份試做之後題目或配分改過，要重新試做');
  const print = printSha(p, all);
  for (const part of PARTS) {
    const stamp = pdfStamp(pdfFile(p.dir, p.id, part));
    if (!stamp) later(`沒有 PDF（${part}）`);
    else if (stamp.paper !== p.id || stamp.part !== part || stamp.paper_sha !== now || stamp.print_sha !== print) later(`PDF（${part}）不是現在這一版，要重印`);
  }
  return { errors, warns, groups: all, units };
}

/**
 * 全部卷子：各自的檢查，加上跨卷、跨科的重複與「兩份合起來沒考到的單元」。
 * @param {MockLibrary} lib @param {readonly MockPaper[]} [papers]
 */
export function checkMocks(lib, papers = lib.papers()) {
  const out = new Map(papers.map((p) => [p.id, { paper: p, ...checkPaper(lib, p) }]));
  /** @type {Map<string, string>} */
  const used = new Map();
  /** @type {Map<string, string>} */
  const stems = new Map();
  for (const r of out.values()) for (const g of r.groups) {
    // 新題只在自己的卷子裡，代號會和別份相同。
    const other = g.isNew ? undefined : used.get(g.src);
    if (other !== undefined && other !== r.paper.id) {
      r.errors.push(`${g.src} 也用在 ${other}`);
      out.get(other)?.errors.push(`${g.src} 也用在 ${r.paper.id}`);
    }
    if (!g.isNew) used.set(g.src, other ?? r.paper.id);
    for (const i of arr(g.raw.items)) {
      const key = stemKey(g.raw, i);
      const at = stems.get(key);
      if (at !== undefined && !at.startsWith(`${r.paper.id} `) && other === undefined) r.errors.push(`${g.src}#${i.no}：題幹和 ${at} 相同`);
      if (at === undefined) stems.set(key, `${r.paper.id} ${g.src}#${i.no}`);
    }
  }
  /** @type {string[]} */
  const notes = [];
  for (const subject of new Set(papers.map((p) => p.subject))) {
    const mine = [...out.values()].filter((r) => r.paper.subject === subject);
    const bp = lib.blueprints?.subjects?.[subject];
    if (mine.length < 2 || !bp) continue;
    const missing = Object.keys(bp.units).filter((u) => mine.every((r) => !r.units.get(u)));
    if (missing.length > 0) notes.push(`${subject}：兩份都沒考到 ${missing.join('、')}`);
  }
  return { results: [...out.values()], notes };
}
