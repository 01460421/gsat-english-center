#!/usr/bin/env node
/**
 * 基礎能力內容的檢查（docs/foundation-writing-guide.md）。
 *
 *   node tools/validate_foundation.mjs [學科 [短名]]      格式、題數、公式、產生器（每級 1,000 個種子）
 *   node tools/validate_foundation.mjs --release [學科]   另外列出還不能發布的理由（沒人重做、有待確認）；有就失敗
 *   node tools/validate_foundation.mjs --blind 學科 短名  印出沒有答案的固定題，給重做的人
 *   node tools/validate_foundation.mjs --compare 學科 短名 答案.json   {"1":"B","2":"12","3":"C,A,B"}
 *   node tools/validate_foundation.mjs --sign 學科 [名稱…]   重做完、verification 填好之後，把現在的內容指紋寫進去；沒重做的不要跑
 *   node tools/validate_foundation.mjs --sample 學科 短名 [每級幾題]   印出產生器的題目，給人看
 *   node tools/validate_foundation.mjs --map              重寫 docs/design/foundation-map.md（改了 skills.json 之後）
 *   node tools/validate_foundation.mjs --lock [--unreleased]  重寫 gen/lock.json（加了版本之後才跑；--unreleased：還沒發布過，不用加版本）
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { registerHooks } from 'node:module';
import path from 'node:path';

// 共用套件的匯入不寫副檔名（打包工具的慣例）；這裡直接用 Node 執行 .ts，補上 .ts。
registerHooks({ resolve: (spec, ctx, next) => next(/^\.{1,2}\//.test(spec) && !/\.[a-z]+$/.test(spec) ? resolveTs(spec, ctx.parentURL) : spec, ctx) });
function resolveTs(spec, parent) {
  const file = new URL(`${spec}.ts`, parent);
  try {
    readFileSync(file);
    return file.href;
  } catch {
    return new URL(`${spec}/index.ts`, parent).href;
  }
}
const { ROOT, mathRenderer, readFoundation } = await import('../packages/shared/scripts/foundation-content.mjs');
const src = '../packages/shared/src/foundation';
const { ALL_GENERATORS } = await import(`${src}/gen/all.ts`);
const { checkSkillMap, checkSubject, fingerprint, officialAnswer, seedAt } = await import(`${src}/validate.ts`);
const { generate, generatorId } = await import(`${src}/generator.ts`);
const { gradeFoundation } = await import(`${src}/grade.ts`);
const { claimTex } = await import(`${src}/expr.ts`);

/** 能力表的可讀版：由 skills.json 與 unit-links.json 產生，不手改。 */
const MAP_DOC = path.join(ROOT, 'docs/design/foundation-map.md');
function mapDoc(content) {
  const name = new Map(content.subjects.flatMap((s) => s.map.groups.flatMap((g) => g.skills.map((k) => [k.id, k.name]))));
  const units = {};
  for (const [u, list] of Object.entries(content.links.links)) for (const k of list) (units[k] ??= []).push(u);
  const say = (list) => list.map((id) => `${name.get(id)} \`${id.slice(2)}\``).join('、') || '—';
  const src = { calc: '算', table: '抽', fixed: '固' };
  const out = ['# 基礎能力表', '', '> 由 `node tools/validate_foundation.mjs --map` 從 `data/foundation/*/skills.json` 與 `unit-links.json` 產生，**不要手改**。規則見 `foundation.md` §3。', '> 階段 1 國中打底、2 國中完成、3 高中必修，只給排序與老師看，學生畫面不顯示。題目：算＝程式計算、抽＝查證過的表、固＝固定題。', '', `共 ${name.size} 個能力，對應 ${Object.keys(content.links.links).length} 個單元。`];
  for (const s of content.subjects) {
    out.push('', `## ${s.map.name}（\`${s.subject}\`）`, '', '| 檢查路線 | 種類 | 站 | 都會時接到的單元 |', '|---|---|---|---|');
    for (const r of s.map.routes) out.push(`| ${r.name}${r.optional ? '（再找一塊）' : ''} | ${r.kind === 'ladder' ? '階梯' : '抽樣'} | ${r.stations.map((x) => name.get(x)).join(' → ')} | ${r.next_units.join('、')} |`);
    for (const g of s.map.groups) {
      out.push('', `**${g.name}**`, '', '| 代號 | 能力 | 階段 | 題目 | 一定要先會 | 建議先學 | 哪些單元用到 |', '|---|---|---|---|---|---|---|');
      for (const k of g.skills) out.push(`| \`${k.id}\` | ${k.name}${k.tracks ? `（數${k.tracks.map((t) => t.toUpperCase()).join('、')}）` : ''} | ${k.stage} | ${src[k.source]} | ${say(k.needs)} | ${say(k.after)} | ${(units[k.id] ?? []).join('、') || '（後面的能力會用到）'} |`);
    }
  }
  return `${out.join('\n')}\n`;
}

const argv = process.argv.slice(2);
// 旗標可以放在任何位置，不能被當成學科。
const unreleased = argv.includes('--unreleased');
const args = argv.filter((a) => a !== '--unreleased');
const mode = args[0]?.startsWith('--') ? args.shift() : '--check';
const [subject, slug, extra] = args;
const content = readFoundation();
const die = (m) => { console.error(m); process.exit(2); };
if (subject && !content.subjects.some((s) => s.subject === subject)) die(`沒有學科 ${subject}`);
const mine = content.subjects.filter((s) => !subject || s.subject === subject);
const specsOf = (s) => ALL_GENERATORS[s.subject] ?? [];

if (mode === '--check' || mode === '--release') {
  const math = mathRenderer();
  const errors = checkSkillMap(content.subjects.map((s) => s.map), content.links);
  const blockers = [];
  const known = new Set(content.subjects.flatMap((s) => s.map.groups.flatMap((g) => g.skills.map((k) => k.id))));
  if (!subject && (!existsSync(MAP_DOC) || readFileSync(MAP_DOC, 'utf8') !== mapDoc(content))) errors.push('docs/design/foundation-map.md 不是最新的，跑 --map');
  for (const s of mine) {
    const r = checkSubject(s, specsOf(s), { math, seeds: 1000, mathSeeds: 200, lock: content.lock, known, ...(slug && { only: `f.${s.subject}.${slug}` }) });
    errors.push(...r.errors);
    blockers.push(...r.blockers);
    const total = s.map.groups.reduce((n, g) => n + g.skills.length, 0);
    console.log(`${s.map.name}（${s.subject}）：能力 ${total} 個，還沒寫 ${r.missing.length} 個；產生器 ${r.generators} 個家族`);
    if (slug && r.missing.length) errors.push(`f.${s.subject}.${slug} 還沒寫`);
  }
  for (const e of errors.slice(0, 60)) console.log(`  ✗ ${e}`);
  if (errors.length > 60) console.log(`  …還有 ${errors.length - 60} 個`);
  for (const b of blockers) console.log(`  ! 還不能發布 ${b}`);
  console.log(errors.length ? `${errors.length} 個問題` : '格式與計算都通過');
  process.exit(errors.length || (mode === '--release' && blockers.length) ? 1 : 0);
}
if (mode === '--sign') {
  // 名稱是短課或資料表的檔名。只收已經填好 solver、日期、沒有待確認的；只動 sha 這一欄，其他一個字都不改。
  const names = args.slice(1);
  if (!subject || names.length === 0) die('要寫學科與檔名，例如 --sign zh locate');
  const [s] = mine;
  for (const n of names) {
    const lesson = s.lessons.find((l) => l.file === `${n}.json`)?.lesson;
    const table = s.tables[n];
    if (!lesson && !table) die(`沒有 ${n}`);
    for (const [body, sha, dir] of [lesson && [lesson, s.lessonSha(lesson), 'lessons'], table && [table, s.tableSha(table), 'tables']].filter(Boolean)) {
      const v = body.verification;
      if (!v.solver || v.solver === v.author || !v.solved_at || v.open.length > 0) die(`${dir}/${n}：verification 還沒填好`);
      const file = path.join(ROOT, 'data/foundation', subject, dir, `${n}.json`);
      const text = readFileSync(file, 'utf8');
      const at = text.lastIndexOf('"verification"');
      const tail = text.slice(at);
      const next = text.slice(0, at) + (v.sha ? tail.replace(/("sha":\s*)"[^"]*"/, `$1"${sha}"`) : tail.replace(/("open":\s*\[\s*\])(\s*)\}/, (_, open, gap) => `${open},${tail.match(/^"verification":\s*\{(\s*)/)[1] || ' '}"sha": "${sha}"${gap}}`));
      if (!isDeepStrictEqual(JSON.parse(next), { ...body, verification: { ...v, sha } })) die(`${file}：寫不進去`);
      writeFileSync(file, next);
      console.log(`${dir}/${n} ${sha}`);
    }
  }
  process.exit(0);
}
if (mode === '--map') {
  writeFileSync(MAP_DOC, mapDoc(content));
  process.exit(0);
}
if (mode === '--lock') {
  const lock = {};
  for (const s of content.subjects) for (const g of specsOf(s)) {
    const t = g.table ? s.tables[g.table] : undefined;
    const id = generatorId(g);
    const now = { version: g.version, table_rev: t?.rev ?? null, hash: fingerprint(g, t) };
    const old = content.lock[id];
    if (old && old.hash !== now.hash && old.version === now.version && old.table_rev === now.table_rev && !unreleased) die(`${id} 的輸出變了，請先把 version 或 rev 加 1（還沒發布過的可以加 --unreleased）`);
    lock[id] = now;
  }
  writeFileSync(path.join(ROOT, 'packages/shared/src/foundation/gen/lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`已寫入 ${Object.keys(lock).length} 個家族`);
  process.exit(0);
}

if (!subject || !slug) die('要寫學科與短名，例如 math linear-eq');
const [s] = mine;
const print = (it) => {
  console.log(it.stem);
  for (const o of it.options ?? it.entries ?? []) console.log(`  (${o.key}) ${o.text}`);
  if (it.unit) console.log(`  單位：${it.unit.choices.join('／')}`);
};
if (mode === '--sample') {
  for (const g of specsOf(s).filter((x) => x.skill === `f.${subject}.${slug}`)) for (const level of [1, 2, 3]) for (let k = 0; k < Number(extra ?? 5); k++) {
    const { item } = generate(g, level, seedAt(5000 + k), g.table ? s.tables[g.table] : undefined);
    console.log(`\n── ${item.ref}`);
    print(item);
    console.log(`答案 ${JSON.stringify(Object.values(officialAnswer(item)).slice(1))}`);
    item.hints.forEach((h, i) => console.log(`提示${i + 1} ${h}`));
    item.steps.forEach((x, i) => console.log(`步驟${i + 1} ${x.do}${x.show ? `  $${claimTex(x.show)}$` : ''}${x.why ? `（${x.why}）` : ''}`));
    for (const t of item.traps ?? item.options ?? []) console.log(`  · ${t.value ?? t.key}：${t.note}`);
  }
  process.exit(0);
}
const lesson = s.lessons.find((l) => l.file === `${slug}.json`)?.lesson ?? die('還沒有短課');
if (mode === '--blind') {
  const shown = new Set();
  for (const it of lesson.items) {
    if (it.passage && !shown.has(it.passage)) { shown.add(it.passage); console.log(`\n【選文 ${it.passage}】${lesson.passages[it.passage].md}`); }
    console.log(`\n=== ${it.no} [${it.kind}]${it.passage ? `（選文 ${it.passage}）` : ''}`);
    print(it);
  }
} else if (mode === '--compare') {
  const got = JSON.parse(readFileSync(extra ?? die('要給答案檔'), 'utf8'));
  let same = 0;
  for (const it of lesson.items) {
    const v = String(got[it.no] ?? '');
    const keys = v.split(',').map((x) => x.trim()).filter(Boolean);
    const a = it.kind === 'single' ? { kind: 'single', key: v } : it.kind === 'number' ? { kind: 'number', value: v, ...(it.unit && { unit: it.unit.answer }) } : it.kind === 'text' ? { kind: 'text', text: v } : { kind: it.kind, keys };
    if (gradeFoundation(it, a).ok) same++;
    else console.log(`不一致 ${it.no}：檔案 ${JSON.stringify(Object.values(officialAnswer(it)).slice(1))}，你 ${JSON.stringify(got[it.no] ?? null)}`);
  }
  console.log(`${lesson.items.length} 題，${same} 題一致`);
  process.exit(same === lesson.items.length ? 0 : 1);
} else die(`不認得 ${mode}`);
