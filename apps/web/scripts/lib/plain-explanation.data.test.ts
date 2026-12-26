// @vitest-environment node
/** 真實題庫：解析裡沒有內部代碼與出題術語；同主題題組的對照表還對得上（`npm run test:data`）。 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readUnpublish } from '../../../../packages/shared/scripts/bank-select.mjs';
import { TOPIC_FAMILIES } from '../../src/features/practice/topicFamilies';
import { buildBankData } from './bank-data.mjs';
import { explanationTexts, keyPhrases, leftoverCodes, leftoverJargon } from './plain-explanation.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const bank = buildBankData(path.join(REPO_ROOT, 'data', 'bank', 'v1'), {
  unpublished: readUnpublish(path.join(REPO_ROOT, 'data', 'unpublish.jsonl'), { repoRoot: REPO_ROOT }),
  repoRoot: REPO_ROOT,
});

it('每一題「考點」那一行的關鍵句沒有出題者的備註（哪個多餘句是為哪一格設計的）', () => {
  const texts = bank.groups.flatMap((g) => keyPhrases(g.group as { questions?: unknown }).map(([no, text]) => ({ at: `${g.uid} 第 ${no} 題`, text })));
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.filter(({ text }) => text.trim() === '' || /多餘句|瞄準/.test(text) || leftoverCodes(text).length + leftoverJargon(text).length > 0)).toEqual([]);
  expect(texts.find(({ at }) => at === 'ai.st.5f7234 第 1 題')?.text).toBe('Detailed drawings played only a small part → He worked instead with large plaster models … his plans were never truly fixed');
});

type Items = { explanations: { items: Record<string, Record<string, unknown>> } };

it('每一組的解析、選項說明、策略、提示都沒有內部代碼與出題術語，標點也完整', () => {
  expect(bank.groups.length).toBeGreaterThan(0);
  const bad: string[] = [];
  for (const g of bank.groups) {
    for (const [no, item] of Object.entries((g.annotations as Items).explanations.items)) {
      for (const [field, text] of explanationTexts(item)) {
        const found = [...leftoverCodes(text), ...leftoverJargon(text), ...(text.match(/（）|【】|[，；：。]{2,}|^[，；：。]|[，；：]$/g) ?? [])];
        if (found.length > 0 || text.trim() === '') bad.push(`${g.uid} 第 ${no} 題 ${field}：${found.join(' ')}`);
      }
    }
  }
  expect(bad).toEqual([]);
});

describe('同主題的題組', () => {
  const uids = new Set(bank.entries.map((e) => e.uid));

  it('表裡的題組都還在題庫，一組只屬於一個主題', () => {
    const listed = Object.values(TOPIC_FAMILIES).flat();
    expect(listed.filter((uid) => !uids.has(uid))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('主題文字完全相同的題組一定在同一個主題裡', () => {
    const byTopic = new Map<string, string[]>();
    for (const e of bank.entries) if (e.topic !== null) byTopic.set(e.topic, [...(byTopic.get(e.topic) ?? []), e.uid]);
    for (const [topic, same] of byTopic) {
      if (same.length > 1) expect(Object.values(TOPIC_FAMILIES).some((f) => same.every((u) => f.includes(u))), topic).toBe(true);
    }
  });
});
