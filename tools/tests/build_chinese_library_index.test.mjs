import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLibrary } from '../validate_chinese_library.mjs';
import { OUT, WHY, buildIndex, render } from '../build_chinese_library_index.mjs';

const item = (unit = 'words_idioms') => [{ key: 'q01', unit, tier: 'basic', items: [{ no: 1 }] }];
const idiom = (id, title, near = [], opposite = []) => ({ kind: 'idioms', r: { id, title, status: 'draft', units: ['words_idioms'], near: near.map((term) => ({ term })), opposite: opposite.map((term) => ({ term })), origin: { from: null }, questions: item() } });
const text = (kind, id, title, author, more = {}) => ({ kind, r: { id, title, status: 'draft', units: ['classical_unseen'], author: { name: author }, questions: item('classical_unseen'), ...more } });

test('近義、同作者、引用都是雙向連結，理由取較強的一個', () => {
  const entries = [
    idiom('idiom-a', '甲甲甲甲', ['乙乙乙乙']), idiom('idiom-b', '乙乙乙乙', [], ['甲甲甲甲']),
    text('extra', 'extra-a', '上篇', '柳宗元', { theme: '一', key_words: [{ at: 'corpus:下篇' }] }), text('poems', 'poem-b', '下篇', '柳宗元'),
    text('extra', 'extra-c', '別篇', '無名氏', { theme: '二' }), text('poems', 'poem-d', '另篇', '無名氏'),
  ];
  const { records, units } = buildIndex(entries, ['words_idioms', 'classical_unseen']);
  assert.deepEqual(records['idiom-a'].related, [{ id: 'idiom-b', why: '近義' }]);
  assert.deepEqual(records['idiom-b'].related, [{ id: 'idiom-a', why: '近義' }]);
  assert.deepEqual(records['poem-b'].related, [{ id: 'extra-a', why: '引用' }]);
  assert.deepEqual(records['poem-d'].related, []); // 無名氏不是同一個人
  assert.deepEqual(units.words_idioms, { idioms: ['idiom-a', 'idiom-b'] });
});

test('專案的索引是最新的，連結的對象都存在，不連自己', () => {
  const index = JSON.parse(fs.readFileSync(OUT, 'utf8')); const { entries } = loadLibrary();
  assert.equal(render(buildIndex(entries, Object.keys(index.units))), fs.readFileSync(OUT, 'utf8'), '請重跑 node tools/build_chinese_library_index.mjs');
  assert.equal(Object.keys(index.units).length, 11);
  assert.equal(Object.keys(index.records).length, entries.length);
  const placed = new Set([...Object.values(index.units), index.writing].flatMap((u) => Object.values(u).flat()));
  for (const [id, r] of Object.entries(index.records)) {
    assert.ok(placed.has(id), `${id} 沒有放進任何單元`);
    for (const x of r.related) { assert.ok(index.records[x.id] && x.id !== id && WHY.includes(x.why), `${id} → ${x.id}`); }
  }
});
