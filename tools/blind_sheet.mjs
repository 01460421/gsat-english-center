#!/usr/bin/env node
/**
 * 第二次獨立盲解用的題目卷：題號換成看不出難度級別的代號，順序打散，圖檔另存成代號檔名。
 *   node tools/blind_sheet.mjs sheet   {科目} {單元} {輸出資料夾}
 *   node tools/blind_sheet.mjs compare {科目} {單元} {作答.json}   作答：{"代號": 答案}
 * 比對時換回原題號，再交給 validate_subject_content.mjs --compare，計分規則只有一份。
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [mode, subject, unit, target] = process.argv.slice(2);
if (!['sheet', 'compare'].includes(mode) || !target) { console.error('用法見檔頭說明'); process.exit(2); }
const base = path.join(HERE, '..', 'data', 'subjects', subject);
const bank = JSON.parse(readFileSync(path.join(base, 'bank-src', `${unit}.json`), 'utf8'));
const code = (s) => 'q' + createHash('sha256').update(`${subject}/${unit}/${s}`).digest('hex').slice(0, 8);
const realKey = (g, i) => `${g.key}#${i.no}`;

if (mode === 'sheet') {
  mkdirSync(target, { recursive: true });
  const out = [`# 盲解卷 ${subject}/${unit}`, '每題寫答案、把握程度與疑點，存成 {"代號": 答案}。'];
  for (const g of [...bank.groups].sort((a, b) => (code(a.key) < code(b.key) ? -1 : 1))) {
    out.push('', `## 題組 ${code(g.key)}`);
    if (g.stem) out.push(g.stem);
    for (const t of g.tables ?? []) out.push('```json', JSON.stringify(t), '```');
    (g.figures ?? []).forEach((f, n) => {
      const name = `${code(g.key)}-${n + 1}${path.extname(f.src)}`;
      copyFileSync(path.join(base, f.src), path.join(target, name));
      out.push(`圖 ${name}（${f.alt}）`);
    });
    for (const i of g.items) {
      out.push('', `### ${code(realKey(g, i))}〔${i.type}〕`, i.stem);
      for (const [k, v] of Object.entries(i.options ?? {})) out.push(`(${k}) ${v}`);
      if (i.fill) out.push(`作答格式 ${i.fill.template}`);
    }
  }
  writeFileSync(path.join(target, 'sheet.md'), out.join('\n') + '\n');
  console.log(`${path.join(target, 'sheet.md')}：${bank.groups.reduce((n, g) => n + g.items.length, 0)} 題`);
} else {
  const mine = JSON.parse(readFileSync(target, 'utf8'));
  const known = new Map(bank.groups.flatMap((g) => g.items.map((i) => [code(realKey(g, i)), realKey(g, i)])));
  const unknown = Object.keys(mine).filter((k) => !known.has(k));
  if (unknown.length) { console.error(`沒有這些代號：${unknown.join('、')}`); process.exit(1); }
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'blind-')), 'answers.json');
  writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(mine).map(([k, v]) => [known.get(k), v]))));
  const r = spawnSync(process.execPath, [path.join(HERE, 'validate_subject_content.mjs'), '--compare', subject, unit, file], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
