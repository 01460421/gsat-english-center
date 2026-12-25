/**
 * 讀 data/foundation/ 的檔案（docs/design/foundation.md §14.1 的目錄）。tools/validate_foundation.mjs 與
 * foundation.data.test.ts 共用；只讀檔，不檢查內容。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lessonSha, tableSha } from './foundation-sha.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIR = path.join(ROOT, 'data', 'foundation');

/** @param {string} file @returns {any} */
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
/** @param {string} dir */
const jsons = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []);

export function readFoundation() {
  // 固定順序：英文第一，其餘照 ids.ts 的 FOUNDATION_SUBJECTS。
  const order = ['en', 'zh', 'math', 'phy', 'chem', 'bio', 'earth', 'his', 'geo', 'civ', 'common'];
  const subjects = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return {
    links: read(path.join(DIR, 'unit-links.json')),
    lock: read(path.join(ROOT, 'packages/shared/src/foundation/gen/lock.json')),
    subjects: subjects.map((subject) => {
      const at = path.join(DIR, subject);
      return {
        subject,
        map: read(path.join(at, 'skills.json')),
        lessons: jsons(path.join(at, 'lessons')).map((f) => ({ file: f, lesson: read(path.join(at, 'lessons', f)) })),
        tables: Object.fromEntries(jsons(path.join(at, 'tables')).map((f) => [f.slice(0, -5), read(path.join(at, 'tables', f))])),
        /** @param {string} src */
        hasFigure: (src) => /^figures\/[a-z0-9/_-]+\.svg$/.test(src) && existsSync(path.join(at, src)),
        /** @param {any} lesson */
        lessonSha: (lesson) => lessonSha(lesson, (src) => (existsSync(path.join(at, src)) ? readFileSync(path.join(at, src), 'utf8') : null)),
        tableSha,
      };
    }),
  };
}

/** KaTeX 排得出來回 null，否則回錯誤訊息。同一個算式只排一次。 */
export function mathRenderer() {
  const katex = createRequire(path.join(ROOT, 'apps/web/package.json'))('katex');
  /** @type {Map<string, string | null>} */
  const seen = new Map();
  /** @param {string} tex @returns {string | null} */
  return (tex) => {
    if (!seen.has(tex)) {
      try {
        katex.renderToString(tex, { throwOnError: true, strict: 'ignore' });
        seen.set(tex, null);
      } catch (e) {
        seen.set(tex, e instanceof Error ? e.message : String(e));
      }
    }
    return seen.get(tex) ?? null;
  };
}
/** 各科單元清單（data/subjects/）；那個目錄還沒合併進來時是 null。 @returns {Record<string, string[]> | null} */
export function readUnitLists() {
  const dir = path.join(ROOT, 'data', 'subjects');
  if (!existsSync(dir)) return null;
  return Object.fromEntries(
    readdirSync(dir)
      .filter((s) => existsSync(path.join(dir, s, 'units.json')))
      .map((s) => [s, read(path.join(dir, s, 'units.json')).units.map((/** @type {{ code: string }} */ u) => u.code)]),
  );
}
