// @ts-check
/**
 * 資料管線直接用 packages/shared/src/foundation 的 TypeScript（代號規則、產生器用到哪張資料表、英文代碼對照），不另外抄一份。
 * Node 22.18 起可以直接執行 .ts（只去掉型別）；共用套件的 import 沒寫副檔名，所以補一個只處理「相對路徑、沒有副檔名」的解析，
 * 載完就取消，不影響其他模組。
 */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FOUNDATION_SRC = path.join(HERE, '..', '..', '..', '..', 'packages', 'shared', 'src', 'foundation');

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && path.extname(specifier) === '' && context.parentURL?.startsWith('file:')) {
      for (const tail of ['.ts', '/index.ts']) {
        const file = new URL(`${specifier}${tail}`, context.parentURL);
        if (existsSync(file)) return { url: file.href, format: 'module-typescript', shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
});
/** 共用套件的 .ts 直接載入；路徑用變數，tsc 不檢查副檔名。 @param {string} file */
const load = (file) => import(new URL(`../../../../packages/shared/src/${file}`, import.meta.url).href);
/** @type {typeof import('../../../../packages/shared/src/foundation/engine/links')} */
export const links = await load('foundation/engine/links.ts');
/** @type {typeof import('../../../../packages/shared/src/foundation/units')} */
export const units = await load('foundation/units.ts');

/** 一科的產生器：[能力, 家族, 資料表]。沒有產生器的學科是空的。 @type {Record<string, { skill: string, family: string, table?: string }[]>} */
export const families = {};
for (const subject of ['en', 'zh', 'math', 'phy', 'chem', 'bio', 'earth', 'his', 'geo', 'civ', 'common']) {
  const file = path.join(FOUNDATION_SRC, 'gen', subject, 'index.ts');
  const mod = existsSync(file) ? await import(new URL(`file://${file}`).href) : { GENERATORS: [] };
  families[subject] = mod.GENERATORS.map((/** @type {{ skill: string, family: string, table?: string }} */ g) => ({ skill: g.skill, family: g.family, ...(g.table ? { table: g.table } : {}) }));
}
hooks.deregister();
