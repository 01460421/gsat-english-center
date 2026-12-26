#!/usr/bin/env node
/** 各科單元內容的檢查（docs/subject-content-guide.md）。checkText、checkGroup 也給模擬卷的新題用（tools/subject_mock.mjs）。 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const req = createRequire(import.meta.url);
let katex;
for (const p of ['node_modules/katex', 'apps/web/node_modules/katex']) { try { katex = req(path.join(root, p)); break; } catch { /* 下一個位置 */ } }
if (!katex) { console.error('找不到 katex，無法檢查公式'); process.exit(2); }
const args = process.argv.slice(2);
const mode = args[0]?.startsWith('--') ? args.shift() : '--check';
const [subject, only, answers] = args;
const dir = (s) => path.join(root, 'data/subjects', s);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const TIERS = ['basic', 'advanced', 'top'];
/** 這兩科不強制寫題庫檔。en 可以有起步短題（只放 basic，和 data/bank/v1 轉來的題合用），有寫就照同一套規則檢查。 */
const NO_BANK = ['en', 'zw'];
/**
 * 單選題「不看內容、只照選項長度挑」的得分上限（百分比；同長度平分）。[永遠選最長的, 長度任何一個名次]。
 * 數字是 2026-12-25 改寫後實際做到的，只能往下調；檢查每個單元檔，單選不到 10 題的不看。
 */
const LENGTH_LIMITS = { zh: [30, 51], en: [30, 49], ma: [26, 34], mb: [34, 34], so: [32, 44], ns: [30, 32], mj: [27, 36], my: [33, 33], ph: [27, 29], ch: [34, 34], bi: [35, 59] };
const optionLength = (v) => [...String(v).replace(/\*\*|\$|\s/g, '')].length;
/** 每個長度名次（最長、第二長……）的得分。 */
function lengthScores(items) {
  const single = items.filter((i) => i.type === 'single' && i.options); const out = [];
  for (const i of single) {
    const size = Object.values(i.options).map(optionLength).sort((x, y) => y - x); const own = optionLength(i.options[i.answer] ?? '');
    size.forEach((n, r) => { out[r] = (out[r] ?? 0) + (n === own ? 1 / size.filter((x) => x === n).length : 0); });
  }
  return { n: single.length, scores: out.map((x) => (100 * x) / single.length) };
}
const isText = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
const keyOf = (g, i) => `${g.key}#${i.no}`;
const answerOf = (i) => i.type === 'multi' ? [...i.answer].sort().join('') : i.type === 'fill' ? i.fill.cells.join(',') : i.type === 'short' ? i.accepted : String(i.answer ?? '');

function strings(v, at, out = []) {
  if (typeof v === 'string') out.push([at, v]);
  else if (Array.isArray(v)) v.forEach((x, k) => strings(x, `${at}[${k}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'sources' && k !== 'template' && k !== 'src') strings(x, `${at}.${k}`, out);
  return out;
}
export function checkText(doc, err) {
  for (const [at, s] of strings(doc, '')) {
    if (/<\/?[a-z][^>]*>/i.test(s.replace(/\$[^$]*\$/g, ''))) err(`${at}：不可有 HTML`);
    if (/大考中心|大學入學考試中心|CEEC/i.test(s)) err(`${at}：請寫「官方」`);
    const n = (s.match(/(?<!\\)\$/g) ?? []).length;
    if (n % 2) { err(`${at}：$ 不成對`); continue; }
    for (const m of s.matchAll(/(?<!\\)\$((?:\\\$|[^$])+?)(?<!\\)\$/g)) {
      try { katex.renderToString(m[1], { throwOnError: true, strict: 'ignore' }); } catch (e) { err(`${at}：公式排不出來 ${m[1].slice(0, 60)}（${String(e.message).slice(0, 80)}）`); }
    }
  }
}
/** 圖檔在不在、有沒有說明。 */
export const figChecker = (base, err) => (f, at) => { if (!f) return; const src = typeof f === 'string' ? f : f.src; if (!src || !fs.existsSync(path.join(base, src))) err(`${at}：找不到圖 ${src}`); else if (typeof f === 'object' && !isText(f.alt, 6)) err(`${at}：圖缺說明`); };
/**
 * 一個題組的格式。keys、stems 由呼叫的人給，跨題組查重複；hasSkill(題, 技能) 說這個技能在不在那一題的單元；onItem 讓呼叫的人自己計數。
 */
export function checkGroup(g, { keys, stems, hasSkill, fig, err, onItem = () => {} }) {
  if (!TIERS.includes(g.tier)) err(`${g.key}：tier 不對`);
  if (!g.key || keys.has(g.key)) err(`題組代號重複或缺：${g.key}`); keys.add(g.key);
  if ((g.items?.length ?? 0) > 1) { if (!isText(g.stem, 10) && !g.tables?.length && !g.figures?.length) err(`${g.key}：題組沒有共用資料`); }
  const all = [g.stem ?? '', ...(g.items ?? []).map((i) => i.stem)].join('\n');
  (g.figures ?? []).forEach((f, n) => { fig(f, `${g.key} 圖${n + 1}`); if (!all.includes(`[[FIG:${n + 1}]]`)) err(`${g.key}：題文沒有 [[FIG:${n + 1}]]`); });
  (g.tables ?? []).forEach((t, n) => { if (!Array.isArray(t.rows) || !all.includes(`[[TABLE:${n + 1}]]`)) err(`${g.key}：表 ${n + 1} 格式不對或題文沒有標位置`); });
  for (const m of all.matchAll(/\[\[(FIG|TABLE):(\d+)\]\]/g)) if (!(m[1] === 'FIG' ? g.figures : g.tables)?.[m[2] - 1]) err(`${g.key}：${m[0]} 沒有對應內容`);
  for (const i of g.items ?? []) {
    const at = keyOf(g, i); onItem(i);
    if (!isText(i.stem, 4)) err(`${at}：沒有題幹`);
    const sig = `${g.stem ?? ''}|${i.stem}|${JSON.stringify(i.options ?? '')}`; if (stems.has(sig)) err(`${at}：題目重複`); stems.add(sig);
    if (!(i.steps?.length >= 1) || !isText(i.mistake) || !isText(i.check)) err(`${at}：缺 steps、mistake 或 check`);
    if (!i.skills?.length || i.skills.some((k) => !hasSkill(i, k))) err(`${at}：skills 不在清單`);
    if (!Array.isArray(i.hints) || i.hints.length !== 3 || i.hints.some((h) => !isText(h, 4)) || new Set(i.hints.map((h) => h.trim())).size !== 3) err(`${at}：提示要剛好三層，每層都要有內容、不能重複（手寫題也一樣）`);
    if (typeof i.est_p !== 'number' || (g.tier === 'basic' ? i.est_p < 0.6 : g.tier === 'top' ? i.est_p >= 0.3 : i.est_p < 0.3 || i.est_p >= 0.6)) err(`${at}：est_p 和難度不符`);
    if (i.type === 'single' || i.type === 'multi') {
      const o = Object.keys(i.options ?? {}); const v = Object.values(i.options ?? {}).map((x) => String(x).trim());
      if (o.length < 4 || new Set(v).size !== v.length || v.some((x) => !x)) err(`${at}：選項太少、重複或空白`);
      const a = i.type === 'multi' ? i.answer : [i.answer];
      if (!Array.isArray(a) || !a.length || a.some((x) => !o.includes(x)) || new Set(a).size !== a.length) err(`${at}：答案不在選項裡`);
      if (o.some((x) => !isText(i.option_notes?.[x], 4))) err(`${at}：每個選項都要有說明`);
    } else if (i.type === 'fill') {
      const n = (i.fill?.template?.match(/\\square/g) ?? []).length;
      if (!n || n !== i.fill.cells?.length || i.fill.cells.some((c) => !/^([0-9]|−|±)$/.test(c))) err(`${at}：選填格式不對`);
    } else if (i.type === 'short') { if (!i.accepted?.length) err(`${at}：缺 accepted`); }
    else if (i.type === 'constructed') { if (!isText(i.model_answer, 4) || !(i.self_check?.length >= 2)) err(`${at}：缺 model_answer 或 self_check`); }
    else err(`${at}：題型不對`);
  }
}
function checkUnit(s, u) {
  const errors = []; const warns = [];
  const err = (m) => errors.push(m); const warn = (m) => warns.push(m);
  const skills = new Set();
  const fig = figChecker(dir(s), err);
  const rf = path.join(dir(s), 'review', `${u.code}.json`);
  if (!fs.existsSync(rf)) err('缺單元複習檔');
  else {
    const r = read(rf);
    if (r.schema !== 'gsat-unit-review/v1' || r.subject !== s || r.unit !== u.code) err('複習檔的 schema、subject 或 unit 不對');
    for (const k of ['overview', 'exam_focus']) if (!isText(r[k], 20)) err(`${k} 太短或缺`);
    const min = { prerequisites: 1, skills: 5, key_points: 8, essentials: 10, examples: 4, mistakes: 6, self_check: 12, last_minute: 5 };
    for (const [k, n] of Object.entries(min)) if (!Array.isArray(r[k]) || r[k].length < n) err(`${k} 至少 ${n} 個，現在 ${r[k]?.length ?? 0}`);
    for (const k of r.skills ?? []) { if (!/^[a-z0-9_]+$/.test(k.id ?? '') || !isText(k.name)) err('skills 格式不對'); skills.add(k.id); }
    for (const [k, fields] of [['key_points', ['title', 'body']], ['essentials', ['term', 'meaning']], ['examples', ['stem', 'answer', 'takeaway']], ['mistakes', ['wrong', 'why', 'right']], ['self_check', ['q', 'a']]])
      (r[k] ?? []).forEach((x, n) => { for (const f of fields) if (!isText(x[f])) err(`${k}[${n}].${f} 缺`); if (x.skill && !skills.has(x.skill)) err(`${k}[${n}] 的 skill 不在清單`); fig(x.figure, `${k}[${n}]`); if (k === 'examples' && !(x.steps?.length >= 2)) err(`examples[${n}] 步驟太少`); });
    checkText(r, err);
  }
  const bf = path.join(dir(s), 'bank-src', `${u.code}.json`);
  const starter = NO_BANK.includes(s);
  if (!starter || fs.existsSync(bf)) {
    if (!fs.existsSync(bf)) err('缺題庫檔');
    else {
      const b = read(bf); const count = { basic: 0, advanced: 0, top: 0 }; const keys = new Set(); const stems = new Set(); const pos = {}; let sets = 0; let single = 0;
      if (b.schema !== 'gsat-bank-src/v1' || b.subject !== s || b.unit !== u.code) err('題庫檔的 schema、subject 或 unit 不對');
      for (const g of b.groups ?? []) {
        checkGroup(g, { keys, stems, hasSkill: (_, k) => skills.has(k), fig, err, onItem: (i) => { count[g.tier] = (count[g.tier] ?? 0) + 1; if (i.type === 'single') { pos[i.answer] = (pos[i.answer] ?? 0) + 1; single++; } } });
        if ((g.items?.length ?? 0) > 1) sets++;
      }
      if (starter && count.advanced + count.top > 0) err('起步短題只能放 basic');
      for (const t of starter ? ['basic'] : TIERS) if (count[t] < 12) err(`${t} 只有 ${count[t]} 題，至少 12`);
      if (!starter && sets < 3) err(`題組只有 ${sets} 個，至少 3`);
      if (single >= 10 && Math.max(...Object.values(pos)) > single * 0.4) warn(`單選正解太集中 ${JSON.stringify(pos)}`);
      const len = lengthScores((b.groups ?? []).flatMap((g) => g.items ?? [])); const [longest, any] = LENGTH_LIMITS[s] ?? [35, 60];
      if (len.n >= 10 && len.scores[0] > longest) err(`單選題永遠選最長的選項可以得 ${len.scores[0].toFixed(1)}%，上限 ${longest}%：把正解寫短，或把錯的選項寫得一樣具體`);
      if (len.n >= 10 && Math.max(...len.scores) > any) err(`單選題永遠選第 ${len.scores.indexOf(Math.max(...len.scores)) + 1} 長的選項可以得 ${Math.max(...len.scores).toFixed(1)}%，上限 ${any}%`);
      checkText(b, err);
    }
  }
  return { errors, warns };
}
function main() {
  const subjects = subject ? [subject] : fs.readdirSync(path.join(root, 'data/subjects')).filter((s) => fs.existsSync(path.join(dir(s), 'units.json')));
  if (mode === '--check') {
    let bad = 0; let units = 0;
    for (const s of subjects) for (const u of read(path.join(dir(s), 'units.json')).units) {
      if (only && u.code !== only) continue;
      let r; try { r = checkUnit(s, u); } catch (e) { r = { errors: [`讀取失敗：${e.message}`], warns: [] }; }
      units++; if (r.errors.length) bad++;
      if (r.errors.length || r.warns.length) console.log(`${s}/${u.code} ${u.name}\n${[...r.errors.slice(0, 40).map((x) => `  ✗ ${x}`), ...r.warns.map((x) => `  ! ${x}`)].join('\n')}`);
    }
    console.log(`${units} 個單元，${units - bad} 個通過`); process.exit(bad || !units ? 1 : 0);
  }
  const bank = read(path.join(dir(subject), 'bank-src', `${only}.json`));
  if (mode === '--blind') {
    for (const g of bank.groups) { console.log(`\n=== ${g.key}`); if (g.stem) console.log(g.stem); for (const t of g.tables ?? []) console.log(JSON.stringify(t)); for (const f of g.figures ?? []) console.log(`圖 ${path.join(dir(subject), f.src)}（${f.alt}）`);
      for (const i of g.items) console.log(`${keyOf(g, i)} [${i.type}] ${i.stem}\n${Object.entries(i.options ?? {}).map(([k, v]) => `  (${k}) ${v}`).join('\n')}${i.fill ? `  作答格式 ${i.fill.template}` : ''}`); }
  } else if (mode === '--compare') {
    const mine = read(answers); let same = 0; let n = 0;
    for (const g of bank.groups) for (const i of g.items) { if (i.type === 'constructed') continue; n++; const k = keyOf(g, i); const m = mine[k]; const want = answerOf(i);
      const got = Array.isArray(m) ? (i.type === 'fill' ? m.join(',') : [...m].sort().join('')) : String(m ?? '');
      if (Array.isArray(want) ? want.includes(got) : want === got) same++; else console.log(`不一致 ${k}：題庫 ${JSON.stringify(want)}，你 ${JSON.stringify(m ?? null)}`); }
    console.log(`${n} 題，${same} 題一致`);
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
