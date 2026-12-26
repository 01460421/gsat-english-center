/**
 * tools/subject_mock.mjs 與 mock-rules.mjs：用暫存的科目資料夾（題庫連到真的檔案，mocks 另外寫），不動真的卷子。
 *   node --test tools/tests/subject_mock.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { groupSha } from '../../apps/web/scripts/lib/units-data.mjs';
import { MockLibrary, paperGroup, paperSha, pdfFile, pdfStamp, printSha } from '../../apps/web/scripts/lib/mock-rules.mjs';
import { darkText, layoutCost, printSvg, smallestText, stampPdf } from '../build_mock_pdf.mjs';
import { blind, checkAll, compare, propose, recordGroup, recordSitting } from '../subject_mock.mjs';

const REAL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'data', 'subjects');
let root;
const lib = () => new MockLibrary(root);
const file = (s, ...p) => path.join(root, s, 'mocks', ...p);
const save = (f, v) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v)); };
const errorsOf = (id) => checkAll(lib(), [id]).results[0].errors;
const warnsOf = (id) => checkAll(lib(), [id]).results[0].warns;

function paperOf(id, sections) {
  const [subject, no] = id.split('-');
  const bp = lib().blueprints.subjects[subject];
  return { schema: 'gsat-mock-paper/v1', id, subject, no: Number(no), version: 1, title: `${bp.name}模擬卷`, time_minutes: bp.time_minutes, full_score: bp.full_score, reference: null, notes: [], status: 'draft', sections };
}
const base = { skills: ['matrix_operation'], est_p: 0.4, steps: ['先列式。'], hints: ['先看題目給的條件。', '想想用哪個公式。', '先寫下第一個式子。'], mistake: '看錯題目。', check: '代回檢查。' };
/** 數A 的新題組：單選＋兩題非選擇。 */
const freshOf = (tag, unit, skill) => ({
  key: 'n01', tier: 'advanced', stem: `這是測試用的題組 ${tag}，三題共用這一段資料。`, figures: [], tables: [],
  items: [
    { ...base, no: 1, unit, skills: [skill], type: 'single', stem: `測試題 ${tag} 的第一小題，下列哪一個數最大？`, options: { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5' }, option_notes: { 1: '太小了。', 2: '太小了。', 3: '太小了。', 4: '太小了。', 5: '最大的數。' }, answer: '5' },
    { ...base, no: 2, unit, skills: [skill], type: 'constructed', stem: `測試題 ${tag} 的第二小題，說明理由。`, model_answer: '因為這樣，所以那樣。', self_check: ['有列式', '有結論'] },
    { ...base, no: 3, unit, skills: [skill], type: 'constructed', stem: `測試題 ${tag} 的第三小題，說明理由。`, model_answer: '因為那樣，所以這樣。', self_check: ['有列式', '有單位', '有結論'] },
  ],
});

before(() => {
  root = mkdtempSync(path.join(tmpdir(), 'mocks-'));
  symlinkSync(path.join(REAL, 'mock-blueprints.json'), path.join(root, 'mock-blueprints.json'));
  for (const s of ['ma', 'mb', 'so']) {
    mkdirSync(path.join(root, s));
    for (const f of readdirSync(path.join(REAL, s))) if (f !== 'mocks' && f !== 'runs') symlinkSync(path.join(REAL, s, f), path.join(root, s, f));
    // 作答紀錄用複本，雜湊改成現在的：真的題庫改了圖、等人重新作答時，找題組的測試不必跟著等。
    mkdirSync(path.join(root, s, 'runs'));
    for (const f of readdirSync(path.join(REAL, s, 'runs')).filter((x) => x.endsWith('.json'))) {
      const run = JSON.parse(readFileSync(path.join(REAL, s, 'runs', f), 'utf8'));
      const groups = new Map(JSON.parse(readFileSync(path.join(REAL, s, 'bank-src', f), 'utf8')).groups.map((g) => [g.key, g]));
      const figText = (src) => readFileSync(path.join(REAL, s, src), 'utf8');
      for (const r of run.records ?? []) if (groups.has(r.group)) r.input_sha = groupSha(groups.get(r.group), figText);
      writeFileSync(path.join(root, s, 'runs', f), JSON.stringify(run));
    }
  }
  const skill = JSON.parse(readFileSync(path.join(REAL, 'ma/review/matrix_system.json'), 'utf8')).skills[0].id;
  for (const n of [1, 2]) save(file('ma', 'new', `ma-${n}.json`), { schema: 'gsat-mock-src/v1', paper: `ma-${n}`, groups: [freshOf(`甲${n}`, 'ma/matrix_system', skill)] });
  for (const ids of [['ma-1', 'ma-2'], ['so-1', 'so-2']]) for (const p of propose(lib(), ids)) save(file(ids[0].slice(0, 2), `${p.id}.json`), paperOf(p.id, p.sections));
});
after(() => rmSync(root, { recursive: true, force: true }));

test('藍圖：每一科的分數、單元平均都加得起來', () => {
  const l = new MockLibrary(REAL);
  for (const [s, bp] of Object.entries(l.blueprints.subjects)) {
    assert.equal(bp.sections.reduce((n, x) => n + x.points_total, 0), bp.full_score, s);
    assert.ok(Math.abs(bp.mix.reduce((a, b) => a + b, 0) - 1) < 1e-9, s);
    assert.ok(Math.abs(Object.values(bp.units).reduce((n, v) => n + v[1], 0) - bp.full_score) < 1.5, s);
    const names = l.unitNames(s);
    for (const u of Object.keys(bp.units)) assert.ok(names.has(u), `${s} 沒有單元 ${u}`);
  }
});

test('propose 找出來的卷子通過檢查；草稿缺紀錄只提醒', () => {
  for (const id of ['ma-1', 'ma-2', 'so-1', 'so-2']) assert.deepEqual(errorsOf(id), [], id);
  assert.ok(warnsOf('ma-1').some((w) => w.includes('不到 2 次')));
  assert.ok(warnsOf('so-1').some((w) => w.includes('整份試做')));
});

test('改壞的卷子會被擋下', () => {
  const f = file('so', 'so-1.json');
  const good = JSON.parse(readFileSync(f, 'utf8'));
  const other = JSON.parse(readFileSync(file('so', 'so-2.json'), 'utf8'));
  const cases = [
    ['也用在', (p) => { p.sections[0].groups[0] = other.sections[0].groups[0]; }],
    ['出現兩次', (p) => { p.sections[0].groups[1] = p.sections[0].groups[0]; }],
    ['找不到這個題組', (p) => { p.sections[0].groups[0].src = 'so/geo01.zz9'; }],
    ['時間或滿分', (p) => { p.time_minutes = 100; }],
    ['self_points', (p) => { delete p.sections[1].groups[0].self_points; }],
    ['points 要剛好', (p) => { p.sections[1].groups[0].points = [2]; }],
    ['要 25 組', (p) => { p.sections[0].groups.shift(); }],
    ['沒有整份試做紀錄', (p) => { p.status = 'ready'; }],
    ['沒有 PDF', (p) => { p.status = 'ready'; }],
  ];
  for (const [want, change] of cases) {
    const p = structuredClone(good); change(p); save(f, p);
    assert.ok(errorsOf('so-1').some((e) => e.includes(want)), `${want}：${errorsOf('so-1').join('；')}`);
  }
  save(f, good);
});

test('數A、數B 共用題庫，用到同一組會被擋', () => {
  const a = JSON.parse(readFileSync(file('ma', 'ma-1.json'), 'utf8'));
  const shared = a.sections[0].groups.concat(a.sections[1].groups).find((g) => /^ma\/(numbers|exp_log|poly_func|line_ineq|circle|sequence|logic_count|probability|statistics)\./.test(g.src));
  const [b] = propose(lib(), ['mb-1']);
  assert.ok(!JSON.stringify(b.sections).includes(`"${shared.src}"`));
  b.sections[0].groups[0] = shared;
  save(file('mb', 'mb-1.json'), paperOf('mb-1', b.sections));
  assert.ok(errorsOf('mb-1').some((e) => e.includes(`${shared.src} 也用在 ma-1`)));
  rmSync(path.join(root, 'mb', 'mocks'), { recursive: true });
});

test('盲解、比對、記錄；題目改過紀錄就失效', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'blind-'));
  assert.equal(blind(lib(), 'ma-1', dir, true), 3);
  const sheet = readFileSync(path.join(dir, 'sheet.md'), 'utf8');
  for (const secret of ['因為這樣', '太小了', '看錯題目', 'matrix_system', '想想用哪個公式']) assert.ok(!sheet.includes(secret), secret);
  const r = compare(lib(), 'ma-1', { 'n01#1': '5', 'n01#2': '我的理由' });
  assert.equal(r.same, 1);
  assert.equal(r.self.length, 2);
  assert.equal(blind(lib(), 'ma-1', path.join(dir, 'all'), false), 20);
  rmSync(dir, { recursive: true });

  recordGroup(lib(), 'ma-1', 'n01', { 1: 2, 2: 2, 3: 2 });
  recordSitting(lib(), 'ma-1', 'sitting-1', []);
  assert.ok(!warnsOf('ma-1').some((w) => w.includes('不到 2 次') || w.includes('試做')));
  const f = file('ma', 'new', 'ma-1.json');
  const old = readFileSync(f, 'utf8');
  writeFileSync(f, old.replace('有結論', '結論正確'));
  assert.ok(warnsOf('ma-1').some((w) => w.includes('不到 2 次')));
  assert.ok(warnsOf('ma-1').some((w) => w.includes('重新試做')));
  writeFileSync(f, old);
});

test('ready 要有現在這一版的 PDF', () => {
  const f = file('ma', 'ma-1.json');
  const p = JSON.parse(readFileSync(f, 'utf8'));
  save(f, { ...p, status: 'ready' });
  const l = lib(); const paper = l.paper('ma', 'ma-1'); const groups = l.groupsOf(paper);
  mkdirSync(file('ma', 'pdf'), { recursive: true });
  for (const part of ['q', 'a']) writeFileSync(pdfFile(paper.dir, 'ma-1', part), `%PDF-1.4\n<< /Subject (paper=ma-1 part=${part} paper_sha=${paperSha(paper, groups)} print_sha=${printSha(paper, groups)}) >>`);
  assert.deepEqual(errorsOf('ma-1'), []);
  save(f, { ...p, status: 'ready', title: '改過的卷名' });
  assert.ok(errorsOf('ma-1').some((e) => e.includes('要重印')));
  save(f, p);
});

test('新題格式：提示、單元、圖檔名、難度', () => {
  const f = file('ma', 'new', 'ma-2.json');
  const good = JSON.parse(readFileSync(f, 'utf8'));
  const cases = [
    ['提示要剛好三層', (d) => { d.groups[0].items[0].hints.pop(); }],
    ['不屬於這一科', (d) => { d.groups[0].items[0].unit = 'ph/energy'; }],
    ['est_p 和難度不符', (d) => { d.groups[0].items[0].est_p = 0.9; }],
    ['公式排不出來', (d) => { d.groups[0].items[1].stem += '$\\frac{1$'; }],
    ['圖檔要叫', (d) => { d.groups[0].stem += '[[FIG:1]]'; d.groups[0].figures = [{ src: 'figures/trig/a04.svg', alt: '一張三角形的圖' }]; }],
    ['多選要剛好 5 個', (d) => { const i = d.groups[0].items[0]; i.type = 'multi'; i.answer = ['4']; delete i.options[5]; }],
  ];
  for (const [want, change] of cases) {
    const d = structuredClone(good); change(d); save(f, d);
    assert.ok(errorsOf('ma-2').some((e) => e.includes(want)), `${want}：${errorsOf('ma-2').join('；')}`);
  }
  save(f, good);
});

test('PDF 的卷名與雜湊：附在檔案最後，讀得回來，原本的內容不動', () => {
  const body = '%PDF-1.4\n1 0 obj\n<</Type /Catalog>>\nendobj\n';
  const pdf = Buffer.from(`${body}xref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<</Size 2\n/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF\n`, 'latin1');
  const out = stampPdf(pdf, '分科物理模擬卷（一）', 'paper=ph-1 part=q paper_sha=aa print_sha=bb');
  assert.ok(out.subarray(0, pdf.length).equals(pdf));
  const text = out.toString('latin1');
  const at = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
  assert.equal(text.slice(at, at + 4), 'xref');
  assert.equal(text.slice(Number(/xref\n2 1\n(\d{10})/.exec(text.slice(at))?.[1])).startsWith('2 0 obj'), true);
  const dir = mkdtempSync(path.join(tmpdir(), 'mock-pdf-'));
  try {
    writeFileSync(path.join(dir, 'x.pdf'), out);
    assert.deepEqual(pdfStamp(path.join(dir, 'x.pdf')), { paper: 'ph-1', part: 'q', paper_sha: 'aa', print_sha: 'bb' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.throws(() => stampPdf(Buffer.from('%PDF'), 'x', 'y'));
});

test('印刷用的圖：白邊改成挪動的字，沒有描邊的字不動', () => {
  const out = printSvg('<svg><text x="1" fill="#fff" stroke="#ffffff" stroke-width="4" stroke-linejoin="round">甲</text><text x="2" fill="#000">乙</text></svg>');
  assert.equal(out.match(/甲/g)?.length, 9);
  assert.equal(out.includes('stroke'), false);
  assert.ok(out.includes('<text x="2" fill="#000">乙</text>'));
  assert.ok(out.includes("font-family:'TW-Kai'"));
});

test('印刷用的圖：淺灰字變深，白字、黑字、彩色字與線不動', () => {
  assert.equal(darkText('<text x="1" fill="#6b7280">灰</text>'), '<text x="1" fill="#1f2937">灰</text>');
  for (const same of ['<text fill="#ffffff">白</text>', '<text fill="#111827">黑</text>', '<text fill="#c2410c">橘</text>', '<rect fill="#9ca3af"/>', '<g fill="#9ca3af"><rect/></g>']) assert.equal(darkText(same), same);
});

test('排版：圖上最小的字占圖寬多少，讀得懂三種寫法', () => {
  const svg = (body) => `<svg viewBox="0 0 400 200">${body}</svg>`;
  assert.equal(smallestText(svg('<text font-size="16">甲</text><text font-size="12">乙</text>')), 0.03);
  assert.equal(smallestText(svg('<style>.a{font:14px serif}.b{font-size: 10px}</style>')), 0.025);
  assert.equal(smallestText(svg('<g transform="translate(1 2) scale(0.13 -0.13)"><use transform="scale(0.7)"/></g>')), 0.0325);
  assert.equal(smallestText(svg('<path d="M0 0"/>')), null);
});

test('排版：留白少的贏；差不多時不縮圖、不縮行距、不把圖移到右邊', () => {
  const plain = { figure: 1, line: 1.6 };
  assert.ok(layoutCost([0.9, 0.95, 0.9], plain) < layoutCost([0.9, 0.5, 0.9], plain));
  assert.ok(layoutCost([0.9, 0.9], { figure: 0.78, line: 1.5 }) < layoutCost([0.9, 0.55, 0.55, 0.3], plain));
  for (const other of [{ figure: 0.92, line: 1.6 }, { figure: 1, line: 1.55 }, { ...plain, side: true }]) assert.ok(layoutCost([0.9, 0.9], plain) < layoutCost([0.9, 0.9], other));
});

test('放進整份卷的文字：題型配分、小題的說法、圖的編號、公式旁的空格；答案與原資料不動', () => {
  const item = (no, stem, more = {}) => ({ no, type: 'constructed', stem, ...more });
  const two = { stem: '圖一為裝置，結果如圖二。', figures: [{ src: 'figures/圖一.svg', alt: '圖一：裝置' }, { src: 'b.svg', alt: '' }], tables: [{ rows: [['（第 2 題）']] }], items: [item(1, '求$x$的值。（非選擇題，6 分）', { accepted: ['第 1 題'] }), item(2, '承第 1 題的 $x$，和第 5 題無關。'), item(3, '求比值。（化為最簡分數；選填題，2 分）')] };
  const before = JSON.stringify(two);
  const out = paperGroup(two);
  assert.equal(out.stem, '圖 1 為裝置，結果如圖 2。');
  assert.deepEqual(out.figures[0], { src: 'figures/圖一.svg', alt: '圖 1：裝置' });
  assert.equal(out.tables[0].rows[0][0], '（第 2 小題）');
  assert.deepEqual(out.items.map((i) => i.stem), ['求 $x$ 的值。', '承本題組第 1 小題的 $x$，和第 5 題無關。', '求比值。（化為最簡分數）']);
  assert.deepEqual(out.items[0].accepted, ['第 1 題']);
  assert.equal(JSON.stringify(two), before);
  const matrix = (stem) => paperGroup({ stem: null, figures: [], tables: [], items: [item(1, stem)] }).items[0].stem;
  assert.equal(matrix('$\\begin{bmatrix}\\frac12 & 0 \\\\ 1 & 1\\end{bmatrix}$'), '$\\begin{bmatrix}\\frac12 & 0 \\\\[0.4em] 1 & 1\\end{bmatrix}$');
  assert.equal(matrix('$\\begin{bmatrix}1 & 0 \\\\ 1 & 1\\end{bmatrix}$'), '$\\begin{bmatrix}1 & 0 \\\\ 1 & 1\\end{bmatrix}$');
  const one = paperGroup({ stem: null, figures: [{ src: 'a.svg', alt: '' }], tables: [], items: [item(1, '圖一是街道圖。下列哪些正確？[[FIG:1]]（多選）', { steps: ['由圖一可知，和第 1 題相同。'] })] });
  assert.equal(one.items[0].stem, '下圖是街道圖。下列哪些正確？[[FIG:1]]');
  assert.equal(one.items[0].steps[0], '由圖可知，和第 1 題相同。');
});
