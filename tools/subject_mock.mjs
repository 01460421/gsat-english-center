#!/usr/bin/env node
/**
 * 各科模擬卷（docs/design/subject-mocks.md）。
 *
 *   check   [卷…]                      檢查，有錯以 1 結束；不寫卷名就是全部
 *   propose {卷} [{卷}] [--seed n]      照藍圖搜尋不重複的題庫題組，印出 sections（只是起點，要人讀過）。
 *                                      兩份一起寫會一起搜尋（自然、社會一定要一起，分開找第二份會不夠）
 *   blind   {卷} {資料夾} [--new]       沒有答案的題目卷 sheet.md、圖檔與空白作答檔 answers.json（--new 只有新題）
 *   compare {卷} {作答.json}            和本站答案比；非選擇題列出兩邊讓人逐項比。先存好答案才能跑
 *   record  {卷} --group n01 --agree 1:2,2:2   記下新題的獨立作答次數（寫入現在的雜湊；同一組的舊紀錄會換掉）
 *   record  {卷} --sitting {代號} [--note 文字]…  記下整份試做
 *
 * 結構、雜湊、單元與難度的規則在 apps/web/scripts/lib/mock-rules.mjs（建置用同一份）；這裡多查新題的格式與公式。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockLibrary, allows, bandOf, checkMocks, isAuto, letterOf, mockGroupSha, paperGroup, paperSha, requiredUnits, shapeOf, unitCap } from '../apps/web/scripts/lib/mock-rules.mjs';
import { rules } from '../apps/web/scripts/lib/shared-rules.mjs';
import { checkGroup, checkText, figChecker } from './validate_subject_content.mjs';

export const SUBJECTS_DIR = process.env.GSAT_SUBJECTS_DIR ? path.resolve(process.env.GSAT_SUBJECTS_DIR) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'subjects');
const arr = (v) => (Array.isArray(v) ? v : []);
const sum = (v) => v.reduce((a, b) => a + b, 0);
const subjectOf = (id) => {
  const m = /^(ma|mb|mj|my|ph|ch|bi|ns|so|zh)-([12])$/.exec(id ?? '');
  if (!m) throw new Error(`卷名要像 ph-1，不認得 ${id}`);
  return m[1];
};

// ───────────────────────── check ─────────────────────────

/** 新題的格式、公式、圖檔、三層提示（和單元題庫同一套規則）。 */
export function checkNew(lib, paper) {
  const errors = []; const warns = [];
  if (!paper.fresh) return { errors, warns };
  const err = (m) => errors.push(`新題 ${m}`);
  const known = new Map();
  const skillsOf = (unit) => {
    if (!known.has(unit)) {
      const f = path.join(lib.root, unit.replace('/', '/review/') + '.json');
      known.set(unit, new Set(existsSync(f) ? arr(lib.read(f).skills).map((s) => s.id) : []));
    }
    return known.get(unit);
  };
  const keys = new Set(); const stems = new Set();
  for (const g of arr(paper.fresh.groups)) {
    if (!/^n\d{2}$/.test(g.key ?? '')) err(`${g.key}：題組代號要像 n01`);
    checkGroup(g, { keys, stems, hasSkill: (i, k) => typeof i.unit === 'string' && skillsOf(i.unit).has(k), fig: figChecker(paper.dir, err), err });
    arr(g.figures).forEach((f) => { if (!String(f?.src).startsWith(`figures/mocks/${paper.id}-${g.key}-`)) err(`${g.key}：圖檔要叫 figures/mocks/${paper.id}-${g.key}-1.svg，現在 ${f?.src}`); });
    const numbers = arr(g.items).map((i) => i.no);
    if (numbers.some((n, k) => n !== k + 1)) err(`${g.key}：小題號要從 1 連號`);
    for (const i of arr(g.items)) {
      if (i.type === 'constructed') continue;
      const item = { mode: { single: 'single', multi: 'multi', fill: 'cells', short: 'short' }[i.type], options: Object.entries(i.options ?? {}).map(([key, text]) => ({ key, text: String(text) })), answer: i.type === 'fill' ? i.fill?.cells : i.type === 'short' ? i.accepted : i.answer, template: i.fill?.template, stem: String(i.stem), passage: g.stem ?? null };
      arr(i.hints).forEach((h, n) => { const why = rules.tutorHintLeaks(String(h), item); if (why.length > 0) warns.push(`新題 ${g.key}#${i.no} 第 ${n + 1} 層提示可能說出答案（${why.join('、')}）`); });
    }
  }
  checkText(paper.fresh, err);
  return { errors, warns };
}

export function checkAll(lib, ids = []) {
  const { results, notes } = checkMocks(lib);
  for (const r of results) {
    const extra = checkNew(lib, r.paper);
    r.errors.push(...extra.errors); r.warns.push(...extra.warns);
    checkText({ title: r.paper.raw.title, notes: r.paper.raw.notes, reference: r.paper.raw.reference, sections: arr(r.paper.raw.sections).map((s) => [s.title, s.instructions]) }, (m) => r.errors.push(m));
  }
  const missing = ids.filter((id) => !results.some((r) => r.paper.id === id));
  return { results: ids.length > 0 ? results.filter((r) => ids.includes(r.paper.id)) : results, notes, missing };
}

function check(lib, ids) {
  ids.forEach(subjectOf);
  const { results, notes, missing } = checkAll(lib, ids);
  for (const id of missing) console.log(`${id}：沒有這份卷子`);
  for (const r of results) {
    const items = sum(r.groups.map((g) => arr(g.raw.items).length));
    console.log(`${r.paper.id}（${r.paper.raw.status}）${items} 題　${r.errors.length > 0 ? `${r.errors.length} 個錯誤` : '通過'}${r.warns.length > 0 ? `、${r.warns.length} 個提醒` : ''}`);
    for (const e of r.errors) console.log(`  ✗ ${e}`);
    for (const w of r.warns) console.log(`  ! ${w}`);
  }
  if (ids.length === 0) for (const n of notes) console.log(`! ${n}`);
  console.log(`${results.length} 份，${results.filter((r) => r.errors.length === 0).length} 份通過，${results.filter((r) => r.paper.raw.status === 'ready').length} 份 ready`);
  return missing.length === 0 && results.every((r) => r.errors.length === 0) ? 0 : 1;
}

// ───────────────────────── propose ─────────────────────────

/** 固定種子的亂數（mulberry32）。 */
function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 一個大題裡每一題的配分：照 item_points 依序發，只有一個數字就每題相同。 */
function dealPoints(spec, groups) {
  const left = new Map(Object.entries(spec.item_points).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
  return groups.map((g) => arr(g.items).map((i) => { const [, v] = [...left].find(([k]) => allows(k, letterOf(i))) ?? [null, [1]]; return v.length === 1 ? v[0] : v.shift(); }));
}
/** 自評配分的起點：平均分，除不盡的給前面。出卷的人要照每一項的份量改。 */
function dealSelf(item, points) {
  const n = arr(item.self_check).length; const base = Math.floor(points / n);
  return Array.from({ length: n }, (_, k) => base + (k < points - base * n ? 1 : 0));
}

export function propose(lib, ids, seed = 1) {
  const subject = subjectOf(ids[0]);
  if (ids.some((id) => subjectOf(id) !== subject)) throw new Error('一次只能找同一科的卷子');
  const bp = lib.blueprints.subjects[subject];
  const taken = new Set(lib.papers().filter((p) => !ids.includes(p.id)).flatMap((p) => arr(p.raw.sections).flatMap((s) => arr(s.groups).map((g) => g.src))));
  const pool = [];
  for (const ref of lib.unitNames(subject).keys()) {
    const [home, unit] = ref.split('/');
    const b = lib.bank(home, unit);
    for (const [key, g] of b?.groups ?? []) if (b.solved.has(key) && !taken.has(`${ref}.${key}`)) pool.push({ src: `${ref}.${key}`, unit: ref, raw: g, shape: shapeOf(g), figure: arr(g.figures).length > 0, auto: arr(g.items).filter(isAuto).map((i) => bandOf(i.est_p)), skill: `${ref}:${arr(g.items)[0]?.skills?.[0]}` });
  }
  const rand = random(seed);
  const pick = (v) => v[Math.floor(rand() * v.length)];
  const slots = [];
  ids.forEach((id, paper) => bp.sections.forEach((spec, section) => { for (const [pattern, n] of Object.entries(spec.bank)) for (let k = 0; k < n; k += 1) slots.push({ paper, section, pattern, group: null }); }));
  const by = new Map([...new Set(slots.map((s) => s.pattern))].map((p) => [p, pool.filter((g) => allows(p, g.shape))]));
  for (const [p, list] of by) { const need = slots.filter((s) => s.pattern === p).length; if (list.length < need) throw new Error(`${p} 要 ${need} 組，題庫只剩 ${list.length} 組`); }
  const used = new Set();
  const free = (p) => by.get(p).filter((g) => !used.has(g.src));
  for (const s of slots) { s.group = pick(free(s.pattern)); used.add(s.group.src); }
  const fresh = ids.map((id) => arr(lib.paper(subject, id).fresh?.groups));
  const required = requiredUnits(bp).filter((u) => !arr(bp.new_units).includes(u));
  const score = (paper) => {
    const units = new Map(); const mix = [0, 0, 0]; const skills = new Map(); let figures = 0;
    const add = (unit, n) => units.set(unit, (units.get(unit) ?? 0) + n);
    bp.sections.forEach((spec, section) => {
      const mine = slots.filter((s) => s.paper === paper && s.section === section).map((s) => s.group);
      const news = section === bp.sections.length - 1 ? fresh[paper] : [];
      const points = dealPoints(spec, [...mine.map((g) => g.raw), ...news]);
      mine.forEach((g, k) => { add(g.unit, sum(points[k])); if (g.figure) figures += 1; for (const b of g.auto) mix[b] += 1; skills.set(g.skill, (skills.get(g.skill) ?? 0) + 1); });
      news.forEach((g, k) => { arr(g.items).forEach((i, n) => { add(i.unit, points[mine.length + k][n]); if (isAuto(i)) mix[bandOf(i.est_p)] += 1; }); if (arr(g.figures).length > 0) figures += 1; });
    });
    let hard = 0; let soft = 0;
    for (const u of required) if (!units.get(u)) hard += 10;
    for (const [u, n] of units) { hard += Math.max(0, n - unitCap(bp, u)); soft += Math.abs(n - (bp.units[u]?.[1] ?? 0)) * 0.05; }
    const n = sum(mix) || 1;
    mix.forEach((m, k) => { const d = Math.abs(m / n - bp.mix[k]); hard += Math.max(0, d - 0.075) * 100; soft += d * 5; });
    hard += Math.max(0, bp.min_figures - figures) * 4;
    for (const v of skills.values()) soft += (v - 1) * 0.6;
    return { hard, soft, units };
  };
  const total = () => {
    const parts = ids.map((_, k) => score(k));
    const missed = ids.length > 1 ? Object.keys(bp.units).filter((u) => parts.every((p) => !p.units.get(u))).length : 0;
    return sum(parts.map((p) => p.hard)) * 10 + sum(parts.map((p) => p.soft)) + missed * 0.5;
  };
  let now = total(); let best = now; let bestState = slots.map((s) => s.group);
  const steps = 25000;
  for (let n = 0; n < steps; n += 1) {
    const heat = 6 * (1 - n / steps) ** 2 + 0.01;
    const s = pick(slots); const old = s.group;
    const swap = rand() < 0.3 ? pick(slots.filter((x) => x !== s && x.pattern === s.pattern)) : null;
    const next = swap ? swap.group : pick(free(s.pattern));
    if (!next) continue;
    s.group = next; if (swap) swap.group = old; else { used.delete(old.src); used.add(next.src); }
    const then = total();
    if (then <= now || rand() < Math.exp((now - then) / heat)) { now = then; if (now < best) { best = now; bestState = slots.map((x) => x.group); } }
    else { s.group = old; if (swap) swap.group = next; else { used.delete(next.src); used.add(old.src); } }
  }
  slots.forEach((s, k) => { s.group = bestState[k]; });
  const papers = ids.map((id, paper) => {
    let sections;
    for (let tries = 0; tries < 400; tries += 1) {
      sections = bp.sections.map((spec, section) => {
        const mine = slots.filter((s) => s.paper === paper && s.section === section);
        // 同一種形狀放一起，大致由易到難；答案連續太多題相同就換一種順序再試。
        const order = (g) => -(sum(arr(g.raw.items).map((i) => i.est_p)) / g.raw.items.length) + (rand() - 0.5) * (0.1 + tries * 0.02);
        const groups = Object.keys(spec.bank).flatMap((p) => mine.filter((s) => s.pattern === p).map((s) => ({ g: s.group, o: order(s.group) })).sort((a, b) => a.o - b.o).map((x) => x.g));
        const news = section === bp.sections.length - 1 ? fresh[paper] : [];
        const points = dealPoints(spec, [...groups.map((g) => g.raw), ...news]);
        const entry = (src, raw, pts) => { const self = Object.fromEntries(arr(raw.items).flatMap((i, n) => (i.type === 'constructed' ? [[String(i.no), dealSelf(i, pts[n])]] : []))); return { src, points: pts, ...(Object.keys(self).length > 0 ? { self_points: self } : {}) }; };
        return { id: spec.id, title: spec.title, instructions: spec.instructions, points_total: spec.points_total, groups: [...groups.map((g, k) => entry(g.src, g.raw, points[k])), ...news.map((g, k) => entry(`new.${g.key}`, g, points[groups.length + k]))], raws: [...groups.map((g) => g.raw), ...news] };
      });
      const answers = sections.flatMap((s) => s.raws.flatMap((g) => arr(g.items).filter((i) => i.type === 'single').map((i) => i.answer)));
      if (!answers.some((a, k) => k >= 3 && [1, 2, 3].every((d) => answers[k - d] === a))) break;
    }
    return { id, sections: sections.map(({ raws: _, ...s }) => s), problems: score(paper).hard };
  });
  return papers;
}

// ───────────────────────── blind、compare、record ─────────────────────────

const itemsOf = (lib, p, onlyNew) => {
  let no = 0;
  return arr(p.raw.sections).flatMap((s) => arr(s.groups).flatMap((e) => {
    const g = lib.group(p, String(e.src));
    if (!g) throw new Error(`${p.id}：找不到 ${e.src}`);
    const items = arr(g.raw.items).map((i, k) => ({ i, no: (no += 1), points: e.points?.[k], self: e.self_points?.[String(i.no)] }));
    return onlyNew && !g.isNew ? [] : [{ section: s, g, items }];
  }));
};
/** 卷子還沒排好時，也能先盲解新題：照新題檔的順序編號。 */
const newOnly = (lib, p) => arr(p.fresh?.groups).map((raw) => ({ section: null, g: { ...lib.group(p, `new.${raw.key}`) }, items: arr(raw.items).map((i) => ({ i, no: `${raw.key}#${i.no}` })) }));
const TYPE = { single: '單選', multi: '多選', fill: '選填', short: '短答', constructed: '非選擇' };

export function blind(lib, id, dir, onlyNew) {
  const p = lib.paper(subjectOf(id), id);
  mkdirSync(dir, { recursive: true });
  const parts = onlyNew ? newOnly(lib, p) : itemsOf(lib, p, false);
  if (parts.length === 0) throw new Error(`${id} 沒有題目`);
  const out = [`# ${id} ${onlyNew ? '新題' : `${p.raw.title}（${p.raw.time_minutes} 分鐘、${p.raw.full_score} 分）`}`, '', '不要看題庫、詳解與新題檔。答案寫進 answers.json：單選 "A"、多選 ["A","C"]、選填逐格 ["1","−","3"]、短答與非選擇寫完整文字。存好之後才能跑 compare。'];
  if (!onlyNew && Array.isArray(p.raw.reference)) out.push('', '參考資料：', ...p.raw.reference.map((x) => `- ${x}`));
  if (!onlyNew && p.raw.reference === 'elements') out.push('', '參考資料：元素週期表（可另外查）。');
  const answers = {}; let section = null;
  for (const { section: s, g: own, items: numbered } of parts) {
    // 學生看到的文字（題組小題的說法、圖的編號）和網站一樣。
    const g = { ...own, raw: paperGroup(own.raw) };
    const items = numbered.map((x, k) => ({ ...x, i: g.raw.items[k] }));
    if (s && s !== section) { out.push('', `## ${s.title}（${s.points_total} 分）`, s.instructions); section = s; }
    const label = items.length > 1 ? `${items[0].no}–${items.at(-1).no}` : `${items[0].no}`;
    out.push('', `### 題組 ${label}`);
    if (g.raw.stem) out.push(g.raw.stem);
    arr(g.raw.tables).forEach((t, n) => out.push(`[[TABLE:${n + 1}]]`, '```json', JSON.stringify(t), '```'));
    arr(g.raw.figures).forEach((f, n) => { const name = `q${String(items[0].no).replace('#', '-')}-${n + 1}${path.extname(f.src)}`; copyFileSync(path.join(lib.root, g.home, f.src), path.join(dir, name)); out.push(`[[FIG:${n + 1}]] 圖檔 ${name}（${f.alt}）`); });
    for (const { i, no, points } of items) {
      out.push('', `**${no}.**〔${TYPE[i.type]}${points ? `，${points} 分` : ''}〕${i.stem}`);
      for (const [k, v] of Object.entries(i.options ?? {})) out.push(`(${k}) ${v}`);
      if (i.fill) out.push(`作答格式 ${i.fill.template}`);
      answers[no] = null;
    }
  }
  writeFileSync(path.join(dir, 'sheet.md'), `${out.join('\n')}\n`);
  if (!existsSync(path.join(dir, 'answers.json'))) writeFileSync(path.join(dir, 'answers.json'), `${JSON.stringify(answers, null, 1)}\n`);
  return Object.keys(answers).length;
}

export function compare(lib, id, answers) {
  const p = lib.paper(subjectOf(id), id);
  const parts = Object.keys(answers).some((k) => k.includes('#')) ? newOnly(lib, p) : itemsOf(lib, p, false);
  const out = { auto: 0, same: 0, wrong: [], self: [] };
  for (const { g, items } of parts) for (const { i, no } of items) {
    const given = answers[no] ?? null; const at = `${no}（${g.src}#${i.no}）`;
    if (i.type === 'constructed') { out.self.push({ at, given, model: i.model_answer, check: i.self_check }); continue; }
    const mode = { single: 'single', multi: 'multi', fill: 'cells', short: 'short' }[i.type];
    const want = i.type === 'fill' ? i.fill.cells : i.type === 'short' ? i.accepted : i.answer;
    out.auto += 1;
    if (rules.gradeTutorItem({ mode, stem: i.stem, options: Object.entries(i.options ?? {}).map(([key, text]) => ({ key, text: String(text) })), answer: want }, given) === 'correct') out.same += 1;
    else out.wrong.push({ at, given, want });
  }
  return out;
}

function saveRun(p, change) {
  const file = path.join(p.dir, 'mocks', 'runs', `${p.id}.json`);
  const run = p.run ?? { schema: 'gsat-mock-run/v1', paper: p.id, records: [] };
  change(run);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(run, null, 1)}\n`);
}
export function recordGroup(lib, id, key, agree) {
  const p = lib.paper(subjectOf(id), id);
  const g = lib.group(p, `new.${key}`);
  if (!g) throw new Error(`${id} 沒有新題組 ${key}`);
  const numbers = arr(g.raw.items).map((i) => String(i.no));
  if (numbers.join() !== Object.keys(agree).join()) throw new Error(`--agree 要寫齊 ${numbers.map((n) => `${n}:次數`).join(',')}`);
  const sha = mockGroupSha(g.raw, g.figText);
  saveRun(p, (run) => { run.records = [...arr(run.records).filter((r) => r.group !== key), { group: key, gate: 'solve', independent: true, result: 'agree', input_sha: sha, independent_agree: agree }].sort((a, b) => (a.group < b.group ? -1 : 1)); });
}
export function recordSitting(lib, id, by, notes, at = new Date().toISOString().slice(0, 10)) {
  const p = lib.paper(subjectOf(id), id);
  saveRun(p, (run) => { run.sitting = { independent: true, result: 'agree', paper_sha: paperSha(p, lib.groupsOf(p)), by, at, notes }; });
}

// ───────────────────────── 指令 ─────────────────────────

function main(argv) {
  const [command, ...rest] = argv;
  const options = {}; const ids = [];
  for (let k = 0; k < rest.length; k += 1) {
    if (!rest[k].startsWith('--')) ids.push(rest[k]);
    else if (rest[k] === '--new') options.new = true;
    else { const name = rest[k].slice(2); k += 1; (options[name] ??= []).push(rest[k] ?? ''); }
  }
  const lib = new MockLibrary(SUBJECTS_DIR);
  if (command === 'check') return check(lib, ids);
  if (command === 'propose' && ids.length > 0) {
    const found = propose(lib, ids, Number(options.seed?.[0] ?? 1));
    console.log(JSON.stringify(found.length === 1 ? found[0].sections : Object.fromEntries(found.map((f) => [f.id, f.sections])), null, 1));
    for (const f of found) if (f.problems > 0) console.error(`${f.id}：還有不符合藍圖的地方（${f.problems.toFixed(1)}），換一個 --seed 或先寫好新題再找`);
    return 0;
  }
  if (command === 'blind' && ids.length === 2) { console.log(`${path.join(ids[1], 'sheet.md')}：${blind(lib, ids[0], ids[1], options.new === true)} 題`); return 0; }
  if (command === 'compare' && ids.length === 2) {
    const r = compare(lib, ids[0], JSON.parse(readFileSync(ids[1], 'utf8')));
    for (const w of r.wrong) console.log(`不一致 ${w.at}：本站 ${JSON.stringify(w.want)}，你 ${JSON.stringify(w.given)}`);
    for (const s of r.self) console.log(`\n非選擇 ${s.at}\n  你：${typeof s.given === 'string' ? s.given : JSON.stringify(s.given)}\n  本站：${s.model}\n${s.check.map((c, n) => `  ${n + 1}. ${c}`).join('\n')}`);
    console.log(`\n自動批改 ${r.auto} 題，${r.same} 題一致；非選擇 ${r.self.length} 題要逐項比`);
    return 0;
  }
  if (command === 'record' && ids.length === 1) {
    if (options.group && options.agree) recordGroup(lib, ids[0], options.group[0], Object.fromEntries(options.agree[0].split(',').map((x) => { const [no, n] = x.split(':'); return [no, Number(n)]; })));
    else if (options.sitting) recordSitting(lib, ids[0], options.sitting[0], options.note ?? []);
    else { console.error('要寫 --group 與 --agree，或 --sitting'); return 2; }
    console.log(`已寫入 mocks/runs/${ids[0]}.json`);
    return 0;
  }
  console.error('用法見檔頭說明');
  return 2;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (err) { console.error(err instanceof Error ? err.message : String(err)); process.exitCode = 1; }
}
