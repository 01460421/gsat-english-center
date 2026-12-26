/**
 * 給學生看的單字資料（public/data/vocab）不能有禁用字詞、錯字與大陸用語，清單在 data/vocab/patches.json。
 * 和 tools/tests/test_patch_vocab.py 用同一份清單；那邊查 lexicon.json，這裡查建置後真的送到瀏覽器的檔案。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { VocabEntry, VocabIndex, VocabLevelFile } from '../../src/data/vocab';

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = path.join(WEB_DIR, 'public', 'data');
const read = <T,>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const ready = existsSync(path.join(DATA, 'vocab', 'L6.json'));
const patches = read<{
  banned: { en: string; zh: string; allow: number[] };
  wrong_text: string[];
  drop_related: string[];
  site_examples: Record<string, { en: string; zh: string }[]>;
}>(path.resolve(WEB_DIR, '..', '..', 'data', 'vocab', 'patches.json'));
const entries: VocabEntry[] = ready ? [1, 2, 3, 4, 5, 6].flatMap((l) => read<VocabLevelFile>(path.join(DATA, 'vocab', `L${l}.json`)).entries) : [];

describe.skipIf(!ready)('單字資料的內容', () => {
  it('例句沒有露骨、自傷、歧視與政治口號', () => {
    const en = new RegExp(patches.banned.en, 'i');
    const zh = new RegExp(patches.banned.zh);
    const allow = new Set(patches.banned.allow);
    const bad = entries.flatMap((e) =>
      e.examples
        .filter((x) => !allow.has(x.tatoeba_id))
        .filter((x) => {
          const hit = en.exec(x.en)?.[0] ?? zh.exec(x.zh)?.[0];
          // 本站例句：命中的就是條目本身的字（中性用法）可以。
          return hit !== undefined && !(x.site && hit.toLowerCase().startsWith(e.word.toLowerCase()));
        })
        .map((x) => `${e.id} #${x.tatoeba_id} ${x.en}`),
    );
    expect(bad).toEqual([]);
  });

  it('釋義與翻譯沒有清單上的錯字與大陸用語', () => {
    const texts = entries.flatMap((e) => [...e.zh.map((z) => z.text), ...(e.variant_info ?? []).flatMap((v) => v.zh), ...e.examples.map((x) => x.zh)].map((t) => ({ id: e.id, t })));
    expect(texts.flatMap(({ id, t }) => patches.wrong_text.filter((w) => t.includes(w)).map((w) => `${id}：${w}`))).toEqual([]);
  });

  it('單字庫顯示的短釋義：曾經寫錯或排錯詞性的字', () => {
    const index = new Map(read<VocabIndex>(path.join(DATA, 'vocab', 'index.json')).entries.map((e) => [e.id, e.zh]));
    expect(
      ['conserve|v./n.|6', 'exploit|v./n.|5', 'cola|n.|2', 'scary|adj.|3', 'commute|v.|5', 'have|aux./v.|1', 'that|conj./pron./adv./adj.|1', 'like|prep./v./n.|1', 'bear|v./n.|1', 'conduct|v./n.|5', 'wrap|v./n.|3', 'do|aux./v.|1', 'hand|n./v.|1', 'word|n.|1'].map((id) => index.get(id)),
    ).toEqual(['節約, 保護, 保存', '利用, 剝削, 開發', '可樂', '嚇人的, 可怕的', '通勤', '有, 擁有, 吃(喝)', '那, 那個, (引導子句)', '像, 如同', '忍受, 承擔, 生(小孩)', '進行, 指揮, 引導', '包裝, 包, 裹', '做, 進行, 完成', '手, (鐘錶的)指針, 幫助', '字, 詞, 話']);
  });

  it('英文釋義和同義詞是考試用的意思，沒有粗話', () => {
    const byId = new Map(entries.map((e) => [e.id, e]));
    expect(byId.get('airline|n.|3')?.en_def).toContain('scheduled flights');
    expect(byId.get('bank|n./v.|1')?.en_def).toContain('financial institution');
    const vulgar = new Set(patches.drop_related);
    const words = entries.flatMap((e) => [...e.synonyms, ...e.antonyms].map((r) => ({ id: e.id, word: r.word.toLowerCase() })));
    expect(words.filter(({ word }) => vulgar.has(word) || word === 'air hose')).toEqual([]);
  });

  it('每個字都有音標和例句；本站例句全部有併進來，而且不冒用 Tatoeba 的出處', () => {
    expect(entries.filter((e) => e.examples.length === 0 || !e.ipa).map((e) => e.id)).toEqual([]);
    const site = entries.flatMap((e) => e.examples.filter((x) => x.site).map((x) => ({ id: e.id, x })));
    expect(site).toHaveLength(Object.values(patches.site_examples).flat().length);
    expect(new Set(site.map(({ x }) => x.tatoeba_id)).size).toBe(site.length);
    for (const { id, x } of site) {
      expect(patches.site_examples[id]?.some((y) => y.en === x.en && y.zh === x.zh), id).toBe(true);
      expect([x.author, x.license, x.url, x.tatoeba_id < 0]).toEqual([null, null, null, true]);
    }
    for (const e of entries) for (const x of e.examples) if (!x.site) expect(x.url, `${e.id} #${x.tatoeba_id}`).toMatch(/^https:\/\/tatoeba\.org\//);
  });
});
