#!/usr/bin/env node
// @ts-check
/**
 * 把本站寫的單字例句併進 public/data/vocab/L{1..6}.json（npm run build:data 的第二步，接在 build-data.mjs 後面）。
 *
 *   node scripts/build-vocab-site-examples.mjs      （先跑過 build-data.mjs）
 *
 * 本站例句存在 data/vocab/lexicon.json 的 site_examples 欄位（由 data/vocab/patches.json 套上去，見 tools/patch_vocab.py），
 * 和 Tatoeba 的 examples 分開：build-data.mjs 的 example() 要求每一句都有 Tatoeba 的作者、授權與連結，本站例句沒有這些，
 * 也不能冒用。併進去的句子帶 site: true，前端據此標「本站例句（AI 撰寫）」，不印 Tatoeba 編號、不加連結。
 *
 * 本站例句排在 Tatoeba 例句前面：兩種都有的字，是因為原本的第一句不適合當範例才另外寫的。
 * 可以重跑：已經併過的 site 例句會先拿掉再放。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readVocabLevels, vocabPrintableCoverage } from './font-coverage.mjs';
import { vocabForms, withSiteExamples } from './lib/vocab-site-examples.mjs';

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(WEB_DIR, 'public', 'data');
const LEXICON = path.resolve(WEB_DIR, '..', '..', 'data', 'vocab', 'lexicon.json');

/** @param {string} file @returns {any} */
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

const lexicon = readJson(LEXICON);
const forms = vocabForms(lexicon);
const meta = readJson(path.join(DATA, 'meta.json'));
let id = 0;
/** @type {Map<string, import('./lib/vocab-site-examples.mjs').SiteExample[]>} */
const byEntry = new Map();
for (const e of lexicon) {
  if (!e.site_examples) continue;
  byEntry.set(e.entry_id, e.site_examples.map((/** @type {{ en: string, zh: string }} */ x) => ({ ...x, id: (id += 1) })));
}
let entries = 0;
for (const level of [1, 2, 3, 4, 5, 6]) {
  const rel = `vocab/L${level}.json`;
  const file = path.join(DATA, rel);
  const body = readJson(file);
  body.entries = body.entries.map((/** @type {any} */ e) => {
    const own = byEntry.get(e.id);
    if (!own) return e;
    entries += 1;
    return withSiteExamples(e, own, forms);
  });
  const buf = Buffer.from(JSON.stringify(body));
  writeFileSync(file, buf);
  meta.files[rel] = { bytes: buf.length, gzip_bytes: gzipSync(buf, { level: 9 }).length };
}
if (entries !== byEntry.size) {
  console.error(`[build-data] 有 ${byEntry.size - entries} 個條目的本站例句對不到 public/data 的條目`);
  process.exit(1);
}
// 講義 PDF 的字型是子集：build-data.mjs 檢查字型時還沒有這些句子，這裡再查一次（缺字的例句講義不採用，只警告）。
for (const w of vocabPrintableCoverage(readVocabLevels(path.join(DATA, 'vocab'))).warnings) console.warn(`[build-data] 注意：${w}`);
writeFileSync(path.join(DATA, 'meta.json'), JSON.stringify(meta));
console.log(`[build-data] 單字例句：併入本站例句 ${id} 句（${entries} 個字）`);
