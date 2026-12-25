import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLibrary } from '../validate_chinese_library.mjs';
import { OUT, PROTECTED_FROM, LATE_AUTHORS, buildDoc, originOf, problemsOf } from '../chinese_library_sources.mjs';

const { entries } = loadLibrary();
const poem = (author, sources = []) => ({ kind: 'poems', r: { id: 'poem-x', author, sources, questions: [] } });

test('每一筆都說得出來源，沒有不能放的內容，清單是最新的', () => {
  assert.deepEqual(entries.flatMap((e) => problemsOf(e).map((p) => `${e.r.id} ${p}`)), []);
  const doc = buildDoc(entries);
  assert.equal(fs.readFileSync(OUT, 'utf8'), doc);
  for (const { r } of entries) assert.ok(doc.includes(`\`${r.id}\``), r.id);
  assert.equal(entries.filter((e) => originOf(e.kind) === 'classical').length, 169);
});

test('在世、過世未滿 50 年、只寫出生年的作者都擋下來', () => {
  for (const dates of ['1940–', '1920–2004', '1893–1980']) assert.equal(problemsOf(poem({ name: '某人', dates })).length, 1, dates);
  assert.deepEqual(problemsOf(poem({ name: '賴和', dates: '1894–1943' })), []);
  assert.equal(problemsOf(poem({ name: '賴和', dates: '1894–1994' })).length, 1);
  for (const died of Object.values(LATE_AUTHORS)) assert.ok(died < PROTECTED_FROM);
});

test('沒列在名單上的網站、別人的圖、出版社名稱都擋下來', () => {
  const old = { name: '李白', dates: '701–762' };
  assert.match(problemsOf(poem(old, [{ role: 'text', title: '某站', url: 'https://example.com/a' }]))[0], /不在名單/);
  assert.match(problemsOf(poem(old, [{ role: 'quote', title: '某書', url: null }]))[0], /沒有網址/);
  assert.match(problemsOf({ kind: 'modern', r: { id: 'modern-x', sources: [], check: { text: { method: 'own' } }, figures: [{ src: 'figures/info_text/photo.svg' }], questions: [] } })[0], /不是本站/);
  assert.match(problemsOf({ ...poem(old), r: { ...poem(old).r, background: '見龍騰版課本' } })[0], /龍騰版/);
  assert.deepEqual(problemsOf({ ...poem(old), r: { ...poem(old).r, background: '〈九歌〉與〈洪範〉，虎嘯風生，龍騰雲萃，翰林學士' } }), []);
});
