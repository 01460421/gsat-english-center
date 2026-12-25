// @ts-check
/**
 * 資料管線直接用 packages/shared 的家教規則（tutor-items.ts）：批改、提示洩漏、代號只有一份，這裡不另外抄。
 * Node 22.18 起可以直接執行 .ts（只去掉型別）；共用套件的 import 沒寫副檔名，所以補一個只處理「相對路徑、沒有副檔名」的解析。
 */
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ITEMS = path.join(HERE, '..', '..', '..', '..', 'packages', 'shared', 'src', 'tutor-items.ts');
/** tutor-items.ts 批改時用的短答規則。 */
const ANSWER = path.join(path.dirname(ITEMS), 'answer.ts');

/** 算進資料版本：規則改了，輸出就可能改變。 */
export const SHARED_RULES_INPUTS = [fileURLToPath(import.meta.url), ITEMS, ANSWER].filter((f) => existsSync(f));

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && path.extname(specifier) === '' && context.parentURL?.startsWith('file:')) {
      const file = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(file)) return { url: file.href, format: 'module-typescript', shortCircuit: true };
    }
    return next(specifier, context);
  },
});
export const rules = await import('../../../../packages/shared/src/tutor-items.ts');
hooks.deregister();
