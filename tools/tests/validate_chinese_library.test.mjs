/** node --test tools/tests/validate_chinese_library.test.mjs（只讀檔案，不連網、不呼叫任何 AI API） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KINDS, checkDuplicates, checkGroup, checkReadings, checkRecord, compareAnswers, digest, loadContext, loadLibrary, longAnswer, parseMoeTsv, toBankGroup } from '../validate_chinese_library.mjs';

const TOOL = fileURLToPath(new URL('../validate_chinese_library.mjs', import.meta.url));
const ctx = loadContext(); const { entries, fileErrors } = loadLibrary(); ctx.byId = new Map(entries.map((e) => [e.r.id, e.r]));
const EXAMPLES = ['core-liuqiao', 'extra-xiaogang-duzhe', 'poem-minchi-huaijiu', 'idiom-lushibushuang', 'form-xia-far-flaw-leisure', 'word-yan', 'lore-shishu-tili', 'modern-shihu', 'writing-bench-divider', 'link-moe-revised'];
const entry = (id) => entries.find((e) => e.r.id === id);
/** 複製一筆範例、改壞、再檢查；回傳錯誤訊息。 */
const broken = (id, edit) => { const e = entry(id); const r = structuredClone(e.r); edit(r); return checkRecord(e.kind, r, ctx).errors.join('\n'); };
const q = (r, key) => r.questions.find((g) => g.key === key).items[0];

test('十類各有一筆範例，而且都通過', () => {
  assert.deepEqual(fileErrors, []);
  assert.deepEqual([...new Set(EXAMPLES.map((id) => entry(id).kind))].sort(), Object.keys(KINDS).sort());
  for (const id of EXAMPLES) assert.deepEqual(checkRecord(entry(id).kind, entry(id).r, ctx).errors, [], id);
});
test('少欄位、多欄位、代號不對都算錯', () => {
  assert.match(broken('core-liuqiao', (r) => { delete r.theme; }), /theme/);
  assert.match(broken('idiom-lushibushuang', (r) => { r.meanning = '打錯的欄名'; }), /meanning/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { r.id = 'essay-xiaogang'; }), /extra-/);
  assert.match(broken('core-liuqiao', (r) => { r.id = 'core-chibi'; }), /固定清單/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { r.sentences[2].id = 's09'; }), /連續編/);
});
test('答案、選項、技能、難度、題數', () => {
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q01').answer = 'E'; }), /答案不在選項裡/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q03').answer = ['B']; }), /多選至少兩個/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q01').options.B = q(r, 'q01').options.A; }), /重複/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q01').skills = ['nope']; }), /skills/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q01').est_p = 0.2; }), /est_p/);
  assert.match(broken('extra-xiaogang-duzhe', (r) => { q(r, 'q04').reject = []; }), /reject/);
  assert.match(broken('core-liuqiao', (r) => { r.questions.pop(); }), /至少/);
  assert.equal(longAnswer({ type: 'single', answer: 'A', options: { A: '這一個選項寫得特別長特別完整特別好猜', B: '比較短的選項', C: '也很短', D: '短' } }), true);
});
test('原文和引文要一字不差', () => {
  assert.match(broken('core-liuqiao', (r) => { r.sentences[4].text = '余時為桃花所戀，竟不忍離湖上。'; }), /語料|corpus|原文/);
  assert.match(broken('core-liuqiao', (r) => { r.words[0].senses[0].examples[1].quote = '品類之勝'; }), /找不到/);
  assert.match(broken('word-yan', (r) => { r.senses[0].examples[0].at = 'corpus:沒有這一篇'; }), /找不到/);
  assert.match(broken('writing-bench-divider', (r) => { r.samples[0].commentary[0].quote = '示範裡沒有的句子'; }), /不在示範裡/);
});
test('缺字、HTML、長度、名稱', () => {
  assert.match(broken('poem-minchi-huaijiu', (r) => { r.rare_chars = []; }), /PDF 字型沒有/);
  assert.match(broken('modern-shihu', (r) => { r.paragraphs[0].text += '<b>粗體</b>'; }), /HTML|標籤/i);
  assert.match(broken('modern-shihu', (r) => { r.paragraphs = r.paragraphs.slice(0, 1); r.tables = []; }), /內文 \d+ 字/);
  assert.match(broken('writing-bench-divider', (r) => { r.samples[0].body += '再補一句。'.repeat(60); }), /超過 400/);
  assert.match(broken('idiom-lushibushuang', (r) => { r.meaning = '这个成语说的是结果每次都相同'; }), /簡體/);
});
test('ready 要有兩次對得上內容的獨立解題，open 要清空', () => {
  assert.match(broken('modern-shihu', (r) => { r.status = 'ready'; r.check.solve = r.check.solve.slice(0, 1); }), /solve|盲解|獨立/);
  const e = entry('modern-shihu'); const r = structuredClone(e.r); r.status = 'ready'; r.check.open = [];
  r.check.solve = [1, 2].map((n) => ({ date: '2026-12-24', digest: digest(r), result: `第 ${n} 位，測試用` }));
  assert.deepEqual(checkRecord(e.kind, r, ctx).errors, []);
  r.questions[0].items[0].options.A += '。'; // 改過題目，舊的解題紀錄就失效
  assert.notDeepEqual(checkRecord(e.kind, r, ctx).errors, []);
});
test('重複：和題庫、和其他筆', () => {
  assert.deepEqual(checkDuplicates(entries, ctx.bank).filter((x) => x.level === 'errors'), []);
  const e = entry('extra-xiaogang-duzhe');
  const copy = { ...e, r: structuredClone(e.r) }; copy.r.id = 'extra-copy'; copy.r.title = '另一個題目';
  assert.match(checkDuplicates([...entries, copy], ctx.bank).map((x) => x.message).join('\n'), /同一題|太像/);
  const stolen = { ...e, r: structuredClone(e.r) }; const b = ctx.bank.flatMap((g) => g.items).find((i) => i.type === 'single');
  stolen.r.id = 'extra-stolen'; stolen.r.questions[0].items[0] = structuredClone(b);
  assert.match(checkDuplicates([stolen], ctx.bank).map((x) => x.message).join('\n'), /同一題/);
});
test('情意題：沒有字數限制與問題（一）也能通過，放錯就擋', () => {
  const e = entry('writing-bench-divider'); const r = structuredClone(e.r);
  r.id = 'writing-fixture'; r.task = 'expressive'; r.units = ['expressive']; r.prompt.q1 = null; r.limits = { q1: null, body: null };
  for (const s of r.samples) s.q1 = null; r.questions[0].unit = 'expressive'; r.questions[0].items[0].skills = ['use_material'];
  assert.deepEqual(checkRecord(e.kind, r, ctx).errors, []);
  r.limits.body = { chars: 400, lines: 19 }; assert.match(checkRecord(e.kind, r, ctx).errors.join('\n'), /情意題/);
});
test('匯出的題組就是題庫格式', () => {
  const r = entry('core-liuqiao').r;
  for (const g of r.questions) {
    const b = toBankGroup(r, g); assert.deepEqual(Object.keys(b), ['key', 'tier', 'stem', 'figures', 'tables', 'items']);
    if (g.passage) assert.match(b.stem, /^閱讀下文/);
  }
  assert.equal(new Set(r.questions.map((g) => toBankGroup(r, g).key)).size, 15);
  assert.equal(toBankGroup(entry('modern-shihu').r, entry('modern-shihu').r.questions[0]).tables.length, 1);
  // 新詩一節一段，節與節之間空一行；題目才說得出「末節」。
  const poem = entry('modern-4-louceng').r; const whole = poem.questions.find((g) => g.passage === 'all');
  assert.ok(toBankGroup(poem, whole).stem.includes(poem.paragraphs.map((p) => p.text).join('\n\n')));
});
test('現有題庫通過同一套題目規則（簡答的 accept、reject 是新增的要求）', () => {
  const bad = []; for (const f of fs.readdirSync(new URL('../../data/subjects/zh/bank-src/', import.meta.url))) {
    const b = JSON.parse(fs.readFileSync(new URL(`../../data/subjects/zh/bank-src/${f}`, import.meta.url), 'utf8'));
    for (const g of b.groups) checkGroup({ unit: b.unit, passage: null, ...g }, `${b.unit}/${g.key}`, { ...ctx, parts: new Set() }, (m) => { if (!/accept/.test(m)) bad.push(m); });
  }
  assert.deepEqual(bad, []);
});
test('比對答案與注音', () => {
  const r = entry('extra-xiaogang-duzhe').r; const mine = { 'q01#1': 'B', 'q02#1': 'D', 'q03#1': ['C', 'B', 'E'] };
  assert.deepEqual(compareAnswers(r, mine), { n: 3, same: 3, diff: [] });
  assert.equal(compareAnswers(r, { ...mine, 'q01#1': 'A' }).diff.length, 1);
  const dict = parseMoeTsv('字詞名\t注音一式\n數\tㄕㄨㄛˋ\n數\tㄕㄨˋ\n');
  assert.deepEqual(checkReadings({ title: '例', a: { term: '數', reading: 'ㄕㄨㄛˋ' } }, dict), []);
  assert.equal(checkReadings({ title: '例', a: { term: '數', reading: 'ㄕㄨㄥˋ' } }, dict).length, 1);
});
test('命令列：盲解卷沒有答案，發布檢查會擋下草稿', () => {
  const run = (...a) => execFileSync(process.execPath, [TOOL, ...a], { encoding: 'utf8' });
  const sheet = run('--blind', 'extra-xiaogang-duzhe'); const g = entry('extra-xiaogang-duzhe').r.questions;
  assert.match(sheet, /q01#1/);
  for (const { items } of g) for (const i of items) { assert.ok(!sheet.includes(i.check)); assert.ok(!sheet.includes(i.mistake)); if (i.model_answer) assert.ok(!sheet.includes(i.model_answer)); }
  assert.equal(JSON.parse(run('--export', 'classical_unseen')).groups.length, 0); // 草稿不輸出
  assert.ok(JSON.parse(run('--export', 'classical_unseen', '--draft')).groups.length >= 5);
  assert.equal(spawnSync(process.execPath, [TOOL, '--release']).status, 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zhlib-')); fs.mkdirSync(path.join(dir, 'extra')); fs.mkdirSync(path.join(dir, 'songs'));
  fs.writeFileSync(path.join(dir, 'extra', 'wrong-name.json'), JSON.stringify({ schema: 'gsat-zh-library/v1', kind: 'poems', records: [] }));
  assert.ok(loadLibrary(dir).fileErrors.length >= 2); fs.rmSync(dir, { recursive: true });
});
